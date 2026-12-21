using Sensorial.Data;
using System.Text;
using Sensorial.DTOs;
using Sensorial.Models;
using Sensorial.Repositories;

namespace Sensorial.Services;

public class UsuarioService(IUsuarioRepository usuarios, TimeProvider relogio)
{
    private const string Autista = "Autista";
    private const string NaoInformado = "NaoInformado";
    private static readonly string[] TiposPerfil =
        [Autista, "SensibilidadeSensorial", "FamiliarCuidador", "Colaborador", "Outro", NaoInformado];

    private static readonly string HashReserva =
        BCrypt.Net.BCrypt.HashPassword(Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)));

    public async Task CadastrarAsync(CadastroUsuario entrada, CancellationToken ct)
    {
        if (entrada.Senha.Length < 8 || !SenhaCompativel(entrada.Senha))
            throw new PerfilInvalidoException("A senha deve ter pelo menos oito caracteres e ocupar até 72 bytes em UTF-8.");

        var usuario = new Usuario();
        if (entrada.Consentimento)
            usuario.ConsentimentoPerfilEm = relogio.GetUtcNow().UtcDateTime;

        AplicarPerfil(usuario, entrada.Perfil);
        if (entrada.Sensibilidades is not null)
            AplicarSensibilidades(usuario, entrada.Sensibilidades);

        await VerificarEmailAsync(usuario, ct);
        usuario.SenhaHash = BCrypt.Net.BCrypt.HashPassword(entrada.Senha);
        await usuarios.AdicionarAsync(usuario, ct);
    }

    public async Task<(int Id, bool Demonstracao)?> AutenticarAsync(LoginUsuario entrada, CancellationToken ct)
    {
        if (!SenhaCompativel(entrada.Senha))
            return null;

        var usuario = await usuarios.BuscarPorEmailAsync(NormalizarEmail(entrada.Email), ct);
        var senhaValida = BCrypt.Net.BCrypt.Verify(entrada.Senha, usuario?.SenhaHash ?? HashReserva);
        if (!senhaValida || usuario is null)
            return null;

        var demonstracao = DadosDemonstracao.PerfilAutorizado(usuario.Email, usuario.Nome);
        return (usuario.Id, demonstracao);
    }

    public async Task<PerfilUsuario> ConsultarAsync(int id, CancellationToken ct) =>
        CriarResposta(await BuscarAsync(id, ct));

    public async Task<PerfilUsuario> AtualizarPerfilAsync(int id, DadosConta entrada, CancellationToken ct)
    {
        var usuario = await BuscarAsync(id, ct);
        var emailAnterior = usuario.Email;
        AplicarPerfil(usuario, entrada);
        if (usuario.Email != emailAnterior)
            await VerificarEmailAsync(usuario, ct);

        await usuarios.SalvarAsync(ct);
        return CriarResposta(usuario);
    }

    public async Task<PerfilUsuario> AtualizarSensibilidadesAsync(int id, Sensibilidades entrada, CancellationToken ct)
    {
        var usuario = await BuscarAsync(id, ct);
        AplicarSensibilidades(usuario, entrada);
        await usuarios.SalvarAsync(ct);
        return CriarResposta(usuario);
    }

    public async Task<PerfilUsuario> AtualizarConsentimentoAsync(int id, bool consentimento, CancellationToken ct)
    {
        var usuario = await BuscarAsync(id, ct);
        if (consentimento)
        {
            usuario.ConsentimentoPerfilEm ??= relogio.GetUtcNow().UtcDateTime;
        }
        else
        {
            usuario.ConsentimentoPerfilEm = null;
            usuario.NivelSuporte = null;
            if (PerfilSensivel(usuario.TipoPerfil))
                usuario.TipoPerfil = NaoInformado;

            AplicarSensibilidades(usuario, new Sensibilidades(null, null, null, null, null));
        }

        await usuarios.SalvarAsync(ct);
        return CriarResposta(usuario);
    }

    private async Task<Usuario> BuscarAsync(int id, CancellationToken ct) =>
        await usuarios.BuscarPorIdAsync(id, ct) ?? throw new UsuarioNaoEncontradoException();

    private async Task VerificarEmailAsync(Usuario usuario, CancellationToken ct)
    {
        if (DadosDemonstracao.EmailReservado(usuario.Email) || await usuarios.EmailEmUsoAsync(usuario.Email, usuario.Id, ct))
            throw new UsuarioConflitoException("E-mail já cadastrado.");
    }

    private static void AplicarPerfil(Usuario usuario, DadosConta entrada)
    {
        if (!TiposPerfil.Contains(entrada.TipoPerfil))
            throw new PerfilInvalidoException("Tipo de perfil inválido.");

        if (entrada.NivelSuporte is not null && (entrada.TipoPerfil != Autista || entrada.NivelSuporte is < 1 or > 3))
            throw new PerfilInvalidoException("O nível de suporte deve estar entre 1 e 3 e só se aplica ao perfil Autista.");

        if (PerfilSensivel(entrada.TipoPerfil) && usuario.ConsentimentoPerfilEm is null)
            throw new ConsentimentoObrigatorioException();

        usuario.Nome = entrada.Nome.Trim();
        usuario.Email = NormalizarEmail(entrada.Email);
        usuario.TipoPerfil = entrada.TipoPerfil;
        usuario.NivelSuporte = entrada.NivelSuporte;
    }

    private static void AplicarSensibilidades(Usuario usuario, Sensibilidades entrada)
    {
        short?[] valores = [entrada.Ruido, entrada.Iluminacao, entrada.Aglomeracao, entrada.Odores, entrada.LuzesPiscantes];
        if (valores.Any(valor => valor is < 1 or > 5))
            throw new PerfilInvalidoException("Cada sensibilidade deve estar entre 1 e 5.");

        if (usuario.ConsentimentoPerfilEm is null && valores.Any(valor => valor.HasValue))
            throw new ConsentimentoObrigatorioException();

        usuario.SensibilidadeRuido = entrada.Ruido;
        usuario.SensibilidadeIluminacao = entrada.Iluminacao;
        usuario.SensibilidadeAglomeracao = entrada.Aglomeracao;
        usuario.SensibilidadeOdores = entrada.Odores;
        usuario.SensibilidadeLuzesPiscantes = entrada.LuzesPiscantes;
    }

    private static PerfilUsuario CriarResposta(Usuario u)
    {
        var consentido = u.ConsentimentoPerfilEm.HasValue;
        return new PerfilUsuario(u.Id, u.Nome, u.Email,
            !consentido && PerfilSensivel(u.TipoPerfil) ? NaoInformado : u.TipoPerfil,
            consentido && u.TipoPerfil == Autista ? u.NivelSuporte : null,
            consentido
                ? new Sensibilidades(u.SensibilidadeRuido, u.SensibilidadeIluminacao, u.SensibilidadeAglomeracao,
                    u.SensibilidadeOdores, u.SensibilidadeLuzesPiscantes)
                : new Sensibilidades(null, null, null, null, null),
            u.ConsentimentoPerfilEm, u.DataCadastro);
    }

    private static bool PerfilSensivel(string tipo) => tipo is Autista or "SensibilidadeSensorial";
    private static string NormalizarEmail(string email) => email.Trim().ToLowerInvariant();
    private static bool SenhaCompativel(string senha) => !senha.Contains('\0') && Encoding.UTF8.GetByteCount(senha) <= 72;
}

public class PerfilInvalidoException(string mensagem) : Exception(mensagem);
public class UsuarioNaoEncontradoException() : Exception("Usuário não encontrado.");
public class ConsentimentoObrigatorioException() : Exception("Registre o consentimento antes de informar dados sensíveis.");
