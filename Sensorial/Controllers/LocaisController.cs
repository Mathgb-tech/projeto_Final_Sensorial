using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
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
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [EndpointSummary("Lista locais com filtros opcionais.")]
    [EndpointDescription("Combine os filtros e use pagina e limite para paginar. Para proximidade, envie latitude, longitude e raioMetros (50, 100, 250 ou 500). Opcionalmente combine com os quatro limites da região.")]
    [ProducesResponseType<IReadOnlyList<LocalResposta>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<IReadOnlyList<LocalResposta>>> Listar([FromQuery] FiltroLocais filtro, CancellationToken ct)
    {
        if (ProximidadeVazia(filtro))
            return ValidationProblem(ModelState);
        return Ok(await locais.ListarAsync(filtro, ct));
    }

    [HttpGet("recomendacoes")]
    [Authorize]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None, Order = -3000)]
    [EndpointSummary("Lista locais ordenados pela compatibilidade estimada com o perfil autenticado.")]
    [EndpointDescription("Use os mesmos filtros da listagem pública. Requer consentimento e pelo menos uma sensibilidade. Com latitude, longitude e raioMetros, a distância desempata índices iguais. Locais com cobertura incompleta aparecem após os locais com índice.")]
    [ProducesResponseType<IReadOnlyList<LocalRecomendado>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<IReadOnlyList<LocalRecomendado>>> Recomendar(
        [FromQuery] FiltroLocais filtro, [FromServices] RecomendacaoService recomendacoes, CancellationToken ct)
    {
        var usuarioId = int.Parse(User.FindFirst(JwtRegisteredClaimNames.Sub)!.Value, CultureInfo.InvariantCulture);
        if (ProximidadeVazia(filtro))
            return ValidationProblem(ModelState);
        return Ok(await recomendacoes.ListarAsync(usuarioId, filtro, ct));
    }

    [HttpGet("{id:int}")]
    [AllowAnonymous]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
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

    [HttpPost("possiveis-duplicados")]
    [Authorize]
    [EndpointSummary("Consulta locais semelhantes em um raio de até 50 metros.")]
    [EndpointDescription("A coordenada deve estar na cobertura provisória dos bairros conhecidos de Salvador.")]
    [ProducesResponseType<IReadOnlyList<PossivelDuplicado>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<IReadOnlyList<PossivelDuplicado>>> ConsultarDuplicados(
        ConsultaDuplicidade entrada, CancellationToken ct)
    {
        try
        {
            return Ok(await locais.ConsultarDuplicadosAsync(entrada, ct));
        }
        catch (LocalForaAreaException)
        {
            return ForaDaArea();
        }
    }

    [HttpPost]
    [Authorize]
    [EndpointSummary("Cadastra um estabelecimento ou ponto sensorial da comunidade.")]
    [EndpointDescription("Com JWT, retorna candidatos em caso de possível duplicidade. Para cadastrar um local distinto, envie confirmarLocalDistinto=true. Coordenadas fora da cobertura provisória dos bairros conhecidos de Salvador retornam 400.")]
    [ProducesResponseType<LocalResposta>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ConflitoLocal>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<LocalResposta>> Cadastrar(CadastroLocal entrada, CancellationToken ct)
    {
        var usuarioId = int.Parse(User.FindFirst(JwtRegisteredClaimNames.Sub)!.Value, CultureInfo.InvariantCulture);
        try
        {
            var (local, candidatos) = await locais.CadastrarAsync(entrada, usuarioId, ct);
            if (local is null)
                return Conflict(new ConflitoLocal("Possível duplicidade de local.", candidatos));

            return CreatedAtAction(nameof(Consultar), new { id = local.Id }, local);
        }
        catch (LocalForaAreaException)
        {
            return ForaDaArea();
        }
    }

    private bool ProximidadeVazia(FiltroLocais filtro)
    {
        if (filtro.RaioMetros.HasValue ||
            !(Request.Query.ContainsKey("latitude") || Request.Query.ContainsKey("longitude") || Request.Query.ContainsKey("raioMetros")))
            return false;

        ModelState.AddModelError("proximidade", "Informe latitude, longitude e raioMetros em conjunto.");
        return true;
    }

    private ActionResult ForaDaArea()
    {
        ModelState.AddModelError("localizacao",
            "Selecione um ponto dentro dos bairros de Salvador cobertos pelo Sensorial.");
        return ValidationProblem(ModelState);
    }
}
