namespace Sensorial.Services;

internal static class DistanciaGeografica
{
    private const double RaioTerrestreMetros = 6_371_008.8;
    internal const double RadianosPorGrau = Math.PI / 180;

    internal static (decimal MinLat, decimal MaxLat, decimal MinLng, decimal MaxLng) Limites(decimal lat, decimal lng, double raioMetros)
    {
        var angulo = raioMetros / RaioTerrestreMetros;
        var deltaLat = (decimal)(angulo / RadianosPorGrau);
        var minLat = Math.Max(lat - deltaLat, -90);
        var maxLat = Math.Min(lat + deltaLat, 90);
        if (minLat == -90 || maxLat == 90)
            return (minLat, maxLat, -180, 180);

        var deltaLng = (decimal)(Math.Asin(Math.Sin(angulo) / Math.Cos((double)lat * RadianosPorGrau)) / RadianosPorGrau);
        var minLng = lng - deltaLng;
        var maxLng = lng + deltaLng;
        return (minLat, maxLat, minLng < -180 ? minLng + 360 : minLng, maxLng > 180 ? maxLng - 360 : maxLng);
    }

    internal static double FatorMaximo(double raioMetros)
    {
        var seno = Math.Sin(raioMetros / (2 * RaioTerrestreMetros));
        return seno * seno;
    }

    internal static double ParaMetros(double fator) =>
        2 * RaioTerrestreMetros * Math.Asin(Math.Sqrt(Math.Clamp(fator, 0, 1)));
}
