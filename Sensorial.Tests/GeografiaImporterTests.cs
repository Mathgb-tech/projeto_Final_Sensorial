using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Importer;
using Sensorial.Models;
using Sensorial.Services;
using Xunit;

namespace Sensorial.Tests;

public class GeografiaImporterTests
{
    [Fact]
    public void IdentificaBairrosEmPoligonosMultiplosEBordas()
    {
        var geografia = GeografiaFixture();
        Assert.Equal(2, geografia.QuantidadeBairros);
        Assert.Equal("001", geografia.Identificar(-12.5m, -38.5m)?.Codigo);
        Assert.Equal("002", geografia.Identificar(-12.5m, -37.5m)?.Codigo);
        Assert.Equal("002", geografia.Identificar(-10.5m, -35.5m)?.Codigo);
        Assert.Equal("001", geografia.Identificar(-12.5m, -38m)?.Codigo);
        Assert.Equal("001", geografia.Identificar(-13m, -39m)?.Codigo);
        Assert.Null(geografia.Identificar(0, 0));
        Assert.Throws<ArgumentOutOfRangeException>(() => geografia.Identificar(91, -38));
        Assert.Throws<ArgumentOutOfRangeException>(() => geografia.Identificar(-12, 181));
    }

    [Fact]
    public void ArquivosOriginaisSaoLegiveisEIdentificamBarra()
    {
        var geografia = GeografiaSalvador.CarregarPadrao();
        Assert.Equal(170, geografia.QuantidadeBairros);
        Assert.Equal("Barra", geografia.Identificar(-13.0066865m, -38.5245211m)?.Nome);
        using var entrada = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "salvador_estabelecimentos.geojson"));
        var registros = DadosOsm.Ler(entrada, geografia);
        Assert.Equal(8344, registros.Count);
        Assert.Contains(registros, item => item.Osm == new ChaveOsm("relation", 7591955) && item.Local?.Bairro == "Barra");
    }

    [Theory]
    [InlineData("node/123", "node", 123)]
    [InlineData("way/456", "way", 456)]
    [InlineData("relation/5364777237", "relation", 5364777237L)]
    [InlineData("area/1", null, 0)]
    [InlineData("node/-1", null, 0)]
    public void LeTiposEIdsOsm(string entrada, string? tipo, long id)
    {
        var esperado = tipo is null ? (ChaveOsm?)null : new ChaveOsm(tipo, id);
        Assert.Equal(esperado, ChaveOsm.Ler(entrada));
    }

    [Theory]
    [InlineData("healthcare", "doctor", "Saúde")]
    [InlineData("amenity", "restaurant", "Alimentação")]
    [InlineData("amenity", "school", "Educação")]
    [InlineData("tourism", "museum", "Cultura")]
    [InlineData("tourism", "hotel", "Hospedagem")]
    [InlineData("leisure", "park", "Lazer")]
    [InlineData("shop", "supermarket", "Comércio")]
    [InlineData("place", "suburb", "Outros")]
    public void MapeiaCategoriasOsm(string tag, string valor, string esperado) =>
        Assert.Equal(esperado, CategoriasOsm.Mapear(chave => chave == tag ? valor : null).Categoria);

    [Fact]
    public void CategoriasComMultiplasTagsTemPrioridadeEstavel()
    {
        var tags = new Dictionary<string, string> { ["healthcare"] = "doctor", ["shop"] = "supermarket" };
        Assert.Equal(("Saúde", "healthcare=doctor"), CategoriasOsm.Mapear(tags.GetValueOrDefault));
        tags["healthcare"] = "no";
        Assert.Equal(("Comércio", "shop=supermarket"), CategoriasOsm.Mapear(tags.GetValueOrDefault));
    }

    [Fact]
    public void LeCepEValidaCamposSemInventarEndereco()
    {
        var registro = Ler(new[]
        {
            Feature("node/1", "Café Vitória", -12.5m, -38.5m, "40.020-000"),
            Feature("way/1", "Padaria", -12.5m, -38.5m, "40A20-000"),
            Feature("node/2", new string('a', 151), -12.5m, -38.5m, null),
            Feature("node/3", "Fora", 95, -38.5m, null)
        });

        Assert.Equal("40020000", registro[0].Local!.Cep);
        Assert.Null(registro[0].Local!.Endereco);
        Assert.Equal("OPENSTREETMAP", registro[0].Local!.Origem);
        Assert.Equal("001", registro[0].Local!.CodigoBairro);
        Assert.Null(registro[0].Local!.UsuarioId);
        Assert.Null(registro[1].Local!.Cep);
        Assert.Single(registro[1].Avisos);
        Assert.Null(registro[2].Local);
        Assert.Null(registro[3].Local);
    }

    [Fact]
    public async Task DryRunComBancoPreservaComunidadeEDetectaReimportacaoERevisoes()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Locais.AddRange(
            new Local { Nome = "Café Vitória", Categoria = "Outra", Latitude = -12.5m, Longitude = -38.5m, UsuarioId = 9 },
            new Local { Nome = "Já importado", OsmTipo = "way", OsmId = 42, Origem = "OPENSTREETMAP", Ativo = false });
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        var analise = new AnaliseOsm(Ler(new[]
        {
            Feature("node/42", "CAFÉ---VITORIA", -12.5m, -38.50010m, null),
            Feature("way/42", "Café Vitória", -12.5m, -38.5m, null),
            Feature("relation/7", "Fora do bairro", 0, 0, null)
        }));
        var banco = new BancoImportador(db);
        analise.VerificarBanco(await banco.ConsultarSomenteLeituraAsync(analise.Resultados, default));
        foreach (var registro in analise.Resultados)
            AnaliseOsm.Decidir(registro, new HashSet<ChaveOsm>());

        Assert.True(analise.BancoVerificado);
        Assert.Equal("RevisarDuplicidade", analise.Resultados[0].Situacao);
        Assert.Single(analise.Resultados[0].DuplicadosArquivo);
        Assert.Single(analise.Resultados[0].DuplicadosBanco);
        Assert.Equal("JaImportado", analise.Resultados[1].Situacao);
        Assert.Equal("RevisarBairro", analise.Resultados[2].Situacao);
        Assert.Equal(2, await db.Locais.CountAsync());
        var comunidade = await db.Locais.SingleAsync(local => local.Origem == "COMUNIDADE");
        Assert.Equal(9, comunidade.UsuarioId);
        Assert.Equal("Café Vitória", comunidade.Nome);
    }

    [Fact]
    public void RevisaoSoAceitaDuplicidadesValidasComChavesDistintas()
    {
        var analise = new AnaliseOsm(Ler(new[]
        {
            Feature("node/1", "Café Vitória", -12.5m, -38.5m, null),
            Feature("way/2", "Café Vitória", -12.5m, -38.5m, null),
            Feature("way/3", "Outra loja", -12.5m, -38.51m, null),
            Feature("way/3", "Outro restaurante", -12.5m, -38.52m, null)
        }));
        var aprovados = new HashSet<ChaveOsm> { new("node", 1), new("way", 3) };
        foreach (var registro in analise.Resultados)
            AnaliseOsm.Decidir(registro, aprovados);

        Assert.Equal("Apto", analise.Resultados[0].Situacao);
        Assert.Equal("RevisarDuplicidade", analise.Resultados[1].Situacao);
        Assert.All(analise.Resultados.Skip(2), r => Assert.Equal("RevisarChaveRepetida", r.Situacao));
    }

    [Fact]
    public async Task ApiGravaBairroCalculadoEmVezDoEnviadoPeloCliente()
    {
        using var app = new ApiDeTeste();
        using var client = app.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", app.Services.GetRequiredService<JwtService>().Gerar(1).AccessToken);
        var resposta = await client.PostAsJsonAsync("/api/locais", new
        {
            nome = "Ponto de teste", tipo = "PontoSensorial", categoria = "Lazer",
            latitude = -13.0066865m, longitude = -38.5245211m, bairro = "Bairro inventado", codigoBairro = "123"
        });

        Assert.Equal(HttpStatusCode.Created, resposta.StatusCode);
        var local = (await resposta.Content.ReadFromJsonAsync<LocalResposta>())!;
        Assert.Equal("Barra", local.Bairro);
        Assert.NotNull(local.CodigoBairro);
        Assert.NotEqual("123", local.CodigoBairro);
    }

    private static object Feature(string id, string nome, decimal lat, decimal lng, string? cep) => new
    {
        id, type = "Feature", geometry = new { type = "Point", coordinates = new[] { lng, lat } },
        properties = new Dictionary<string, object?> { ["name"] = nome, ["addr:postcode"] = cep }
    };

    private static IReadOnlyList<RegistroOsm> Ler(object[] features)
    {
        var geojson = System.Text.Json.JsonSerializer.Serialize(new { type = "FeatureCollection", features });
        using var entrada = new MemoryStream(Encoding.UTF8.GetBytes(geojson));
        return DadosOsm.Ler(entrada, GeografiaFixture());
    }

    private static GeografiaSalvador GeografiaFixture()
    {
        using var entrada = new StringReader("""
        {
          "type":"FeatureCollection",
          "features":[
            {"type":"Feature","properties":{"CD_BAIRRO":"002","NM_BAIRRO":"Segunda"},
             "geometry":{"type":"MultiPolygon","coordinates":[
                [[[-38,-13],[-37,-13],[-37,-12],[-38,-12],[-38,-13]]],
                [[[-36,-11],[-35,-11],[-35,-10],[-36,-10],[-36,-11]]]
             ]}},
            {"type":"Feature","properties":{"CD_BAIRRO":"001","NM_BAIRRO":"Primeira"},
             "geometry":{"type":"Polygon","coordinates":[[[-39,-13],[-38,-13],[-38,-12],[-39,-12],[-39,-13]]]}}
          ]
        }
        """);
        return GeografiaSalvador.Carregar(entrada);
    }
}
