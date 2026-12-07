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
        private readonly IWebHostEnvironment _environment;

        public TesteController(AppDbContext context, IWebHostEnvironment environment)
        {
            _context = context;
            _environment = environment;
        }

        [HttpGet("conexao")]
        public async Task<IActionResult> TestarConexao()
        {
            if (!_environment.IsDevelopment())
                return NotFound();

            if (await _context.Database.CanConnectAsync())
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
            if (!_environment.IsDevelopment())
                return NotFound();

            return Ok(new
            {
                usuarios = await _context.Usuarios.CountAsync(),
                locais = await _context.Locais.CountAsync(),
                avaliacoes = await _context.Avaliacoes.CountAsync()
            });
        }

    }
}
