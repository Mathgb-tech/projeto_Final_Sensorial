# Recomendações por compatibilidade sensorial

A API ordena locais ativos de Salvador pela exposição relatada aos estímulos que a pessoa informou no perfil. O índice é heurístico. Uma pontuação alta indica menor exposição ponderada no conjunto avaliado. Ela depende das experiências registradas e não tem interpretação clínica nem garante conforto. Uma única resposta por característica já permite calcular o índice, por isso a contagem acompanha cada resultado.

## Como a API calcula o índice

Para cada sensibilidade informada, divide-se o valor do perfil por cinco. Para ruído, iluminação, aglomeração e odores, a média do local é normalizada por `(média - 1) / 4`. Para luzes piscantes, usa-se a proporção entre as respostas `true` e as respostas booleanas válidas, incluindo `false` no denominador. Campos nulos não entram nas médias nem nos denominadores. O espaço tranquilo permanece no perfil público do local e não entra neste cálculo.

A exposição de cada característica é o produto da sensibilidade normalizada pelo valor normalizado do local. O índice é `100 × (1 - soma das exposições / características comparáveis)`. A API calcula com decimais e arredonda apenas a resposta, para duas casas decimais.

Por exemplo, uma pessoa informa ruído 5 e luzes piscantes 5. Para um local com média de ruído de 2,5 e uma resposta negativa sobre luzes, as exposições são 0,375 e 0. O índice é 81,25. Se ainda não houver nenhuma resposta sobre luzes, a cobertura é 50% e o índice é `null`. Dados de diagnóstico, tipo de perfil e nível de suporte não entram na fórmula. Os índices entre pessoas com sensibilidades diferentes têm bases de comparação distintas.

## Endpoint e privacidade

`GET /api/locais/recomendacoes` exige JWT. O servidor lê o identificador do token e carrega apenas o consentimento e as cinco sensibilidades atuais em cada consulta. Campos como `usuarioId` enviados no query string não influenciam o resultado. Alterações de perfil e retirada de consentimento valem a partir da próxima consulta. As respostas personalizadas usam `Cache-Control: no-store`, e a pesquisa pública permanece em `GET /api/locais`.

A rota aceita os filtros `nome`, `cep`, `bairro`, `endereco`, `categoria`, `tipo`, `minLat`, `maxLat`, `minLng`, `maxLng`, `pagina` e `limite`. Os aliases `latitudeMin`, `latitudeMax`, `longitudeMin` e `longitudeMax` continuam aceitos. Consulte também os parâmetros opcionais `latitude`, `longitude` e `raioMetros` no [guia de proximidade](locais.md#pesquisa-por-proximidade). A página começa em 1, e o limite padrão é 100, até 200. Limites de região são opcionais e devem ser informados em conjunto.

| HTTP | Condição | Campo `codigo` |
|---|---|---|
| 200 | Busca concluída, inclusive quando o resultado é `[]` | — |
| 400 | Filtros inválidos | Erros de validação em `errors` |
| 400 | Consentimento ativo e nenhuma sensibilidade informada | `sensibilidades_necessarias` |
| 401 | JWT ausente ou inválido | — |
| 401 | Conta do token indisponível | `usuario_indisponivel` |
| 403 | Consentimento ausente ou retirado | `consentimento_necessario` |

## Ordenação e resposta

O PostgreSQL filtra locais ativos, agrega as avaliações em conjunto e ordena por cobertura completa primeiro, índice decrescente sem arredondar, distância crescente quando há proximidade, menor contagem entre as características comparáveis em ordem decrescente, nome e ID. O mínimo é zero quando nenhuma característica é comparável. A paginação é aplicada após a ordenação. O servidor mapeia apenas a página retornada para o contrato e não carrega comentários ou avaliações individuais.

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

## Teste no Swagger

1. Em uma instância de teste, faça login em `POST /api/auth/login` e autentique o Swagger com o `accessToken`.
2. Ative o consentimento em `PUT /api/usuarios/me/consentimento` com `{"consentimento":true}`. Em `PUT /api/usuarios/me/sensibilidades`, envie `{"ruido":5,"luzesPiscantes":5}`.
3. Execute `GET /api/locais/recomendacoes?nome=Café&pagina=1&limite=10`. Para testar o mapa, use `GET /api/locais/recomendacoes?minLat=-13.02&maxLat=-12.93&minLng=-38.53&maxLng=-38.41`.
4. Compare com uma segunda conta de teste ou altere a sensibilidade e repita a consulta. Ao revogar o consentimento, a próxima chamada retorna `403`. Sem autenticação, a recomendação retorna `401` e a pesquisa pública segue disponível.

## RF12 no mapa Angular

O controle **Para mim**, ao lado das categorias, começa desligado. Ao ativá-lo, o mapa abre a lista na primeira página e conserva o tipo de busca, o termo, a categoria e a região aplicável. Uma busca com termo consulta Salvador. Sem termo, a busca usa os limites visíveis e carrega até 600 locais. O modo público continua disponível ao desligar a personalização.

A lista mantém a ordem recebida da API. Um índice calculado aparece como `92,5/100` com o rótulo **Compatibilidade estimada**. Zero é um índice válido. Resultados sem índice permanecem acessíveis e indicam **Dados sensoriais insuficientes**, independentemente da indicação **Sem avaliações**. Os detalhes mostram a cobertura em quantidade de características, as respostas válidas e as características sem dados, junto ao perfil sensorial público e às experiências.

O interceptor autentica apenas a operação `GET /api/locais/recomendacoes` na origem e no caminho configurados. O Angular envia os filtros e o JWT. Os índices ficam em memória durante a consulta e são removidos na troca de sessão ou ao desligar a personalização. Uma requisição obsoleta é cancelada pelo fluxo de busca. Em caso de `401`, o mapa volta à busca pública com os filtros atuais. Os códigos `consentimento_necessario` e `sensibilidades_necessarias` oferecem acesso a **Meu perfil** enquanto a busca pública continua disponível. Ao voltar do perfil, ative **Para mim** para consultar as sensibilidades atuais. Publicar, editar ou excluir uma avaliação atualiza a pesquisa personalizada e mantém o local selecionado.

### Validação manual

Use uma instância isolada de teste.

1. Abra o mapa como visitante e pressione **Para mim**. Confira as opções de entrar ou criar conta e faça uma busca pública.
2. Entre sem consentimento e ative **Para mim**. Siga para **Meu perfil** e autorize o uso dos dados. Repita sem sensibilidades e confira a mensagem correspondente. Informe uma sensibilidade, volte ao mapa e ative o modo.
3. Combine uma categoria com buscas por nome, CEP, bairro e endereço. Carregue a página seguinte, quando disponível. Limpe a busca e mova o mapa para verificar a consulta regional. Confira que a legenda preserva a distinção entre locais com e sem avaliações.
4. Abra resultados com índice e com dados insuficientes. Compare a seção privada de compatibilidade com o perfil público. Inicie uma avaliação, edite um campo, tente mudar de modo e recuse o descarte. Em seguida, publique, edite ou exclua a avaliação para conferir a atualização.
5. Saia da conta ou expire a sessão e verifique a volta à busca pública. Entre em outra conta e ative **Para mim** para consultar o perfil atual. Repita em desktop e celular, incluindo o acesso ao controle e a rolagem de categorias por teclado.

Para repetir a suíte isolada de navegador, execute na pasta Angular `MAPTILER_API_KEY=teste npm start -- --host 127.0.0.1`. Em outro terminal, com Playwright e Chromium disponíveis, execute `node tests/browser/recomendacoes.mjs`. Se o Playwright estiver instalado fora do projeto, use `PLAYWRIGHT_MODULE` com o caminho absoluto de seu módulo. `CHROMIUM_EXECUTABLE` aceita o caminho de um Chromium já instalado e `SCREENSHOT_DIR` habilita a gravação das capturas. A suíte intercepta API e MapTiler localmente.
