using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Sensorial.DTOs;
using Sensorial.Services;

namespace Sensorial.Controllers;

[ApiController]
[Route("api/auth")]
[AllowAnonymous]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class AuthController(UsuarioService usuarios, JwtService jwt) : ControllerBase
{
    [HttpPost("cadastro")]
    public async Task<IActionResult> Cadastrar(CadastroUsuario entrada, CancellationToken ct)
    {
        await usuarios.CadastrarAsync(entrada, ct);
        return StatusCode(StatusCodes.Status201Created);
    }

    [HttpPost("login")]
    public async Task<ActionResult<TokenAcesso>> Login(LoginUsuario entrada, CancellationToken ct)
    {
        var sessao = await usuarios.AutenticarAsync(entrada, ct);
        if (sessao is null)
            return Problem(statusCode: StatusCodes.Status401Unauthorized, title: "E-mail ou senha inválidos.");

        return Ok(jwt.Gerar(sessao.Value.Id, sessao.Value.Demonstracao));
    }
}
