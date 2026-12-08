using NetTopologySuite.Features;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Prepared;
using NetTopologySuite.Index.Strtree;
using NetTopologySuite.IO;

namespace Sensorial.Services;

public record BairroIdentificado(string Codigo, string Nome);

public sealed class GeografiaSalvador
{
    private readonly STRtree<PoligonoBairro> indice = new();

    private GeografiaSalvador(FeatureCollection elementos)
    {
        foreach (var elemento in elementos)
        {
            if (elemento.Geometry is not (Polygon or MultiPolygon) || elemento.Geometry.IsEmpty || !elemento.Geometry.IsValid)
                throw new InvalidDataException("O GeoJSON de bairros contém uma geometria inválida ou incompatível.");

            var codigo = elemento.Attributes.Exists("CD_BAIRRO") ? elemento.Attributes["CD_BAIRRO"]?.ToString() : null;
            var nome = elemento.Attributes.Exists("NM_BAIRRO") ? elemento.Attributes["NM_BAIRRO"]?.ToString() : null;
            if (string.IsNullOrWhiteSpace(codigo) || codigo.Length > 20 || string.IsNullOrWhiteSpace(nome) || nome.Length > 150)
                throw new InvalidDataException("O GeoJSON de bairros contém um código ou nome inválido.");

            indice.Insert(elemento.Geometry.EnvelopeInternal,
                new PoligonoBairro(new BairroIdentificado(codigo, nome), PreparedGeometryFactory.Prepare(elemento.Geometry)));
        }
        indice.Build();
        QuantidadeBairros = elementos.Count;
    }

    public int QuantidadeBairros { get; }

    public static GeografiaSalvador Carregar(TextReader fonte) =>
        new(new GeoJsonReader().Read<FeatureCollection>(fonte.ReadToEnd())
            ?? throw new InvalidDataException("Coleção de bairros ausente."));

    public static GeografiaSalvador CarregarPadrao()
    {
        using var dados = typeof(GeografiaSalvador).Assembly.GetManifestResourceStream("Sensorial.Bairros.geojson")
            ?? throw new InvalidDataException("Base de bairros de Salvador não encontrada.");
        using var leitor = new StreamReader(dados);
        return Carregar(leitor);
    }

    public static bool CoordenadasValidas(decimal latitude, decimal longitude) =>
        latitude is >= -90 and <= 90 && longitude is >= -180 and <= 180;

    public BairroIdentificado? Identificar(decimal latitude, decimal longitude)
    {
        if (!CoordenadasValidas(latitude, longitude))
            throw new ArgumentOutOfRangeException(nameof(latitude), "Latitude ou longitude fora do intervalo.");

        var ponto = new Point((double)longitude, (double)latitude);
        return indice.Query(ponto.EnvelopeInternal)
            .Where(item => item.Geometria.Covers(ponto))
            .OrderByDescending(item => item.Geometria.Contains(ponto))
            .ThenBy(item => item.Bairro.Codigo, StringComparer.Ordinal)
            .ThenBy(item => item.Bairro.Nome, StringComparer.Ordinal)
            .FirstOrDefault()?.Bairro;
    }

    private record PoligonoBairro(BairroIdentificado Bairro, IPreparedGeometry Geometria);
}
