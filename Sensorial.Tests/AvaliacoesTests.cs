using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Models;
using Sensorial.Services;
using Xunit;

namespace Sensorial.Tests;

public class AvaliacoesTests
{
    internal const string Visita = "2025-06-01T10:30:00-03:00";
    internal static readonly DateTime VisitaUtc = new(2025, 6, 1, 13, 30, 0, DateTimeKind.Utc);

    [Fact]
    public async Task FluxoProprioPreservaAutoriaERefleteEdicaoEExclusaoNasConsultas()
    {
        using var app = new ApiDeTeste();
        using var publica = CriarCliente(app);
        var (autor, outro, local, comunitario, inativo) = await Semear(app);
        using var primeiraPessoa = CriarCliente(app, autor);
        using var segundaPessoa = CriarCliente(app, outro);
        using var excluido = CriarCliente(app, int.MaxValue);
        var url = Url(local);
        var propria = url + "/minha";
        var dados = new
        {
            nivelRuido = 4, luzesPiscantes = false, comentario = "   Luz estável   ", dataVisita = Visita,
            id = 123, usuarioId = outro, localId = comunitario, dataRegistro = Visita
        };
        Assert.Equal(HttpStatusCode.Unauthorized, (await publica.PostAsJsonAsync(url, dados)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await publica.GetAsync(propria)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await publica.PutAsJsonAsync(propria, dados)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await publica.DeleteAsync(propria)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await excluido.PostAsJsonAsync(url, dados)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await primeiraPessoa.PostAsJsonAsync(Url(inativo), dados)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await primeiraPessoa.PostAsJsonAsync(Url(int.MaxValue), dados)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await publica.GetAsync(Url(inativo))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await publica.GetAsync(Perfil(inativo))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await publica.GetAsync(Url(int.MaxValue))).StatusCode);
        Assert.Empty((await publica.GetFromJsonAsync<AvaliacaoPublica[]>(url))!);
        Assert.Equal(0, (await publica.GetFromJsonAsync<LocalResposta>($"/api/locais/{local}"))!.TotalAvaliacoes);

        using var cadastro = await primeiraPessoa.PostAsJsonAsync(url, dados);
        Assert.Equal(HttpStatusCode.Created, cadastro.StatusCode);
        Assert.EndsWith(propria, cadastro.Headers.Location!.ToString());
        var criada = (await cadastro.Content.ReadFromJsonAsync<AvaliacaoPropria>())!;
        Assert.True(criada.Id > 0);
        Assert.NotEqual(123, criada.Id);
        Assert.Equal(local, criada.LocalId);
        Assert.Equal(VisitaUtc, criada.DataVisita);
        Assert.Equal(DateTimeKind.Utc, criada.DataVisita.Kind);
        Assert.NotEqual(VisitaUtc, criada.DataRegistro);
        Assert.Equal("Luz estável", criada.Comentario);
        Assert.False(criada.LuzesPiscantes);
        Assert.Equal(HttpStatusCode.Conflict, (await primeiraPessoa.PostAsJsonAsync(url, dados)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await primeiraPessoa.PostAsJsonAsync(Url(comunitario), dados)).StatusCode);

        using var consulta = await primeiraPessoa.GetAsync(propria);
        Assert.True(consulta.Headers.CacheControl!.NoStore);
        Assert.Equal(criada, await consulta.Content.ReadFromJsonAsync<AvaliacaoPropria>());
        Assert.Equal(HttpStatusCode.NotFound, (await segundaPessoa.GetAsync(propria)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await segundaPessoa.PutAsJsonAsync(propria, dados)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await segundaPessoa.DeleteAsync(propria)).StatusCode);

        var json = await publica.GetFromJsonAsync<JsonElement>(url);
        var item = json[0];
        Assert.Equal("Autora fictícia", item.GetProperty("nomeAutor").GetString());
        Assert.Equal(new[]
        {
            "comentario", "dataRegistro", "dataVisita", "espacoTranquilo", "id", "luzesPiscantes",
            "nivelAglomeracao", "nivelIluminacao", "nivelOdores", "nivelRuido", "nomeAutor"
        }, item.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));
        Assert.Equal(1, (await publica.GetFromJsonAsync<LocalResposta[]>("/api/locais"))!.Single(x => x.Id == local).TotalAvaliacoes);

        using var edicao = await primeiraPessoa.PutAsJsonAsync(propria, new { espacoTranquilo = false, dataVisita = Visita, comentario = " " });
        edicao.EnsureSuccessStatusCode();
        var editada = (await edicao.Content.ReadFromJsonAsync<AvaliacaoPropria>())!;
        Assert.Equal(criada.Id, editada.Id);
        Assert.Equal(criada.DataRegistro, editada.DataRegistro);
        Assert.Null(editada.NivelRuido);
        Assert.Null(editada.LuzesPiscantes);
        Assert.Null(editada.Comentario);
        Assert.False(editada.EspacoTranquilo);
        var perfil = (await publica.GetFromJsonAsync<PerfilSensorial>(Perfil(local)))!;
        Assert.Equal(new FrequenciaSensorial(0, 1, 1, 0), perfil.EspacoTranquilo);
        Assert.Equal(new IntensidadeSensorial(null, 0), perfil.Ruido);

        Assert.Equal(HttpStatusCode.NoContent, (await primeiraPessoa.DeleteAsync(propria)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await primeiraPessoa.GetAsync(propria)).StatusCode);
        Assert.Empty((await publica.GetFromJsonAsync<AvaliacaoPublica[]>(url))!);
        Assert.Equal(0, (await publica.GetFromJsonAsync<PerfilSensorial>(Perfil(local)))!.TotalAvaliacoes);
        Assert.Equal(0, (await publica.GetFromJsonAsync<LocalResposta>($"/api/locais/{local}"))!.TotalAvaliacoes);
        Assert.Equal(HttpStatusCode.Created, (await primeiraPessoa.PostAsJsonAsync(url, dados)).StatusCode);
    }

    [Theory]
    [InlineData("nivelRuido", 0)]
    [InlineData("nivelIluminacao", 6)]
    [InlineData("nivelAglomeracao", 2.5)]
    [InlineData("nivelOdores", "3")]
    [InlineData("luzesPiscantes", 0)]
    [InlineData("dataVisita", null)]
    [InlineData("dataVisita", "2025-06-01")]
    [InlineData("dataVisita", "2025-06-01T10:30:00")]
    [InlineData("dataVisita", "2100-01-01T10:30:00Z")]
    public async Task RejeitaEntradaInvalida(string chave, object? valor)
    {
        using var app = new ApiDeTeste();
        var (autor, _, local, _, _) = await Semear(app);
        using var client = CriarCliente(app, autor);
        var dados = new Dictionary<string, object?> { ["espacoTranquilo"] = false, ["dataVisita"] = Visita };
        dados[chave] = valor;
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Url(local), dados)).StatusCode);
    }

    [Fact]
    public async Task ExigeCaracteristicaELimitaComentario()
    {
        using var app = new ApiDeTeste();
        var (autor, _, local, _, _) = await Semear(app);
        using var client = CriarCliente(app, autor);
        var url = Url(local);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(url, new { dataVisita = Visita, comentario = "Só comentário" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(url, new { dataVisita = Visita, nivelRuido = 1, comentario = new string('a', 501) })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync(url, new { dataVisita = Visita, nivelRuido = 5, comentario = new string('a', 500) })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(url + "/minha", new { dataVisita = Visita })).StatusCode);
    }

    [Fact]
    public async Task OrdenaEPaginaPelaDataDeRegistroEId()
    {
        using var app = new ApiDeTeste();
        var (autor, outro, local, _, _) = await Semear(app);
        await using var scope = app.Services.CreateAsyncScope();
        var banco = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var terceira = NovoUsuario("Terceira pessoa");
        banco.Usuarios.Add(terceira);
        await banco.SaveChangesAsync();
        banco.Avaliacoes.AddRange(
            new Avaliacao { Id = 40, UsuarioId = autor, LocalId = local, NivelRuido = 1, DataVisita = VisitaUtc, DataRegistro = VisitaUtc },
            new Avaliacao { Id = 42, UsuarioId = outro, LocalId = local, NivelRuido = 2, DataVisita = VisitaUtc, DataRegistro = VisitaUtc },
            new Avaliacao { Id = 43, UsuarioId = terceira.Id, LocalId = local, NivelRuido = 3, DataVisita = VisitaUtc, DataRegistro = VisitaUtc.AddDays(-1) });
        await banco.SaveChangesAsync();

        using var client = CriarCliente(app);
        var url = Url(local);
        Assert.Equal(new[] { 42, 40 }, (await client.GetFromJsonAsync<AvaliacaoPublica[]>(url + "?limite=2"))!.Select(x => x.Id));
        Assert.Equal(43, Assert.Single((await client.GetFromJsonAsync<AvaliacaoPublica[]>(url + "?pagina=2&limite=2"))!).Id);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(url + "?pagina=0")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(url + "?limite=101")).StatusCode);
    }

    [Fact]
    public async Task SwaggerDescreveAvaliacaoECorsPermiteDeleteParaOrigemExistente()
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        var swagger = await client.GetFromJsonAsync<JsonElement>("/swagger/v1/swagger.json");
        var paths = swagger.GetProperty("paths");
        Assert.True(paths.GetProperty("/api/locais/{id}/avaliacoes").GetProperty("post").TryGetProperty("security", out _));
        Assert.False(paths.GetProperty("/api/locais/{id}/avaliacoes").GetProperty("get").TryGetProperty("security", out _));
        using var preflight = new HttpRequestMessage(HttpMethod.Options, Url(1) + "/minha");
        preflight.Headers.Add("Origin", "http://localhost:4200");
        preflight.Headers.Add("Access-Control-Request-Method", "DELETE");
        preflight.Headers.Add("Access-Control-Request-Headers", "authorization");
        using var resposta = await client.SendAsync(preflight);
        Assert.Equal(HttpStatusCode.NoContent, resposta.StatusCode);
        Assert.Contains("DELETE", string.Join(",", resposta.Headers.GetValues("Access-Control-Allow-Methods")));
    }

    internal static string Url(int local) => $"/api/locais/{local}/avaliacoes";
    internal static string Perfil(int local) => $"/api/locais/{local}/perfil-sensorial";

    internal static HttpClient CriarCliente(WebApplicationFactory<Program> app, int? autor = null)
    {
        var client = app.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        if (autor.HasValue)
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
                app.Services.GetRequiredService<JwtService>().Gerar(autor.Value).AccessToken);
        return client;
    }

    internal static async Task<(int Autor, int Outro, int Osm, int Comunidade, int Inativo)> Semear(WebApplicationFactory<Program> app)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var banco = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var autor = NovoUsuario("Autora fictícia");
        var outro = NovoUsuario("Outro autor");
        var osm = NovoLocal("Local OSM");
        osm.Origem = "OPENSTREETMAP";
        osm.OsmTipo = "node";
        osm.OsmId = Random.Shared.NextInt64(1, long.MaxValue);
        var comunidade = NovoLocal("Ponto comunitário");
        comunidade.Tipo = TiposLocal.PontoSensorial;
        var inativo = NovoLocal("Local inativo");
        inativo.Ativo = false;
        banco.AddRange(autor, outro, osm, comunidade, inativo);
        await banco.SaveChangesAsync();
        return (autor.Id, outro.Id, osm.Id, comunidade.Id, inativo.Id);
    }

    internal static Usuario NovoUsuario(string nome) => new()
    {
        Nome = nome, Email = $"{Guid.NewGuid():N}@example.test", SenhaHash = "hash-ficticio", TipoPerfil = "NaoInformado"
    };

    private static Local NovoLocal(string nome) => new()
    {
        Nome = nome, Tipo = "Estabelecimento", Categoria = "Cultura", Latitude = -13, Longitude = -38
    };
}
