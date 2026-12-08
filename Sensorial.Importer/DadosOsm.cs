using System.Globalization;
using System.Text.Json;
using Sensorial.DTOs;
using Sensorial.Models;
using Sensorial.Services;

namespace Sensorial.Importer;

public readonly record struct ChaveOsm(string Tipo, long Id)
{
    public static ChaveOsm? Ler(string? texto)
    {
        var partes = texto?.Split('/');
        if (partes is not [("node" or "way" or "relation"), var id] ||
            !long.TryParse(id, NumberStyles.None, CultureInfo.InvariantCulture, out var numero) || numero <= 0)
            return null;
        return new ChaveOsm(partes[0], numero);
    }
}

public sealed record RegistroOsm(int Linha, ChaveOsm? Osm, string? Nome, decimal? Latitude, decimal? Longitude,
    Local? Local, string[] Motivos, string[] Avisos, string? TagOriginal);

public static class DadosOsm
{
    public static IReadOnlyList<RegistroOsm> Ler(Stream arquivo, GeografiaSalvador geografia)
    {
        using var json = JsonDocument.Parse(arquivo);
        var raiz = json.RootElement;
        if (Texto(raiz, "type") != "FeatureCollection" ||
            Propriedade(raiz, "features").ValueKind != JsonValueKind.Array)
            throw new InvalidDataException("Esperada uma FeatureCollection GeoJSON de estabelecimentos.");

        return raiz.GetProperty("features").EnumerateArray()
            .Select((elemento, i) => LerRegistro(elemento, i + 1, geografia)).ToArray();
    }

    private static RegistroOsm LerRegistro(JsonElement elemento, int linha, GeografiaSalvador geografia)
    {
        var tags = Propriedade(elemento, "properties");
        var id = Texto(elemento, "id");
        var idTag = Texto(tags, "@id");
        var chave = ChaveOsm.Ler(id ?? idTag);
        var nome = Texto(tags, "name")?.Trim();
        var geometria = Propriedade(elemento, "geometry");
        var coordenadas = Propriedade(geometria, "coordinates");
        decimal? lat = null;
        decimal? lng = null;
        if (Texto(geometria, "type") == "Point" && coordenadas.ValueKind == JsonValueKind.Array &&
            coordenadas.GetArrayLength() >= 2)
        {
            lng = Numero(coordenadas[0]);
            lat = Numero(coordenadas[1]);
        }

        var motivos = new List<string>();
        var avisos = new List<string>();
        if (chave is null || (id is not null && idTag is not null && ChaveOsm.Ler(idTag) != chave))
            motivos.Add("Identificador OSM ausente, inválido ou divergente.");
        if (nome is not { Length: > 0 and <= 150 } || nome.Any(char.IsControl) || DuplicidadeLocal.Normalizar(nome).Length == 0)
            motivos.Add("Nome ausente ou inválido (máximo de 150 caracteres).");
        if (lat is null || lng is null || !GeografiaSalvador.CoordenadasValidas(lat.Value, lng.Value))
            motivos.Add("Coordenadas ausentes ou fora do intervalo.");

        var (categoria, tag) = CategoriasOsm.Mapear(chaveTag => Texto(tags, chaveTag));
        if (motivos.Count > 0)
            return new(linha, chave, nome, lat, lng, null, [.. motivos], [], tag);

        var latitude = decimal.Round(lat!.Value, 6, MidpointRounding.AwayFromZero);
        var longitude = decimal.Round(lng!.Value, 6, MidpointRounding.AwayFromZero);
        var bairro = geografia.Identificar(latitude, longitude);
        var cepOriginal = Texto(tags, "addr:postcode");
        var cep = cepOriginal is null ? null : CepLocal.Normalizar(cepOriginal);
        if (cep is not null && (cep.Length != 8 || !cep.All(char.IsAsciiDigit)))
        {
            avisos.Add("CEP inválido. O campo foi mantido nulo.");
            cep = null;
        }

        var local = new Local
        {
            Nome = nome!,
            Tipo = TiposLocal.Estabelecimento,
            Origem = "OPENSTREETMAP",
            OsmTipo = chave!.Value.Tipo,
            OsmId = chave.Value.Id,
            Categoria = categoria,
            Endereco = Opcional(Texto(tags, "addr:street"), 250, "Logradouro", avisos),
            Numero = Opcional(Texto(tags, "addr:housenumber"), 20, "Número", avisos),
            Cep = cep,
            Latitude = latitude,
            Longitude = longitude,
            Bairro = bairro?.Nome,
            CodigoBairro = bairro?.Codigo
        };

        return new(linha, chave, nome, lat, lng, local, [], [.. avisos], tag);
    }

    private static string? Opcional(string? valor, int limite, string campo, List<string> avisos)
    {
        if (string.IsNullOrWhiteSpace(valor))
            return null;
        var texto = valor.Trim();
        if (texto.Length <= limite && !texto.Any(char.IsControl))
            return texto;
        avisos.Add($"{campo} inválido. O campo foi mantido nulo.");
        return null;
    }

    private static JsonElement Propriedade(JsonElement objeto, string campo) =>
        objeto.ValueKind == JsonValueKind.Object && objeto.TryGetProperty(campo, out var valor) ? valor : default;

    private static string? Texto(JsonElement objeto, string campo) =>
        Propriedade(objeto, campo) is { ValueKind: JsonValueKind.String } texto ? texto.GetString() : null;

    private static decimal? Numero(JsonElement valor) =>
        valor.ValueKind == JsonValueKind.Number && valor.TryGetDecimal(out var numero) ? numero : null;
}
