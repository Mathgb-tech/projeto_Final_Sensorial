# Recomendações por compatibilidade sensorial

A API ordena locais ativos de Salvador pela exposição relatada aos estímulos que a pessoa informou no perfil. O índice é heurístico. Uma pontuação alta indica menor exposição ponderada no conjunto avaliado. Ela depende das experiências registradas e não tem interpretação clínica nem garante conforto. Uma única resposta por característica já permite calcular o índice, por isso a contagem acompanha cada resultado.

## Como a API calcula o índice

Para cada sensibilidade informada, divide-se o valor do perfil por cinco. Para ruído, iluminação, aglomeração e odores, a média do local é normalizada por `(média - 1) / 4`. Para luzes piscantes, usa-se a proporção entre as respostas `true` e as respostas booleanas válidas, incluindo `false` no denominador. Campos nulos não entram nas médias nem nos denominadores. O espaço tranquilo permanece no perfil público do local e não entra neste cálculo.

A exposição de cada característica é o produto da sensibilidade normalizada pelo valor normalizado do local. O índice é `100 × (1 - soma das exposições / características comparáveis)`. A API calcula com decimais e arredonda apenas a resposta, para duas casas decimais.

Por exemplo, uma pessoa informa ruído 5 e luzes piscantes 5. Para um local com média de ruído de 2,5 e uma resposta negativa sobre luzes, as exposições são 0,375 e 0. O índice é 81,25. Se ainda não houver nenhuma resposta sobre luzes, a cobertura é 50% e o índice é `null`. Dados de diagnóstico, tipo de perfil e nível de suporte não entram na fórmula. Os índices entre pessoas com sensibilidades diferentes têm bases de comparação distintas.

## Endpoint e privacidade

`GET /api/locais/recomendacoes` exige JWT. O servidor lê o identificador do token e carrega apenas o consentimento e as cinco sensibilidades atuais em cada consulta. Campos como `usuarioId` enviados no query string não influenciam o resultado. Alterações de perfil e retirada de consentimento valem a partir da próxima consulta. As respostas personalizadas usam `Cache-Control: no-store`, e a pesquisa pública permanece em `GET /api/locais`.

A rota aceita os filtros `nome`, `cep`, `bairro`, `endereco`, `categoria`, `tipo`, `minLat`, `maxLat`, `minLng`, `maxLng`, `pagina` e `limite`. Os aliases `latitudeMin`, `latitudeMax`, `longitudeMin` e `longitudeMax` continuam aceitos. A página começa em 1, e o limite padrão é 100, até 200. Limites de região são opcionais e devem ser informados em conjunto.

| HTTP | Condição | Campo `codigo` |
|---|---|---|
| 200 | Busca concluída, inclusive quando o resultado é `[]` | — |
| 400 | Filtros inválidos | Erros de validação em `errors` |
| 400 | Consentimento ativo e nenhuma sensibilidade informada | `sensibilidades_necessarias` |
| 401 | JWT ausente ou inválido | — |
| 401 | Conta do token indisponível | `usuario_indisponivel` |
| 403 | Consentimento ausente ou retirado | `consentimento_necessario` |

## Ordenação e resposta

O PostgreSQL filtra locais ativos, agrega as avaliações em conjunto e ordena por cobertura completa primeiro, índice decrescente sem arredondar, menor contagem entre as características comparáveis em ordem decrescente, nome e ID. O mínimo é zero quando nenhuma característica é comparável. A paginação é aplicada após a ordenação. O servidor mapeia apenas a página retornada para o contrato e não carrega comentários ou avaliações individuais.

A resposta é um array. Cada item inclui o objeto `local` com o contrato público completo `LocalResposta`. O estado é `CompatibilidadeCalculada` quando todos os estímulos necessários têm respostas e `DadosInsuficientes` nos demais casos. A cobertura vai de 0 a 100. A contagem inclui somente os estímulos informados no perfil, com zero para os que ainda não têm dados. Exemplo com o objeto `local` abreviado para mostrar a forma do item.

```json
[
  {
    "local": { "id": 42, "nome": "Local de exemplo", "totalAvaliacoes": 2 },
    "compatibilidade": 81.25,
    "estado": "CompatibilidadeCalculada",
    "caracteristicasNecessarias": 2,
    "caracteristicasComparaveis": 2,
    "cobertura": 100,
    "caracteristicasSemDados": [],
    "respostasPorCaracteristica": { "ruido": 2, "luzesPiscantes": 1 }
  },
  {
    "local": { "id": 43, "nome": "Outro local", "totalAvaliacoes": 1 },
    "compatibilidade": null,
    "estado": "DadosInsuficientes",
    "caracteristicasNecessarias": 2,
    "caracteristicasComparaveis": 1,
    "cobertura": 50,
    "caracteristicasSemDados": ["luzesPiscantes"],
    "respostasPorCaracteristica": { "ruido": 1, "luzesPiscantes": 0 }
  }
]
```

## Teste no Swagger e integração Angular

1. Em uma instância de teste, faça login em `POST /api/auth/login` e autentique o Swagger com o `accessToken`.
2. Ative o consentimento em `PUT /api/usuarios/me/consentimento` com `{"consentimento":true}`. Em `PUT /api/usuarios/me/sensibilidades`, envie `{"ruido":5,"luzesPiscantes":5}`.
3. Execute `GET /api/locais/recomendacoes?nome=Café&pagina=1&limite=10`. Para testar o mapa, use `GET /api/locais/recomendacoes?minLat=-13.02&maxLat=-12.93&minLng=-38.53&maxLng=-38.41`.
4. Compare com uma segunda conta de teste ou altere a sensibilidade e repita a consulta. Ao revogar o consentimento, a próxima chamada retorna `403`. Sem autenticação, a recomendação retorna `401` e a pesquisa pública segue disponível.

Em uma integração futura, marque somente esse endpoint como protegido no interceptor Angular e preserve os filtros nas trocas de página. Use o campo `local` para coordenadas e detalhes. Mostre estados e contagens do servidor e mantenha a ordem recebida. Quando o servidor retornar um código de consentimento ou ausência de sensibilidades, ofereça acesso ao perfil privado. Use a listagem pública como opção de navegação e trate `null` como dados insuficientes. O Angular não precisa enviar ou recalcular sensibilidades.
