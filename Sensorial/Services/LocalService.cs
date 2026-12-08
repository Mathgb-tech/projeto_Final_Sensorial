using Sensorial.DTOs;
using Sensorial.Models;
using Sensorial.Repositories;

namespace Sensorial.Services;

public class LocalService(LocalRepository locais, TimeProvider relogio, GeografiaSalvador geografia)
{
    public Task<LocalResposta?> BuscarAsync(int id, CancellationToken ct) => locais.BuscarAsync(id, ct);

    public async Task<IReadOnlyList<LocalResposta>> ListarAsync(FiltroLocais filtro, CancellationToken ct) =>
        await locais.ListarAsync(filtro, ct);

    public Task<IReadOnlyList<PossivelDuplicado>> ConsultarDuplicadosAsync(ConsultaDuplicidade entrada, CancellationToken ct)
    {
        var latitude = entrada.Latitude!.Value;
        var longitude = entrada.Longitude!.Value;
        IdentificarBairroObrigatorio(latitude, longitude);
        return VerificarAsync(entrada.Nome, entrada.Categoria, Arredondar(latitude), Arredondar(longitude), ct);
    }

    public async Task<(LocalResposta? Local, IReadOnlyList<PossivelDuplicado> Candidatos)> CadastrarAsync(
        CadastroLocal entrada, int usuarioId, CancellationToken ct)
    {
        var latitude = entrada.Latitude!.Value;
        var longitude = entrada.Longitude!.Value;
        var bairro = IdentificarBairroObrigatorio(latitude, longitude);
        var agora = relogio.GetUtcNow().UtcDateTime;
        var local = new Local
        {
            Nome = entrada.Nome.Trim(),
            Tipo = entrada.Tipo,
            Categoria = entrada.Categoria.Trim(),
            Endereco = TextoOpcional(entrada.Endereco),
            Latitude = Arredondar(latitude),
            Longitude = Arredondar(longitude),
            CodigoBairro = bairro.Codigo,
            Bairro = bairro.Nome,
            Origem = "COMUNIDADE",
            UsuarioId = usuarioId,
            Cep = entrada.Cep is null ? null : CepLocal.Normalizar(entrada.Cep),
            Numero = TextoOpcional(entrada.Numero),
            Descricao = TextoOpcional(entrada.Descricao),
            DataCadastro = agora,
            DataAtualizacao = agora
        };

        var candidatos = await locais.CadastrarAsync(local,
            token => VerificarAsync(local.Nome, local.Categoria, local.Latitude, local.Longitude, token),
            entrada.ConfirmarLocalDistinto, ct);
        return (candidatos.Count == 0 ? LocalRepository.Mapear(local) : null, candidatos);
    }

    private async Task<IReadOnlyList<PossivelDuplicado>> VerificarAsync(
        string nome, string categoria, decimal latitude, decimal longitude, CancellationToken ct)
    {
        var (minLat, maxLat, minLng, maxLng) = DuplicidadeLocal.Limites(latitude, longitude);
        var vizinhos = await locais.BuscarProximosAsync(minLat, maxLat, minLng, maxLng, ct);
        var nomeNormalizado = DuplicidadeLocal.Normalizar(nome);
        var categoriaNormalizada = DuplicidadeLocal.Normalizar(categoria);
        return vizinhos.Select(l => (Local: l, Distancia: DuplicidadeLocal.Distancia(latitude, longitude, l.Latitude, l.Longitude)))
            .Where(item => item.Distancia <= DuplicidadeLocal.RaioMetros &&
                DuplicidadeLocal.NomesSemelhantes(nomeNormalizado, DuplicidadeLocal.Normalizar(item.Local.Nome)))
            .OrderBy(item => item.Distancia)
            .ThenByDescending(item => DuplicidadeLocal.Normalizar(item.Local.Categoria) == categoriaNormalizada)
            .ThenBy(item => item.Local.Id)
            .Select(item => new PossivelDuplicado(item.Local.Id, item.Local.Nome, item.Local.Categoria,
                item.Local.Endereco, item.Local.Bairro, Math.Round(item.Distancia, 2)))
            .ToArray();
    }

    private BairroIdentificado IdentificarBairroObrigatorio(decimal latitude, decimal longitude) =>
        geografia.Identificar(latitude, longitude) ?? throw new LocalForaAreaException();

    private static decimal Arredondar(decimal valor) => decimal.Round(valor, 6, MidpointRounding.AwayFromZero);
    private static string? TextoOpcional(string? texto) => string.IsNullOrWhiteSpace(texto) ? null : texto.Trim();
}

public sealed class LocalForaAreaException : Exception;
