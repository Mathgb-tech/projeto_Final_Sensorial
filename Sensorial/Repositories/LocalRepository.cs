using System.Data;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Models;
using Sensorial.Services;

namespace Sensorial.Repositories;

public class LocalRepository(AppDbContext db)
{
    private IQueryable<Local> Ativos => db.Locais.AsNoTracking().Where(local => local.Ativo);

    private static readonly Expression<Func<Local, LocalResposta>> Projecao = local =>
        new LocalResposta(local.Id, local.Nome, local.Tipo, local.Categoria, local.Endereco,
            local.Latitude, local.Longitude, local.DataCadastro, local.Origem, local.OsmId, local.OsmTipo,
            local.CodigoBairro, local.Bairro, local.Cep, local.Numero, local.Cidade, local.Uf, local.Descricao, local.DataAtualizacao, local.Avaliacoes.Count);

    internal static readonly Func<Local, LocalResposta> Mapear = Projecao.Compile();

    public Task<LocalResposta?> BuscarAsync(int id, CancellationToken ct) =>
        Ativos.Where(local => local.Id == id).Select(Projecao).SingleOrDefaultAsync(ct);

    public Task<List<LocalResposta>> ListarAsync(FiltroLocais filtro, CancellationToken ct) =>
        Filtrar(filtro).OrderBy(local => local.Nome).ThenBy(local => local.Id)
            .Skip((filtro.Pagina - 1) * filtro.Limite).Take(filtro.Limite).Select(Projecao).ToListAsync(ct);

    public Task<List<LocalClassificado>> ClassificarAsync(FiltroLocais filtro, Sensibilidades perfil, CancellationToken ct)
    {
        var dados = from local in Filtrar(filtro)
            join avaliacao in db.Avaliacoes.AsNoTracking() on local.Id equals avaliacao.LocalId into avaliacoes
            from avaliacao in avaliacoes.DefaultIfEmpty()
            group avaliacao by local into grupo
            select new DadosSensoriaisLocal
            {
                Local = grupo.Key,
                Total = grupo.Count(a => a != null),
                MediaRuido = grupo.Average(a => (decimal?)a!.NivelRuido),
                QuantidadeRuido = grupo.Count(a => a!.NivelRuido != null),
                MediaIluminacao = grupo.Average(a => (decimal?)a!.NivelIluminacao),
                QuantidadeIluminacao = grupo.Count(a => a!.NivelIluminacao != null),
                MediaAglomeracao = grupo.Average(a => (decimal?)a!.NivelAglomeracao),
                QuantidadeAglomeracao = grupo.Count(a => a!.NivelAglomeracao != null),
                MediaOdores = grupo.Average(a => (decimal?)a!.NivelOdores),
                QuantidadeOdores = grupo.Count(a => a!.NivelOdores != null),
                LuzesSim = grupo.Count(a => a!.LuzesPiscantes == true),
                QuantidadeLuzes = grupo.Count(a => a!.LuzesPiscantes != null)
            };
        return CompatibilidadeSensorial.Ordenar(dados, perfil)
            .Skip((filtro.Pagina - 1) * filtro.Limite).Take(filtro.Limite).ToListAsync(ct);
    }

    private IQueryable<Local> Filtrar(FiltroLocais filtro)
    {
        var consulta = Ativos;
        if (!string.IsNullOrWhiteSpace(filtro.Nome))
        {
            var nome = NormalizarBusca(filtro.Nome);
            consulta = consulta.Where(l => TextoBanco.Traduzir(l.Nome.ToLower(), TextoBanco.Acentuados, TextoBanco.Simples).Contains(nome));
        }

        if (!string.IsNullOrWhiteSpace(filtro.Bairro))
        {
            var bairro = NormalizarBusca(filtro.Bairro);
            consulta = consulta.Where(l => l.Bairro != null &&
                TextoBanco.Traduzir(l.Bairro.ToLower(), TextoBanco.Acentuados, TextoBanco.Simples).Contains(bairro));
        }

        if (!string.IsNullOrWhiteSpace(filtro.Endereco))
        {
            var endereco = NormalizarBusca(filtro.Endereco);
            consulta = consulta.Where(l => l.Endereco != null &&
                TextoBanco.Traduzir(l.Endereco.ToLower(), TextoBanco.Acentuados, TextoBanco.Simples).Contains(endereco));
        }

        if (filtro.Cep is not null)
        {
            var cep = CepLocal.Normalizar(filtro.Cep);
            consulta = consulta.Where(l => l.Cep == cep);
        }

        if (filtro.Tipo is not null)
            consulta = consulta.Where(local => local.Tipo == filtro.Tipo);

        if (!string.IsNullOrWhiteSpace(filtro.Categoria))
        {
            var categoria = NormalizarBusca(filtro.Categoria);
            consulta = consulta.Where(l => TextoBanco.Traduzir(l.Categoria.ToLower(), TextoBanco.Acentuados, TextoBanco.Simples) == categoria);
        }

        var (minLat, maxLat, minLng, maxLng) = filtro.Limites();
        if (minLat.HasValue)
        {
            consulta = consulta.Where(local =>
                local.Latitude >= minLat && local.Latitude <= maxLat &&
                local.Longitude >= minLng && local.Longitude <= maxLng);
        }

        return consulta;
    }

    public record Vizinho(int Id, string Nome, string Categoria, string? Endereco, string? Bairro, decimal Latitude, decimal Longitude);

    public Task<List<Vizinho>> BuscarProximosAsync(
        decimal minLat, decimal maxLat, decimal minLng, decimal maxLng, CancellationToken ct)
    {
        var consulta = Ativos.Where(l => l.Latitude >= minLat && l.Latitude <= maxLat);

        // Um intervalo invertido aqui representa a passagem interna pelo antimeridiano.
        consulta = minLng <= maxLng
            ? consulta.Where(l => l.Longitude >= minLng && l.Longitude <= maxLng)
            : consulta.Where(l => l.Longitude >= minLng || l.Longitude <= maxLng);
        return consulta.Select(l => new Vizinho(l.Id, l.Nome, l.Categoria, l.Endereco, l.Bairro, l.Latitude, l.Longitude)).ToListAsync(ct);
    }

    public async Task<IReadOnlyList<PossivelDuplicado>> CadastrarAsync(Local local,
        Func<CancellationToken, Task<IReadOnlyList<PossivelDuplicado>>> verificar,
        bool confirmarLocalDistinto, CancellationToken ct)
    {
        // Mantém a checagem e a escrita serializadas entre instâncias da API.
        await using var transacao = db.Database.IsNpgsql()
            ? await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct) : null;
        if (transacao is not null)
            await db.Database.ExecuteSqlRawAsync(DuplicidadeLocal.BloqueioCadastroSql, ct);

        var candidatos = await verificar(ct);
        if (candidatos.Count > 0 && !confirmarLocalDistinto)
            return candidatos;

        db.Locais.Add(local);
        await db.SaveChangesAsync(ct);
        if (transacao is not null)
            await transacao.CommitAsync(ct);

        return [];
    }

    private static string NormalizarBusca(string texto) =>
        TextoBanco.Traduzir(texto.Trim().Normalize().ToLowerInvariant(), TextoBanco.Acentuados, TextoBanco.Simples);
}
