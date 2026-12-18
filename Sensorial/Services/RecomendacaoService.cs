using Sensorial.DTOs;
using Sensorial.Repositories;

namespace Sensorial.Services;

public class RecomendacaoService(LocalRepository locais, IUsuarioRepository usuarios)
{
    public async Task<IReadOnlyList<LocalRecomendado>> ListarAsync(int usuarioId, FiltroLocais filtro, CancellationToken ct)
    {
        var perfil = await usuarios.BuscarPerfilParaRecomendacaoAsync(usuarioId, ct);
        if (perfil is null)
            throw new RecomendacaoException("usuario_indisponivel", "O usuário autenticado não está disponível.");
        if (perfil.ConsentimentoEm is null)
            throw new RecomendacaoException("consentimento_necessario", "Autorize o uso das sensibilidades no seu perfil para receber recomendações.");

        var sensibilidades = perfil.Sensibilidades;
        var necessarias = CompatibilidadeSensorial.QuantidadeNecessaria(sensibilidades);
        if (necessarias == 0)
            throw new RecomendacaoException("sensibilidades_necessarias", "Informe pelo menos uma sensibilidade no seu perfil.");

        var classificados = await locais.ClassificarAsync(filtro, sensibilidades, ct);
        return classificados.Select(item => Mapear(item, sensibilidades, necessarias)).ToArray();
    }

    private static LocalRecomendado Mapear(LocalClassificado item, Sensibilidades sensibilidades, int necessarias)
    {
        var dados = item.Dados;
        var respostas = new Dictionary<string, int>();
        if (sensibilidades.Ruido.HasValue) respostas["ruido"] = dados.QuantidadeRuido;
        if (sensibilidades.Iluminacao.HasValue) respostas["iluminacao"] = dados.QuantidadeIluminacao;
        if (sensibilidades.Aglomeracao.HasValue) respostas["aglomeracao"] = dados.QuantidadeAglomeracao;
        if (sensibilidades.Odores.HasValue) respostas["odores"] = dados.QuantidadeOdores;
        if (sensibilidades.LuzesPiscantes.HasValue) respostas["luzesPiscantes"] = dados.QuantidadeLuzes;

        return new LocalRecomendado(
            LocalRepository.Mapear(dados.Local) with
            {
                TotalAvaliacoes = dados.Total,
                DistanciaMetros = dados.FatorHaversine is double fator ? DistanciaGeografica.ParaMetros(fator) : null
            },
            item.Indice is decimal indice ? Arredondar(indice) : null,
            item.Indice.HasValue ? "CompatibilidadeCalculada" : "DadosInsuficientes",
            necessarias, item.Comparaveis, Arredondar(100m * item.Comparaveis / necessarias),
            respostas.Where(par => par.Value == 0).Select(par => par.Key).ToArray(), respostas);
    }

    private static decimal Arredondar(decimal valor) => Math.Round(valor, 2, MidpointRounding.AwayFromZero);
}

public sealed class RecomendacaoException(string codigo, string mensagem) : Exception(mensagem)
{
    public string Codigo { get; } = codigo;
}
