using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Sensorial.DTOs;

public record DadosAvaliacao(
    [Range(1, 5)] [property: JsonNumberHandling(JsonNumberHandling.Strict)] short? NivelRuido,
    [Range(1, 5)] [property: JsonNumberHandling(JsonNumberHandling.Strict)] short? NivelIluminacao,
    [Range(1, 5)] [property: JsonNumberHandling(JsonNumberHandling.Strict)] short? NivelAglomeracao,
    [Range(1, 5)] [property: JsonNumberHandling(JsonNumberHandling.Strict)] short? NivelOdores,
    bool? LuzesPiscantes,
    bool? EspacoTranquilo,
    [StringLength(500)] string? Comentario,
    [Required] [property: JsonConverter(typeof(DataVisitaJsonConverter))] DateTimeOffset? DataVisita) : IValidatableObject
{
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (NivelRuido is null && NivelIluminacao is null && NivelAglomeracao is null && NivelOdores is null
            && LuzesPiscantes is null && EspacoTranquilo is null)
            yield return new ValidationResult("Informe pelo menos uma característica sensorial.");
    }
}

public sealed class DataVisitaJsonConverter : JsonConverter<DateTimeOffset?>
{
    public override DateTimeOffset? Read(ref Utf8JsonReader reader, Type type, JsonSerializerOptions options)
    {
        if (reader.TokenType != JsonTokenType.String)
            throw new JsonException("Informe dataVisita em ISO 8601 com fuso horário.");

        var texto = reader.GetString()!;
        var temHora = texto.Length >= 17 && texto[10] == 'T';
        var temFuso = texto.EndsWith('Z') || (texto.Length >= 6 && texto[^6] is '+' or '-' && texto[^3] == ':');
        if (temHora && temFuso && reader.TryGetDateTimeOffset(out var data))
            return data;

        throw new JsonException("Informe dataVisita com data, hora e fuso explícito, por exemplo 2026-01-01T10:00:00-03:00.");
    }

    public override void Write(Utf8JsonWriter writer, DateTimeOffset? value, JsonSerializerOptions options)
    {
        if (value is { } data) writer.WriteStringValue(data);
        else writer.WriteNullValue();
    }
}

public class FiltroAvaliacoes
{
    [Range(1, 10000)] public int Pagina { get; init; } = 1;
    [Range(1, 100)] public int Limite { get; init; } = 20;
}

public record AvaliacaoPropria(
    int Id, int LocalId, short? NivelRuido, short? NivelIluminacao, short? NivelAglomeracao,
    short? NivelOdores, bool? LuzesPiscantes, bool? EspacoTranquilo, string? Comentario,
    DateTime DataVisita, DateTime DataRegistro);

public record AvaliacaoPublica(
    int Id, string NomeAutor, short? NivelRuido, short? NivelIluminacao, short? NivelAglomeracao,
    short? NivelOdores, bool? LuzesPiscantes, bool? EspacoTranquilo, string? Comentario,
    DateTime DataVisita, DateTime DataRegistro);

public record IntensidadeSensorial(decimal? Media, int Quantidade);
public record FrequenciaSensorial(int Sim, int Nao, int Quantidade, decimal? PercentualSim);

public record PerfilSensorial(
    int LocalId, int TotalAvaliacoes, IntensidadeSensorial Ruido, IntensidadeSensorial Iluminacao,
    IntensidadeSensorial Aglomeracao, IntensidadeSensorial Odores,
    FrequenciaSensorial LuzesPiscantes, FrequenciaSensorial EspacoTranquilo);
