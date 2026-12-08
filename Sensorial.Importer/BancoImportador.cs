using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Sensorial.Data;
using Sensorial.Models;
using Sensorial.Services;

namespace Sensorial.Importer;

public sealed class BancoImportador(AppDbContext db)
{
    public async Task<DadosBanco> ConsultarSomenteLeituraAsync(IReadOnlyList<ResultadoOsm> resultados, CancellationToken ct)
    {
        await using var transacao = db.Database.IsNpgsql()
            ? await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct) : null;
        if (transacao is not null)
            await db.Database.ExecuteSqlRawAsync("SET TRANSACTION READ ONLY", ct);
        return await ConsultarAsync(resultados, ct);
    }

    internal async Task<DadosBanco> ConsultarAsync(IReadOnlyList<ResultadoOsm> resultados, CancellationToken ct)
    {
        var ids = resultados.Select(r => r.Entrada.Osm?.Id).OfType<long>().Distinct().ToArray();
        var chaves = await db.Locais.AsNoTracking()
            .Where(l => l.OsmId.HasValue && ids.Contains(l.OsmId.Value) && l.OsmTipo != null)
            .Select(l => new ChaveOsm(l.OsmTipo!, l.OsmId!.Value)).ToListAsync(ct);

        var pontos = resultados.Select(r => r.Entrada.Local).OfType<Local>().ToArray();
        if (pontos.Length == 0)
            return new DadosBanco(chaves.ToHashSet(), []);

        var limites = pontos.Select(l => DuplicidadeLocal.Limites(l.Latitude, l.Longitude)).ToArray();
        var minLat = limites.Min(l => l.MinLat);
        var maxLat = limites.Max(l => l.MaxLat);
        var atravessaAntimeridiano = limites.Any(l => l.MinLng > l.MaxLng);
        var minLng = atravessaAntimeridiano ? -180 : limites.Min(l => l.MinLng);
        var maxLng = atravessaAntimeridiano ? 180 : limites.Max(l => l.MaxLng);

        var proximos = await db.Locais.AsNoTracking()
            .Where(l => l.Latitude >= minLat && l.Latitude <= maxLat && l.Longitude >= minLng && l.Longitude <= maxLng)
            .Select(l => new Local
            {
                Id = l.Id, Nome = l.Nome, Categoria = l.Categoria, Latitude = l.Latitude,
                Longitude = l.Longitude, OsmTipo = l.OsmTipo, OsmId = l.OsmId
            }).ToListAsync(ct);
        return new DadosBanco(chaves.ToHashSet(), proximos);
    }

    public async Task<bool> InserirLotesAsync(AnaliseOsm analise, IReadOnlySet<ChaveOsm> aprovados, CancellationToken ct)
    {
        var aptos = analise.Resultados.Where(r => r.Situacao == "Apto").OrderBy(r => r.Entrada.Local!.Latitude).ToArray();
        foreach (var lote in aptos.Chunk(100))
        {
            try
            {
                await using var transacao = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
                await db.Database.ExecuteSqlRawAsync(DuplicidadeLocal.BloqueioCadastroSql, ct);
                var banco = await ConsultarAsync(lote, ct);
                foreach (var resultado in lote)
                {
                    AnaliseOsm.AtualizarBanco(resultado, banco);
                    AnaliseOsm.Decidir(resultado, aprovados);
                }

                var inserir = lote.Where(r => r.Situacao == "Apto").ToArray();
                var agora = DateTime.UtcNow;
                foreach (var resultado in inserir)
                {
                    var local = resultado.Entrada.Local!;
                    local.DataCadastro = local.DataAtualizacao = agora;
                    db.Locais.Add(local);
                }
                await db.SaveChangesAsync(ct);
                await transacao.CommitAsync(ct);
                foreach (var resultado in inserir)
                    resultado.Situacao = "Inserido";
            }
            catch (Exception ex) when (ex is DbException or DbUpdateException or TimeoutException)
            {
                foreach (var resultado in lote.Where(r => r.Situacao == "Apto"))
                {
                    resultado.Situacao = "FalhaLote";
                    resultado.Motivos.Add("Falha na gravação do lote. A importação foi interrompida. Confira as chaves antes de repetir.");
                }
                return false;
            }
            finally
            {
                db.ChangeTracker.Clear();
            }
        }
        return true;
    }
}
