using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Sensorial.DTOs;
using Sensorial.Services;
using Xunit;

namespace Sensorial.Tests;

public class LocaisTests
{
    private const string Url = "/api/locais";
    private const string Estabelecimento = TiposLocal.Estabelecimento;
    private const string Ponto = TiposLocal.PontoSensorial;

    [Fact]
    public async Task CadastroExigeJwtEConsultaPorIdEhPublica()
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        var entrada = new CadastroLocal("Biblioteca", Estabelecimento, "Cultura", null, 0, 0);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync(Url, entrada)).StatusCode);

        var cadastrado = await Cadastrar(CriarAutenticado(app, client), entrada);
        Assert.Null(cadastrado.Endereco);
        Assert.Equal(0m, cadastrado.Latitude);
        client.DefaultRequestHeaders.Authorization = null;

        var detalhe = await client.GetFromJsonAsync<LocalResposta>($"{Url}/{cadastrado.Id}");
        Assert.Equal(cadastrado, detalhe);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"{Url}/{int.MaxValue}")).StatusCode);
    }

    [Theory]
    [InlineData("nome", " ")]
    [InlineData("tipo", "Praça")]
    [InlineData("tipo", null)]
    [InlineData("categoria", null)]
    [InlineData("latitude", null)]
    [InlineData("longitude", null)]
    [InlineData("latitude", 91)]
    [InlineData("latitude", -91)]
    [InlineData("longitude", 181)]
    [InlineData("longitude", -181)]
    public async Task CadastroRejeitaCamposInvalidos(string campo, object? valor)
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        var entrada = new Dictionary<string, object?>
        {
            ["nome"] = "Biblioteca", ["tipo"] = Estabelecimento, ["categoria"] = "Cultura",
            ["latitude"] = 0, ["longitude"] = 0
        };
        entrada[campo] = valor;
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Url, entrada)).StatusCode);
    }

    [Theory]
    [InlineData("nome", 151)]
    [InlineData("categoria", 101)]
    [InlineData("endereco", 251)]
    public async Task CadastroRespeitaLimitesDoBanco(string campo, int tamanho)
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        var entrada = JsonSerializer.SerializeToNode(new { nome = "Biblioteca", tipo = Estabelecimento, categoria = "Cultura", latitude = 0, longitude = 0 })!;
        entrada[campo] = new string('a', tamanho);
        using var resposta = await client.PostAsync(Url, new StringContent(entrada.ToJsonString(), Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, resposta.StatusCode);
    }

    [Fact]
    public async Task BloqueiaMesmoNomeETipoAteDezMetrosSemBloquearOutrosPontos()
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        var centro = new CadastroLocal("Banco sombreado", Ponto, "Descanso", null, 0, 0);
        await Cadastrar(client, centro);
        var duplicado = centro with { Nome = " BANCO SOMBREADO ", Longitude = 0.00005m, Categoria = "Praça" };
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(Url, duplicado)).StatusCode);
        await Cadastrar(client, centro with { Nome = "Fonte de água" });
        await Cadastrar(client, centro with { Tipo = Estabelecimento });
        await Cadastrar(client, centro with { Longitude = 0.00011m });

        Assert.Equal(4, (await client.GetFromJsonAsync<LocalResposta[]>(Url))!.Length);
    }

    [Fact]
    public async Task DistanciaDetectaDuplicidadeNosDoisLadosDoAntimeridiano()
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        var local = new CadastroLocal("Mirante", Ponto, "Praça", null, 0, 179.99998m);
        await Cadastrar(client, local);
        var resposta = await client.PostAsJsonAsync(Url, local with { Longitude = -179.99998m });
        Assert.Equal(HttpStatusCode.Conflict, resposta.StatusCode);
    }

    [Fact]
    public async Task CombinaRegiaoInclusivaComPesquisaTipoECategoria()
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        var baseLocal = new CadastroLocal("Praça das árvores", Ponto, "Descanso", null, -23.55m, -46.64m);
        var dentro = await Cadastrar(client, baseLocal);
        await Cadastrar(client, baseLocal with { Nome = "Praça do lago", Latitude = -23.56m });
        await Cadastrar(client, baseLocal with { Nome = "Praça do coreto", Longitude = -46.63m });
        await Cadastrar(client, baseLocal with { Tipo = Estabelecimento });
        await Cadastrar(client, baseLocal with { Nome = "Praça central", Categoria = "Cultura" });
        await Cadastrar(client, baseLocal with { Nome = "Banco sombreado" });
        client.DefaultRequestHeaders.Authorization = null;

        var busca = await client.GetFromJsonAsync<LocalResposta[]>(Url +
            "?nome=PRA%C3%87A&tipo=PontoSensorial&categoria=DESCANSO" +
            "&latitudeMin=-23.55&latitudeMax=-23.54&longitudeMin=-46.65&longitudeMax=-46.64");
        Assert.Equal(dentro.Id, Assert.Single(busca!).Id);
    }

    [Theory]
    [InlineData("?latitudeMin=-23")]
    [InlineData("?latitudeMin=1&latitudeMax=0&longitudeMin=0&longitudeMax=1")]
    [InlineData("?latitudeMin=0&latitudeMax=1&longitudeMin=2&longitudeMax=1")]
    [InlineData("?latitudeMin=-91&latitudeMax=1&longitudeMin=0&longitudeMax=1")]
    [InlineData("?latitudeMin=0&latitudeMax=1&longitudeMin=0&longitudeMax=181")]
    [InlineData("?tipo=Pra%C3%A7a")]
    public async Task ConsultaRejeitaFiltrosInvalidos(string filtro)
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(Url + filtro)).StatusCode);
    }

    [Fact]
    public async Task SwaggerDocumentaRotasEExigeBearerApenasNoCadastro()
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        using var swagger = JsonDocument.Parse(await client.GetStringAsync("/swagger/v1/swagger.json"));
        var rotas = swagger.RootElement.GetProperty("paths");
        var lista = rotas.GetProperty(Url).GetProperty("get");
        var cadastro = rotas.GetProperty(Url).GetProperty("post");
        Assert.False(lista.TryGetProperty("security", out _));
        Assert.True(cadastro.GetProperty("security")[0].TryGetProperty("Bearer", out _));
        Assert.True(cadastro.GetProperty("responses").TryGetProperty("409", out _));
        Assert.True(lista.TryGetProperty("description", out _));
    }

    private static HttpClient CriarCliente(ApiDeTeste app) =>
        app.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

    private static HttpClient CriarAutenticado(ApiDeTeste app, HttpClient client)
    {
        var token = app.Services.GetRequiredService<JwtService>().Gerar(1);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token.AccessToken);
        return client;
    }

    private static async Task<LocalResposta> Cadastrar(HttpClient client, CadastroLocal entrada)
    {
        using var resposta = await client.PostAsJsonAsync(Url, entrada);
        Assert.Equal(HttpStatusCode.Created, resposta.StatusCode);
        var local = (await resposta.Content.ReadFromJsonAsync<LocalResposta>())!;
        Assert.Equal($"{Url}/{local.Id}", resposta.Headers.Location!.AbsolutePath);
        return local;
    }
}
