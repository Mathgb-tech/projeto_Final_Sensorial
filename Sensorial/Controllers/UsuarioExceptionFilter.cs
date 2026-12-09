using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Sensorial.Repositories;
using Sensorial.Services;

namespace Sensorial.Controllers;

public class UsuarioExceptionFilter : IExceptionFilter
{
    public void OnException(ExceptionContext context)
    {
        var status = context.Exception switch
        {
            PerfilInvalidoException => StatusCodes.Status400BadRequest,
            ConsentimentoObrigatorioException => StatusCodes.Status403Forbidden,
            UsuarioNaoEncontradoException => StatusCodes.Status404NotFound,
            UsuarioConflitoException => StatusCodes.Status409Conflict,
            AvaliacaoException { Falha: FalhaAvaliacao.Invalida } => StatusCodes.Status400BadRequest,
            AvaliacaoException { Falha: FalhaAvaliacao.AutorInexistente } => StatusCodes.Status401Unauthorized,
            AvaliacaoException { Falha: FalhaAvaliacao.NaoEncontrada } => StatusCodes.Status404NotFound,
            AvaliacaoException { Falha: FalhaAvaliacao.Duplicada } => StatusCodes.Status409Conflict,
            _ => 0
        };

        if (status == 0)
            return;

        context.Result = new ObjectResult(new ProblemDetails
        {
            Status = status,
            Title = context.Exception.Message
        }) { StatusCode = status };
        context.ExceptionHandled = true;
    }
}
