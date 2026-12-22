#:package BCrypt.Net-Next@4.2.0
using System.Security.Cryptography;
using System.Text;

if (Console.IsInputRedirected)
{
    Console.Error.WriteLine("Execute em um terminal interativo.");
    return 1;
}

var senha = LerSenha("Senha das contas de demonstração: ");
if (senha.Length < 12 || Encoding.UTF8.GetByteCount(senha) > 72 || senha.Contains('\0'))
{
    Console.Error.WriteLine("Use pelo menos 12 caracteres e até 72 bytes em UTF-8.");
    return 1;
}

if (senha != LerSenha("Repita a senha: "))
{
    Console.Error.WriteLine("As senhas não coincidem.");
    return 1;
}

var senhaDescartavel = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
Console.WriteLine("COLE_HASH_AVALIADORES=" + BCrypt.Net.BCrypt.HashPassword(senhaDescartavel, workFactor: 11));
Console.WriteLine("COLE_HASH_RUIDO=" + BCrypt.Net.BCrypt.HashPassword(senha, workFactor: 11));
Console.WriteLine("COLE_HASH_ILUMINACAO=" + BCrypt.Net.BCrypt.HashPassword(senha, workFactor: 11));
return 0;

static string LerSenha(string pergunta)
{
    Console.Write(pergunta);
    var caracteres = new StringBuilder();
    while (true)
    {
        var tecla = Console.ReadKey(intercept: true);
        switch (tecla.Key)
        {
            case ConsoleKey.Enter:
                Console.WriteLine();
                return caracteres.ToString();
            case ConsoleKey.Backspace when caracteres.Length > 0:
                caracteres.Length--;
                break;
            default:
                if (!char.IsControl(tecla.KeyChar))
                    caracteres.Append(tecla.KeyChar);
                break;
        }
    }
}
