using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.OpenApi;
using Microsoft.Extensions.FileProviders;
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
if (builder.Environment.IsDevelopment())
{
    builder.Services.AddCors(options => options.AddPolicy("AngularLocal", policy =>
        policy.WithOrigins("http://localhost:4200")
            .WithMethods("GET", "POST")
            .WithHeaders("Accept", "Authorization", "Content-Type")));
}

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

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer();
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<JwtConfiguracao>((options, jwt) =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = jwt.CriarParametrosValidacao();
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = context =>
            {
                var sub = context.Principal?.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;
                if (!int.TryParse(sub, NumberStyles.None, CultureInfo.InvariantCulture, out var id) || id <= 0)
                    context.Fail("Identificador de usuário inválido.");

                return Task.CompletedTask;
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
if (app.Environment.IsDevelopment())
    app.UseCors("AngularLocal");

app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHealthChecks("/health").AllowAnonymous();

var browserPath = Path.Combine(app.Environment.ContentRootPath, "wwwroot", "angular", "dist", "sensorial", "browser");
if (File.Exists(Path.Combine(browserPath, "index.html")))
{
    var browserFiles = new PhysicalFileProvider(browserPath);
    app.Lifetime.ApplicationStopped.Register(browserFiles.Dispose);
    var browserOptions = new StaticFileOptions { FileProvider = browserFiles };

    app.UseStaticFiles(browserOptions);
    app.MapFallbackToFile("/", "index.html", browserOptions);
    app.MapFallbackToFile("/login", "index.html", browserOptions);
    app.MapFallbackToFile("/cadastro", "index.html", browserOptions);
    app.MapFallbackToFile("/meu-perfil", "index.html", browserOptions);
}

app.Run();

public partial class Program;
