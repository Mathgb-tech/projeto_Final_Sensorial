# API de avaliações sensoriais

Locais ativos das duas origens podem receber avaliações pelo seu ID interno. Cada pessoa autenticada pode ter uma avaliação por local. A exclusão remove o registro e seu comentário, e libera um novo cadastro. O módulo de avaliações no Angular permanece planejado.

| Método e rota | Acesso | Sucesso |
| --- | --- | --- |
| `POST /api/locais/{id}/avaliacoes` | JWT | `201` com a avaliação e o cabeçalho `Location` para a consulta própria |
| `GET /api/locais/{id}/avaliacoes/minha` | JWT | `200` com a avaliação própria |
| `PUT /api/locais/{id}/avaliacoes/minha` | JWT | `200` com a avaliação própria atualizada |
| `DELETE /api/locais/{id}/avaliacoes/minha` | JWT | `204` sem corpo |
| `GET /api/locais/{id}/avaliacoes` | Público | `200` com um array |
| `GET /api/locais/{id}/perfil-sensorial` | Público | `200` com o perfil agregado |

A listagem aceita `pagina` (1–10.000, padrão 1) e `limite` (1–100, padrão 20). A ordem é decrescente por `dataRegistro` e, em caso de empate, por `id`. Um local ativo sem avaliações retorna `[]` e um perfil com zero avaliações. A listagem pública apresenta o nome do autor sem dados da conta ou do perfil pessoal. Os endpoints próprios identificam o autor pelo JWT e usam `Cache-Control: no-store`. A listagem e o detalhe de locais públicos incluem `totalAvaliacoes`.

Entradas inválidas retornam `400`. JWT ausente ou inválido, ou usuário do token inexistente, retorna `401`. Local ausente ou inativo e avaliação própria inexistente retornam `404`. Nova avaliação de uma pessoa que já avaliou o local retorna `409`, inclusive se dois cadastros concorrerem.

## Teste no Swagger

1. Consulte `GET /api/locais` e escolha o ID de um local ativo. Os exemplos abaixo usam `42`.
2. Faça login em `POST /api/auth/login` e use o `accessToken` em **Authorize** para as operações autenticadas.
3. Cadastre em `POST /api/locais/42/avaliacoes` com o seguinte JSON.

```json
{
  "nivelRuido": 4,
  "nivelIluminacao": 2,
  "nivelAglomeracao": null,
  "nivelOdores": 1,
  "luzesPiscantes": false,
  "espacoTranquilo": true,
  "comentario": "O ambiente estava mais tranquilo perto da entrada.",
  "dataVisita": "2025-06-01T10:30:00-03:00"
}
```

Uma resposta `201` pode ter o seguinte conteúdo. `dataRegistro` é definida pelo servidor, e ambas as datas são devolvidas em UTC.

```json
{
  "id": 7,
  "localId": 42,
  "nivelRuido": 4,
  "nivelIluminacao": 2,
  "nivelAglomeracao": null,
  "nivelOdores": 1,
  "luzesPiscantes": false,
  "espacoTranquilo": true,
  "comentario": "O ambiente estava mais tranquilo perto da entrada.",
  "dataVisita": "2025-06-01T13:30:00Z",
  "dataRegistro": "2026-12-08T15:00:00Z"
}
```

4. Repita o POST para conferir o `409`. Consulte `GET /api/locais/42/avaliacoes/minha`.
5. Consulte `GET /api/locais/42/avaliacoes?pagina=1&limite=20` e `GET /api/locais/42/perfil-sensorial` sem o JWT.
6. Use `PUT /api/locais/42/avaliacoes/minha` com `{"nivelRuido":2,"espacoTranquilo":false,"dataVisita":"2025-06-02T15:00:00Z"}`. O PUT substitui todos os campos editáveis, limpa os opcionais omitidos e mantém a data de registro.
7. Use `DELETE /api/locais/42/avaliacoes/minha` e verifique a listagem e o perfil público. Para testar validações, tente usar intensidade 0, comentário com 501 caracteres, data sem fuso, data futura ou somente comentário.

Cada intensidade deve ser um inteiro de 1 a 5 ou `null`. Pelo menos uma das seis características é obrigatória. `false` é válido, e `null` representa ausência de resposta. O comentário é opcional e limitado a 500 caracteres. Envie data e hora da visita com `Z` ou deslocamento, como `-03:00`.

## Perfil sensorial

As médias são calculadas sob demanda no banco. Para intensidades, cada denominador conta apenas as respostas válidas da própria característica. Para booleanos, o denominador conta `sim + nao`, e `percentualSim` usa a escala de 0 a 100. A API arredonda médias e percentuais para até duas casas decimais. Quando uma característica não possui respostas válidas, a média ou o percentual é `null`. Exemplo para o primeiro POST em um local que ainda não possuía avaliações.

```json
{
  "localId": 42,
  "totalAvaliacoes": 1,
  "ruido": { "media": 4, "quantidade": 1 },
  "iluminacao": { "media": 2, "quantidade": 1 },
  "aglomeracao": { "media": null, "quantidade": 0 },
  "odores": { "media": 1, "quantidade": 1 },
  "luzesPiscantes": { "sim": 0, "nao": 1, "quantidade": 1, "percentualSim": 0 },
  "espacoTranquilo": { "sim": 1, "nao": 0, "quantidade": 1, "percentualSim": 100 }
}
```

## Esquema e validação local

O EF usa a identidade inteira `avaliacoes.id`, confirmada pelo responsável do projeto diretamente no Supabase. A unicidade `(usuario_id, local_id)` é garantida pelo PostgreSQL. A API reconhece uma violação dessa unicidade independentemente do nome usado para a restrição. O trecho enviado do CHECK das características estava incompleto. O SQL de referência e a API exigem ao menos uma característica, incluindo valores booleanos falsos. O [SQL de conferência](avaliacoes-supabase.sql) permite ver a expressão completa sem escrita no Supabase.

Execute `dotnet test` para os testes usuais. Para incluir a integração com PostgreSQL, execute os comandos abaixo na raiz em um ambiente local com Docker. Eles se destinam somente ao banco descartável.

```bash
docker run --rm -d --name sensorial-avaliacoes-pg -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=sensorial_teste_avaliacoes -p 127.0.0.1:15432:5432 postgres:16
docker exec sensorial-avaliacoes-pg pg_isready
docker exec sensorial-avaliacoes-pg psql -v ON_ERROR_STOP=1 -U postgres -d sensorial_teste_avaliacoes -c 'CREATE ROLE anon; CREATE ROLE authenticated;'
docker exec -i sensorial-avaliacoes-pg psql -v ON_ERROR_STOP=1 -U postgres -d sensorial_teste_avaliacoes < Sensorial-documentacao/docs/database.sql
SENSORIAL_TEST_POSTGRES='Host=127.0.0.1;Port=15432;Database=sensorial_teste_avaliacoes;Username=postgres' dotnet test
docker stop sensorial-avaliacoes-pg
```

Aguarde o `pg_isready` indicar que o servidor aceita conexões antes de carregar o esquema. Sem `SENSORIAL_TEST_POSTGRES`, o teste de PostgreSQL é ignorado. Ele grava dados fictícios e verifica identidade, unicidade sob concorrência, agregação e contagem.
