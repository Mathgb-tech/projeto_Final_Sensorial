using System.ComponentModel.DataAnnotations;

namespace Sensorial.DTOs;

public static class TiposLocal
{
    public const string Estabelecimento = nameof(Estabelecimento);
    public const string PontoSensorial = nameof(PontoSensorial);
}

public record CadastroLocal(
    [Required, StringLength(150)] string Nome,
    [Required, AllowedValues(TiposLocal.Estabelecimento, TiposLocal.PontoSensorial)] string Tipo,
    [Required, StringLength(100)] string Categoria,
    [StringLength(250)] string? Endereco,
    [Required, Range(typeof(decimal), "-90", "90", ParseLimitsInInvariantCulture = true)] decimal? Latitude,
    [Required, Range(typeof(decimal), "-180", "180", ParseLimitsInInvariantCulture = true)] decimal? Longitude);

public class FiltroLocais : IValidatableObject
{
    [StringLength(150)]
    public string? Nome { get; init; }

    public string? Tipo { get; init; }

    [StringLength(100)]
    public string? Categoria { get; init; }

    [Range(typeof(decimal), "-90", "90", ParseLimitsInInvariantCulture = true)]
    public decimal? LatitudeMin { get; init; }

    [Range(typeof(decimal), "-90", "90", ParseLimitsInInvariantCulture = true)]
    public decimal? LatitudeMax { get; init; }

    [Range(typeof(decimal), "-180", "180", ParseLimitsInInvariantCulture = true)]
    public decimal? LongitudeMin { get; init; }

    [Range(typeof(decimal), "-180", "180", ParseLimitsInInvariantCulture = true)]
    public decimal? LongitudeMax { get; init; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Tipo is not (null or TiposLocal.Estabelecimento or TiposLocal.PontoSensorial))
            yield return new ValidationResult("Tipo deve ser Estabelecimento ou PontoSensorial.", [nameof(Tipo)]);

        var informados = new[] { LatitudeMin, LatitudeMax, LongitudeMin, LongitudeMax }.Count(v => v.HasValue);
        if (informados is > 0 and < 4)
        {
            yield return new ValidationResult("Informe os quatro limites da região.",
                [nameof(LatitudeMin), nameof(LatitudeMax), nameof(LongitudeMin), nameof(LongitudeMax)]);
        }

        if (LatitudeMin > LatitudeMax)
            yield return new ValidationResult("Latitude mínima deve ser menor ou igual à máxima.", [nameof(LatitudeMin)]);

        if (LongitudeMin > LongitudeMax)
            yield return new ValidationResult("Longitude mínima deve ser menor ou igual à máxima.", [nameof(LongitudeMin)]);
    }
}

public record LocalResposta(
    int Id, string Nome, string Tipo, string Categoria, string? Endereco,
    decimal Latitude, decimal Longitude, DateTime DataCadastro);
