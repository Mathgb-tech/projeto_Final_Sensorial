using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Models;
using Sensorial.Services;
using Xunit;

namespace Sensorial.Tests;

public class ProximidadeTests
{
    private const string Url = "/api/locais";
    private const string Recomendacoes = Url + "/recomendacoes";
    private static readonly decimal Latitude = -13m - (decimal)(50 / 6_371_008.8 * 180 / Math.PI);
    private static readonly string Origem = FormattableString.Invariant($"latitude={Latitude}&longitude=-38");

    [Theory]
    [InlineData("latitude=-13")]
    [InlineData("latitude=-13&longitude=-38")]
    [InlineData("raioMetros=50")]
    [InlineData("latitude=&longitude=&raioMetros=")]
    [InlineData("latitude=91&longitude=-38&raioMetros=50")]
    [InlineData("latitude=-13&longitude=-181&raioMetros=50")]
    [InlineData("latitude=NaN&longitude=-38&raioMetros=50")]
    [InlineData("latitude=-13&longitude=Infinity&raioMetros=50")]
    [InlineData("latitude=-13&longitude=-38&raioMetros=75")]
    [InlineData("latitude=-13&longitude=-38&raioMetros=500.5")]
    public async Task RejeitaEntradaIncompletaOuInvalidaNasDuasRotas(string parametros)
    {
        using var app = new ApiDeTeste();
        using var publico = AvaliacoesTests.CriarCliente(app);
        using var autenticado = AvaliacoesTests.CriarCliente(app, 1);
        Assert.Equal(HttpStatusCode.BadRequest, (await publico.GetAsync(Url + "?" + parametros)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await autenticado.GetAsync(Recomendacoes + "?" + parametros)).StatusCode);
    }

    [Fact]
    public async Task PesquisaPublicaEPersonalizadaEmMemoria()
    {
        using var app = new ApiDeTeste();
        await VerificarPesquisa(app);
    }

    [Theory]
    [InlineData(50)]
    [InlineData(100)]
    [InlineData(250)]
    [InlineData(500)]
    public async Task IncluiApenasOLocalImediatamenteDentroDoRaio(int raio)
    {
        using var app = new ApiDeTeste();
        await VerificarBordaDoRaio(app, raio);
    }

    [PostgresLocalFact]
    public async Task PostgreSqlCalculaFiltraOrdenaEPaginaProximidade()
    {
        var conexao = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable(PostgresLocalFactAttribute.Variavel));
        Assert.Contains(conexao.Host, new[] { "127.0.0.1", "localhost" });
        Assert.Equal("sensorial_teste_avaliacoes", conexao.Database);
        using var baseApp = new ApiDeTeste();
        using var app = baseApp.WithWebHostBuilder(builder => builder.ConfigureServices(services =>
        {
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
            services.AddDbContext<AppDbContext>(opcoes => opcoes.UseNpgsql(conexao.ConnectionString));
        }));
        await VerificarPesquisa(app);
        foreach (var raio in new[] { 50, 100, 250, 500 })
            await VerificarBordaDoRaio(app, raio);
    }

    private static async Task VerificarBordaDoRaio(WebApplicationFactory<Program> app, int raio)
    {
        const decimal latitude = -13m;
        const decimal longitude = -38m;
        var lote = Guid.NewGuid().ToString("N");
        // Pontos em diagonal mantêm o local de fora dentro da caixa envolvente.
        var dentro = CriarNaDiagonal("Dentro", raio - 0.25);
        var fora = CriarNaDiagonal("Fora", raio + 0.25);
        Assert.InRange(DuplicidadeLocal.Distancia(latitude, longitude, fora.Latitude, fora.Longitude),
            raio + 0.1, raio + 0.4);

        var pessoa = RecomendacoesTests.UsuarioComPerfil("Pessoa fictícia", ruido: 5);
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.AddRange(dentro, fora, pessoa);
            await db.SaveChangesAsync();
        }

        var filtro = FormattableString.Invariant($"?latitude={latitude}&longitude={longitude}&raioMetros={raio}&nome={lote}");
        using var publico = AvaliacoesTests.CriarCliente(app);
        using var pessoal = AvaliacoesTests.CriarCliente(app, pessoa.Id);
        var resultado = Assert.Single((await publico.GetFromJsonAsync<LocalResposta[]>(Url + filtro))!);
        Assert.Equal(dentro.Id, resultado.Id);
        Assert.InRange(resultado.DistanciaMetros!.Value, raio - 0.4, raio - 0.1);

        var recomendado = Assert.Single(await RecomendacoesTests.Consultar(pessoal, filtro));
        Assert.Equal(dentro.Id, recomendado.Local.Id);
        Assert.Equal(resultado.DistanciaMetros, recomendado.Local.DistanciaMetros);

        Local CriarNaDiagonal(string nome, double distancia)
        {
            const double metrosPorGrau = 111_195;
            var deslocamento = distancia / Math.Sqrt(2);
            var cosLatitude = Math.Cos((double)latitude * Math.PI / 180);
            var local = RecomendacoesTests.NovoLocal($"{nome} {lote}");
            local.Latitude = decimal.Round(latitude + (decimal)(deslocamento / metrosPorGrau), 6);
            local.Longitude = decimal.Round(longitude + (decimal)(deslocamento / (metrosPorGrau * cosLatitude)), 6);
            return local;
        }
    }

    private static async Task VerificarPesquisa(WebApplicationFactory<Program> app)
    {
        var lote = Guid.NewGuid().ToString("N");
        var perto = NovoLocal("Z Perto", -13.0004m, -38);
        var meio = NovoLocal("M Meio", -13.0002m, -38);
        var limite = NovoLocal("L Limite", -13, -38);
        var fora = NovoLocal("A Fora", -12.999999m, -38);
        var diagonal = NovoLocal("D Diagonal", -13.0008m, -37.99965m);
        var outraCategoria = NovoLocal("Outra categoria", -13.0004m, -38);
        outraCategoria.Categoria = "Educação";
        var inativo = NovoLocal("Inativo", -13.0004m, -38);
        inativo.Ativo = false;
        var outroMunicipio = NovoLocal("Outro município", -13.0004m, -38);
        outroMunicipio.Cidade = "Lauro de Freitas";
        var pessoa = RecomendacoesTests.UsuarioComPerfil("Pessoa fictícia", ruido: 5);
        var outraPessoa = AvaliacoesTests.NovoUsuario("Autora fictícia");
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.AddRange(perto, meio, limite, fora, diagonal, outraCategoria, inativo, outroMunicipio, pessoa, outraPessoa);
            await db.SaveChangesAsync();
            db.Avaliacoes.AddRange(
                RecomendacoesTests.NovaAvaliacao(perto, pessoa, 2),
                RecomendacoesTests.NovaAvaliacao(meio, pessoa, 2),
                RecomendacoesTests.NovaAvaliacao(meio, outraPessoa, 2),
                RecomendacoesTests.NovaAvaliacao(limite, pessoa, 1),
                RecomendacoesTests.NovaAvaliacao(fora, pessoa, 1));
            await db.SaveChangesAsync();
        }

        var filtros = $"nome={lote}&categoria=Cultura&bairro=ficticio&endereco=rua&cep=40000-000";
        var raio50 = $"{Origem}&raioMetros=50&{filtros}";
        using var publico = AvaliacoesTests.CriarCliente(app);
        using var pessoal = AvaliacoesTests.CriarCliente(app, pessoa.Id);

        using var resposta = await publico.GetAsync($"{Url}?{raio50}");
        resposta.EnsureSuccessStatusCode();
        Assert.True(resposta.Headers.CacheControl!.NoStore);
        var locais = (await resposta.Content.ReadFromJsonAsync<LocalResposta[]>())!;
        Assert.Equal(new[] { perto.Id, meio.Id, limite.Id }, locais.Select(local => local.Id));
        Assert.InRange(locais[0].DistanciaMetros!.Value, 5.51, 5.53);
        Assert.InRange(locais[2].DistanciaMetros!.Value, 49.999999, 50.000001);
        Assert.Equal(2, locais[1].TotalAvaliacoes);

        var paginado = (await publico.GetFromJsonAsync<LocalResposta[]>($"{Url}?{raio50}&pagina=2&limite=1"))!;
        Assert.Equal(meio.Id, Assert.Single(paginado).Id);
        var regiao = $"{raio50}&minLat=-13.0003&maxLat=-12.9999&minLng=-38.0001&maxLng=-37.9999";
        var naIntersecao = (await publico.GetFromJsonAsync<LocalResposta[]>($"{Url}?{regiao}"))!;
        Assert.Equal(new[] { meio.Id, limite.Id }, naIntersecao.Select(local => local.Id));
        Assert.Empty((await publico.GetFromJsonAsync<LocalResposta[]>($"{Url}?latitude=0&longitude=0&raioMetros=500"))!);

        foreach (var raio in new[] { 100, 250, 500 })
        {
            var maisLocais = (await publico.GetFromJsonAsync<LocalResposta[]>($"{Url}?{Origem}&raioMetros={raio}&{filtros}"))!;
            Assert.Contains(maisLocais, x => x.Id == fora.Id);
            Assert.Contains(maisLocais, x => x.Id == diagonal.Id);
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await publico.GetAsync($"{Recomendacoes}?{raio50}")).StatusCode);
        var paraMim = await RecomendacoesTests.Consultar(pessoal, "?" + raio50 + "&limite=2");
        Assert.Equal(new[] { limite.Id, perto.Id }, paraMim.Select(x => x.Local.Id));
        Assert.Equal(new decimal?[] { 100, 75 }, paraMim.Select(x => x.Compatibilidade));
        Assert.InRange(paraMim[1].Local.DistanciaMetros!.Value, 5.51, 5.53);
        var segundaPagina = await RecomendacoesTests.Consultar(pessoal, "?" + raio50 + "&pagina=2&limite=2");
        Assert.Equal(meio.Id, Assert.Single(segundaPagina).Local.Id);
        var paraMimRegiao = await RecomendacoesTests.Consultar(pessoal, "?" + regiao);
        Assert.Equal(new[] { limite.Id, meio.Id }, paraMimRegiao.Select(x => x.Local.Id));

        var convencional = await publico.GetFromJsonAsync<JsonElement>($"{Url}?nome={lote}&limite=1");
        Assert.Equal(fora.Id, convencional[0].GetProperty("id").GetInt32());
        Assert.False(convencional[0].TryGetProperty("distanciaMetros", out _));
        var detalhe = await publico.GetFromJsonAsync<JsonElement>($"{Url}/{perto.Id}");
        Assert.False(detalhe.TryGetProperty("distanciaMetros", out _));
        var semRaio = await RecomendacoesTests.Consultar(pessoal, $"?nome={lote}&limite=2");
        Assert.Equal(new[] { fora.Id, limite.Id }, semRaio.Select(x => x.Local.Id));
        Assert.All(semRaio, x => Assert.Null(x.Local.DistanciaMetros));

        Local NovoLocal(string nome, decimal latitude, decimal longitude)
        {
            var local = RecomendacoesTests.NovoLocal($"{nome} {lote}");
            local.Latitude = latitude;
            local.Longitude = longitude;
            return local;
        }
    }
}
