namespace Sensorial.Models
{
    public class Usuario
    {

        public int Id { get; set; }

        public string Nome { get; set; } = string.Empty;

        public string Email { get; set; } = string.Empty;

        public string SenhaHash { get; set; } = string.Empty;

        public string TipoPerfil { get; set; } = string.Empty;

        public short? NivelSuporte { get; set; }

        public short? SensibilidadeRuido { get; set; }

        public short? SensibilidadeIluminacao { get; set; }

        public short? SensibilidadeAglomeracao { get; set; }

        public short? SensibilidadeOdores { get; set; }

        public short? SensibilidadeLuzesPiscantes { get; set; }

        public DateTime? ConsentimentoPerfilEm { get; set; }

        public DateTime DataCadastro { get; set; }

        public ICollection<Avaliacao> Avaliacoes { get; set; } = new List<Avaliacao>();

    }
}
