using NetTopologySuite.Geometries;
using NetTopologySuite.Index.Strtree;
using Sensorial.Models;
using Sensorial.Services;

namespace Sensorial.Importer;

public record CandidatoOsm(int? Linha, int? LocalId, ChaveOsm? Osm, string Nome, string Categoria, double DistanciaMetros);

public sealed class ResultadoOsm(RegistroOsm entrada)
{
    public RegistroOsm Entrada { get; } = entrada;
    public List<CandidatoOsm> DuplicadosArquivo { get; } = [];
    public List<CandidatoOsm> DuplicadosBanco { get; } = [];
    public List<string> Motivos { get; } = [.. entrada.Motivos];
    public string Situacao { get; set; } = "Apto";
}

public sealed class AnaliseOsm
{
    public IReadOnlyList<ResultadoOsm> Resultados { get; }
    public bool BancoVerificado { get; private set; }

    public AnaliseOsm(IReadOnlyList<RegistroOsm> registros)
    {
        Resultados = registros.Select(r => new ResultadoOsm(r)).ToArray();
        var chavesRepetidas = registros.Where(r => r.Osm.HasValue).GroupBy(r => r.Osm!.Value)
            .Where(grupo => grupo.Count() > 1).Select(grupo => grupo.Key).ToHashSet();
        var indice = new IndiceLocais(Resultados.Where(r => r.Entrada.Local is not null)
            .Select(r => (r.Entrada.Local!, (int?)r.Entrada.Linha)));

        foreach (var resultado in Resultados)
        {
            var registro = resultado.Entrada;
            if (registro.Local is null)
            {
                resultado.Situacao = "Invalido";
                continue;
            }

            resultado.DuplicadosArquivo.AddRange(indice.Comparar(registro.Local)
                .Where(item => item.Linha != registro.Linha));
            if (chavesRepetidas.Contains(registro.Osm!.Value))
            {
                resultado.Situacao = "RevisarChaveRepetida";
                resultado.Motivos.Add("O arquivo apresenta mais de um registro com a mesma chave OSM.");
            }
            if (registro.Local.CodigoBairro is null)
            {
                if (resultado.Situacao == "Apto") resultado.Situacao = "RevisarBairro";
                resultado.Motivos.Add("Coordenada fora dos polígonos conhecidos dos bairros.");
            }
        }
    }

    public void VerificarBanco(DadosBanco banco)
    {
        BancoVerificado = true;
        foreach (var resultado in Resultados)
            AtualizarBanco(resultado, banco);
    }

    public static void AtualizarBanco(ResultadoOsm resultado, DadosBanco banco)
    {
        if (resultado.Entrada.Local is null)
            return;

        resultado.DuplicadosBanco.Clear();
        resultado.DuplicadosBanco.AddRange(banco.Indice.Comparar(resultado.Entrada.Local)
            .Where(item => item.Osm != resultado.Entrada.Osm));
        if (banco.Chaves.Contains(resultado.Entrada.Osm!.Value))
        {
            resultado.Situacao = "JaImportado";
            resultado.Motivos.Add("A chave OSM já existe no banco.");
        }
    }

    public static void Decidir(ResultadoOsm resultado, IReadOnlySet<ChaveOsm> aprovados)
    {
        if (resultado.Situacao != "Apto")
            return;
        if (resultado.DuplicadosArquivo.Count == 0 && resultado.DuplicadosBanco.Count == 0)
            return;
        if (aprovados.Contains(resultado.Entrada.Osm!.Value))
        {
            resultado.Motivos.Add("Possível duplicidade aceita na revisão manual.");
            return;
        }
        resultado.Situacao = "RevisarDuplicidade";
        resultado.Motivos.Add("Há pelo menos um local semelhante a até 50 metros.");
    }
}

public sealed class DadosBanco(IReadOnlySet<ChaveOsm> chaves, IEnumerable<Local> locais)
{
    public IReadOnlySet<ChaveOsm> Chaves { get; } = chaves;
    public IndiceLocais Indice { get; } = new(locais.Select(local => (local, (int?)null)));
}

public sealed class IndiceLocais
{
    private readonly STRtree<(Local Local, int? Linha, string Nome)> indice = new();

    public IndiceLocais(IEnumerable<(Local Local, int? Linha)> locais)
    {
        foreach (var (local, linha) in locais)
            indice.Insert(new Envelope((double)local.Longitude, (double)local.Longitude,
                (double)local.Latitude, (double)local.Latitude), (local, linha, DuplicidadeLocal.Normalizar(local.Nome)));
        indice.Build();
    }

    public IReadOnlyList<CandidatoOsm> Comparar(Local local)
    {
        var (minLat, maxLat, minLng, maxLng) = DuplicidadeLocal.Limites(local.Latitude, local.Longitude);
        var vizinhos = minLng <= maxLng
            ? Consultar(minLng, maxLng, minLat, maxLat)
            : Consultar(minLng, 180, minLat, maxLat).Concat(Consultar(-180, maxLng, minLat, maxLat));
        var nome = DuplicidadeLocal.Normalizar(local.Nome);
        var categoria = DuplicidadeLocal.Normalizar(local.Categoria);

        return vizinhos.Where(v => DuplicidadeLocal.NomesSemelhantes(nome, v.Nome))
            .Select(v => (v.Local, v.Linha, Distancia: DuplicidadeLocal.Distancia(
                local.Latitude, local.Longitude, v.Local.Latitude, v.Local.Longitude)))
            .Where(v => v.Distancia <= DuplicidadeLocal.RaioMetros)
            .OrderBy(v => v.Distancia)
            .ThenByDescending(v => DuplicidadeLocal.Normalizar(v.Local.Categoria) == categoria)
            .ThenBy(v => v.Linha ?? v.Local.Id)
            .Select(v => new CandidatoOsm(v.Linha, v.Linha is null ? v.Local.Id : null,
                v.Local.OsmId is long id && v.Local.OsmTipo is string tipo ? new ChaveOsm(tipo, id) : null,
                v.Local.Nome, v.Local.Categoria, Math.Round(v.Distancia, 2))).ToArray();
    }

    private IEnumerable<(Local Local, int? Linha, string Nome)> Consultar(
        decimal minLng, decimal maxLng, decimal minLat, decimal maxLat) =>
        indice.Query(new Envelope((double)minLng, (double)maxLng, (double)minLat, (double)maxLat));
}
