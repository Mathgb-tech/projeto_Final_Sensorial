using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
using System.Text.Json.Serialization;

namespace Sensorial.DTOs;

public static class TiposLocal
{
    public const string Estabelecimento = nameof(Estabelecimento);
    public const string PontoSensorial = nameof(PontoSensorial);
}

public static class CepLocal
{
    public static string Normalizar(string cep) => Regex.Replace(cep, @"[.\-\s]", "");
}

public sealed class CepLocalAttribute : ValidationAttribute
{
    public override bool IsValid(object? value) => value is null || value is string cep
        && CepLocal.Normalizar(cep) is { Length: 8 } digitos && digitos.All(char.IsAsciiDigit);

    public override string FormatErrorMessage(string name) => "O CEP deve conter oito dígitos.";
}

public record CadastroLocal(
    [Required, StringLength(150)] string Nome,
    [Required, AllowedValues(TiposLocal.Estabelecimento, TiposLocal.PontoSensorial)] string Tipo,
    [Required, StringLength(100)] string Categoria,
    [StringLength(250)] string? Endereco,
    [Required, Range(typeof(decimal), "-90", "90", ParseLimitsInInvariantCulture = true)] decimal? Latitude,
    [Required, Range(typeof(decimal), "-180", "180", ParseLimitsInInvariantCulture = true)] decimal? Longitude,
    [StringLength(20), CepLocal] string? Cep = null,
    [StringLength(20)] string? Numero = null,
    [StringLength(500)] string? Descricao = null,
    bool ConfirmarLocalDistinto = false);

public record ConsultaDuplicidade(
    [Required, StringLength(150)] string Nome,
    [Required, StringLength(100)] string Categoria,
    [Required, Range(typeof(decimal), "-90", "90", ParseLimitsInInvariantCulture = true)] decimal? Latitude,
    [Required, Range(typeof(decimal), "-180", "180", ParseLimitsInInvariantCulture = true)] decimal? Longitude);

public class FiltroLocais : IValidatableObject
{
    [StringLength(150)] public string? Nome { get; init; }
    public string? Tipo { get; init; }
    [StringLength(100)] public string? Categoria { get; init; }
    [StringLength(20), CepLocal] public string? Cep { get; init; }
    [StringLength(150)] public string? Bairro { get; init; }
    [StringLength(250)] public string? Endereco { get; init; }
    [Range(1, 10000)] public int Pagina { get; init; } = 1;
    [Range(1, 200)] public int Limite { get; init; } = 100;

    [Range(typeof(decimal), "-90", "90", ParseLimitsInInvariantCulture = true)]
    public decimal? MinLat { get; init; }
    [Range(typeof(decimal), "-90", "90", ParseLimitsInInvariantCulture = true)]
    public decimal? MaxLat { get; init; }
    [Range(typeof(decimal), "-180", "180", ParseLimitsInInvariantCulture = true)]
    public decimal? MinLng { get; init; }
    [Range(typeof(decimal), "-180", "180", ParseLimitsInInvariantCulture = true)]
    public decimal? MaxLng { get; init; }

    [Range(typeof(decimal), "-90", "90", ParseLimitsInInvariantCulture = true)]
    public decimal? LatitudeMin { get; init; }
    [Range(typeof(decimal), "-90", "90", ParseLimitsInInvariantCulture = true)]
    public decimal? LatitudeMax { get; init; }
    [Range(typeof(decimal), "-180", "180", ParseLimitsInInvariantCulture = true)]
    public decimal? LongitudeMin { get; init; }
    [Range(typeof(decimal), "-180", "180", ParseLimitsInInvariantCulture = true)]
    public decimal? LongitudeMax { get; init; }

    [Range(typeof(decimal), "-90", "90", ParseLimitsInInvariantCulture = true)]
    public decimal? Latitude { get; init; }
    [Range(typeof(decimal), "-180", "180", ParseLimitsInInvariantCulture = true)]
    public decimal? Longitude { get; init; }
    public int? RaioMetros { get; init; }

    public (decimal? MinLat, decimal? MaxLat, decimal? MinLng, decimal? MaxLng) Limites() =>
        (MinLat ?? LatitudeMin, MaxLat ?? LatitudeMax, MinLng ?? LongitudeMin, MaxLng ?? LongitudeMax);

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Tipo is not (null or TiposLocal.Estabelecimento or TiposLocal.PontoSensorial))
            yield return new ValidationResult("Tipo deve ser Estabelecimento ou PontoSensorial.", [nameof(Tipo)]);

        if ((Latitude.HasValue || Longitude.HasValue || RaioMetros.HasValue) &&
            !(Latitude.HasValue && Longitude.HasValue && RaioMetros.HasValue))
            yield return new ValidationResult("Informe latitude, longitude e raioMetros em conjunto.");

        if (RaioMetros is not (null or 50 or 100 or 250 or 500))
            yield return new ValidationResult("O raio deve ser 50, 100, 250 ou 500 metros.", [nameof(RaioMetros)]);

        var pares = new[] { (MinLat, LatitudeMin), (MaxLat, LatitudeMax), (MinLng, LongitudeMin), (MaxLng, LongitudeMax) };
        if (pares.Any(par => par.Item1.HasValue && par.Item2.HasValue && par.Item1 != par.Item2))
            yield return new ValidationResult("Os limites antigos e novos devem coincidir quando ambos forem informados.");

        var (minLat, maxLat, minLng, maxLng) = Limites();
        var informados = new[] { minLat, maxLat, minLng, maxLng }.Count(valor => valor.HasValue);
        if (informados is > 0 and < 4)
            yield return new ValidationResult("Informe os quatro limites da região.");

        if (minLat > maxLat)
            yield return new ValidationResult("Latitude mínima deve ser menor ou igual à máxima.", [nameof(MinLat)]);
        if (minLng > maxLng)
            yield return new ValidationResult("Longitude mínima deve ser menor ou igual à máxima.", [nameof(MinLng)]);
    }
}

public record LocalResposta(
    int Id, string Nome, string Tipo, string Categoria, string? Endereco,
    decimal Latitude, decimal Longitude, DateTime DataCadastro,
    string Origem, long? OsmId, string? OsmTipo, string? CodigoBairro, string? Bairro,
    string? Cep, string? Numero, string Cidade, string Uf, string? Descricao, DateTime DataAtualizacao, int TotalAvaliacoes = 0,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? DistanciaMetros = null);

public record PossivelDuplicado(int Id, string Nome, string Categoria, string? Endereco, string? Bairro, double DistanciaMetros);
public record ConflitoLocal(string Titulo, IReadOnlyList<PossivelDuplicado> Candidatos);
