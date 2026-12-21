using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Sensorial.DTOs;
using Sensorial.Data;
using Sensorial.Services;

namespace Sensorial.Controllers;

[ApiController]
[Authorize]
[Route("api/usuarios/me")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class UsuariosController(UsuarioService usuarios) : ControllerBase
{
    private int UsuarioId => int.Parse(
        User.FindFirst(JwtRegisteredClaimNames.Sub)!.Value, CultureInfo.InvariantCulture);

    [HttpGet]
    public async Task<PerfilUsuario> Consultar([FromServices] AppDbContext db, CancellationToken ct) =>
        (await usuarios.ConsultarAsync(UsuarioId, ct)) with { ModoDemonstracao = db.ModoDemonstracao };

    [HttpPut]
    public Task<PerfilUsuario> Atualizar(DadosConta entrada, CancellationToken ct) =>
        usuarios.AtualizarPerfilAsync(UsuarioId, entrada, ct);

    [HttpPut("sensibilidades")]
    public Task<PerfilUsuario> AtualizarSensibilidades(Sensibilidades entrada, CancellationToken ct) =>
        usuarios.AtualizarSensibilidadesAsync(UsuarioId, entrada, ct);

    [HttpPut("consentimento")]
    public Task<PerfilUsuario> AtualizarConsentimento(ConsentimentoPerfil entrada, CancellationToken ct) =>
        usuarios.AtualizarConsentimentoAsync(UsuarioId, entrada.Consentimento!.Value, ct);
}
