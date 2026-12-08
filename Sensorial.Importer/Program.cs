using System.Data.Common;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Sensorial.Data;
using Sensorial.Services;

namespace Sensorial.Importer;

internal static class ExecutarImportacao
{
    public static async Task<int> Main(string[] args)
    {
        if (args.Length == 0 || args is ["--help"])
        {
            Console.WriteLine("Uso: Sensorial.Importer --dry-run|--import [--aprovados arquivo.txt] [--output diretorio]");
            return 0;
        }

        try
        {
            var modo = args[0];
            if (modo is not ("--dry-run" or "--import"))
                throw new ArgumentException();
            var diretorio = "relatorios-osm";
            string? revisao = null;
            for (var i = 1; i < args.Length; i += 2)
            {
                if (i + 1 >= args.Length || args[i + 1].StartsWith("--", StringComparison.Ordinal))
                    throw new ArgumentException();
                switch (args[i])
                {
                    case "--aprovados": revisao = args[i + 1]; break;
                    case "--output": diretorio = args[i + 1]; break;
                    default: throw new ArgumentException();
                }
            }

            var aprovados = new HashSet<ChaveOsm>();
            if (revisao is not null)
            {
                foreach (var linha in File.ReadLines(revisao).Select(l => l.Trim()))
                {
                    if (linha.Length == 0 || linha.StartsWith('#'))
                        continue;
                    aprovados.Add(ChaveOsm.Ler(linha) ?? throw new InvalidDataException("Chave inválida na lista de revisão."));
                }
            }

            var geografia = GeografiaSalvador.CarregarPadrao();
            using var arquivo = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "salvador_estabelecimentos.geojson"));
            var analise = new AnaliseOsm(DadosOsm.Ler(arquivo, geografia));
            var config = new ConfigurationBuilder().AddUserSecrets(typeof(ChaveOsm).Assembly, optional: true)
                .AddEnvironmentVariables().Build();
            var conexao = config.GetConnectionString("DefaultConnection");
            await using var db = string.IsNullOrWhiteSpace(conexao) ? null :
                new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(conexao).Options);
            var banco = db is null ? null : new BancoImportador(db);
            var estadoBanco = "Não verificado: conexão ausente.";
            if (banco is not null)
            {
                try
                {
                    analise.VerificarBanco(await banco.ConsultarSomenteLeituraAsync(analise.Resultados, default));
                    estadoBanco = "Verificado em transação somente leitura.";
                }
                catch (Exception ex) when (ex is DbException or TimeoutException or ArgumentException or InvalidOperationException)
                {
                    estadoBanco = "Não verificado: falha na conexão ou consulta.";
                }
            }

            foreach (var resultado in analise.Resultados)
                AnaliseOsm.Decidir(resultado, aprovados);

            var aptos = analise.Resultados.Count(r => r.Situacao == "Apto");
            var codigoSaida = 0;
            if (modo == "--import")
            {
                if (banco is null || !analise.BancoVerificado)
                {
                    Console.Error.WriteLine("Importação bloqueada: configure uma conexão válida em ConnectionStrings:DefaultConnection.");
                    codigoSaida = 1;
                }
                else if (aptos > 0)
                {
                    Console.Write($"{aptos} registros aptos. Digite IMPORTAR para confirmar a gravação: ");
                    if (Console.IsInputRedirected || Console.ReadLine() != "IMPORTAR")
                        Console.WriteLine("Gravação cancelada.");
                    else if (!await banco.InserirLotesAsync(analise, aprovados, default))
                    {
                        Console.Error.WriteLine("A importação foi interrompida. Consulte o relatório.");
                        codigoSaida = 1;
                    }
                }
            }
            else if (!analise.BancoVerificado)
            {
                Console.WriteLine("Verificação contra registros existentes não realizada. Aptidão provisória.");
            }

            var resultados = analise.Resultados;
            var validos = resultados.Where(r => r.Entrada.Local is not null).ToArray();
            var resumo = new
            {
                Modo = modo,
                BairrosNaBase = geografia.QuantidadeBairros,
                Total = resultados.Count,
                Validos = validos.Length,
                AptosAntesDaGravacao = aptos,
                Revisao = resultados.Count(r => r.Situacao.StartsWith("Revisar", StringComparison.Ordinal)),
                Invalidos = resultados.Count(r => r.Situacao == "Invalido"),
                SemBairro = validos.Count(r => r.Entrada.Local!.CodigoBairro is null),
                ComDuplicidadeArquivo = resultados.Count(r => r.DuplicadosArquivo.Count > 0),
                ComDuplicidadeBanco = analise.BancoVerificado ? resultados.Count(r => r.DuplicadosBanco.Count > 0) : (int?)null,
                JaImportados = analise.BancoVerificado ? resultados.Count(r => r.Situacao == "JaImportado") : (int?)null,
                Inseridos = resultados.Count(r => r.Situacao == "Inserido"),
                Banco = estadoBanco,
                AptidaoProvisoria = !analise.BancoVerificado,
                Creditos = "Bairros: IBGE. Estabelecimentos: © OpenStreetMap contributors (ODbL), via Overpass.",
                PorCategoria = validos.GroupBy(r => r.Entrada.Local!.Categoria).OrderBy(g => g.Key)
                    .ToDictionary(g => g.Key, g => g.Count()),
                PorBairro = validos.GroupBy(r => r.Entrada.Local!.Bairro ?? "Sem bairro").OrderBy(g => g.Key)
                    .ToDictionary(g => g.Key, g => g.Count())
            };

            var opcoes = new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true };
            Directory.CreateDirectory(diretorio);
            var caminho = Path.Combine(diretorio, "relatorio-osm.json");
            await using var saida = File.Create(caminho);
            await JsonSerializer.SerializeAsync(saida, new
            {
                Resumo = resumo,
                Registros = resultados.Select(r => new
                {
                    r.Entrada.Linha, OsmTipo = r.Entrada.Osm?.Tipo, OsmId = r.Entrada.Osm?.Id, r.Entrada.Nome,
                    r.Entrada.Latitude, r.Entrada.Longitude, r.Entrada.TagOriginal,
                    r.Entrada.Local?.Categoria, r.Entrada.Local?.Bairro,
                    r.Situacao, r.Motivos, r.Entrada.Avisos, r.DuplicadosArquivo, r.DuplicadosBanco
                })
            }, opcoes);
            Console.WriteLine(JsonSerializer.Serialize(resumo, opcoes));
            Console.WriteLine($"Relatório: {Path.GetFullPath(caminho)}");
            return codigoSaida;
        }
        catch (ArgumentException)
        {
            Console.Error.WriteLine("Argumentos inválidos. Use --help.");
            return 2;
        }
        catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException or Newtonsoft.Json.JsonException or UnauthorizedAccessException)
        {
            Console.Error.WriteLine("Não foi possível ler, validar ou gravar os arquivos. Confira o GeoJSON, a lista de revisão e o diretório de saída.");
            return 1;
        }
    }
}
