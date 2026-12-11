namespace Sensorial.DTOs;

public record LocalRecomendado(
    LocalResposta Local,
    decimal? Compatibilidade,
    string Estado,
    int CaracteristicasNecessarias,
    int CaracteristicasComparaveis,
    decimal Cobertura,
    IReadOnlyList<string> CaracteristicasSemDados,
    IReadOnlyDictionary<string, int> RespostasPorCaracteristica);

public record PerfilParaRecomendacao(DateTime? ConsentimentoEm, Sensibilidades Sensibilidades);
