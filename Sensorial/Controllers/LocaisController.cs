using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Sensorial.DTOs;
using Sensorial.Services;

namespace Sensorial.Controllers;

[ApiController]
[Route("api/locais")]
public class LocaisController(LocalService locais) : ControllerBase
{
    [HttpGet]
    [AllowAnonymous]
    [EndpointSummary("Lista locais com filtros opcionais.")]
    [EndpointDescription("Combine nome parcial, tipo e categoria. Para consultar uma região, informe os quatro limites inclusivos de latitude e longitude.")]
    [ProducesResponseType<IReadOnlyList<LocalResposta>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<IReadOnlyList<LocalResposta>>> Listar([FromQuery] FiltroLocais filtro, CancellationToken ct) =>
        Ok(await locais.ListarAsync(filtro, ct));

    [HttpGet("{id:int}")]
    [AllowAnonymous]
    [EndpointSummary("Consulta um local pelo ID.")]
    [ProducesResponseType<LocalResposta>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<LocalResposta>> Consultar(int id, CancellationToken ct)
    {
        var local = await locais.BuscarAsync(id, ct);
        if (local is null)
            return Problem(statusCode: StatusCodes.Status404NotFound, title: "Local não encontrado.");

        return Ok(local);
    }

    [HttpPost]
    [Authorize]
    [EndpointSummary("Cadastra um estabelecimento ou ponto sensorial.")]
    [EndpointDescription("Requer JWT. Um local do mesmo tipo e com o mesmo nome a até 10 metros gera conflito.")]
    [ProducesResponseType<LocalResposta>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LocalResposta>> Cadastrar(CadastroLocal entrada, CancellationToken ct)
    {
        var local = await locais.CadastrarAsync(entrada, ct);
        if (local is null)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "Já existe um local com esse nome e tipo a até 10 metros.");

        return CreatedAtAction(nameof(Consultar), new { id = local.Id }, local);
    }
}
