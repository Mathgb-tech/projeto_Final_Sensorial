using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;
using Sensorial.Data;
using Sensorial.DTOs;
using Xunit;
using Xunit.Abstractions;
using static Sensorial.Tests.RecomendacoesTests;

namespace Sensorial.Tests;

public class RecomendacoesPostgresTests(ITestOutputHelper saida)
{
    [PostgresLocalFact]
    public async Task OrdenaAntesDePaginarEExecutaAgregacaoFiltradaNumConjuntoDeOitoMilLocais()
    {
        var conexao = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable(PostgresLocalFactAttribute.Variavel));
        Assert.Contains(conexao.Host, new[] { "127.0.0.1", "localhost" });
        Assert.Equal("sensorial_teste_avaliacoes", conexao.Database);

        var captura = new CapturaSql();
        using var baseApp = new ApiDeTeste();
        using var app = baseApp.WithWebHostBuilder(builder => builder.ConfigureServices(services =>
        {
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
            services.AddDbContext<AppDbContext>(opcoes => opcoes.UseNpgsql(conexao.ConnectionString).AddInterceptors(captura));
        }));
        var categoria = "Lote " + Guid.NewGuid().ToString("N");
        var avaliador = UsuarioComPerfil("Pessoa fictícia", ruido: 5);
        var outro = AvaliacoesTests.NovoUsuario("Autor fictício");
        var primeiro = NovoLocal("Z Café Empatado", categoria);
        var segundo = NovoLocal("Z Café Empatado", categoria);
        var poucasRespostas = NovoLocal("A Café uma resposta", categoria);
        var menorIndice = NovoLocal("A Café ruidoso", categoria);
        var incompleto = NovoLocal("A Café parcial", categoria);
        var inativo = NovoLocal("A Café inativo", categoria);
        inativo.Ativo = false;
        var fora = NovoLocal("A Café fora", categoria);
        fora.Latitude = -12;
        var outroTipo = NovoLocal("A Café ponto", categoria);
        outroTipo.Tipo = "PontoSensorial";

        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.AddRange(avaliador, outro, primeiro, segundo, poucasRespostas, menorIndice, incompleto, inativo, fora, outroTipo);
            await db.SaveChangesAsync();
            db.Avaliacoes.AddRange(NovaAvaliacao(primeiro, avaliador, 2), NovaAvaliacao(primeiro, outro, 2),
                NovaAvaliacao(segundo, avaliador, 2), NovaAvaliacao(segundo, outro, 2),
                NovaAvaliacao(poucasRespostas, avaliador, 2), NovaAvaliacao(menorIndice, avaliador, 5),
                NovaAvaliacao(incompleto, avaliador, luzes: false), NovaAvaliacao(inativo, avaliador, 1),
                NovaAvaliacao(fora, avaliador, 1), NovaAvaliacao(outroTipo, avaliador, 1));
            await db.SaveChangesAsync();
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO locais (nome, tipo, categoria, latitude, longitude, bairro, cep, endereco)
                SELECT 'Café regional ' || n, 'Estabelecimento', {categoria}, -13, -38,
                       'Bairro fictício', '40000000', 'Rua Fictícia'
                FROM generate_series(1,8000) AS n
                """);
            await db.Database.ExecuteSqlRawAsync("ANALYZE locais, avaliacoes");
        }

        using var cliente = AvaliacoesTests.CriarCliente(app, avaliador.Id);
        var filtro = "?categoria=" + Uri.EscapeDataString(categoria.ToUpperInvariant()) +
            "&nome=cafe&bairro=ficticio&endereco=rua&cep=40000-000&tipo=Estabelecimento" +
            "&latitudeMin=-13&latitudeMax=-13&longitudeMin=-38&longitudeMax=-38";
        captura.Comandos.Clear();
        var pagina1 = await Consultar(cliente, filtro + "&pagina=1&limite=2");
        Assert.Equal(new[] { primeiro.Id, segundo.Id }.Order(), pagina1.Select(x => x.Local.Id));
        Assert.Equal(2, captura.Comandos.Count);
        using var comando = captura.Consulta ?? throw new InvalidOperationException("Consulta ordenada não capturada.");
        var sql = captura.Comandos[1];
        Assert.Contains("LEFT JOIN", sql);
        Assert.Contains("GROUP BY", sql);
        Assert.Contains("avg(", sql, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("ORDER BY", sql);
        Assert.Contains("LIMIT", sql);
        Assert.Contains("comentario", sql);
        Assert.DoesNotContain("senha_hash", sql);
        Assert.DoesNotContain("senha_hash", captura.Comandos[0]);
        await using (var banco = new NpgsqlConnection(conexao.ConnectionString))
        {
            await banco.OpenAsync();
            comando.Connection = banco;
            comando.CommandText = "EXPLAIN (ANALYZE, BUFFERS) " + sql;
            await using var leitura = await comando.ExecuteReaderAsync();
            while (await leitura.ReadAsync())
                saida.WriteLine(leitura.GetString(0));
        }

        Assert.All(pagina1, x =>
        {
            Assert.Equal(75m, x.Compatibilidade);
            Assert.Equal(2, x.RespostasPorCaracteristica["ruido"]);
        });
        var pagina2 = await Consultar(cliente, filtro + "&pagina=2&limite=2");
        Assert.Equal(new[] { poucasRespostas.Id, menorIndice.Id }, pagina2.Select(x => x.Local.Id));
        var pagina3 = await Consultar(cliente, filtro + "&pagina=3&limite=2");
        Assert.All(pagina3, x => Assert.Null(x.Compatibilidade));
        Assert.StartsWith("A Café", (await cliente.GetFromJsonAsync<LocalResposta[]>("/api/locais" + filtro + "&limite=1"))![0].Nome);
        using var invalida = await cliente.GetAsync(Url + "?minLat=0");
        Assert.Equal(HttpStatusCode.BadRequest, invalida.StatusCode);
        Assert.True(invalida.Headers.CacheControl!.NoStore);
    }

    private sealed class CapturaSql : DbCommandInterceptor
    {
        public List<string> Comandos { get; } = [];
        public NpgsqlCommand? Consulta { get; private set; }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,
            CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Comandos.Add(command.CommandText);
            if (Consulta is null && command.CommandText.Contains("GROUP BY"))
                Consulta = ((NpgsqlCommand)command).Clone();
            return ValueTask.FromResult(result);
        }
    }
}
