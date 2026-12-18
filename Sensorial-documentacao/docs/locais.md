# API de locais

## Contratos

| Rota | Acesso | Resultado |
|---|---|---|
| GET /api/locais | Público | Lista paginada de locais ativos |
| GET /api/locais/{id} | Público | Local ativo ou 404 |
| POST /api/locais/possiveis-duplicados | JWT | Lista de candidatos ativos ou lista vazia |
| POST /api/locais | JWT | 201 com o local e cabeçalho Location, ou 409 com candidatos |

Entradas inválidas retornam 400. Nas duas rotas POST, pontos fora da cobertura de bairros retornam 400 com `errors.localizacao`. Cadastros gravam `COMUNIDADE`, autoria do JWT, data de cadastro e data de atualização. Origem, identificadores OSM, autoria e bairro não fazem parte da entrada de cadastro. Em locais com autoria nula, o vínculo continua opcional no banco. O identificador do autor não é público. A API ainda não oferece edição, então a data de atualização é inicializada no cadastro.

A listagem e o detalhe de locais incluem `totalAvaliacoes`, calculado pela consulta ao banco. Novos locais retornam `0` até receberem a primeira avaliação.

### Pesquisa e região

- `nome`, `bairro` e `endereco` têm correspondência parcial. `categoria` tem correspondência exata, com opções atuais preservadas. `tipo` aceita `Estabelecimento` e `PontoSensorial`.
- O PostgreSQL usa `lower` e `translate` para comparar os acentos comuns em português. Isso dispensa extensões, mas não é uma transliteração Unicode geral. Campos antigos gravados com letras e acentos decompostos podem comparar de forma diferente.
- `cep` compara exatamente os oito dígitos armazenados. Ponto, hífen e espaços são removidos; outras entradas não numéricas são rejeitadas. Os CEPs existentes devem estar armazenados só com dígitos.
- `minLat`, `maxLat`, `minLng`, `maxLng` são opcionais em conjunto, inclusivos e ordenados. Os nomes legados `latitudeMin`, `latitudeMax`, `longitudeMin`, `longitudeMax` continuam aceitos. Se um limite for repetido pelos dois nomes, os valores devem coincidir.
- `pagina` começa em 1, com máximo 10000. `limite` tem padrão 100 e máximo 200. A lista mantém o formato de array e ordena primeiro por nome, depois por ID. A região e os filtros são aplicados no banco antes da paginação.

```http
GET /api/locais?bairro=Pituba&categoria=Alimentação&cep=40020-000
GET /api/locais?minLat=-13.1&maxLat=-12.9&minLng=-38.6&maxLng=-38.3&limite=100&pagina=1
```

Os limites de região servem ao futuro carregamento do mapa. A API verifica os intervalos numéricos. A identificação de bairros durante o cadastro usa polígonos e a validação do município completo segue pendente.

### Pesquisa por proximidade

Envie `latitude` e `longitude` em graus decimais e `raioMetros` em conjunto. A latitude vai de −90 a 90, a longitude de −180 a 180, e os raios disponíveis são 50, 100, 250 e 500 metros. Um conjunto incompleto, vazio ou inválido retorna HTTP 400. Sem locais elegíveis no raio, a API responde com `200` e `[]`.

O filtro usa as coordenadas cadastradas dos locais ativos de Salvador, BA. A consulta aplica a caixa envolvente e a distância de Haversine, em linha reta, antes da paginação. A borda do raio é inclusiva. Os filtros de texto, CEP, categoria, tipo e região podem ser combinados. Ao enviar limites de região, o resultado contém a interseção do retângulo com o raio.

```http
GET /api/locais?latitude=-12.9714&longitude=-38.5014&raioMetros=50
GET /api/locais?latitude=-12.9714&longitude=-38.5014&raioMetros=250&categoria=Alimenta%C3%A7%C3%A3o&pagina=1&limite=20
GET /api/locais/recomendacoes?latitude=-12.9714&longitude=-38.5014&raioMetros=500&pagina=1&limite=20
```

A consulta comum é pública e ordena por distância, nome e ID. A consulta personalizada exige JWT e mantém a prioridade por cobertura e compatibilidade. Em empate de índice, aplica distância, menor contagem comparável em ordem decrescente, nome e ID. A resposta inclui `distanciaMetros` em cada local, inclusive no objeto `local` das recomendações. A propriedade é omitida em consultas sem proximidade.

Exemplo abreviado de um resultado da consulta comum para um local a aproximadamente 29,58 metros da origem informada.

```json
[
  {
    "id": 42,
    "nome": "Café da Praça",
    "latitude": -12.9714,
    "longitude": -38.501127,
    "distanciaMetros": 29.58163294924
  }
]
```

Exemplo abreviado da consulta personalizada para o mesmo local, com média de ruído 2 e somente a sensibilidade a ruído 5 informada no perfil.

```json
[
  {
    "local": { "id": 42, "nome": "Café da Praça", "distanciaMetros": 29.58163294924 },
    "compatibilidade": 75,
    "estado": "CompatibilidadeCalculada",
    "caracteristicasNecessarias": 1,
    "caracteristicasComparaveis": 1,
    "cobertura": 100,
    "caracteristicasSemDados": [],
    "respostasPorCaracteristica": { "ruido": 2 }
  }
]
```

As coordenadas da origem são usadas durante a consulta e as respostas por proximidade usam `Cache-Control: no-store`. Na futura integração Angular, use a mesma origem, raio e filtros na lista e na fonte dos marcadores e agrupamentos. Envie as três chaves ao aplicar a proximidade e remova as três ao desativá-la. Para a busca em toda a área atendida, omita os limites do mapa. Para limitar à área visível, envie os quatro limites em ambas as consultas. [Contrato das recomendações](recomendacoes.md)

### Duplicidades

A API filtra os locais ativos em um retângulo que contém o raio em torno da coordenada, diretamente no banco. Em seguida, mede a distância com Haversine em metros, usando raio terrestre de 6.371.008,8 m. Só considera candidatos a até 50 m inclusive, após arredondar a entrada à precisão do banco (seis casas decimais).

Os nomes são normalizados por decomposição Unicode, remoção de acentos, minúsculas e conversão de sequências de espaços e pontuação em um único espaço. Nomes normalizados iguais são candidatos. A API também sinaliza quando o nome mais curto tem pelo menos cinco caracteres e corresponde às palavras iniciais completas do nome mais longo, como SENAI e SENAI CIMATEC. A regra vale nas duas ordens. Para os demais nomes com pelo menos cinco caracteres, a similaridade de Levenshtein precisa ser de pelo menos 85%, calculada como `1 - edições / comprimento maior`. Categoria igual desempata resultados à mesma distância. Categoria, origem e tipo não excluem candidatos. Diferentes locais próximos podem coexistir.

Envie nome, categoria e coordenadas em `POST /api/locais/possiveis-duplicados`. O cadastro reaplica a mesma verificação, com bloqueio transacional no PostgreSQL. Um conflito tem a seguinte forma:

```json
{
  "titulo": "Possível duplicidade de local.",
  "candidatos": [
    {
      "id": 42, "nome": "Café da Praça", "categoria": "Alimentação",
      "endereco": "Rua da Praça", "bairro": "Pituba", "distanciaMetros": 16.68
    }
  ]
}
```

Para cadastrar um local realmente distinto após revisar os candidatos, repita o cadastro:

```json
{
  "nome": "Café da Praça", "tipo": "Estabelecimento", "categoria": "Alimentação",
  "latitude": -12.98, "longitude": -38.46,
  "confirmarLocalDistinto": true
}
```

### Categorias e próximas etapas

Alimentação, Comércio, Saúde, Educação, Lazer, Cultura, Hospedagem e Outros são a referência para o futuro mapeamento dos dados OSM. A API continua aceitando as classificações existentes.

O serviço identifica bairros pelo GeoJSON do IBGE durante o cadastro. Fora dos polígonos conhecidos, novos cadastros são rejeitados pela [cobertura provisória](cadastro-colaborativo.md#cobertura-provisória). A malha municipal oficial segue pendente. O [cadastro colaborativo](cadastro-colaborativo.md) usa o mapa e o ViaCEP como auxílio de endereço. A base OSM pode ser analisada offline com o [importador manual](importador.md). A [API de avaliações](avaliacoes.md) usa o ID interno para qualquer origem e calcula médias independentes por estímulo.

## Esquema no Supabase

`database.sql` descreve o esquema-alvo. Antes de publicar esta versão, confira no Supabase o esquema, especialmente se `public.locais.usuario_id` existe como `INTEGER` anulável e referencia `public.usuarios(id)` com `ON DELETE SET NULL`. O repositório anterior não comprova a existência dessa coluna no banco remoto. Use a parte de leitura de [locais-supabase.sql](locais-supabase.sql) e revise os comandos separados para o caso de ajustes.

As consultas projetam os dados públicos sem ler a coluna de autoria. A gravação exige a coluna, para nunca publicar um novo cadastro sem autoria. Confirme também os campos adicionados manualmente, a unicidade do par OSM e a restrição de origem. Preserve os registros antigos com autoria nula. Nenhum ajuste é executado automaticamente.
