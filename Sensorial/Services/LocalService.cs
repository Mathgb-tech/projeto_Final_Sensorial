using Sensorial.DTOs;
using Sensorial.Models;
using Sensorial.Repositories;

namespace Sensorial.Services;

public class LocalService(LocalRepository locais, TimeProvider relogio)
{
    private const double ToleranciaMetros = 10;
    private const double RaioTerrestreMetros = 6_371_008.8;
    private const double RadianosPorGrau = Math.PI / 180;
    private const decimal MargemLatitude = (decimal)(ToleranciaMetros / RaioTerrestreMetros / RadianosPorGrau);

    public async Task<LocalResposta?> BuscarAsync(int id, CancellationToken ct)
    {
        var local = await locais.BuscarAsync(id, ct);
        return local is null ? null : Mapear(local);
    }

    public async Task<IReadOnlyList<LocalResposta>> ListarAsync(FiltroLocais filtro, CancellationToken ct) =>
        (await locais.ListarAsync(filtro, ct)).Select(Mapear).ToArray();

    public async Task<LocalResposta?> CadastrarAsync(CadastroLocal entrada, CancellationToken ct)
    {
        var local = new Local
        {
            Nome = entrada.Nome.Trim(),
            Tipo = entrada.Tipo,
            Categoria = entrada.Categoria.Trim(),
            Endereco = string.IsNullOrWhiteSpace(entrada.Endereco) ? null : entrada.Endereco.Trim(),
            Latitude = decimal.Round(entrada.Latitude!.Value, 6, MidpointRounding.AwayFromZero),
            Longitude = decimal.Round(entrada.Longitude!.Value, 6, MidpointRounding.AwayFromZero),
            DataCadastro = relogio.GetUtcNow().UtcDateTime
        };

        var cadastrado = await locais.CadastrarSeUnicoAsync(local, MargemLatitude,
            (latitude, longitude) => DistanciaEmMetros(local, latitude, longitude) <= ToleranciaMetros, ct);
        return cadastrado ? Mapear(local) : null;
    }

    private static LocalResposta Mapear(Local local) =>
        new(local.Id, local.Nome, local.Tipo, local.Categoria, local.Endereco,
            local.Latitude, local.Longitude, local.DataCadastro);

    private static double DistanciaEmMetros(Local local, decimal latitude, decimal longitude)
    {
        var lat1 = (double)local.Latitude * RadianosPorGrau;
        var lat2 = (double)latitude * RadianosPorGrau;
        var deltaLongitude = (double)(longitude - local.Longitude) * RadianosPorGrau;

        // Haversine usa a menor distância sobre a esfera, inclusive perto do antimeridiano.
        var a = Math.Pow(Math.Sin((lat2 - lat1) / 2), 2) +
            Math.Cos(lat1) * Math.Cos(lat2) * Math.Pow(Math.Sin(deltaLongitude / 2), 2);
        return 2 * RaioTerrestreMetros * Math.Asin(Math.Sqrt(Math.Clamp(a, 0, 1)));
    }
}
