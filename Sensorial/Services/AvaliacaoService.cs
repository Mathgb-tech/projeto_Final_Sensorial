using Sensorial.DTOs;
using Sensorial.Models;
using Sensorial.Repositories;

namespace Sensorial.Services;

public class AvaliacaoService(AvaliacaoRepository avaliacoes, TimeProvider relogio)
{
    public async Task<AvaliacaoPropria> CadastrarAsync(int localId, int autorId, DadosAvaliacao dados, CancellationToken ct)
    {
        await GarantirAutorAsync(autorId, ct);
        await GarantirLocalAsync(localId, ct);
        var agora = relogio.GetUtcNow();
        var visita = ValidarVisita(dados, agora);
        if (await avaliacoes.ExisteAsync(localId, autorId, ct))
            throw Duplicada();

        var avaliacao = new Avaliacao
        {
            LocalId = localId, UsuarioId = autorId, DataRegistro = TimestampUtc(agora)
        };
        Aplicar(avaliacao, dados, visita);
        if (!await avaliacoes.InserirAsync(avaliacao, ct))
            throw Duplicada();
        return Mapear(avaliacao);
    }

    public async Task<AvaliacaoPropria> MinhaAsync(int localId, int autorId, CancellationToken ct) =>
        Mapear(await BuscarPropriaAsync(localId, autorId, ct));

    public async Task<AvaliacaoPropria> AtualizarAsync(int localId, int autorId, DadosAvaliacao dados, CancellationToken ct)
    {
        var avaliacao = await BuscarPropriaAsync(localId, autorId, ct);
        var visita = ValidarVisita(dados, relogio.GetUtcNow());
        Aplicar(avaliacao, dados, visita);
        if (!await avaliacoes.SalvarAlteracaoAsync(ct))
            throw NaoEncontrada();
        return Mapear(avaliacao);
    }

    public async Task ExcluirAsync(int localId, int autorId, CancellationToken ct)
    {
        var avaliacao = await BuscarPropriaAsync(localId, autorId, ct);
        avaliacoes.Remover(avaliacao);
        if (!await avaliacoes.SalvarAlteracaoAsync(ct))
            throw NaoEncontrada();
    }

    public async Task<IReadOnlyList<AvaliacaoPublica>> ListarAsync(int localId, FiltroAvaliacoes filtro, CancellationToken ct)
    {
        await GarantirLocalAsync(localId, ct);
        return await avaliacoes.ListarAsync(localId, filtro, ct);
    }

    public async Task<PerfilSensorial> PerfilAsync(int localId, CancellationToken ct)
    {
        await GarantirLocalAsync(localId, ct);
        var dados = await avaliacoes.AgregarAsync(localId, ct);
        return new PerfilSensorial(localId, dados?.Total ?? 0,
            Intensidade(dados?.MediaRuido, dados?.QuantidadeRuido ?? 0),
            Intensidade(dados?.MediaIluminacao, dados?.QuantidadeIluminacao ?? 0),
            Intensidade(dados?.MediaAglomeracao, dados?.QuantidadeAglomeracao ?? 0),
            Intensidade(dados?.MediaOdores, dados?.QuantidadeOdores ?? 0),
            Frequencia(dados?.LuzesSim ?? 0, dados?.LuzesNao ?? 0),
            Frequencia(dados?.TranquiloSim ?? 0, dados?.TranquiloNao ?? 0));
    }

    private async Task<Avaliacao> BuscarPropriaAsync(int localId, int autorId, CancellationToken ct)
    {
        await GarantirAutorAsync(autorId, ct);
        await GarantirLocalAsync(localId, ct);
        return await avaliacoes.BuscarPropriaAsync(localId, autorId, ct) ?? throw NaoEncontrada();
    }

    private async Task GarantirLocalAsync(int localId, CancellationToken ct)
    {
        if (!await avaliacoes.LocalAtivoAsync(localId, ct))
            throw new AvaliacaoException(FalhaAvaliacao.NaoEncontrada, "Local não encontrado ou indisponível.");
    }

    private async Task GarantirAutorAsync(int autorId, CancellationToken ct)
    {
        if (!await avaliacoes.AutorExisteAsync(autorId, ct))
            throw new AvaliacaoException(FalhaAvaliacao.AutorInexistente, "O usuário autenticado não está disponível.");
    }

    private static DateTime ValidarVisita(DadosAvaliacao dados, DateTimeOffset agora)
    {
        if (dados.DataVisita is not { } visita || visita > agora)
            throw new AvaliacaoException(FalhaAvaliacao.Invalida, "Informe uma data de visita que não esteja no futuro.");
        return TimestampUtc(visita);
    }

    private static DateTime TimestampUtc(DateTimeOffset instante)
    {
        // PostgreSQL armazena timestamps com precisão de microssegundos.
        var utc = instante.UtcDateTime;
        return utc.AddTicks(-(utc.Ticks % 10));
    }

    private static void Aplicar(Avaliacao avaliacao, DadosAvaliacao dados, DateTime visita)
    {
        avaliacao.NivelRuido = dados.NivelRuido;
        avaliacao.NivelIluminacao = dados.NivelIluminacao;
        avaliacao.NivelAglomeracao = dados.NivelAglomeracao;
        avaliacao.NivelOdores = dados.NivelOdores;
        avaliacao.LuzesPiscantes = dados.LuzesPiscantes;
        avaliacao.EspacoTranquilo = dados.EspacoTranquilo;
        avaliacao.Comentario = string.IsNullOrWhiteSpace(dados.Comentario) ? null : dados.Comentario.Trim();
        avaliacao.DataVisita = visita;
    }

    private static AvaliacaoPropria Mapear(Avaliacao avaliacao) =>
        new(avaliacao.Id, avaliacao.LocalId, avaliacao.NivelRuido, avaliacao.NivelIluminacao,
            avaliacao.NivelAglomeracao, avaliacao.NivelOdores, avaliacao.LuzesPiscantes,
            avaliacao.EspacoTranquilo, avaliacao.Comentario, avaliacao.DataVisita, avaliacao.DataRegistro);

    private static IntensidadeSensorial Intensidade(decimal? media, int quantidade) =>
        new(media is { } valor ? Math.Round(valor, 2, MidpointRounding.AwayFromZero) : null, quantidade);

    private static FrequenciaSensorial Frequencia(int sim, int nao)
    {
        var quantidade = sim + nao;
        return new(sim, nao, quantidade, quantidade == 0 ? null
            : Math.Round(100m * sim / quantidade, 2, MidpointRounding.AwayFromZero));
    }

    private static AvaliacaoException Duplicada() => new(FalhaAvaliacao.Duplicada,
        "Você já tem uma avaliação para este local. Use a atualização da própria avaliação.");

    private static AvaliacaoException NaoEncontrada() => new(FalhaAvaliacao.NaoEncontrada, "Avaliação não encontrada.");
}

public enum FalhaAvaliacao { Invalida, AutorInexistente, NaoEncontrada, Duplicada }

public sealed class AvaliacaoException(FalhaAvaliacao falha, string mensagem) : Exception(mensagem)
{
    public FalhaAvaliacao Falha { get; } = falha;
}
