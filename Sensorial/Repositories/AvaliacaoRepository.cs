using Microsoft.EntityFrameworkCore;
using Npgsql;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Models;

namespace Sensorial.Repositories;

public class AvaliacaoRepository(AppDbContext db)
{
    public Task<bool> LocalAtivoAsync(int localId, CancellationToken ct) =>
        db.Locais.AnyAsync(l => l.Id == localId && l.Ativo, ct);

    public Task<bool> AutorExisteAsync(int autorId, CancellationToken ct) =>
        db.Usuarios.AnyAsync(u => u.Id == autorId, ct);

    public Task<bool> ExisteAsync(int localId, int autorId, CancellationToken ct) =>
        db.Avaliacoes.AnyAsync(a => a.LocalId == localId && a.UsuarioId == autorId, ct);

    public Task<Avaliacao?> BuscarPropriaAsync(int localId, int autorId, CancellationToken ct) =>
        db.Avaliacoes.SingleOrDefaultAsync(a => a.LocalId == localId && a.UsuarioId == autorId, ct);

    public Task<List<AvaliacaoPublica>> ListarAsync(int localId, FiltroAvaliacoes filtro, CancellationToken ct) =>
        db.Avaliacoes.AsNoTracking().Where(a => a.LocalId == localId)
            .OrderByDescending(a => a.DataRegistro).ThenByDescending(a => a.Id)
            .Skip((filtro.Pagina - 1) * filtro.Limite).Take(filtro.Limite)
            .Select(a => new AvaliacaoPublica(a.Id, a.Usuario.Nome, a.NivelRuido, a.NivelIluminacao,
                a.NivelAglomeracao, a.NivelOdores, a.LuzesPiscantes, a.EspacoTranquilo,
                a.Comentario, a.DataVisita, a.DataRegistro)).ToListAsync(ct);

    public Task<AgregadosAvaliacoes?> AgregarAsync(int localId, CancellationToken ct) =>
        db.Avaliacoes.AsNoTracking().Where(a => a.LocalId == localId).GroupBy(a => a.LocalId)
            .Select(g => new AgregadosAvaliacoes(
                g.Count(),
                g.Average(a => (decimal?)a.NivelRuido), g.Count(a => a.NivelRuido != null),
                g.Average(a => (decimal?)a.NivelIluminacao), g.Count(a => a.NivelIluminacao != null),
                g.Average(a => (decimal?)a.NivelAglomeracao), g.Count(a => a.NivelAglomeracao != null),
                g.Average(a => (decimal?)a.NivelOdores), g.Count(a => a.NivelOdores != null),
                g.Count(a => a.LuzesPiscantes == true), g.Count(a => a.LuzesPiscantes == false),
                g.Count(a => a.EspacoTranquilo == true), g.Count(a => a.EspacoTranquilo == false)))
            .SingleOrDefaultAsync(ct);

    public async Task<bool> InserirAsync(Avaliacao avaliacao, CancellationToken ct)
    {
        db.Avaliacoes.Add(avaliacao);
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, SchemaName: "public", TableName: "avaliacoes", ConstraintName: not null } postgres)
        {
            // O nome do índice pode variar entre bancos. Confirma as duas colunas da chave.
            if (!await EhUnicidadePorAutorELocalAsync(postgres.ConstraintName, ct))
                throw;
            return false;
        }
    }

    public void Remover(Avaliacao avaliacao) => db.Avaliacoes.Remove(avaliacao);

    public async Task<bool> SalvarAlteracaoAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            return false;
        }
    }

    private Task<bool> EhUnicidadePorAutorELocalAsync(string indice, CancellationToken ct) =>
        db.Database.SqlQuery<bool>($"""
            SELECT EXISTS (
                SELECT 1 FROM pg_index i
                JOIN pg_class c ON c.oid = i.indexrelid
                WHERE i.indrelid = 'public.avaliacoes'::regclass
                  AND c.relname = {indice} AND i.indisunique AND i.indnkeyatts = 2
                  AND ARRAY[pg_get_indexdef(i.indexrelid, 1, true), pg_get_indexdef(i.indexrelid, 2, true)]
                      @> ARRAY['usuario_id', 'local_id']
            ) AS "Value"
            """).SingleAsync(ct);
}

public record AgregadosAvaliacoes(
    int Total,
    decimal? MediaRuido, int QuantidadeRuido,
    decimal? MediaIluminacao, int QuantidadeIluminacao,
    decimal? MediaAglomeracao, int QuantidadeAglomeracao,
    decimal? MediaOdores, int QuantidadeOdores,
    int LuzesSim, int LuzesNao, int TranquiloSim, int TranquiloNao);
