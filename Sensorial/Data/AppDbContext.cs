using Microsoft.EntityFrameworkCore;
using Sensorial.Models;

namespace Sensorial.Data
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options)
            : base(options)
        {
        }

        public DbSet<Usuario> Usuarios { get; set; }
        public DbSet<Local> Locais { get; set; }
        public DbSet<Avaliacao> Avaliacoes { get; set; }

        internal bool ModoDemonstracao { get; set; }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.HasDefaultSchema("public");
            modelBuilder.HasDbFunction(typeof(TextoBanco).GetMethod(nameof(TextoBanco.Traduzir))!)
                .HasName("translate").IsBuiltIn();

            // Usuario
            modelBuilder.Entity<Usuario>(entity =>
            {
                entity.ToTable("usuarios");
                entity.HasKey(u => u.Id);

                entity.Property(u => u.Id).HasColumnName("id");
                entity.Property(u => u.Nome).HasColumnName("nome");
                entity.Property(u => u.Email).HasColumnName("email");
                entity.Property(u => u.SenhaHash).HasColumnName("senha_hash");

                entity.Property(u => u.TipoPerfil)
                    .HasColumnName("tipo_perfil");

                entity.Property(u => u.NivelSuporte)
                    .HasColumnName("nivel_suporte");

                entity.Property(u => u.SensibilidadeRuido)
                    .HasColumnName("sensibilidade_ruido");

                entity.Property(u => u.SensibilidadeIluminacao)
                    .HasColumnName("sensibilidade_iluminacao");

                entity.Property(u => u.SensibilidadeAglomeracao)
                    .HasColumnName("sensibilidade_aglomeracao");

                entity.Property(u => u.SensibilidadeOdores)
                    .HasColumnName("sensibilidade_odores");

                entity.Property(u => u.SensibilidadeLuzesPiscantes)
                    .HasColumnName("sensibilidade_luzes_piscantes");

                entity.Property(u => u.ConsentimentoPerfilEm)
                    .HasColumnName("consentimento_perfil_em");

                entity.Property(u => u.DataCadastro)
                    .HasColumnName("data_cadastro")
                    .HasDefaultValueSql("NOW()");

                entity.HasIndex(u => u.Email).IsUnique();

                // Usa a versão de linha nativa do PostgreSQL para proteger alterações de consentimento.
                entity.Property<uint>("Versao").IsRowVersion();
            });

            // Local
            modelBuilder.Entity<Local>(entity =>
            {
                entity.ToTable("locais");
                entity.HasKey(l => l.Id);

                entity.Property(l => l.Id).HasColumnName("id");
                entity.Property(l => l.Nome).HasColumnName("nome");
                entity.Property(l => l.Tipo).HasColumnName("tipo");
                entity.Property(l => l.Categoria).HasColumnName("categoria");
                entity.Property(l => l.Endereco).HasColumnName("endereco");

                entity.Property(l => l.Origem).HasColumnName("origem").HasMaxLength(20).HasDefaultValue("COMUNIDADE");
                entity.Property(l => l.OsmId).HasColumnName("osm_id");
                entity.Property(l => l.OsmTipo).HasColumnName("osm_tipo").HasMaxLength(10);
                entity.Property(l => l.UsuarioId).HasColumnName("usuario_id");
                entity.Property(l => l.CodigoBairro).HasColumnName("codigo_bairro").HasMaxLength(20);
                entity.Property(l => l.Bairro).HasColumnName("bairro").HasMaxLength(150);
                entity.Property(l => l.Cep).HasColumnName("cep").HasMaxLength(8);
                entity.Property(l => l.Numero).HasColumnName("numero").HasMaxLength(20);
                entity.Property(l => l.Cidade).HasColumnName("cidade").HasMaxLength(100).HasDefaultValue("Salvador");
                entity.Property(l => l.Uf).HasColumnName("uf").HasColumnType("char(2)").HasDefaultValue("BA");
                entity.Property(l => l.Descricao).HasColumnName("descricao").HasMaxLength(500);
                entity.Property(l => l.Ativo).HasColumnName("ativo").HasDefaultValue(true).HasSentinel(true);
                entity.Property(l => l.DataAtualizacao).HasColumnName("data_atualizacao").HasDefaultValueSql("NOW()");

                entity.HasOne<Usuario>().WithMany().HasForeignKey(l => l.UsuarioId).OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(l => new { l.OsmTipo, l.OsmId }).IsUnique();

                entity.Property(l => l.Latitude)
                    .HasColumnName("latitude")
                    .HasPrecision(9, 6);

                entity.Property(l => l.Longitude)
                    .HasColumnName("longitude")
                    .HasPrecision(9, 6);

                entity.Property(l => l.DataCadastro)
                    .HasColumnName("data_cadastro")
                    .HasDefaultValueSql("NOW()");
            });

            // Avaliacao
            modelBuilder.Entity<Avaliacao>(entity =>
            {
                entity.ToTable("avaliacoes");
                entity.HasQueryFilter(DadosDemonstracao.FiltroAvaliacoes, a => ModoDemonstracao ||
                    a.Comentario != DadosDemonstracao.MarcadorAvaliacao ||
                    !DadosDemonstracao.EmailsAvaliadores.Contains(a.Usuario.Email));
                entity.HasKey(a => a.Id);

                entity.Property(a => a.Id).HasColumnName("id").UseIdentityByDefaultColumn();

                entity.Property(a => a.UsuarioId)
                    .HasColumnName("usuario_id");

                entity.Property(a => a.LocalId)
                    .HasColumnName("local_id");

                entity.Property(a => a.NivelRuido)
                    .HasColumnName("nivel_ruido").HasColumnType("smallint");

                entity.Property(a => a.NivelIluminacao)
                    .HasColumnName("nivel_iluminacao").HasColumnType("smallint");

                entity.Property(a => a.NivelAglomeracao)
                    .HasColumnName("nivel_aglomeracao").HasColumnType("smallint");

                entity.Property(a => a.NivelOdores)
                    .HasColumnName("nivel_odores").HasColumnType("smallint");

                entity.Property(a => a.LuzesPiscantes)
                    .HasColumnName("luzes_piscantes").HasColumnType("boolean");

                entity.Property(a => a.EspacoTranquilo)
                    .HasColumnName("espaco_tranquilo").HasColumnType("boolean");

                entity.Property(a => a.Comentario)
                    .HasColumnName("comentario").HasMaxLength(500);

                entity.Property(a => a.DataVisita)
                    .HasColumnName("data_visita").HasColumnType("timestamp with time zone");

                entity.Property(a => a.DataRegistro)
                    .HasColumnName("data_registro").HasColumnType("timestamp with time zone")
                    .HasDefaultValueSql("NOW()");

                // Relacionamento com Usuario
                entity.HasOne(a => a.Usuario)
                    .WithMany(u => u.Avaliacoes)
                    .HasForeignKey(a => a.UsuarioId)
                    .OnDelete(DeleteBehavior.NoAction);

                // Relacionamento com Local
                entity.HasOne(a => a.Local)
                    .WithMany(l => l.Avaliacoes)
                    .HasForeignKey(a => a.LocalId)
                    .OnDelete(DeleteBehavior.NoAction);

                // Uma avaliacao por usuario em cada local
                entity.HasIndex(a => new
                {
                    a.UsuarioId,
                    a.LocalId
                }).IsUnique();
            });
        }
    }
}