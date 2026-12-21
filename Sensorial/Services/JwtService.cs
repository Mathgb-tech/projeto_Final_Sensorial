using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using Sensorial.DTOs;
using Sensorial.Data;

namespace Sensorial.Services;

public class JwtService(JwtConfiguracao configuracao, TimeProvider relogio)
{
    public TokenAcesso Gerar(int usuarioId, bool demonstracao = false)
    {
        var agora = relogio.GetUtcNow().UtcDateTime;
        var expiracao = agora.AddMinutes(configuracao.Minutos);
        var claims = new List<Claim> { new(JwtRegisteredClaimNames.Sub, usuarioId.ToString(CultureInfo.InvariantCulture)) };
        if (demonstracao)
            claims.Add(new Claim(DadosDemonstracao.Claim, "1"));

        var token = new JwtSecurityToken(
            configuracao.Emissor,
            configuracao.Audiencia,
            claims,
            notBefore: agora,
            expires: expiracao,
            signingCredentials: new SigningCredentials(configuracao.Chave, SecurityAlgorithms.HmacSha256));

        return new TokenAcesso(new JwtSecurityTokenHandler().WriteToken(token), expiracao);
    }
}

public class JwtConfiguracao
{
    public string Emissor { get; }
    public string Audiencia { get; }
    public int Minutos { get; }
    public SymmetricSecurityKey Chave { get; }

    public JwtConfiguracao(IConfiguration configuracao)
    {
        Emissor = configuracao["Jwt:Issuer"] ?? "Sensorial";
        Audiencia = configuracao["Jwt:Audience"] ?? "Sensorial.Api";
        Minutos = configuracao.GetValue("Jwt:ExpirationMinutes", 60);
        var chave = configuracao["Jwt:Key"];

        if (string.IsNullOrWhiteSpace(chave) || Encoding.UTF8.GetByteCount(chave) < 32)
            throw new InvalidOperationException("Configure Jwt:Key com uma chave secreta de pelo menos 32 bytes.");

        if (string.IsNullOrWhiteSpace(Emissor) || string.IsNullOrWhiteSpace(Audiencia) || Minutos <= 0)
            throw new InvalidOperationException("Configure emissor, audiência e duração válidos para o JWT.");

        Chave = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(chave));
    }

    public TokenValidationParameters CriarParametrosValidacao() => new()
    {
        ValidateIssuer = true,
        ValidIssuer = Emissor,
        ValidateAudience = true,
        ValidAudience = Audiencia,
        IgnoreTrailingSlashWhenValidatingAudience = false,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = Chave,
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
        ValidateLifetime = true,
        RequireExpirationTime = true,
        ClockSkew = TimeSpan.Zero
    };
}
