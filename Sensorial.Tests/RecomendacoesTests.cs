using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Models;
using Sensorial.Services;
using Xunit;

namespace Sensorial.Tests;

public class RecomendacoesTests
{
    internal const string Url = "/api/locais/recomendacoes";

    [Theory]
    [InlineData(1, 80)]
    [InlineData(2, 60)]
    [InlineData(3, 40)]
    [InlineData(4, 20)]
    [InlineData(5, 0)]
    public void ExtremosEMediasUsamPesoDaSensibilidade(int sensibilidade, int esperado)
    {
        var perfil = new Sensibilidades((short)sensibilidade, null, null, null, null);
        Assert.Equal(esperado, Calcular(perfil, 5).Indice);
        Assert.Equal(100, Calcular(perfil, 1).Indice);
        Assert.Equal((100m + esperado) / 2, Calcular(perfil, 3).Indice);
        Assert.Equal(1, Calcular(perfil, 2.75m).Comparaveis);
    }

    [Fact]
    public void UsaMediasDecimaisEFrequenciasSemArredondarOuPreencherLacunas()
    {
        var perfil = new Sensibilidades(5, null, null, null, 5);
        Assert.Equal(78.125m, Calcular(perfil, 2.75m, 0, 2).Indice);
        Assert.Equal(28.125m, Calcular(perfil, 2.75m, 2, 2).Indice);
        Assert.Equal(53.125m, Calcular(perfil, 2.75m, 1, 2).Indice);
        var incompleto = Calcular(perfil, 2.75m);
        Assert.Null(incompleto.Indice);
        Assert.Equal(1, incompleto.Comparaveis);
        Assert.Equal(0, Calcular(perfil, null).Comparaveis);
        Assert.Null(Calcular(new Sensibilidades(null, null, null, null, null), 1).Indice);
    }

    [Fact]
    public void CombinaAsCincoCaracteristicasComSeusPropriosPesos()
    {
        var perfil = new Sensibilidades(1, 2, 3, 4, 5);
        var dados = new DadosSensoriaisLocal
        {
            Local = NovoLocal("Teste"), MediaRuido = 1, QuantidadeRuido = 1,
            MediaIluminacao = 2, QuantidadeIluminacao = 2, MediaAglomeracao = 3, QuantidadeAglomeracao = 3,
            MediaOdores = 4, QuantidadeOdores = 4, LuzesSim = 1, QuantidadeLuzes = 2
        };
        var resultado = CompatibilidadeSensorial.Ordenar(new[] { dados }.AsQueryable(), perfil).Single();
        Assert.Equal(5, resultado.Comparaveis);
        Assert.Equal(70m, resultado.Indice);
    }

    [Fact]
    public void DesempataPorIndiceSemArredondarEMenorContagemComparavel()
    {
        var perfil = new Sensibilidades(5, 5, null, null, null);
        DadosSensoriaisLocal Amostra(int id, string nome, decimal media, int contagemRuido, int contagemIluminacao)
        {
            var local = NovoLocal(nome);
            local.Id = id;
            return new DadosSensoriaisLocal
            {
                Local = local, MediaRuido = media, QuantidadeRuido = contagemRuido,
                MediaIluminacao = 2, QuantidadeIluminacao = contagemIluminacao
            };
        }

        var dados = new[]
        {
            Amostra(5, "A", 2.0002m, 50, 50), Amostra(4, "A", 2.0001m, 100, 1),
            Amostra(3, "Z", 2.0001m, 2, 5), Amostra(2, "A", 2.0001m, 5, 2),
            Amostra(1, "A", 2.0001m, 2, 2)
        };
        var resultados = CompatibilidadeSensorial.Ordenar(dados.AsQueryable(), perfil).ToArray();
        Assert.All(resultados, item => Assert.Equal(75m, Math.Round(item.Indice!.Value, 2)));
        Assert.Equal(new[] { 1, 2, 3, 4, 5 }, resultados.Select(item => item.Dados.Local.Id));
    }

    [Fact]
    public async Task RespostasPrivadasDependemDoUsuarioEConsentimentoAtual()
    {
        using var app = new ApiDeTeste();
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var semConsentimento = AvaliacoesTests.NovoUsuario("Sem consentimento");
        var semSensibilidade = UsuarioComPerfil("Sem sensibilidades");
        var ruido = UsuarioComPerfil("Pessoa A", ruido: 5);
        var luzes = UsuarioComPerfil("Pessoa B", luzes: 5);
        var local = NovoLocal("Local de teste");
        db.AddRange(semConsentimento, semSensibilidade, ruido, luzes, local);
        await db.SaveChangesAsync();
        db.Avaliacoes.Add(NovaAvaliacao(local, ruido, ruido: 5, luzes: false));
        await db.SaveChangesAsync();

        using var anonimo = AvaliacoesTests.CriarCliente(app);
        using var primeira = AvaliacoesTests.CriarCliente(app, ruido.Id);
        using var segunda = AvaliacoesTests.CriarCliente(app, luzes.Id);
        using var naoAutorizou = AvaliacoesTests.CriarCliente(app, semConsentimento.Id);
        using var vazio = AvaliacoesTests.CriarCliente(app, semSensibilidade.Id);
        using var excluido = AvaliacoesTests.CriarCliente(app, int.MaxValue);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonimo.GetAsync(Url)).StatusCode);
        await AssertProblema(excluido, HttpStatusCode.Unauthorized, "usuario_indisponivel");
        await AssertProblema(naoAutorizou, HttpStatusCode.Forbidden, "consentimento_necessario");
        await AssertProblema(vazio, HttpStatusCode.BadRequest, "sensibilidades_necessarias");

        using var resposta = await primeira.GetAsync(Url + $"?usuarioId={luzes.Id}&ruido=1&tipoPerfil=Autista");
        resposta.EnsureSuccessStatusCode();
        Assert.True(resposta.Headers.CacheControl!.NoStore);
        var json = (await resposta.Content.ReadFromJsonAsync<JsonElement>())[0];
        Assert.Equal(new[] { "caracteristicasComparaveis", "caracteristicasNecessarias", "caracteristicasSemDados", "cobertura",
            "compatibilidade", "estado", "local", "respostasPorCaracteristica" },
            json.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));
        Assert.Equal(0m, json.GetProperty("compatibilidade").GetDecimal());
        Assert.False(json.GetProperty("local").TryGetProperty("usuarioId", out _));
        Assert.Equal(new[] { "ruido" }, json.GetProperty("respostasPorCaracteristica").EnumerateObject().Select(p => p.Name));
        Assert.Equal(100m, Assert.Single(await Consultar(segunda)).Compatibilidade);

        var atualizar = await primeira.PutAsJsonAsync("/api/usuarios/me/sensibilidades", new { ruido = 1 });
        Assert.Equal(HttpStatusCode.OK, atualizar.StatusCode);
        Assert.Equal(80m, Assert.Single(await Consultar(primeira)).Compatibilidade);
        var retirar = await primeira.PutAsJsonAsync("/api/usuarios/me/consentimento", new { consentimento = false });
        Assert.Equal(HttpStatusCode.OK, retirar.StatusCode);
        await AssertProblema(primeira, HttpStatusCode.Forbidden, "consentimento_necessario");
        Assert.Equal(100m, Assert.Single(await Consultar(segunda)).Compatibilidade);
        Assert.Single((await anonimo.GetFromJsonAsync<LocalResposta[]>("/api/locais?nome=teste"))!);
        Assert.Equal(local.Id, (await anonimo.GetFromJsonAsync<LocalResposta>($"/api/locais/{local.Id}"))!.Id);
    }

    [Fact]
    public async Task AvaliacoesCriadasEditadasEExcluidasAlteramPontuacaoECobertura()
    {
        using var app = new ApiDeTeste();
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var pessoa = UsuarioComPerfil("Pessoa fictícia", ruido: 5, luzes: 5);
        var autora = AvaliacoesTests.NovoUsuario("Autora de avaliação parcial");
        var local = NovoLocal("Mercado fictício");
        db.AddRange(pessoa, autora, local);
        await db.SaveChangesAsync();

        using var cliente = AvaliacoesTests.CriarCliente(app, pessoa.Id);
        var semAvaliacoes = Assert.Single(await Consultar(cliente));
        Assert.Equal("DadosInsuficientes", semAvaliacoes.Estado);
        Assert.Null(semAvaliacoes.Compatibilidade);
        Assert.Equal(0m, semAvaliacoes.Cobertura);
        Assert.Equal(new[] { "ruido", "luzesPiscantes" }, semAvaliacoes.CaracteristicasSemDados);

        using var parcial = AvaliacoesTests.CriarCliente(app, autora.Id);
        var urlAvaliacao = AvaliacoesTests.Url(local.Id);
        var dataVisita = AvaliacoesTests.Visita;
        Assert.Equal(HttpStatusCode.Created, (await parcial.PostAsJsonAsync(urlAvaliacao, new { nivelRuido = 2, dataVisita })).StatusCode);
        var semLuzes = Assert.Single(await Consultar(cliente));
        Assert.Null(semLuzes.Compatibilidade);
        Assert.Equal(50m, semLuzes.Cobertura);
        Assert.Equal(1, semLuzes.CaracteristicasComparaveis);
        Assert.Equal(new[] { "luzesPiscantes" }, semLuzes.CaracteristicasSemDados);

        Assert.Equal(HttpStatusCode.Created, (await cliente.PostAsJsonAsync(urlAvaliacao,
            new { nivelRuido = 3, luzesPiscantes = false, dataVisita })).StatusCode);
        var compativel = Assert.Single(await Consultar(cliente));
        Assert.Equal("CompatibilidadeCalculada", compativel.Estado);
        Assert.Equal(81.25m, compativel.Compatibilidade);
        Assert.Equal(2, compativel.Local.TotalAvaliacoes);
        Assert.Equal(2, compativel.RespostasPorCaracteristica["ruido"]);
        Assert.Equal(1, compativel.RespostasPorCaracteristica["luzesPiscantes"]);
        Assert.Empty(compativel.CaracteristicasSemDados);

        Assert.Equal(HttpStatusCode.OK, (await cliente.PutAsJsonAsync(urlAvaliacao + "/minha",
            new { nivelRuido = 3, luzesPiscantes = true, dataVisita })).StatusCode);
        Assert.Equal(31.25m, Assert.Single(await Consultar(cliente)).Compatibilidade);
        Assert.Equal(HttpStatusCode.NoContent, (await cliente.DeleteAsync(urlAvaliacao + "/minha")).StatusCode);
        Assert.Null(Assert.Single(await Consultar(cliente)).Compatibilidade);
    }

    private static LocalClassificado Calcular(Sensibilidades perfil, decimal? ruido, int sim = 0, int quantidade = 0) =>
        CompatibilidadeSensorial.Ordenar(new[] { new DadosSensoriaisLocal
        {
            Local = NovoLocal("Teste"), MediaRuido = ruido, QuantidadeRuido = ruido.HasValue ? 1 : 0,
            LuzesSim = sim, QuantidadeLuzes = quantidade
        }}.AsQueryable(), perfil).Single();

    private static async Task AssertProblema(HttpClient cliente, HttpStatusCode status, string codigo)
    {
        using var resposta = await cliente.GetAsync(Url);
        Assert.Equal(status, resposta.StatusCode);
        Assert.True(resposta.Headers.CacheControl!.NoStore);
        Assert.Equal(codigo, (await resposta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("codigo").GetString());
    }

    internal static async Task<LocalRecomendado[]> Consultar(HttpClient cliente, string filtro = "") =>
        (await cliente.GetFromJsonAsync<LocalRecomendado[]>(Url + filtro))!;

    internal static Usuario UsuarioComPerfil(string nome, short? ruido = null, short? luzes = null)
    {
        var pessoa = AvaliacoesTests.NovoUsuario(nome);
        pessoa.ConsentimentoPerfilEm = AvaliacoesTests.VisitaUtc;
        pessoa.SensibilidadeRuido = ruido;
        pessoa.SensibilidadeLuzesPiscantes = luzes;
        return pessoa;
    }

    internal static Local NovoLocal(string nome, string categoria = "Cultura") => new()
    {
        Nome = nome, Categoria = categoria, Tipo = "Estabelecimento", Latitude = -13, Longitude = -38,
        Bairro = "Bairro fictício", Cep = "40000000", Endereco = "Rua Fictícia"
    };

    internal static Avaliacao NovaAvaliacao(Local local, Usuario pessoa, short? ruido = null, bool? luzes = null) =>
        new() { LocalId = local.Id, UsuarioId = pessoa.Id, NivelRuido = ruido, LuzesPiscantes = luzes,
            DataVisita = AvaliacoesTests.VisitaUtc, DataRegistro = AvaliacoesTests.VisitaUtc };
}
