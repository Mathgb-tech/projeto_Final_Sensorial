using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.EntityFrameworkCore;
using Sensorial.Data;
using Sensorial.Models;
using Sensorial.DTOs;
using Sensorial.Services;
using Xunit;

namespace Sensorial.Tests;

public class LocaisTests
{
    private const string Url = "/api/locais";
    private const string Estabelecimento = TiposLocal.Estabelecimento;
    private const string Ponto = TiposLocal.PontoSensorial;
    private const decimal LatitudeBarra = -13.006687m;
    private const decimal LongitudeBarra = -38.524521m;

    [Fact]
    public async Task CadastroExigeJwtEConsultaPorIdEhPublica()
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        var entrada = new CadastroLocal("Biblioteca", Estabelecimento, "Cultura", null, LatitudeBarra, LongitudeBarra);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync(Url, entrada)).StatusCode);

        var cadastrado = await Cadastrar(CriarAutenticado(app, client), entrada);
        Assert.Null(cadastrado.Endereco);
        Assert.Equal(LatitudeBarra, cadastrado.Latitude);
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
    [InlineData("cep", "4002x-000")]
    public async Task CadastroRejeitaCamposInvalidos(string campo, object? valor)
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        var entrada = new Dictionary<string, object?>
        {
            ["nome"] = "Biblioteca", ["tipo"] = Estabelecimento, ["categoria"] = "Cultura",
            ["latitude"] = LatitudeBarra, ["longitude"] = LongitudeBarra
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
        var entrada = JsonSerializer.SerializeToNode(new { nome = "Biblioteca", tipo = Estabelecimento, categoria = "Cultura", latitude = LatitudeBarra, longitude = LongitudeBarra })!;
        entrada[campo] = new string('a', tamanho);
        using var resposta = await client.PostAsync(Url, new StringContent(entrada.ToJsonString(), Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, resposta.StatusCode);
    }

    [Fact]
    public async Task DetectaNomesSemelhantesAteCinquentaMetrosEPermiteConfirmacao()
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        var centro = new CadastroLocal("Café da Praça", Ponto, "Descanso", null, LatitudeBarra, LongitudeBarra);
        var original = await Cadastrar(client, centro);
        var duplicado = centro with { Nome = " CAFE--DA   PRACA ", Longitude = LongitudeBarra + 0.00044m, Categoria = "Praça" };
        var consulta = new ConsultaDuplicidade("Cafe da Praca", "Cultura", LatitudeBarra, LongitudeBarra + 0.00044m);
        using var previa = await client.PostAsJsonAsync(Url + "/possiveis-duplicados", consulta);
        var candidato = Assert.Single((await previa.Content.ReadFromJsonAsync<PossivelDuplicado[]>())!);
        Assert.Equal(original.Id, candidato.Id);
        Assert.InRange(candidato.DistanciaMetros, 47.6, 47.8);

        using var conflito = await client.PostAsJsonAsync(Url, duplicado with { Nome = "Cafe da Praco" });
        Assert.Equal(HttpStatusCode.Conflict, conflito.StatusCode);
        Assert.Equal(candidato, Assert.Single((await conflito.Content.ReadFromJsonAsync<ConflitoLocal>())!.Candidatos));
        await Cadastrar(client, centro with { Nome = "Fonte de água" });
        await Cadastrar(client, centro with { Longitude = LongitudeBarra - 0.00048m });
        await Cadastrar(client, duplicado with { ConfirmarLocalDistinto = true });

        Assert.Equal(4, (await client.GetFromJsonAsync<LocalResposta[]>(Url))!.Length);
    }

    [Theory]
    [InlineData("sénai", "SENAI CIMATEC", true)]
    [InlineData("SENAI CIMATEC", "SENAI", true)]
    [InlineData("Senai--Cimatec", "Senai Cimatec Campus", true)]
    [InlineData("Senai", "Senais Centro", false)]
    [InlineData("Cimatec", "SENAI CIMATEC", false)]
    [InlineData("SENAI CIMATEC", "SENAI Centro", false)]
    [InlineData("Bar", "Bar das Ondas", false)]
    [InlineData("BAR", "Bar", true)]
    public void ComparaInicioDoNomeEmPalavrasInteiras(string primeiro, string segundo, bool semelhante)
    {
        Assert.Equal(semelhante, DuplicidadeLocal.NomesSemelhantes(
            DuplicidadeLocal.Normalizar(primeiro), DuplicidadeLocal.Normalizar(segundo)));
    }

    [Fact]
    public async Task NomeAbreviadoAvisaETemConflitoAteConfirmarLocalDistinto()
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        var completo = new CadastroLocal("SENAI CIMATEC", Estabelecimento, "Educação", null, LatitudeBarra, LongitudeBarra);
        var original = await Cadastrar(client, completo);
        var abreviado = completo with { Nome = "SENAI", Longitude = LongitudeBarra + 0.000046m, Categoria = "Outros" };

        using var previa = await client.PostAsJsonAsync(Url + "/possiveis-duplicados",
            new ConsultaDuplicidade(abreviado.Nome, abreviado.Categoria, abreviado.Latitude, abreviado.Longitude));
        previa.EnsureSuccessStatusCode();
        var candidato = Assert.Single((await previa.Content.ReadFromJsonAsync<PossivelDuplicado[]>())!);
        Assert.Equal(original.Id, candidato.Id);
        Assert.InRange(candidato.DistanciaMetros, 4.9, 5.1);

        using var conflito = await client.PostAsJsonAsync(Url, abreviado);
        Assert.Equal(HttpStatusCode.Conflict, conflito.StatusCode);
        Assert.Equal(candidato, Assert.Single((await conflito.Content.ReadFromJsonAsync<ConflitoLocal>())!.Candidatos));
        await Cadastrar(client, abreviado with { Longitude = LongitudeBarra - 0.00048m });
        await Cadastrar(client, abreviado with { ConfirmarLocalDistinto = true });
    }

    [Fact]
    public void DistanciaMantemCalculoNosDoisLadosDoAntimeridiano()
    {
        var limites = DuplicidadeLocal.Limites(0, 179.99998m);
        Assert.True(limites.MinLng > limites.MaxLng);
        Assert.InRange(DuplicidadeLocal.Distancia(0, 179.99998m, 0, -179.99998m), 4.4, 4.5);
    }

    [Theory]
    [InlineData("/possiveis-duplicados", "0", "0")]
    [InlineData("/possiveis-duplicados", "-13.06", "-38.60")]
    [InlineData("", "0", "0")]
    [InlineData("", "-13.06", "-38.60")]
    public async Task RejeitaPontoForaDaCoberturaSemAlterarLocalLegado(string rota, string latitude, string longitude)
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var legado = new Local { Nome = "Local legado", Tipo = Ponto, Categoria = "Lazer", Latitude = 0, Longitude = 0 };
        db.Locais.Add(legado);
        await db.SaveChangesAsync();

        using var erro = await client.PostAsJsonAsync(Url + rota, new CadastroLocal(
            "Local legado", Ponto, "Lazer", null, decimal.Parse(latitude, System.Globalization.CultureInfo.InvariantCulture),
            decimal.Parse(longitude, System.Globalization.CultureInfo.InvariantCulture), ConfirmarLocalDistinto: true));
        Assert.Equal(HttpStatusCode.BadRequest, erro.StatusCode);
        using var json = JsonDocument.Parse(await erro.Content.ReadAsStringAsync());
        Assert.Contains("bairros de Salvador", json.RootElement.GetProperty("errors").GetProperty("localizacao")[0].GetString());
        Assert.Single(await db.Locais.AsNoTracking().ToListAsync());
        var resposta = await client.GetFromJsonAsync<LocalResposta>($"{Url}/{legado.Id}");
        Assert.Null(resposta!.Bairro);
    }

    [Fact]
    public async Task CombinaRegiaoInclusivaComPesquisaTipoECategoria()
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        var baseLocal = new CadastroLocal("Praça das árvores", Ponto, "Descanso", null, LatitudeBarra, LongitudeBarra);
        var dentro = await Cadastrar(client, baseLocal);
        await Cadastrar(client, baseLocal with { Nome = "Praça do lago", Latitude = LatitudeBarra - 0.0002m });
        await Cadastrar(client, baseLocal with { Nome = "Praça do coreto", Longitude = LongitudeBarra + 0.0002m });
        await Cadastrar(client, baseLocal with { Tipo = Estabelecimento, ConfirmarLocalDistinto = true });
        await Cadastrar(client, baseLocal with { Nome = "Praça central", Categoria = "Cultura" });
        await Cadastrar(client, baseLocal with { Nome = "Banco sombreado" });
        client.DefaultRequestHeaders.Authorization = null;

        var busca = await client.GetFromJsonAsync<LocalResposta[]>(Url +
            "?nome=PRA%C3%87A&tipo=PontoSensorial&categoria=DESCANSO" +
            "&latitudeMin=-13.006687&latitudeMax=-13.005&longitudeMin=-38.526&longitudeMax=-38.524521");
        Assert.Equal(dentro.Id, Assert.Single(busca!).Id);
    }

    [Fact]
    public async Task AceitaBordaIBGEAntesDeArredondarEConservaOsLocaisImportados()
    {
        using var geojson = new StringReader("""
            {"type":"FeatureCollection","features":[{"type":"Feature","properties":{"CD_BAIRRO":"001","NM_BAIRRO":"Bairro teste"},
            "geometry":{"type":"Polygon","coordinates":[[[-38.4999998,-13.2],[-38.4,-13.2],
            [-38.4,-12.9],[-38.4999998,-12.9],[-38.4999998,-13.2]]]}}]}
            """);
        var geografia = GeografiaSalvador.Carregar(geojson);
        using var app = new ApiDeTeste();
        using var teste = app.WithWebHostBuilder(builder => builder.ConfigureServices(services =>
        {
            services.RemoveAll<GeografiaSalvador>();
            services.AddSingleton(geografia);
        }));
        using var client = teste.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        var token = teste.Services.GetRequiredService<JwtService>().Gerar(1);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token.AccessToken);

        using var scope = teste.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var osm = new Local
        {
            Nome = "Padaria Teste", Tipo = Estabelecimento, Categoria = "Alimentação", Endereco = "Rua fictícia",
            Origem = "OPENSTREETMAP", OsmTipo = "way", OsmId = 321, Latitude = -13, Longitude = -38.4999m
        };
        db.Locais.Add(osm);
        await db.SaveChangesAsync();

        const decimal borda = -38.4999998m;
        var consulta = new ConsultaDuplicidade(osm.Nome, osm.Categoria, -13, borda);
        Assert.Equal(osm.Id, Assert.Single((await (await client.PostAsJsonAsync(Url + "/possiveis-duplicados", consulta))
            .Content.ReadFromJsonAsync<PossivelDuplicado[]>())!).Id);
        using var conflito = await client.PostAsJsonAsync(Url,
            new CadastroLocal(osm.Nome, osm.Tipo, osm.Categoria, null, -13, borda));
        Assert.Equal(HttpStatusCode.Conflict, conflito.StatusCode);
        var novo = await Cadastrar(client, new CadastroLocal(osm.Nome, osm.Tipo, osm.Categoria, null,
            -13, borda, ConfirmarLocalDistinto: true));

        Assert.Equal("001", novo.CodigoBairro);
        Assert.Equal("Bairro teste", novo.Bairro);
        Assert.Equal(-38.5m, novo.Longitude);
        var importado = await db.Locais.AsNoTracking().SingleAsync(l => l.Id == osm.Id);
        Assert.Equal("OPENSTREETMAP", importado.Origem);
        Assert.Equal("way", importado.OsmTipo);
        Assert.Equal(321L, importado.OsmId);
        Assert.Equal("Rua fictícia", importado.Endereco);
        Assert.Null(importado.UsuarioId);
        Assert.True(importado.Ativo);
    }

    [Theory]
    [InlineData("?latitudeMin=-23")]
    [InlineData("?latitudeMin=1&latitudeMax=0&longitudeMin=0&longitudeMax=1")]
    [InlineData("?latitudeMin=0&latitudeMax=1&longitudeMin=2&longitudeMax=1")]
    [InlineData("?latitudeMin=-91&latitudeMax=1&longitudeMin=0&longitudeMax=1")]
    [InlineData("?latitudeMin=0&latitudeMax=1&longitudeMin=0&longitudeMax=181")]
    [InlineData("?tipo=Pra%C3%A7a")]
    [InlineData("?minLat=-13&maxLat=-12&minLng=-39")]
    [InlineData("?minLat=-12&maxLat=-13&minLng=-39&maxLng=-38")]
    [InlineData("?minLat=-13&maxLat=-12&minLng=-39&maxLng=181")]
    [InlineData("?minLat=-13&latitudeMin=-12&maxLat=-12&minLng=-39&maxLng=-38")]
    [InlineData("?cep=4002000")]
    [InlineData("?cep=40020-00X0")]
    [InlineData("?limite=201")]
    [InlineData("?pagina=0")]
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

    [Fact]
    public async Task CadastroGravaOrigemAutoriaEtimestampsSemAceitarCamposControladosPeloServidor()
    {
        using var app = new ApiDeTeste();
        using var client = CriarAutenticado(app, CriarCliente(app));
        var entrada = new
        {
            nome = "Museu Teste", tipo = Estabelecimento, categoria = "Cultura",
            latitude = LatitudeBarra, longitude = LongitudeBarra, cep = "40.020-000",
            origem = "OPENSTREETMAP", usuarioId = 999, osmId = 42, osmTipo = "way",
            codigoBairro = "123", bairro = "Bairro enviado pelo cliente", ativo = false
        };

        using var resposta = await client.PostAsJsonAsync(Url, entrada);
        Assert.Equal(HttpStatusCode.Created, resposta.StatusCode);
        using var json = JsonDocument.Parse(await resposta.Content.ReadAsStringAsync());
        Assert.False(json.RootElement.TryGetProperty("usuarioId", out _));

        using var scope = app.Services.CreateScope();
        var registro = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Locais.SingleAsync();
        Assert.Equal("COMUNIDADE", registro.Origem);
        Assert.Equal(1, registro.UsuarioId);
        Assert.Null(registro.OsmId);
        Assert.Null(registro.OsmTipo);
        Assert.Equal("Barra", registro.Bairro);
        Assert.NotNull(registro.CodigoBairro);
        Assert.NotEqual("123", registro.CodigoBairro);
        Assert.True(registro.Ativo);
        Assert.Equal("40020000", registro.Cep);
        Assert.Equal(registro.DataCadastro, registro.DataAtualizacao);
    }

    [Theory]
    [InlineData("?nome=CAFE+DA")]
    [InlineData("?cep=40.020-000")]
    [InlineData("?bairro=VITORIA")]
    [InlineData("?endereco=PRACA")]
    [InlineData("?categoria=ALIMENTACAO&tipo=Estabelecimento")]
    [InlineData("?nome=cafe&cep=40020000&bairro=vitOria&endereco=PRACA&minLat=-13&maxLat=-12&minLng=-39&maxLng=-38")]
    public async Task PesquisaSomenteAtivosComFiltrosTextuaisEGeograficos(string filtro)
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var importado = new Local
        {
            Nome = "Café da Vitória", Bairro = "Vitória", Endereco = "Rua da Praça", Cep = "40020000",
            Categoria = "Alimentação", Tipo = Estabelecimento, Origem = "OPENSTREETMAP", OsmTipo = "way", OsmId = 3,
            Latitude = -12.98m, Longitude = -38.46m
        };
        var inativo = new Local
        {
            Nome = importado.Nome, Bairro = importado.Bairro, Endereco = importado.Endereco, Cep = importado.Cep,
            Categoria = importado.Categoria, Tipo = Estabelecimento, Ativo = false,
            Latitude = importado.Latitude, Longitude = importado.Longitude
        };
        db.Locais.AddRange(importado, inativo, new Local { Nome = "Outro local", Tipo = Ponto, Categoria = "Outros" });
        await db.SaveChangesAsync();

        var resultado = Assert.Single((await client.GetFromJsonAsync<LocalResposta[]>(Url + filtro))!);
        Assert.Equal(importado.Id, resultado.Id);
        Assert.Equal("OPENSTREETMAP", resultado.Origem);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"{Url}/{inativo.Id}")).StatusCode);
    }

    [Fact]
    public async Task ListaPaginaPorNomeEIdEIncluiRegistrosAntigosSemAutoria()
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Locais.AddRange(
            new Local { Id = 20, Nome = "Café", Tipo = Ponto },
            new Local { Id = 10, Nome = "Café", Tipo = Ponto },
            new Local { Id = 5, Nome = "Outro", Tipo = Ponto });
        await db.SaveChangesAsync();

        Assert.Equal(10, Assert.Single((await client.GetFromJsonAsync<LocalResposta[]>(Url + "?limite=1"))!).Id);
        Assert.Equal(20, Assert.Single((await client.GetFromJsonAsync<LocalResposta[]>(Url + "?limite=1&pagina=2"))!).Id);
    }

    [Fact]
    public async Task ConsultaDeDuplicidadeExigeJwt()
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        var resposta = await client.PostAsJsonAsync(Url + "/possiveis-duplicados", new ConsultaDuplicidade("Museu", "Cultura", 0, 0));
        Assert.Equal(HttpStatusCode.Unauthorized, resposta.StatusCode);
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
