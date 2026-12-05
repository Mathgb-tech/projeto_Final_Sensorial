using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Sensorial.Data;

namespace Sensorial.Controllers
{
    [ApiController]

    [Route("api/[controller]")]
    public class TesteController : ControllerBase
    {

        private readonly AppDbContext _context;

        public TesteController(AppDbContext context)
        {
            _context = context;
        }

        [HttpGet("conexao")]
        public async Task<IActionResult> TestarConexao()
        {
            if(await _context.Database.CanConnectAsync())
            {
                return Ok(new
                {
                    mensagem = "Conexão estabelecida com sucesso!"
                }
               );
            }

            return StatusCode(503, new
            {
                mensagem = "Falha ao estabelecer conexão com o banco de dados."
            });
        }


        [HttpGet("tabelas")]
        public async Task<IActionResult> TestarTabelas()
        {
            return Ok(new
            {
                usuarios = await _context.Usuarios.CountAsync(),
                locais = await _context.Locais.CountAsync(),
                avaliacoes = await _context.Avaliacoes.CountAsync()
            });
        }

    }
}
