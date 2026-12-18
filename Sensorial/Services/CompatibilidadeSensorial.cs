using Sensorial.DTOs;
using Sensorial.Models;

namespace Sensorial.Services;

public static class CompatibilidadeSensorial
{
    public static int QuantidadeNecessaria(Sensibilidades perfil) =>
        new[] { perfil.Ruido, perfil.Iluminacao, perfil.Aglomeracao, perfil.Odores, perfil.LuzesPiscantes }
            .Count(valor => valor.HasValue);

    // Mantém agregações, cálculo e critérios de ordenação traduzíveis em uma só consulta.
    public static IQueryable<LocalClassificado> Ordenar(IQueryable<DadosSensoriaisLocal> dados, Sensibilidades perfil, bool porProximidade = false)
    {
        var necessarias = QuantidadeNecessaria(perfil);
        var ruido = perfil.Ruido / 5m ?? 0m;
        var iluminacao = perfil.Iluminacao / 5m ?? 0m;
        var aglomeracao = perfil.Aglomeracao / 5m ?? 0m;
        var odores = perfil.Odores / 5m ?? 0m;
        var luzes = perfil.LuzesPiscantes / 5m ?? 0m;

        var classificados = from item in dados
            let nRuido = ruido > 0 ? item.QuantidadeRuido : 0
            let nIluminacao = iluminacao > 0 ? item.QuantidadeIluminacao : 0
            let nAglomeracao = aglomeracao > 0 ? item.QuantidadeAglomeracao : 0
            let nOdores = odores > 0 ? item.QuantidadeOdores : 0
            let nLuzes = luzes > 0 ? item.QuantidadeLuzes : 0
            let comparaveis = (nRuido > 0 ? 1 : 0) + (nIluminacao > 0 ? 1 : 0) +
                (nAglomeracao > 0 ? 1 : 0) + (nOdores > 0 ? 1 : 0) + (nLuzes > 0 ? 1 : 0)
            let completo = necessarias > 0 && comparaveis == necessarias
            // A cobertura completa é condição para que a exposição gere um índice.
            let exposicao = ruido * ((item.MediaRuido - 1m) / 4m ?? 0m) +
                iluminacao * ((item.MediaIluminacao - 1m) / 4m ?? 0m) +
                aglomeracao * ((item.MediaAglomeracao - 1m) / 4m ?? 0m) +
                odores * ((item.MediaOdores - 1m) / 4m ?? 0m) +
                (nLuzes > 0 ? luzes * ((decimal)item.LuzesSim / nLuzes) : 0m)
            let indice = completo ? 100m * (1m - exposicao / (necessarias > 0 ? necessarias : 1)) : (decimal?)null
            let minimo = comparaveis == 0 ? 0 : Math.Min(
                Math.Min(nRuido > 0 ? nRuido : int.MaxValue, nIluminacao > 0 ? nIluminacao : int.MaxValue),
                Math.Min(nAglomeracao > 0 ? nAglomeracao : int.MaxValue,
                    Math.Min(nOdores > 0 ? nOdores : int.MaxValue, nLuzes > 0 ? nLuzes : int.MaxValue)))
            select new { item, completo, indice, minimo, comparaveis };

        var ordenados = classificados.OrderByDescending(x => x.completo).ThenByDescending(x => x.indice);
        if (porProximidade)
            ordenados = ordenados.ThenBy(x => x.item.FatorHaversine);

        return ordenados.ThenByDescending(x => x.minimo).ThenBy(x => x.item.Local.Nome).ThenBy(x => x.item.Local.Id)
            .Select(x => new LocalClassificado(x.item, x.indice, x.comparaveis));
    }
}

public class DadosSensoriaisLocal
{
    public required Local Local { get; init; }
    public double? FatorHaversine { get; init; }
    public int Total { get; init; }
    public decimal? MediaRuido { get; init; }
    public int QuantidadeRuido { get; init; }
    public decimal? MediaIluminacao { get; init; }
    public int QuantidadeIluminacao { get; init; }
    public decimal? MediaAglomeracao { get; init; }
    public int QuantidadeAglomeracao { get; init; }
    public decimal? MediaOdores { get; init; }
    public int QuantidadeOdores { get; init; }
    public int LuzesSim { get; init; }
    public int QuantidadeLuzes { get; init; }
}

public record LocalClassificado(DadosSensoriaisLocal Dados, decimal? Indice, int Comparaveis);
