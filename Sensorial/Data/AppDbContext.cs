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

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.HasDefaultSchema("public");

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
                entity.HasKey(a => a.UsuarioId);

                entity.Property(a => a.UsuarioId).HasColumnName("id");

                entity.Property(a => a.UsuarioId)
                    .HasColumnName("usuario_id");

                entity.Property(a => a.LocalId)
                    .HasColumnName("local_id");

                entity.Property(a => a.NivelRuido)
                    .HasColumnName("nivel_ruido");

                entity.Property(a => a.NivelIluminacao)
                    .HasColumnName("nivel_iluminacao");

                entity.Property(a => a.NivelAglomeracao)
                    .HasColumnName("nivel_aglomeracao");

                entity.Property(a => a.NivelOdores)
                    .HasColumnName("nivel_odores");

                entity.Property(a => a.LuzesPiscantes)
                    .HasColumnName("luzes_piscantes");

                entity.Property(a => a.EspacoTranquilo)
                    .HasColumnName("espaco_tranquilo");

                entity.Property(a => a.Comentario)
                    .HasColumnName("comentario");

                entity.Property(a => a.DataVisita)
                    .HasColumnName("data_visita");

                entity.Property(a => a.DataRegistro)
                    .HasColumnName("data_registro")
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