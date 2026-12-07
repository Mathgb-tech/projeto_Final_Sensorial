using System.Data;
using Microsoft.EntityFrameworkCore;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Models;

namespace Sensorial.Repositories;

public class LocalRepository(AppDbContext db)
{
    public Task<Local?> BuscarAsync(int id, CancellationToken ct) =>
        db.Locais.AsNoTracking().SingleOrDefaultAsync(local => local.Id == id, ct);

    public Task<List<Local>> ListarAsync(FiltroLocais filtro, CancellationToken ct)
    {
        var consulta = db.Locais.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(filtro.Nome))
        {
            var nome = filtro.Nome.Trim().ToLowerInvariant();
            consulta = consulta.Where(local => local.Nome.ToLower().Contains(nome));
        }

        if (filtro.Tipo is not null)
            consulta = consulta.Where(local => local.Tipo == filtro.Tipo);

        if (!string.IsNullOrWhiteSpace(filtro.Categoria))
        {
            var categoria = filtro.Categoria.Trim().ToLowerInvariant();
            consulta = consulta.Where(local => local.Categoria.ToLower() == categoria);
        }

        if (filtro.LatitudeMin.HasValue)
        {
            consulta = consulta.Where(local =>
                local.Latitude >= filtro.LatitudeMin && local.Latitude <= filtro.LatitudeMax &&
                local.Longitude >= filtro.LongitudeMin && local.Longitude <= filtro.LongitudeMax);
        }

        return consulta.OrderBy(local => local.Nome).ThenBy(local => local.Id).ToListAsync(ct);
    }

    public async Task<bool> CadastrarSeUnicoAsync(Local local, decimal margemLatitude,
        Func<decimal, decimal, bool> estaProximo, CancellationToken ct)
    {
        // O lock transacional serializa cadastros do módulo entre instâncias da API.
        await using var transacao = db.Database.IsNpgsql() ? await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct) : null;
        if (transacao is not null)
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(197001, 1)", ct);

        var candidatos = await db.Locais.AsNoTracking()
            .Where(existente => existente.Tipo == local.Tipo &&
                existente.Latitude >= local.Latitude - margemLatitude &&
                existente.Latitude <= local.Latitude + margemLatitude)
            .Select(existente => new { existente.Nome, existente.Latitude, existente.Longitude })
            .ToListAsync(ct);

        if (candidatos.Any(existente =>
            string.Equals(existente.Nome.Trim(), local.Nome, StringComparison.OrdinalIgnoreCase) &&
            estaProximo(existente.Latitude, existente.Longitude)))
            return false;

        db.Locais.Add(local);
        await db.SaveChangesAsync(ct);
        if (transacao is not null)
            await transacao.CommitAsync(ct);

        return true;
    }
}
