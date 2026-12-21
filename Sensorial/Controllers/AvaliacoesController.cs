using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Sensorial.DTOs;
using Sensorial.Services;

namespace Sensorial.Controllers;

[ApiController]
[Route("api/locais/{id:int}")]
public class AvaliacoesController(AvaliacaoService avaliacoes) : ControllerBase
{
    private const string Caracteristicas =
        "Intensidades são inteiros de 1 a 5. Zero é inválido. null indica desconhecido e false é uma resposta booleana válida. Informe ao menos uma característica e envie dataVisita com fuso explícito.";

    [HttpPost("avaliacoes")]
    [Authorize]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [EndpointSummary("Cadastra uma avaliação própria no local ativo indicado pelo ID.")]
    [EndpointDescription(Caracteristicas)]
    [ProducesResponseType<AvaliacaoPropria>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<AvaliacaoPropria>> Cadastrar(int id, DadosAvaliacao dados, CancellationToken ct)
    {
        var resposta = await avaliacoes.CadastrarAsync(id, AutorId(), dados, ct);
        return CreatedAtAction(nameof(Minha), new { id }, resposta);
    }

    [HttpGet("avaliacoes/minha")]
    [Authorize]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [EndpointSummary("Consulta sua avaliação do local ativo indicado pelo ID.")]
    [ProducesResponseType<AvaliacaoPropria>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<AvaliacaoPropria>> Minha(int id, CancellationToken ct) =>
        Ok(await avaliacoes.MinhaAsync(id, AutorId(), ct));

    [HttpPut("avaliacoes/minha")]
    [Authorize]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [EndpointSummary("Substitui os campos editáveis de sua avaliação existente.")]
    [EndpointDescription(Caracteristicas + " Campos opcionais omitidos ou nulos são limpos.")]
    [ProducesResponseType<AvaliacaoPropria>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<AvaliacaoPropria>> Atualizar(int id, DadosAvaliacao dados, CancellationToken ct) =>
        Ok(await avaliacoes.AtualizarAsync(id, AutorId(), dados, ct));

    [HttpDelete("avaliacoes/minha")]
    [Authorize]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [EndpointSummary("Exclui sua avaliação e o comentário vinculado ao registro.")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Excluir(int id, CancellationToken ct)
    {
        await avaliacoes.ExcluirAsync(id, AutorId(), ct);
        return NoContent();
    }

    [HttpGet("avaliacoes")]
    [AllowAnonymous]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [EndpointSummary("Lista as avaliações públicas e os comentários de um local ativo.")]
    [EndpointDescription("Array por data de registro e ID decrescentes. Use pagina a partir de 1 e limite de 1 a 100. O limite padrão é 20.")]
    [ProducesResponseType<IReadOnlyList<AvaliacaoPublica>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IReadOnlyList<AvaliacaoPublica>>> Listar(int id, [FromQuery] FiltroAvaliacoes filtro, CancellationToken ct) =>
        Ok(await avaliacoes.ListarAsync(id, filtro, ct));

    [HttpGet("perfil-sensorial")]
    [AllowAnonymous]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [EndpointSummary("Calcula o perfil sensorial do local ativo indicado pelo ID.")]
    [EndpointDescription("Médias por estímulo e frequência das respostas booleanas. A ausência de respostas válidas gera média ou percentual null.")]
    [ProducesResponseType<PerfilSensorial>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<PerfilSensorial>> Perfil(int id, CancellationToken ct) =>
        Ok(await avaliacoes.PerfilAsync(id, ct));

    private int AutorId() => int.Parse(User.FindFirst(JwtRegisteredClaimNames.Sub)!.Value, CultureInfo.InvariantCulture);
}
