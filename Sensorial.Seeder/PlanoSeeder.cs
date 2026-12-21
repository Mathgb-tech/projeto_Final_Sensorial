using Sensorial.Models;

namespace Sensorial.Seeder;

internal record LocalCandidato(int Id, string Categoria, string? Bairro, bool TemAvaliacoes);
internal record Cenario(string Nome, short? Ruido, short? Iluminacao, short? Odores, int? PerfilRuido, int? PerfilIluminacao);
internal record LocalPlanejado(LocalCandidato Local, Cenario? Cenario, Avaliacao[] Avaliacoes);
internal record ContaSeeder(string Nome, string Email, short? Ruido = null, short? Iluminacao = null)
{
    public Usuario CriarUsuario(DateTime agora, string senha) => new()
    {
        Nome = Nome,
        Email = Email,
        SenhaHash = BCrypt.Net.BCrypt.HashPassword(senha),
        TipoPerfil = "NaoInformado",
        SensibilidadeRuido = Ruido,
        SensibilidadeIluminacao = Iluminacao,
        ConsentimentoPerfilEm = Ruido.HasValue || Iluminacao.HasValue ? agora : null,
        DataCadastro = agora
    };
}

internal static class PlanoSeeder
{
    public const string Comentario = "[Sensorial.Seeder v1] Avaliação simulada para homologação.";
    public const int QuantidadeAvaliadores = 7;

    public static readonly ContaSeeder[] Contas = [
        .. Enumerable.Range(1, QuantidadeAvaliadores).Select(n =>
            new ContaSeeder($"[TESTE Sensorial.Seeder] Avaliador {n}", $"seeder-avaliador-{n}@sensorial.invalid")),
        new("[TESTE Sensorial.Seeder] Perfil Ruído", "seeder-perfil-ruido@sensorial.invalid", Ruido: 5),
        new("[TESTE Sensorial.Seeder] Perfil Iluminação", "seeder-perfil-iluminacao@sensorial.invalid", Iluminacao: 5)
    ];

    private static readonly Cenario[] Cenarios = [
        new("Sem avaliações", null, null, null, null, null),
        new("Ruído baixo e iluminação alta", 1, 5, 1, 100, 0),
        new("Intensidades moderadas", 3, 3, 3, 50, 50),
        new("Ruído alto e iluminação baixa", 5, 1, 5, 0, 100),
        new("Dados insuficientes para ambos os perfis", null, null, 2, null, null)
    ];

    public static LocalPlanejado[] Criar(IEnumerable<LocalCandidato> locais, OpcoesSeeder opcoes, DateTime agora)
    {
        var aleatorio = new Random(opcoes.Semente);
        var selecionados = locais.GroupBy(l => l.TemAvaliacoes).OrderBy(g => g.Key)
            .SelectMany(prioridade => Intercalar(prioridade.GroupBy(l => l.Categoria, StringComparer.Ordinal)
                .OrderBy(g => g.Key, StringComparer.Ordinal)
                .Select(categoria => Intercalar(categoria.GroupBy(l => l.Bairro, StringComparer.Ordinal)
                    .OrderBy(g => g.Key, StringComparer.Ordinal).Select(bairro => bairro.OrderBy(l => l.Id))))))
            .Take(opcoes.Limite).ToArray();

        return selecionados.Select((local, indice) =>
        {
            var cenario = !local.TemAvaliacoes && indice < Cenarios.Length ? Cenarios[indice] : null;
            var quantidade = indice == 0 && cenario is not null ? 0 : cenario is not null ? 5 : aleatorio.Next(3, 8);
            // Os autores são índices do conjunto fictício até a persistência atribuir os IDs.
            var autores = Enumerable.Range(0, QuantidadeAvaliadores).ToArray();
            aleatorio.Shuffle(autores);
            var avaliacoes = autores.Take(quantidade)
                .Select(autor => GerarAvaliacao(local, autor, cenario, opcoes.Referencia, agora, aleatorio)).ToArray();
            return new LocalPlanejado(local, cenario, avaliacoes);
        }).ToArray();
    }

    private static IEnumerable<T> Intercalar<T>(IEnumerable<IEnumerable<T>> grupos)
    {
        var filas = new Queue<Queue<T>>(grupos.Select(g => new Queue<T>(g)));
        while (filas.TryDequeue(out var grupo))
        {
            yield return grupo.Dequeue();
            if (grupo.Count > 0)
                filas.Enqueue(grupo);
        }
    }

    private static Avaliacao GerarAvaliacao(LocalCandidato local, int autor, Cenario? cenario,
        DateTime referencia, DateTime agora, Random aleatorio)
    {
        // Valores hipotéticos para variar a massa de testes por categoria.
        var (ruido, iluminacao, aglomeracao, odores, piscantes, tranquilo) = local.Categoria.ToLowerInvariant() switch
        {
            "alimentação" => (4, 3, 4, 5, 12, 25),
            "comércio" => (3, 4, 4, 2, 35, 20),
            "saúde" => (2, 4, 2, 3, 5, 65),
            "educação" => (3, 3, 3, 1, 8, 50),
            "lazer" or "cultura" => (4, 3, 4, 2, 40, 35),
            "hospedagem" => (2, 2, 2, 2, 5, 75),
            _ => (3, 3, 3, 3, 18, 45)
        };

        short? Intensidade(int valor) => aleatorio.Next(10) == 0 ? null :
            (short)Math.Clamp(valor + aleatorio.Next(-1, 2), 1, 5);
        bool? Presenca(int chance) => aleatorio.Next(10) == 0 ? null : aleatorio.Next(100) < chance;

        return new Avaliacao
        {
            UsuarioId = autor,
            LocalId = local.Id,
            NivelRuido = cenario is null ? (short)Math.Clamp(ruido + aleatorio.Next(-1, 2), 1, 5) : cenario.Ruido,
            NivelIluminacao = cenario is null ? Intensidade(iluminacao) : cenario.Iluminacao,
            NivelAglomeracao = cenario is null ? Intensidade(aglomeracao) : cenario.Ruido,
            NivelOdores = cenario is null ? Intensidade(odores) : cenario.Odores,
            LuzesPiscantes = cenario is null ? Presenca(piscantes) : cenario.Ruido.HasValue ? false : null,
            EspacoTranquilo = cenario is null ? Presenca(tranquilo) : cenario.Ruido.HasValue ? cenario.Ruido <= 3 : null,
            Comentario = Comentario,
            DataVisita = referencia.AddDays(-aleatorio.Next(1, 181)).AddMinutes(aleatorio.Next(24 * 60)),
            DataRegistro = agora
        };
    }
}
