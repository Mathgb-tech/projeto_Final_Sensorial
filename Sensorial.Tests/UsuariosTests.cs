using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.Tokens;
using Sensorial.Data;
using Sensorial.DTOs;
using Sensorial.Services;
using Xunit;

namespace Sensorial.Tests;

public class UsuariosTests
{
    private const string Email = "pessoa@example.test";
    private const string Senha = "SenhaDeExemplo123";
    private const string PerfilUrl = "/api/usuarios/me";

    [Fact]
    public async Task CadastraSemDadosSensiveisEAutenticaComSenhaBCrypt()
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        var cadastro = await Cadastrar(client, Conta(email: Email.ToUpperInvariant()));
        Assert.Equal(HttpStatusCode.Created, cadastro.StatusCode);
        Assert.Empty(await cadastro.Content.ReadAsStringAsync());

        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var usuario = await db.Usuarios.SingleAsync();
        Assert.Equal(Email, usuario.Email);
        Assert.NotEqual(Senha, usuario.SenhaHash);
        Assert.True(BCrypt.Net.BCrypt.Verify(Senha, usuario.SenhaHash));
        Assert.Null(usuario.ConsentimentoPerfilEm);

        Assert.Equal(HttpStatusCode.Conflict, (await Cadastrar(client, Conta())).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(client, Email, "SenhaIncorreta")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(client, "ausente@example.test", Senha)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(PerfilUrl)).StatusCode);

        await Autorizar(client, Email);
        var resposta = await client.GetAsync(PerfilUrl);
        var json = await resposta.Content.ReadAsStringAsync();
        Assert.DoesNotContain("senha", json, StringComparison.OrdinalIgnoreCase);
        Assert.Equal("NaoInformado", (await LerPerfil(resposta)).TipoPerfil);
    }

    [Theory]
    [InlineData("", "NaoInformado", null, null, false, "SenhaDeExemplo123", 400)]
    [InlineData("Pessoa", "NaoInformado", null, null, false, "curta", 400)]
    [InlineData("Pessoa", "NaoInformado", null, null, false, "🌱🌱🌱🌱🌱🌱🌱🌱🌱🌱🌱🌱🌱🌱🌱🌱🌱🌱🌱", 400)]
    [InlineData("Pessoa", "Invalido", null, null, true, "SenhaDeExemplo123", 400)]
    [InlineData("Pessoa", "Outro", 1, null, true, "SenhaDeExemplo123", 400)]
    [InlineData("Pessoa", "Autista", 4, null, true, "SenhaDeExemplo123", 400)]
    [InlineData("Pessoa", "Outro", null, 6, true, "SenhaDeExemplo123", 400)]
    [InlineData("Pessoa", "Autista", null, null, false, "SenhaDeExemplo123", 403)]
    [InlineData("Pessoa", "SensibilidadeSensorial", null, null, false, "SenhaDeExemplo123", 403)]
    [InlineData("Pessoa", "Outro", null, 1, false, "SenhaDeExemplo123", 403)]
    [InlineData("Pessoa", "Autista", null, null, true, "SenhaDeExemplo123", 201)]
    [InlineData("Pessoa", "SensibilidadeSensorial", null, 5, true, "SenhaDeExemplo123", 201)]
    public async Task ValidaCadastro(string nome, string tipo, int? suporte, int? ruido, bool consentimento,
        string senha, int status)
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        var perfil = new DadosConta(nome, Email, tipo, (short?)suporte);
        var resposta = await Cadastrar(client, perfil, senha, consentimento,
            new Sensibilidades((short?)ruido, null, null, null, null));
        Assert.Equal((HttpStatusCode)status, resposta.StatusCode);
    }

    [Fact]
    public async Task AtualizaSomentePerfilProprioEApagaDadosAoRetirarConsentimento()
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        const string outroEmail = "outra@example.test";
        Assert.Equal(HttpStatusCode.Created, (await Cadastrar(client, Conta())).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await Cadastrar(client, Conta(email: outroEmail))).StatusCode);

        await Autorizar(client, Email);
        var original = await LerPerfil(await client.GetAsync(PerfilUrl));
        Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync(PerfilUrl, Conta(email: outroEmail))).StatusCode);
        var sensibilidades = new Sensibilidades(1, 5, 3, 2, 4);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await client.PutAsJsonAsync(PerfilUrl + "/sensibilidades", sensibilidades)).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest,
            (await client.PutAsJsonAsync(PerfilUrl + "/consentimento", new { })).StatusCode);
        var consentido = await Consentir(client, true);
        Assert.NotNull(consentido.ConsentimentoPerfilEm);
        Assert.Equal(consentido.ConsentimentoPerfilEm, (await Consentir(client, true)).ConsentimentoPerfilEm);

        var editado = await LerPerfil(await client.PutAsJsonAsync(PerfilUrl,
            new { id = original.Id + 1, nome = "Nome editado", email = Email, tipoPerfil = "Autista", nivelSuporte = 3 }));
        Assert.Equal(original.Id, editado.Id);
        Assert.Equal("Nome editado", editado.Nome);
        Assert.Equal<short?>(3, editado.NivelSuporte);
        var atualizado = await LerPerfil(await client.PutAsJsonAsync(PerfilUrl + "/sensibilidades", sensibilidades));
        Assert.Equal(sensibilidades, atualizado.Sensibilidades);

        await Consentir(client, false);
        var retirado = await LerPerfil(await client.GetAsync(PerfilUrl));
        Assert.Equal("NaoInformado", retirado.TipoPerfil);
        Assert.Null(retirado.ConsentimentoPerfilEm);
        Assert.Null(retirado.NivelSuporte);
        Assert.Equal(new Sensibilidades(null, null, null, null, null), retirado.Sensibilidades);

        using var scope = app.Services.CreateScope();
        var armazenado = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Usuarios.FindAsync(original.Id);
        Assert.NotNull(armazenado);
        Assert.Equal("NaoInformado", armazenado.TipoPerfil);
        Assert.Null(armazenado.ConsentimentoPerfilEm);
        Assert.Null(armazenado.NivelSuporte);
        Assert.Null(armazenado.SensibilidadeRuido);
        Assert.Null(armazenado.SensibilidadeIluminacao);
        Assert.Null(armazenado.SensibilidadeAglomeracao);
        Assert.Null(armazenado.SensibilidadeOdores);
        Assert.Null(armazenado.SensibilidadeLuzesPiscantes);

        const string emailEditado = "editada@example.test";
        var comNovoEmail = await LerPerfil(await client.PutAsJsonAsync(PerfilUrl, Conta(emailEditado.ToUpperInvariant())));
        Assert.Equal(emailEditado, comNovoEmail.Email);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(client, Email, Senha)).StatusCode);
        await Autorizar(client, emailEditado);
        Assert.Equal(original.Id, (await LerPerfil(await client.GetAsync(PerfilUrl))).Id);

        await Autorizar(client, outroEmail);
        Assert.Equal("Pessoa", (await LerPerfil(await client.GetAsync(PerfilUrl))).Nome);
    }

    [Theory]
    [InlineData("assinatura")]
    [InlineData("audiencia")]
    [InlineData("emissor")]
    [InlineData("expiracao")]
    [InlineData("identificador")]
    public async Task RejeitaJwtInvalido(string erro)
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        var config = app.Services.GetRequiredService<JwtConfiguracao>();
        var agora = DateTime.UtcNow;
        var chave = erro == "assinatura" ? new SymmetricSecurityKey(RandomNumberGenerator.GetBytes(32)) : config.Chave;
        var token = new JwtSecurityToken(
            erro == "emissor" ? "outro" : config.Emissor,
            erro == "audiencia" ? "outra" : config.Audiencia,
            [new Claim("sub", erro == "identificador" ? "0" : "1")],
            agora.AddMinutes(-2),
            erro == "expiracao" ? agora.AddMinutes(-1) : agora.AddMinutes(1),
            new SigningCredentials(chave, SecurityAlgorithms.HmacSha256));
        client.DefaultRequestHeaders.Authorization = new("Bearer", new JwtSecurityTokenHandler().WriteToken(token));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(PerfilUrl)).StatusCode);
    }

    [Fact]
    public async Task SwaggerMarcaSomenteOperacoesProtegidas()
    {
        using var app = new ApiDeTeste();
        using var client = CriarCliente(app);
        using var swagger = JsonDocument.Parse(await client.GetStringAsync("/swagger/v1/swagger.json"));
        var caminhos = swagger.RootElement.GetProperty("paths");
        Assert.True(caminhos.GetProperty(PerfilUrl).GetProperty("get").TryGetProperty("security", out var seguranca));
        Assert.True(seguranca[0].TryGetProperty("Bearer", out _));
        Assert.False(caminhos.GetProperty("/api/auth/login").GetProperty("post").TryGetProperty("security", out _));
    }

    [Fact]
    public void PostgresMapeiaVersaoParaXminSemNovaColuna()
    {
        using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql().Options);
        var versao = db.Model.FindEntityType(typeof(Sensorial.Models.Usuario))!.FindProperty("Versao")!;
        Assert.True(versao.IsConcurrencyToken);
        Assert.Equal("xmin", versao.GetColumnName());
        Assert.Contains("xmin", db.Usuarios.ToQueryString());
    }

    private static HttpClient CriarCliente(ApiDeTeste app) =>
        app.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

    private static DadosConta Conta(string email = Email) => new("Pessoa", email, "NaoInformado", null);

    private static Task<HttpResponseMessage> Cadastrar(HttpClient client, DadosConta perfil, string senha = Senha,
        bool consentimento = false, Sensibilidades? sensibilidades = null) =>
        client.PostAsJsonAsync("/api/auth/cadastro", new CadastroUsuario(perfil, senha, consentimento, sensibilidades));

    private static Task<HttpResponseMessage> Login(HttpClient client, string email, string senha) =>
        client.PostAsJsonAsync("/api/auth/login", new LoginUsuario(email, senha));

    private static async Task Autorizar(HttpClient client, string email)
    {
        var resposta = await Login(client, email, Senha);
        resposta.EnsureSuccessStatusCode();
        var token = await resposta.Content.ReadFromJsonAsync<TokenAcesso>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token!.AccessToken);
    }

    private static async Task<PerfilUsuario> Consentir(HttpClient client, bool consentimento) =>
        await LerPerfil(await client.PutAsJsonAsync(PerfilUrl + "/consentimento", new ConsentimentoPerfil(consentimento)));

    private static async Task<PerfilUsuario> LerPerfil(HttpResponseMessage resposta)
    {
        resposta.EnsureSuccessStatusCode();
        return (await resposta.Content.ReadFromJsonAsync<PerfilUsuario>())!;
    }

    private sealed class ApiDeTeste : WebApplicationFactory<Program>
    {
        private readonly string banco = Guid.NewGuid().ToString();

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Development");
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Key"] = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)),
                ["ConnectionStrings:DefaultConnection"] = ""
            }));
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
                services.AddDbContext<AppDbContext>(options => options.UseInMemoryDatabase(banco));
            });
        }
    }
}
