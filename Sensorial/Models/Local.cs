namespace Sensorial.Models
{
    public class Local
    {

        public int Id { get; set; }

        public string Nome { get; set; } = string.Empty;

        public string Tipo { get; set; } = string.Empty;

        public string Categoria { get; set; } = string.Empty;

        public string? Endereco { get; set; }

        public decimal Latitude { get; set; }

        public decimal Longitude { get; set; }

        public DateTime DataCadastro { get; set; }

        public string Origem { get; set; } = "COMUNIDADE";
        public long? OsmId { get; set; }
        public string? OsmTipo { get; set; }
        public int? UsuarioId { get; set; }
        public string? CodigoBairro { get; set; }
        public string? Bairro { get; set; }
        public string? Cep { get; set; }
        public string? Numero { get; set; }
        public string Cidade { get; set; } = "Salvador";
        public string Uf { get; set; } = "BA";
        public string? Descricao { get; set; }
        public bool Ativo { get; set; } = true;
        public DateTime DataAtualizacao { get; set; }

        public ICollection<Avaliacao> Avaliacoes { get; set; } = new List<Avaliacao>();

    }
}
