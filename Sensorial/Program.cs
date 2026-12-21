using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.OpenApi;
using Sensorial.Controllers;
using Sensorial.Data;
using Sensorial.Repositories;
using Sensorial.Services;

var builder = WebApplication.CreateBuilder(args);
var noRender = builder.Configuration.GetValue<bool>("RENDER");
var porta = builder.Configuration["PORT"];

if (noRender || porta is not null)
{
    if (!int.TryParse(porta ?? "10000", NumberStyles.None, CultureInfo.InvariantCulture, out var numeroPorta)
        || numeroPorta is < 1 or > 65535)
        throw new InvalidOperationException("PORT deve ser um número inteiro entre 1 e 65535.");

    builder.WebHost.UseUrls($"http://0.0.0.0:{numeroPorta}");
}

if (noRender)
{
    builder.Services.Configure<ForwardedHeadersOptions>(options =>
    {
        // O Render recebe o tráfego público no proxy e termina o TLS antes de encaminhá-lo.
        options.ForwardedHeaders = ForwardedHeaders.XForwardedProto;
        options.KnownIPNetworks.Clear();
        options.KnownProxies.Clear();
    });
}

builder.Services.AddHealthChecks();

builder.Services.AddControllers(options => options.Filters.Add<UsuarioExceptionFilter>());
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
var origensCors = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
foreach (var origem in origensCors)
{
    if (!Uri.TryCreate(origem, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps
        || !string.Equals(origem, uri.GetLeftPart(UriPartial.Authority), StringComparison.Ordinal)
        || !string.IsNullOrEmpty(uri.UserInfo))
        throw new InvalidOperationException("Cors:AllowedOrigins deve conter origens HTTPS exatas, sem barra final.");
}

if (builder.Environment.IsDevelopment())
    origensCors = [.. origensCors, "http://localhost:4200"];

builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(origensCors)
        .WithMethods("GET", "POST", "PUT", "DELETE")
        .WithHeaders("Accept", "Authorization", "Content-Type")));

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT"
    });
    options.OperationFilter<SwaggerAutorizacaoFilter>();
});

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

builder.Services.AddSingleton<JwtConfiguracao>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<JwtService>();
builder.Services.AddScoped<IUsuarioRepository, UsuarioRepository>();
builder.Services.AddScoped<UsuarioService>();
builder.Services.AddScoped<LocalRepository>();
builder.Services.AddScoped<LocalService>();
builder.Services.AddScoped<RecomendacaoService>();
builder.Services.AddScoped<AvaliacaoRepository>();
builder.Services.AddScoped<AvaliacaoService>();
builder.Services.AddSingleton(_ => GeografiaSalvador.CarregarPadrao());

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer();
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<JwtConfiguracao>((options, jwt) =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = jwt.CriarParametrosValidacao();
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var sub = context.Principal?.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;
                if (!int.TryParse(sub, NumberStyles.None, CultureInfo.InvariantCulture, out var id) || id <= 0)
                {
                    context.Fail("Identificador de usuário inválido.");
                    return;
                }

                var servicos = context.HttpContext.RequestServices;
                if (!context.Principal!.HasClaim(DadosDemonstracao.Claim, "1") ||
                    !servicos.GetRequiredService<IConfiguration>().GetValue<bool>("Demonstracao:Habilitada"))
                    return;

                var db = servicos.GetRequiredService<AppDbContext>();
                var conta = await db.Usuarios.AsNoTracking().Where(u => u.Id == id)
                    .Select(u => new { u.Email, u.Nome }).SingleOrDefaultAsync(context.HttpContext.RequestAborted);
                db.ModoDemonstracao = conta is not null && DadosDemonstracao.PerfilAutorizado(conta.Email, conta.Nome);
            }
        };
    });
builder.Services.AddAuthorization();

var app = builder.Build();
_ = app.Services.GetRequiredService<JwtConfiguracao>();
if (noRender)
    app.UseForwardedHeaders();

app.UseExceptionHandler();

if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Swagger:Enabled"))
{
    app.MapOpenApi();
    app.UseSwagger();
    app.UseSwaggerUI();
}

// O proxy do Render redireciona o tráfego público para HTTPS.
if (!noRender)
    app.UseHttpsRedirection();
app.UseCors();

app.UseAuthentication();
app.Use(async (context, next) =>
{
    var metodo = context.Request.Method;
    if (context.User.HasClaim(DadosDemonstracao.Claim, "1") &&
        !(HttpMethods.IsGet(metodo) || HttpMethods.IsHead(metodo) || HttpMethods.IsOptions(metodo)))
    {
        await Results.Problem(statusCode: StatusCodes.Status403Forbidden,
            title: "A sessão de demonstração permite somente consultas.").ExecuteAsync(context);
        return;
    }

    await next(context);
});
app.UseAuthorization();
app.MapControllers();
app.MapHealthChecks("/health").AllowAnonymous();

app.Run();

public partial class Program;
