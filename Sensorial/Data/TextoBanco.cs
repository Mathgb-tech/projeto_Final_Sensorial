namespace Sensorial.Data;

public static class TextoBanco
{
    public const string Acentuados = "áàâãäéèêëíìîïóòôõöúùûüçñ";
    public const string Simples =    "aaaaaeeeeiiiiooooouuuucn";

    // Implementação equivalente ao translate do PostgreSQL para testes em memória.
    public static string Traduzir(string texto, string de, string para)
    {
        return string.Concat(texto.Select(caractere =>
        {
            var indice = de.IndexOf(caractere);
            return indice >= 0 ? para[indice] : caractere;
        }));
    }
}
