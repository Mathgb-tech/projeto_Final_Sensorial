using Microsoft.EntityFrameworkCore;
using Npgsql;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Models;

namespace Sensorial.Repositories;

public interface IUsuarioRepository
{
    Task<PerfilParaRecomendacao?> BuscarPerfilParaRecomendacaoAsync(int id, CancellationToken ct);
    Task<Usuario?> BuscarPorIdAsync(int id, CancellationToken ct);
    Task<Usuario?> BuscarPorEmailAsync(string email, CancellationToken ct);
    Task<bool> EmailEmUsoAsync(string email, int id, CancellationToken ct);
    Task AdicionarAsync(Usuario usuario, CancellationToken ct);
    Task SalvarAsync(CancellationToken ct);
}

public class UsuarioRepository(AppDbContext db) : IUsuarioRepository
{
    public Task<PerfilParaRecomendacao?> BuscarPerfilParaRecomendacaoAsync(int id, CancellationToken ct) =>
        db.Usuarios.AsNoTracking().Where(u => u.Id == id)
            .Select(u => new PerfilParaRecomendacao(u.ConsentimentoPerfilEm,
                new Sensibilidades(u.SensibilidadeRuido, u.SensibilidadeIluminacao, u.SensibilidadeAglomeracao,
                    u.SensibilidadeOdores, u.SensibilidadeLuzesPiscantes)))
            .SingleOrDefaultAsync(ct);

    public Task<Usuario?> BuscarPorIdAsync(int id, CancellationToken ct) =>
        db.Usuarios.SingleOrDefaultAsync(u => u.Id == id, ct);

    // Inclui contas legadas que possam ter sido gravadas com maiúsculas.
    public async Task<Usuario?> BuscarPorEmailAsync(string email, CancellationToken ct)
    {
        var usuarios = await db.Usuarios.Where(u => u.Email.ToLower() == email)
            .Take(2)
            .ToListAsync(ct);

        return usuarios.Count == 1 ? usuarios[0] : null;
    }

    public Task<bool> EmailEmUsoAsync(string email, int id, CancellationToken ct) =>
        db.Usuarios.AnyAsync(u => u.Id != id && u.Email.ToLower() == email, ct);

    public Task AdicionarAsync(Usuario usuario, CancellationToken ct)
    {
        db.Usuarios.Add(usuario);
        return SalvarAsync(ct);
    }

    public async Task SalvarAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new UsuarioConflitoException("O perfil foi atualizado em outra requisição. Consulte-o e tente novamente.");
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
               { SqlState: PostgresErrorCodes.UniqueViolation, TableName: "usuarios" })
        {
            throw new UsuarioConflitoException("E-mail já cadastrado.");
        }
    }
}

public class UsuarioConflitoException(string mensagem) : Exception(mensagem);
