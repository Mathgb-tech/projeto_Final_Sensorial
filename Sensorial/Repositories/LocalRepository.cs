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
            local.CodigoBairro, local.Bairro, local.Cep, local.Numero, local.Cidade, local.Uf, local.Descricao, local.DataAtualizacao, local.Avaliacoes.Count, null);

    internal static readonly Func<Local, LocalResposta> Mapear = Projecao.Compile();

    public Task<LocalResposta?> BuscarAsync(int id, CancellationToken ct) =>
        Ativos.Where(local => local.Id == id).Select(Projecao).SingleOrDefaultAsync(ct);

    public async Task<List<LocalResposta>> ListarAsync(FiltroLocais filtro, CancellationToken ct)
    {
        var consulta = Filtrar(filtro);
        var deslocamento = (filtro.Pagina - 1) * filtro.Limite;
        if (filtro.RaioMetros is null)
            return await consulta.OrderBy(local => local.Nome).ThenBy(local => local.Id)
                .Skip(deslocamento).Take(filtro.Limite).Select(Projecao).ToListAsync(ct);

        var pagina = await FiltrarProximidade(consulta, filtro)
            .OrderBy(item => item.Fator).ThenBy(item => item.Local.Nome).ThenBy(item => item.Local.Id)
            .Skip(deslocamento).Take(filtro.Limite)
            .Select(item => new { item.Local, item.Fator, Total = item.Local.Avaliacoes.Count })
            .ToListAsync(ct);

        return pagina.Select(item => Mapear(item.Local) with
        {
            TotalAvaliacoes = item.Total,
            DistanciaMetros = DistanciaGeografica.ParaMetros(item.Fator!.Value)
        }).ToList();
    }

    public Task<List<LocalClassificado>> ClassificarAsync(FiltroLocais filtro, Sensibilidades perfil, CancellationToken ct)
    {
        var consulta = Filtrar(filtro);
        var candidatos = filtro.RaioMetros is null
            ? consulta.Select(local => new LocalComFator { Local = local, Fator = null })
            : FiltrarProximidade(consulta, filtro);
        var agregados = from item in candidatos
            join avaliacao in db.Avaliacoes.AsNoTracking() on item.Local.Id equals avaliacao.LocalId into avaliacoes
            from avaliacao in avaliacoes.DefaultIfEmpty()
            group avaliacao by new { item.Local.Id, item.Fator } into grupo
            select new
            {
                grupo.Key.Id,
                grupo.Key.Fator,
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

        var dados = from agregado in agregados
            join local in db.Locais.AsNoTracking() on agregado.Id equals local.Id
            select new DadosSensoriaisLocal
            {
                Local = local,
                FatorHaversine = agregado.Fator,
                Total = agregado.Total,
                MediaRuido = agregado.MediaRuido,
                QuantidadeRuido = agregado.QuantidadeRuido,
                MediaIluminacao = agregado.MediaIluminacao,
                QuantidadeIluminacao = agregado.QuantidadeIluminacao,
                MediaAglomeracao = agregado.MediaAglomeracao,
                QuantidadeAglomeracao = agregado.QuantidadeAglomeracao,
                MediaOdores = agregado.MediaOdores,
                QuantidadeOdores = agregado.QuantidadeOdores,
                LuzesSim = agregado.LuzesSim,
                QuantidadeLuzes = agregado.QuantidadeLuzes
            };
        return CompatibilidadeSensorial.Ordenar(dados, perfil, filtro.RaioMetros.HasValue)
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

    private static IQueryable<LocalComFator> FiltrarProximidade(IQueryable<Local> consulta, FiltroLocais filtro)
    {
        var latitude = filtro.Latitude!.Value;
        var longitude = filtro.Longitude!.Value;
        // Margem submicrométrica para a comparação inclusiva na borda do raio.
        var raio = filtro.RaioMetros!.Value + 0.0000001;
        var (minLat, maxLat, minLng, maxLng) = DistanciaGeografica.Limites(latitude, longitude, raio);
        var cosLatitude = Math.Cos((double)latitude * DistanciaGeografica.RadianosPorGrau);
        var fatorMaximo = DistanciaGeografica.FatorMaximo(raio);
        var vizinhos = DentroDosLimites(consulta.Where(local => local.Cidade == "Salvador" && local.Uf == "BA"),
            minLat, maxLat, minLng, maxLng);

        // O fator de Haversine cresce com a distância. A conversão para metros só é
        // necessária para os itens da página selecionada.
        return from local in vizinhos
            let senoLat = Math.Sin((double)(local.Latitude - latitude) * (DistanciaGeografica.RadianosPorGrau / 2))
            let senoLng = Math.Sin((double)(local.Longitude - longitude) * (DistanciaGeografica.RadianosPorGrau / 2))
            let fator = senoLat * senoLat +
                cosLatitude * Math.Cos((double)local.Latitude * DistanciaGeografica.RadianosPorGrau) * senoLng * senoLng
            where fator <= fatorMaximo
            select new LocalComFator { Local = local, Fator = fator };
    }

    private sealed class LocalComFator
    {
        public required Local Local { get; init; }
        public double? Fator { get; init; }
    }

    public record Vizinho(int Id, string Nome, string Categoria, string? Endereco, string? Bairro, decimal Latitude, decimal Longitude);

    public Task<List<Vizinho>> BuscarProximosAsync(
        decimal minLat, decimal maxLat, decimal minLng, decimal maxLng, CancellationToken ct) =>
        DentroDosLimites(Ativos, minLat, maxLat, minLng, maxLng)
            .Select(l => new Vizinho(l.Id, l.Nome, l.Categoria, l.Endereco, l.Bairro, l.Latitude, l.Longitude)).ToListAsync(ct);

    private static IQueryable<Local> DentroDosLimites(IQueryable<Local> locais,
        decimal minLat, decimal maxLat, decimal minLng, decimal maxLng)
    {
        var consulta = locais.Where(l => l.Latitude >= minLat && l.Latitude <= maxLat);
        // Um intervalo invertido aqui representa a passagem interna pelo antimeridiano.
        return minLng <= maxLng
            ? consulta.Where(l => l.Longitude >= minLng && l.Longitude <= maxLng)
            : consulta.Where(l => l.Longitude >= minLng || l.Longitude <= maxLng);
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
