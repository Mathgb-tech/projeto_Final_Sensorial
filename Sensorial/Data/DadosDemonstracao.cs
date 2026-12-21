namespace Sensorial.Data;

public static class DadosDemonstracao
{
    public const string MarcadorAvaliacao = "[Sensorial.Seeder v1] Avaliação simulada para homologação.";
    public const string FiltroAvaliacoes = "VisibilidadeAvaliacoesSimuladas";
    public const string Claim = "sensorial_demo";
    public const int QuantidadeAvaliadores = 7;
    public const string EmailRuido = "seeder-perfil-ruido@sensorial.invalid";
    public const string EmailIluminacao = "seeder-perfil-iluminacao@sensorial.invalid";
    public const string NomeRuido = "[TESTE Sensorial.Seeder] Perfil Ruído";
    public const string NomeIluminacao = "[TESTE Sensorial.Seeder] Perfil Iluminação";

    internal static readonly string[] EmailsAvaliadores =
        Enumerable.Range(1, QuantidadeAvaliadores).Select(EmailAvaliador).ToArray();

    public static string EmailAvaliador(int numero) => $"seeder-avaliador-{numero}@sensorial.invalid";
    public static string NomeAvaliador(int numero) => $"[TESTE Sensorial.Seeder] Avaliador {numero}";

    internal static bool EmailReservado(string email) =>
        email is EmailRuido or EmailIluminacao || EmailsAvaliadores.Contains(email);

    internal static bool PerfilAutorizado(string email, string nome) =>
        (email, nome) is (EmailRuido, NomeRuido) or (EmailIluminacao, NomeIluminacao);
}
