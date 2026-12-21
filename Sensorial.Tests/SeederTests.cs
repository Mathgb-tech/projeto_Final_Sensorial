using Microsoft.EntityFrameworkCore;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Models;
using Sensorial.Repositories;
using Sensorial.Seeder;
using Sensorial.Services;
using Xunit;

namespace Sensorial.Tests;

public class SeederTests
{
    private static readonly DateTime Agora = new(2026, 6, 17, 10, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void SimulaPorPadraoEExigeModoExplicitoParaEscrita()
    {
        Assert.Equal(ModoSeeder.Simular, OpcoesSeeder.Ler([], Agora).Modo);
        Assert.Equal(new(ModoSeeder.Inserir, 73, 500, Agora.Date),
            OpcoesSeeder.Ler(["--insert", "--seed", "73", "--limit", "500", "--reference-utc", "2026-06-17"], Agora));
        Assert.Equal(ModoSeeder.Limpar, OpcoesSeeder.Ler(["--cleanup"], Agora).Modo);
        Assert.Throws<ArgumentException>(() => OpcoesSeeder.Ler(["--dry-run", "--insert"], Agora));
        Assert.Throws<ArgumentException>(() => OpcoesSeeder.Ler(["--limit", "2001"], Agora));
        Assert.Throws<ArgumentException>(() => OpcoesSeeder.Ler(["--reference-utc", "2026-06-18"], Agora));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("Host=db.projeto.supabase.co;Database=sensorial_homologacao;Username=teste")]
    [InlineData("Host=127.0.0.1;Database=postgres;Username=teste")]
    [InlineData("Host=localhost,db.remoto;Database=sensorial_homologacao;Username=teste")]
    [InlineData("Database=sensorial_homologacao;Username=teste")]
    public void RejeitaConexoesSemIdentificacaoIsolada(string? conexao) =>
        Assert.Throws<ArgumentException>(() => OpcoesSeeder.ConexaoIsolada(conexao));

    [Fact]
    public void SelecionaComPrioridadeDiversidadeEControleMesmoComListaInvertida()
    {
        var locais = new[]
        {
            new LocalCandidato(1, "Outros", "Bairro A", true),
            new LocalCandidato(2, "Educação", "Bairro A", false),
            new LocalCandidato(3, "Educação", "Bairro A", false),
            new LocalCandidato(4, "Educação", "Bairro B", false),
            new LocalCandidato(5, "Saúde", "Bairro A", false),
            new LocalCandidato(6, "Saúde", "Bairro C", false)
        };
        var opcoes = new OpcoesSeeder(ModoSeeder.Simular, 42, 5, Agora.Date);
        var plano = PlanoSeeder.Criar(locais, opcoes, Agora);

        Assert.Equal(new[] { 2, 5, 4, 6, 3 }, plano.Select(x => x.Local.Id));
        Assert.Equal(3, plano.Select(l => l.Local.Bairro).Distinct().Count());
        Assert.All(plano, l => Assert.NotNull(l.Cenario));
        Assert.Empty(plano[0].Avaliacoes);
        Assert.Equal(plano.Select(x => x.Local), PlanoSeeder.Criar(locais.Reverse(), opcoes, Agora).Select(x => x.Local));
    }

    [Fact]
    public void GeraMassaReprodutivelComLimiteVariacaoENulosValidos()
    {
        var locais = Enumerable.Range(1, 2100).Select(i => new LocalCandidato(i, "Alimentação", "A", false)).ToArray();
        var opcoes = new OpcoesSeeder(ModoSeeder.Simular, 123, 2000, Agora.Date);
        var plano = PlanoSeeder.Criar(locais, opcoes, Agora);
        var avaliacoes = plano.SelectMany(l => l.Avaliacoes).ToArray();
        var visitas = avaliacoes.Select(a => (a.UsuarioId, a.DataVisita, a.NivelIluminacao)).ToArray();

        Assert.Equal(2000, plano.Length);
        Assert.InRange(avaliacoes.Length / 1999d, 4.85, 5.15);
        Assert.Equal(avaliacoes.Length, avaliacoes.Select(a => (a.UsuarioId, a.LocalId)).Distinct().Count());
        Assert.Equal(visitas, PlanoSeeder.Criar(locais.Reverse(), opcoes, Agora)
            .SelectMany(l => l.Avaliacoes).Select(a => (a.UsuarioId, a.DataVisita, a.NivelIluminacao)));
        Assert.NotEqual(visitas[0], PlanoSeeder.Criar(locais, opcoes with { Semente = 124 }, Agora)
            .SelectMany(l => l.Avaliacoes).Select(a => (a.UsuarioId, a.DataVisita, a.NivelIluminacao)).First());
        Assert.Contains(avaliacoes, a => a.NivelIluminacao is null && a.NivelRuido.HasValue);
        Assert.Contains(avaliacoes, a => a.LuzesPiscantes == true);
        Assert.Contains(avaliacoes, a => a.LuzesPiscantes == false);
        Assert.Contains(avaliacoes, a => a.EspacoTranquilo == true);
        Assert.Contains(avaliacoes, a => a.EspacoTranquilo == false);
        Assert.All(plano.Skip(1), l => Assert.InRange(l.Avaliacoes.Length, 3, 7));
        Assert.All(avaliacoes, a =>
        {
            Assert.Equal(PlanoSeeder.Comentario, a.Comentario);
            Assert.True(a.DataVisita < a.DataRegistro && a.DataRegistro == Agora);
            var intensidades = new[] { a.NivelRuido, a.NivelIluminacao, a.NivelAglomeracao, a.NivelOdores };
            Assert.All(intensidades.OfType<short>(), n => Assert.InRange(n, 1, 5));
            Assert.True(intensidades.Any(n => n.HasValue) || a.LuzesPiscantes.HasValue || a.EspacoTranquilo.HasValue);
        });
    }

    [SeederPostgresFact]
    public async Task SimulaInsereClassificaEApagaSomenteRegistrosMarcadosNoPostgres()
    {
        var conexao = OpcoesSeeder.ConexaoIsolada(Environment.GetEnvironmentVariable(SeederPostgresFactAttribute.Variavel));
        Assert.Equal("sensorial_teste_seeder", new Npgsql.NpgsqlConnectionStringBuilder(conexao).Database);
        var config = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(conexao).Options;
        await using var db = new AppDbContext(config);
        Assert.False(await db.Locais.AnyAsync());

        var locais = Enumerable.Range(1, 10).Select(i => new Local
        {
            Nome = $"Local fictício {i}", Categoria = i % 2 == 0 ? "Educação" : "Lazer",
            Bairro = $"Bairro fictício {i % 3}", Tipo = i == 10 ? "PontoSensorial" : "Estabelecimento",
            Ativo = i != 9, DataCadastro = Agora, DataAtualizacao = Agora
        }).ToArray();
        var terceiro = AvaliacoesTests.NovoUsuario("Autor fora do Seeder");
        db.AddRange(locais);
        db.Add(terceiro);
        db.Avaliacoes.Add(new Avaliacao
        {
            Local = locais[0], Usuario = terceiro, NivelRuido = 3, Comentario = PlanoSeeder.Comentario,
            DataVisita = Agora.AddDays(-1), DataRegistro = Agora
        });
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        var opcoes = new OpcoesSeeder(ModoSeeder.Simular, 42, 8, Agora.Date);
        var banco = new BancoSeeder(db);
        var plano = await banco.ExecutarAsync(opcoes, Agora, null);
        Assert.Equal(8, plano.Locais);
        Assert.Equal(5, plano.Cenarios.Length);
        Assert.DoesNotContain(plano.Cenarios, c => c.LocalId == locais[0].Id);
        Assert.Equal(1, await db.Usuarios.CountAsync());
        Assert.Equal(1, await db.Avaliacoes.CountAsync());

        var insercao = opcoes with { Modo = ModoSeeder.Inserir };
        const string senha = "Senha ficticia do cenario";
        await using var outroDb = new AppDbContext(config);
        var execucoes = await Task.WhenAll(banco.ExecutarAsync(insercao, Agora, senha),
            new BancoSeeder(outroDb).ExecutarAsync(insercao, Agora, senha));
        var inserido = Assert.Single(execucoes, r => r.Estado == "Inserção concluída");
        Assert.Single(execucoes, r => r.Estado.StartsWith("Dados sintéticos já existentes", StringComparison.Ordinal));
        Assert.Equal(plano.Avaliacoes, inserido.Avaliacoes);
        Assert.Equal(plano.PorCategoria, inserido.PorCategoria);
        Assert.Equal(plano.Cenarios, inserido.Cenarios);
        Assert.Equal(10, await db.Usuarios.CountAsync());
        Assert.Equal(inserido.Avaliacoes + 1, await db.Avaliacoes.CountAsync());
        Assert.False(await db.Avaliacoes.AnyAsync(a => a.LocalId == locais[8].Id || a.LocalId == locais[9].Id));

        var perfilRuido = await db.Usuarios.SingleAsync(u => u.Email == PlanoSeeder.Contas[7].Email);
        var perfilIluminacao = await db.Usuarios.SingleAsync(u => u.Email == PlanoSeeder.Contas[8].Email);
        Assert.True(BCrypt.Net.BCrypt.Verify(senha, perfilRuido.SenhaHash));
        var recomendacao = new RecomendacaoService(new LocalRepository(db), new UsuarioRepository(db));
        var cenarios = inserido.Cenarios.ToDictionary(c => c.LocalId, c => c.Cenario);
        foreach (var perfil in new[] { perfilRuido, perfilIluminacao })
        {
            var encontrados = (await recomendacao.ListarAsync(perfil.Id, new FiltroLocais(), default))
                .Where(r => cenarios.ContainsKey(r.Local.Id)).ToArray();
            Assert.Equal(new decimal?[] { 100, 50, 0, null, null }, encontrados.Select(r => r.Compatibilidade));
            Assert.Equal(encontrados.Select(r => r.Compatibilidade), encontrados.Select(r => (decimal?)
                (perfil.Id == perfilRuido.Id ? cenarios[r.Local.Id].PerfilRuido : cenarios[r.Local.Id].PerfilIluminacao)));
            Assert.Equal(0, encontrados.Single(r => r.Local.Id == inserido.Cenarios[0].LocalId).Local.TotalAvaliacoes);
            Assert.Equal(5, encontrados.Single(r => r.Local.Id == inserido.Cenarios[^1].LocalId).Local.TotalAvaliacoes);
        }

        // Uma avaliação manual de conta fictícia e um local com autoria fictícia devem permanecer.
        db.Avaliacoes.Add(new Avaliacao { LocalId = locais[0].Id, UsuarioId = perfilRuido.Id,
            DataVisita = Agora.AddDays(-1), DataRegistro = Agora, NivelRuido = 2 });
        var autoria = await db.Locais.SingleAsync(l => l.Id == locais[9].Id);
        autoria.UsuarioId = perfilIluminacao.Id;
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        var limpeza = await banco.ExecutarAsync(opcoes with { Modo = ModoSeeder.Limpar }, Agora, null);
        Assert.Equal(inserido.Avaliacoes, limpeza.Avaliacoes);
        Assert.Equal(7, limpeza.Usuarios);
        Assert.Equal(2, await db.Avaliacoes.CountAsync());
        Assert.Equal(3, await db.Usuarios.CountAsync());
        Assert.Equal(10, await db.Locais.CountAsync());
        Assert.Equal(perfilIluminacao.Id, (await db.Locais.FindAsync(locais[9].Id))!.UsuarioId);
        Assert.Equal(0, (await banco.ExecutarAsync(opcoes with { Modo = ModoSeeder.Limpar }, Agora, null)).Avaliacoes);
    }
}

public sealed class SeederPostgresFactAttribute : FactAttribute
{
    public const string Variavel = "SENSORIAL_SEEDER_TEST_POSTGRES";

    public SeederPostgresFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(Variavel)))
            Skip = $"Configure {Variavel} com o banco vazio sensorial_teste_seeder em um PostgreSQL local descartável.";
    }
}
