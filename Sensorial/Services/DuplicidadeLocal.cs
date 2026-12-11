using System.Globalization;
using System.Text;

namespace Sensorial.Services;

public static class DuplicidadeLocal
{
    public const double RaioMetros = 50;
    public const string BloqueioCadastroSql = "SELECT pg_advisory_xact_lock(197001, 1)";
    private const double RaioTerrestreMetros = 6_371_008.8;
    private const double RadianosPorGrau = Math.PI / 180;
    private const int ComprimentoMinimoNomeParcial = 5;

    public static (decimal MinLat, decimal MaxLat, decimal MinLng, decimal MaxLng) Limites(decimal lat, decimal lng)
    {
        var angulo = RaioMetros / RaioTerrestreMetros;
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

    public static double Distancia(decimal lat1, decimal lng1, decimal lat2, decimal lng2)
    {
        var deltaLat = (double)(lat2 - lat1) * RadianosPorGrau;
        var deltaLng = (double)(lng2 - lng1) * RadianosPorGrau;
        var a = Math.Pow(Math.Sin(deltaLat / 2), 2) +
            Math.Cos((double)lat1 * RadianosPorGrau) * Math.Cos((double)lat2 * RadianosPorGrau) *
            Math.Pow(Math.Sin(deltaLng / 2), 2);
        return 2 * RaioTerrestreMetros * Math.Asin(Math.Sqrt(Math.Clamp(a, 0, 1)));
    }

    public static string Normalizar(string nome)
    {
        var texto = new StringBuilder();
        var separador = false;
        foreach (var caractere in nome.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(caractere) == UnicodeCategory.NonSpacingMark)
                continue;
            if (!char.IsLetterOrDigit(caractere))
            {
                separador = texto.Length > 0;
                continue;
            }

            if (separador)
                texto.Append(' ');
            texto.Append(char.ToLowerInvariant(caractere));
            separador = false;
        }
        return texto.ToString();
    }

    public static bool NomesSemelhantes(string primeiro, string segundo)
    {
        if (primeiro.Length == 0 || segundo.Length == 0)
            return false;
        if (primeiro == segundo)
            return true;

        var (curto, longo) = primeiro.Length <= segundo.Length ? (primeiro, segundo) : (segundo, primeiro);
        if (curto.Length < ComprimentoMinimoNomeParcial)
            return false;

        if (curto.Length < longo.Length && longo[curto.Length] == ' ' &&
            longo.StartsWith(curto, StringComparison.Ordinal))
            return true;

        var maxEdicoes = longo.Length * 15 / 100;
        if (longo.Length - curto.Length > maxEdicoes)
            return false;

        // Distância de Levenshtein com duas linhas da matriz.
        var anterior = Enumerable.Range(0, segundo.Length + 1).ToArray();
        var atual = new int[anterior.Length];
        for (var i = 1; i <= primeiro.Length; i++)
        {
            atual[0] = i;
            for (var j = 1; j <= segundo.Length; j++)
            {
                var substituicao = primeiro[i - 1] == segundo[j - 1] ? 0 : 1;
                atual[j] = Math.Min(Math.Min(anterior[j] + 1, atual[j - 1] + 1), anterior[j - 1] + substituicao);
            }
            (anterior, atual) = (atual, anterior);
        }
        return anterior[^1] <= maxEdicoes;
    }
}
