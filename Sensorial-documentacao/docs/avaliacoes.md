# API de avaliações sensoriais

Locais ativos das duas origens podem receber avaliações pelo seu ID interno. Cada pessoa autenticada pode ter uma avaliação por local. A exclusão remove o registro e seu comentário, e libera um novo cadastro. O painel de detalhes do mapa já oferece cadastro, edição, exclusão e consulta de avaliações.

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

## Interface no mapa

Ao selecionar um local na lista ou no mapa, o painel abre os dados básicos e consulta em paralelo o perfil sensorial e a primeira página de experiências. A troca de local cancela as consultas anteriores. Cada opinião pública apresenta o nome do autor, o horário da visita, as características informadas e o comentário, se houver. A opção **Carregar mais avaliações** solicita 20 itens. Uma falha no perfil ou na lista de experiências pode ser retentada sem fechar os detalhes do local.

Um local sem avaliações tem mensagem própria. Para locais avaliados, as intensidades aparecem na escala de 1 a 5 com a quantidade de respostas. Características desconhecidas permanecem sem dados. Uma frequência de 0% significa que houve respostas e nenhuma indicou presença. A legenda do mapa descreve a disponibilidade de informação. O marcador preenchido tem um detalhe central, e o marcador neutro tem contorno. O marcador selecionado recebe um contorno maior. Os clusters mantêm a contagem de locais.

**Avaliar este local** abre o login para visitantes e retorna ao ID selecionado. O painel consulta a avaliação própria antes de oferecer publicação ou edição. A autenticação mantém o JWT em memória e o envia apenas aos métodos protegidos na origem da API. Se a sessão expirar durante o preenchimento, o rascunho fica em memória até o retorno pelo login. A restauração exige a mesma conta, o mesmo local e a mesma avaliação, quando existente. A troca de conta e o logout descartam o contexto privado.

O formulário exige uma característica e data e hora da visita. **Não sei informar** envia `null`; **Não** envia `false`. O navegador usa o fuso do dispositivo, indicado ao lado do campo, e envia o instante em UTC. A edição apresenta o horário da visita no fuso do dispositivo. Uma edição que conserva o horário original também conserva o instante original. Para um novo horário ambíguo por mudança sazonal, o navegador aplica o primeiro deslocamento possível. Horários inexistentes são rejeitados. O comentário opcional tem até 500 caracteres, e o painel avisa que nome e comentário serão públicos.

Depois da confirmação do servidor, o painel atualiza a avaliação própria e consulta novamente o perfil e a primeira página de experiências. A contagem atualizada é aplicada à lista, ao local selecionado e à fonte GeoJSON. Respostas de listagem iniciadas antes de uma contagem nova não podem restaurar o valor anterior. O zoom, a região e os filtros continuam ativos.

### Validação manual do Angular

Use um ambiente de teste com dados fictícios. A [configuração local do Angular](mapa.md#configuração-local) descreve como iniciar a API e a interface.

1. Abra o mapa sem autenticação. Selecione um local sem avaliações. Confira o estado vazio e escolha **Avaliar este local**.
2. Entre na conta de teste e confirme que o formulário reabre no mesmo local. Envie uma visita passada com apenas **Não** para luzes piscantes e verifique o 0% no perfil. Repita a tentativa deixando tudo como **Não sei informar** em uma nova avaliação de teste e confira a mensagem que exige uma característica.
3. Edite a avaliação própria. Verifique se a hora aparece no fuso do dispositivo, altere uma intensidade para 4 e limpe outra característica. Confira a média, as quantidades e o comentário atualizados.
4. Exclua a única avaliação e confirme o retorno à contagem zero e ao marcador de contorno. Cancele uma confirmação de exclusão para verificar que a avaliação continua disponível.
5. Use um local de teste com mais de 20 avaliações para conferir a paginação. Troque de local durante uma consulta e confirme que o painel exibe somente os dados da seleção atual.
6. Simule um erro de sessão em ambiente de teste. Faça login com a mesma conta para retomar o rascunho e com outra conta para verificar que os dados anteriores não aparecem.
7. Repita os fluxos com a largura de um celular, navegando pelo teclado. Verifique a busca, a categoria e o acesso ao cadastro colaborativo.

Execute `npm test` e `API_BASE_URL=https://localhost:7201 npm run build` em `Sensorial/wwwroot/angular`. O SDK usa `MAPTILER_API_KEY` para renderizar o mapa. Sem a chave, a lista de locais continua disponível para consultar e avaliar.
