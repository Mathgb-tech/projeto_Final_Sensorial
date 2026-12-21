using System.Globalization;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Sensorial.Data;

namespace Sensorial.Seeder;

internal static class ExecutarSeeder
{
    public static async Task<int> Main(string[] args)
    {
        if (args is ["--help"])
        {
            Console.WriteLine("""
                Sensorial.Seeder [--dry-run|--insert|--cleanup] [--seed inteiro]
                                 [--limit 1..2000] [--reference-utc AAAA-MM-DD]
                Configure SENSORIAL_SEEDER_CONNECTION para um PostgreSQL isolado via loopback.
                --insert exige SENSORIAL_SEEDER_PASSWORD para as duas contas de cenários.
                """);
            return 0;
        }

        using var cancelamento = new CancellationTokenSource();
        Console.CancelKeyPress += (_, e) =>
        {
            e.Cancel = true;
            cancelamento.Cancel();
        };

        try
        {
            var agora = DateTime.UtcNow;
            var opcoes = OpcoesSeeder.Ler(args, agora);
            var conexao = OpcoesSeeder.ConexaoIsolada(Environment.GetEnvironmentVariable("SENSORIAL_SEEDER_CONNECTION"));
            var senha = Environment.GetEnvironmentVariable("SENSORIAL_SEEDER_PASSWORD");
            if (opcoes.Modo == ModoSeeder.Inserir &&
                (senha is null || senha.Length < 12 || senha.Contains('\0') || Encoding.UTF8.GetByteCount(senha) > 72))
                throw new ArgumentException("Configure SENSORIAL_SEEDER_PASSWORD com pelo menos 12 caracteres e até 72 bytes.");

            await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(conexao).Options);
            var relatorio = await new BancoSeeder(db).ExecutarAsync(opcoes, agora, senha, cancelamento.Token);
            Console.WriteLine(JsonSerializer.Serialize(relatorio, new JsonSerializerOptions(JsonSerializerDefaults.Web)
            {
                WriteIndented = true
            }));
            return 0;
        }
        catch (ArgumentException ex)
        {
            Console.Error.WriteLine(ex.Message);
            return 2;
        }
        catch (OperationCanceledException)
        {
            Console.Error.WriteLine("Execução cancelada.");
            return 1;
        }
        catch (Exception ex) when (ex is NpgsqlException or DbUpdateException or TimeoutException or InvalidOperationException)
        {
            Console.Error.WriteLine("Operação interrompida. Confira a conexão isolada, o esquema, as permissões e as contas reservadas.");
            return 1;
        }
    }
}

internal enum ModoSeeder { Simular, Inserir, Limpar }

internal record OpcoesSeeder(ModoSeeder Modo, int Semente, int Limite, DateTime Referencia)
{
    public static OpcoesSeeder Ler(string[] args, DateTime agora)
    {
        var modo = ModoSeeder.Simular;
        var semente = 42;
        var limite = 2000;
        var referencia = agora.Date;
        var vistos = new HashSet<string>(StringComparer.Ordinal);

        for (var i = 0; i < args.Length; i++)
        {
            var argumento = args[i];
            if (!vistos.Add(argumento))
                throw ArgumentosInvalidos();

            switch (argumento)
            {
                case "--dry-run" or "--insert" or "--cleanup" when i == 0:
                    modo = argumento switch
                    {
                        "--insert" => ModoSeeder.Inserir,
                        "--cleanup" => ModoSeeder.Limpar,
                        _ => ModoSeeder.Simular
                    };
                    break;
                case "--seed" when i + 1 < args.Length &&
                    int.TryParse(args[i + 1], NumberStyles.Integer, CultureInfo.InvariantCulture, out semente):
                    i++;
                    break;
                case "--limit" when i + 1 < args.Length &&
                    int.TryParse(args[i + 1], NumberStyles.None, CultureInfo.InvariantCulture, out limite) && limite is >= 1 and <= 2000:
                    i++;
                    break;
                case "--reference-utc" when i + 1 < args.Length &&
                    DateTime.TryParseExact(args[i + 1], "yyyy-MM-dd", CultureInfo.InvariantCulture,
                        DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out referencia) &&
                        referencia.Year >= 2000 && referencia <= agora.Date:
                    i++;
                    break;
                default:
                    throw ArgumentosInvalidos();
            }
        }

        if (modo == ModoSeeder.Limpar && args.Length != 1)
            throw ArgumentosInvalidos();

        return new(modo, semente, limite, referencia);
    }

    public static string ConexaoIsolada(string? valor)
    {
        const string mensagem = "Configure SENSORIAL_SEEDER_CONNECTION com host loopback e banco sensorial_teste_* ou sensorial_homologacao.";
        var conexao = new NpgsqlConnectionStringBuilder();
        try
        {
            conexao.ConnectionString = valor ?? "";
        }
        catch (ArgumentException)
        {
            throw new ArgumentException(mensagem);
        }
        if (conexao.Host is not ("localhost" or "127.0.0.1" or "::1") ||
            !(conexao.Database == "sensorial_homologacao" ||
              conexao.Database is { Length: > 16 } banco && banco.StartsWith("sensorial_teste_", StringComparison.Ordinal)) ||
            string.IsNullOrWhiteSpace(conexao.Username) || conexao.Multiplexing)
            throw new ArgumentException(mensagem);

        return conexao.ConnectionString;
    }

    private static ArgumentException ArgumentosInvalidos() => new("Argumentos inválidos. Use --help.");
}
