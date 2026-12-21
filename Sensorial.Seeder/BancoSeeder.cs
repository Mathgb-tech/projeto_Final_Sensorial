using System.Data;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Sensorial.Data;
using Sensorial.Models;

namespace Sensorial.Seeder;

internal record DistribuicaoSeeder(string Categoria, int Locais, int Avaliacoes);
internal record CenarioSeeder(int LocalId, Cenario Cenario);
internal record RelatorioSeeder(string Estado, int Locais, int Usuarios, int Avaliacoes,
    DistribuicaoSeeder[] PorCategoria, CenarioSeeder[] Cenarios, int? Semente = null, DateTime? ReferenciaUtc = null, bool DemonstracaoRemota = false);

internal sealed class BancoSeeder(AppDbContext db)
{
    public async Task<RelatorioSeeder> ExecutarAsync(OpcoesSeeder opcoes, DateTime agora, string? senha, CancellationToken ct = default)
    {
        var simular = opcoes.Modo == ModoSeeder.Simular;
        await using var transacao = await db.Database.BeginTransactionAsync(
            simular ? IsolationLevel.RepeatableRead : IsolationLevel.ReadCommitted, ct);
        if (simular)
            await db.Database.ExecuteSqlRawAsync("SET TRANSACTION READ ONLY", ct);
        else
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(233092024, 2)", ct);

        var emails = PlanoSeeder.Contas.Select(c => c.Email).ToArray();
        // Durante a limpeza, impede novos vínculos enquanto verifica e remove os registros.
        if (opcoes.Modo == ModoSeeder.Limpar)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT id FROM public.usuarios WHERE lower(email) = ANY({emails}) ORDER BY id FOR UPDATE", ct);

        var cadastrados = await db.Usuarios.AsNoTracking().Where(u => emails.Contains(u.Email.ToLower()))
            .Select(u => new { u.Id, u.Email, u.Nome }).ToArrayAsync(ct);
        if (cadastrados.Any(u => !PlanoSeeder.Contas.Any(c => c.Email == u.Email && c.Nome == u.Nome)))
            throw new InvalidOperationException("Uma conta reservada já está ocupada.");

        var ids = cadastrados.Select(u => u.Id).Order().ToArray();
        var emailsAutores = emails.Take(PlanoSeeder.QuantidadeAvaliadores).ToArray();
        var idsAutores = cadastrados.Where(u => emailsAutores.Contains(u.Email)).Select(u => u.Id).ToArray();
        RelatorioSeeder relatorio;
        if (opcoes.Modo == ModoSeeder.Limpar)
            relatorio = await LimparAsync(ids, idsAutores, ct);
        else if (ids.Length > 0)
        {
            relatorio = await ResumoPersistidoAsync("Dados sintéticos já existentes; nenhuma inserção realizada.", ids, idsAutores, ct);
        }
        else
        {
            var locais = await db.Locais.AsNoTracking().Where(l => l.Ativo && l.Tipo == "Estabelecimento")
                .Select(l => new LocalCandidato(l.Id, l.Categoria, l.Bairro, l.Avaliacoes.Any())).ToArrayAsync(ct);
            var plano = PlanoSeeder.Criar(locais, opcoes, agora);
            var avaliacoes = plano.SelectMany(l => l.Avaliacoes).ToArray();
            var quantidadeContas = avaliacoes.Length > 0 ? PlanoSeeder.Contas.Length : 0;

            if (!simular && quantidadeContas > 0)
                await InserirAsync(avaliacoes, agora, senha!, ct);

            relatorio = new(simular ? "Dry-run" : "Inserção concluída",
                plano.Length, quantidadeContas, avaliacoes.Length,
                Distribuir(plano.Select(l => (l.Local.Categoria, l.Avaliacoes.Length))),
                plano.Where(l => l.Cenario is not null).Select(l => new CenarioSeeder(l.Local.Id, l.Cenario!)).ToArray(),
                opcoes.Semente, opcoes.Referencia);
        }

        await transacao.CommitAsync(ct);
        return relatorio;
    }

    private async Task InserirAsync(Avaliacao[] avaliacoes, DateTime agora, string senha, CancellationToken ct)
    {
        var senhaAvaliadores = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var contas = PlanoSeeder.Contas.Select((conta, indice) =>
            conta.CriarUsuario(agora, indice < PlanoSeeder.QuantidadeAvaliadores ? senhaAvaliadores : senha)).ToArray();
        db.Usuarios.AddRange(contas);
        await db.SaveChangesAsync(ct);

        foreach (var lote in avaliacoes.Chunk(250))
        {
            foreach (var avaliacao in lote)
                avaliacao.UsuarioId = contas[avaliacao.UsuarioId].Id;
            db.Avaliacoes.AddRange(lote);
            await db.SaveChangesAsync(ct);
            db.ChangeTracker.Clear();
        }
    }

    private IQueryable<Avaliacao> TodasAvaliacoes => db.Avaliacoes.IgnoreQueryFilters([DadosDemonstracao.FiltroAvaliacoes]);

    private IQueryable<Avaliacao> AvaliacoesMarcadas(int[] ids) =>
        TodasAvaliacoes.Where(a => ids.Contains(a.UsuarioId) && a.Comentario == PlanoSeeder.Comentario);

    private async Task<RelatorioSeeder> ResumoPersistidoAsync(string estado, int[] ids, int[] idsAutores, CancellationToken ct)
    {
        var locais = await AvaliacoesMarcadas(idsAutores)
            .GroupBy(a => new { a.LocalId, a.Local.Categoria })
            .Select(g => new { g.Key.Categoria, Avaliacoes = g.Count() }).ToArrayAsync(ct);
        return new(estado, locais.Length, ids.Length, locais.Sum(l => l.Avaliacoes),
            Distribuir(locais.Select(l => (l.Categoria, l.Avaliacoes))), []);
    }

    private async Task<RelatorioSeeder> LimparAsync(int[] ids, int[] idsAutores, CancellationToken ct)
    {
        var resumo = await ResumoPersistidoAsync("Limpeza concluída", ids, idsAutores, ct);
        var avaliacoes = await AvaliacoesMarcadas(idsAutores).ExecuteDeleteAsync(ct);
        var usuarios = await db.Usuarios.Where(u => ids.Contains(u.Id) && !TodasAvaliacoes.Any(a => a.UsuarioId == u.Id) &&
            !db.Locais.Any(l => l.UsuarioId == u.Id)).ExecuteDeleteAsync(ct);
        return resumo with
        {
            Estado = usuarios == ids.Length ? resumo.Estado : "Limpeza concluída; contas com vínculos preservadas.",
            Usuarios = usuarios,
            Avaliacoes = avaliacoes
        };
    }

    private static DistribuicaoSeeder[] Distribuir(IEnumerable<(string Categoria, int Avaliacoes)> locais) =>
        locais.GroupBy(l => l.Categoria).OrderBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => new DistribuicaoSeeder(g.Key, g.Count(), g.Sum(l => l.Avaliacoes))).ToArray();
}
