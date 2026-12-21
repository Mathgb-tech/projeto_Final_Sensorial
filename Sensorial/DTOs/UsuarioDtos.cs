using System.ComponentModel.DataAnnotations;

namespace Sensorial.DTOs;

public record DadosConta(
    [Required, StringLength(150)] string Nome,
    [Required, EmailAddress, StringLength(150)] string Email,
    [Required] string TipoPerfil,
    [Range(1, 3)] short? NivelSuporte);

public record CadastroUsuario(
    [Required] DadosConta Perfil,
    [Required, MinLength(8), MaxLength(72)] string Senha,
    bool Consentimento = false,
    Sensibilidades? Sensibilidades = null);

public record LoginUsuario(
    [Required, EmailAddress, StringLength(150)] string Email,
    [Required, MaxLength(72)] string Senha);

public record Sensibilidades(
    [Range(1, 5)] short? Ruido,
    [Range(1, 5)] short? Iluminacao,
    [Range(1, 5)] short? Aglomeracao,
    [Range(1, 5)] short? Odores,
    [Range(1, 5)] short? LuzesPiscantes);

public record ConsentimentoPerfil([Required] bool? Consentimento);

public record PerfilUsuario(
    int Id,
    string Nome,
    string Email,
    string TipoPerfil,
    short? NivelSuporte,
    Sensibilidades Sensibilidades,
    DateTime? ConsentimentoPerfilEm,
    DateTime DataCadastro,
    bool ModoDemonstracao = false);

public record TokenAcesso(string AccessToken, DateTime ExpiresAt);
