namespace Sensorial.Models
{
    public class Avaliacao
    {

        public int Id { get; set; }

        public int UsuarioId { get; set; }

        public int LocalId { get; set; }

        public short? NivelRuido { get; set; }

        public short? NivelIluminacao { get; set; }

        public short? NivelAglomeracao { get; set; }

        public short? NivelOdores { get; set; }

        public bool? LuzesPiscantes { get; set; }

        public bool? EspacoTranquilo { get; set; }

        public string? Comentario { get; set; }

        public DateTime DataVisita { get; set; }

        public DateTime DataRegistro { get; set; }

        public Usuario Usuario { get; set; } = null!;

        public Local Local { get; set; } = null!;

    }
}
