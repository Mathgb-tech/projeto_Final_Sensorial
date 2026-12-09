using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Models;
using Xunit;

namespace Sensorial.Tests;

public class AvaliacoesPostgresTests
{
    [Fact]
    public void MapeiaChaveIdentidadeEUnicidadeDeAutorELocal()
    {
        using var banco = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql().Options);
        var entidade = banco.Model.FindEntityType(typeof(Avaliacao))!;
        var chave = Assert.Single(entidade.FindPrimaryKey()!.Properties);
        Assert.Equal(nameof(Avaliacao.Id), chave.Name);
        Assert.Equal("id", chave.GetColumnName());
        Assert.Equal(NpgsqlValueGenerationStrategy.IdentityByDefaultColumn, chave.GetValueGenerationStrategy());
        Assert.Equal("usuario_id", entidade.FindProperty(nameof(Avaliacao.UsuarioId))!.GetColumnName());
        Assert.Contains(entidade.GetIndexes(), indice => indice.IsUnique &&
            indice.Properties.Select(p => p.Name).SequenceEqual([nameof(Avaliacao.UsuarioId), nameof(Avaliacao.LocalId)]));
    }

    [PostgresLocalFact]
    public async Task DisputaDeCriacaoRespeitaIdentidadeUnicidadeECalculaAgregadosEmSql()
    {
        var conexao = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable(PostgresLocalFactAttribute.Variavel));
        Assert.Contains(conexao.Host, new[] { "127.0.0.1", "localhost" });
        Assert.Equal("sensorial_teste_avaliacoes", conexao.Database);

        var barreira = new BarreiraDeInsercao();
        using var baseApp = new ApiDeTeste();
        using var app = baseApp.WithWebHostBuilder(builder => builder.ConfigureServices(services =>
        {
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
            services.AddDbContext<AppDbContext>(opcoes => opcoes.UseNpgsql(conexao.ConnectionString).AddInterceptors(barreira));
        }));
        var (autor, outro, osm, comunidade, _) = await AvaliacoesTests.Semear(app);
        using var primeira = AvaliacoesTests.CriarCliente(app, autor);
        using var segunda = AvaliacoesTests.CriarCliente(app, outro);
        using var publica = AvaliacoesTests.CriarCliente(app);
        var url = AvaliacoesTests.Url(osm);
        var entrada = new { nivelRuido = 2, nivelIluminacao = 5, luzesPiscantes = false, dataVisita = AvaliacoesTests.Visita };

        var disputa = await Task.WhenAll(primeira.PostAsJsonAsync(url, entrada), primeira.PostAsJsonAsync(url, entrada));
        using var sucesso = Assert.Single(disputa, r => r.StatusCode == HttpStatusCode.Created);
        using var conflito = Assert.Single(disputa, r => r.StatusCode == HttpStatusCode.Conflict);
        var criada = (await sucesso.Content.ReadFromJsonAsync<AvaliacaoPropria>())!;
        Assert.True(criada.Id > 0);
        Assert.Equal(AvaliacoesTests.VisitaUtc, criada.DataVisita);
        Assert.Equal(criada, await primeira.GetFromJsonAsync<AvaliacaoPropria>(url + "/minha"));
        Assert.Single((await publica.GetFromJsonAsync<AvaliacaoPublica[]>(url))!);

        using var outroLocal = await primeira.PostAsJsonAsync(AvaliacoesTests.Url(comunidade), entrada);
        Assert.Equal(HttpStatusCode.Created, outroLocal.StatusCode);
        using var outroAutor = await segunda.PostAsJsonAsync(url, new { nivelRuido = 5, luzesPiscantes = true, dataVisita = AvaliacoesTests.Visita });
        Assert.Equal(HttpStatusCode.Created, outroAutor.StatusCode);
        Assert.NotEqual(criada.Id, (await outroAutor.Content.ReadFromJsonAsync<AvaliacaoPropria>())!.Id);

        var perfil = (await publica.GetFromJsonAsync<PerfilSensorial>(AvaliacoesTests.Perfil(osm)))!;
        Assert.Equal(2, perfil.TotalAvaliacoes);
        Assert.Equal(new IntensidadeSensorial(3.5m, 2), perfil.Ruido);
        Assert.Equal(new IntensidadeSensorial(5m, 1), perfil.Iluminacao);
        Assert.Equal(new IntensidadeSensorial(null, 0), perfil.Aglomeracao);
        Assert.Equal(new FrequenciaSensorial(1, 1, 2, 50m), perfil.LuzesPiscantes);
        Assert.Equal(new FrequenciaSensorial(0, 0, 0, null), perfil.EspacoTranquilo);

        var listagem = (await publica.GetFromJsonAsync<LocalResposta[]>("/api/locais?nome=Local%20OSM"))!;
        Assert.Equal(2, listagem.Single(x => x.Id == osm).TotalAvaliacoes);
        Assert.Equal(2, (await publica.GetFromJsonAsync<LocalResposta>($"/api/locais/{osm}"))!.TotalAvaliacoes);

        using var edicao = await primeira.PutAsJsonAsync(url + "/minha",
            new { nivelRuido = 4, nivelIluminacao = 5, luzesPiscantes = false, dataVisita = AvaliacoesTests.Visita });
        Assert.Equal(HttpStatusCode.OK, edicao.StatusCode);
        var aposEdicao = (await publica.GetFromJsonAsync<PerfilSensorial>(AvaliacoesTests.Perfil(osm)))!;
        Assert.Equal(new IntensidadeSensorial(4.5m, 2), aposEdicao.Ruido);

        Assert.Equal(HttpStatusCode.NoContent, (await primeira.DeleteAsync(url + "/minha")).StatusCode);
        var aposExclusao = (await publica.GetFromJsonAsync<PerfilSensorial>(AvaliacoesTests.Perfil(osm)))!;
        Assert.Equal(1, aposExclusao.TotalAvaliacoes);
        Assert.Equal(new IntensidadeSensorial(null, 0), aposExclusao.Iluminacao);
    }

    private sealed class BarreiraDeInsercao : SaveChangesInterceptor
    {
        private readonly TaskCompletionSource liberada = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int insercoes;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData dados,
            InterceptionResult<int> resultado, CancellationToken ct = default)
        {
            if (dados.Context!.ChangeTracker.Entries<Avaliacao>().Any(e => e.State == EntityState.Added))
            {
                if (Interlocked.Increment(ref insercoes) == 2)
                    liberada.TrySetResult();

                await liberada.Task.WaitAsync(TimeSpan.FromSeconds(15), ct);
            }

            return resultado;
        }
    }
}

public sealed class PostgresLocalFactAttribute : FactAttribute
{
    public const string Variavel = "SENSORIAL_TEST_POSTGRES";

    public PostgresLocalFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(Variavel)))
            Skip = $"Configure {Variavel} com um PostgreSQL local e descartável.";
    }
}
