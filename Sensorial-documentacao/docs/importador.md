# Serviço geográfico e importador OSM

## Projetos e arquivos

| Caminho | Responsabilidade |
|---|---|
| `Sensorial` | Web API .NET 10, modelo, EF Core/Npgsql, identificação de bairros e regras compartilhadas de duplicidade |
| `Sensorial.Importer` | Console .NET 10 executado manualmente, com validação e inserção de estabelecimentos |
| `Sensorial.Tests` | Testes da API, das geometrias e do importador |
| `Sensorial/Data/GeoJson/salvador_bairros.geojson` | GeoJSON do IBGE incorporado no assembly da API e compartilhado pelo importador |
| `Sensorial/Data/GeoJson/salvador_estabelecimentos.geojson` | Extração OSM via Overpass, copiada para a saída do importador. O arquivo original permanece neste diretório e fica fora da imagem do Render |

A API usa NetTopologySuite 2.6.0 e NetTopologySuite.IO.GeoJSON 4.0.0. O serviço carrega a base incorporada uma vez por processo, prepara polígonos e multipolígonos e consulta um índice STRtree. A posição usa longitude como X e latitude como Y. Bordas são incluídas. Havendo mais de um bairro, prevalece o interior sobre a borda, seguido pelo menor código IBGE em ordem ordinal.

A cobertura dos bairros do IBGE não equivale ao limite municipal. Na API, um novo cadastro comunitário fora da cobertura retorna `400` pela [política territorial provisória](cadastro-colaborativo.md#cobertura-provisória). O cadastro usa a autoria do JWT e ignora valores de bairro enviados pelo cliente. No importador, coordenadas sem bairro ficam em revisão e não são elegíveis para inserção. O limite municipal oficial continua pendente.

## Executar localmente

Na raiz do repositório, com o SDK .NET 10:

```bash
dotnet build
dotnet test
dotnet run --project Sensorial.Importer -- --dry-run
```

Os GeoJSON são localizados pela saída do projeto e pelo assembly, independentemente do diretório de execução. Sem argumentos, o console só imprime a ajuda. O relatório padrão é `relatorios-osm/relatorio-osm.json`, relativo ao diretório de execução. Use `--output caminho` para gravar relatórios de execuções distintas em diretórios separados.

O dry-run roda sem conexão e indica que os resultados são provisórios. Se houver uma conexão válida, o console consulta os registros existentes em transação PostgreSQL **somente leitura**. Para essa etapa, use uma conta de leitura com acesso a `public.locais`. Uma falha na consulta é registrada e o dry-run continua sem considerar os registros do banco.

Para informar a conexão ao console, configure `ConnectionStrings__DefaultConnection` no ambiente ou use os User Secrets do projeto:

```bash
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "<string de conexão>" --project Sensorial.Importer
```

A configuração do console é independente da API. Ele não usa chave JWT. Nenhuma credencial deve ser incluída nos relatórios.

## Seleção e revisão

A chave é `tipo/id`, com tipo `node`, `way` ou `relation` e ID inteiro positivo de 64 bits. Se o identificador da feature e `@id` estiverem presentes, devem concordar. Cada registro precisa de nome válido e de uma geometria Point com coordenadas válidas. O ponto de um way ou relation vem da extração original. O importador não calcula um novo centro nem infere endereços.

Logradouro, número e CEP inválidos ou ausentes ficam nulos. CEP válido tem oito dígitos após remover hífens, pontos e espaços. A presença de um campo opcional inválido gera um aviso no relatório. A origem é `OPENSTREETMAP`, o tipo é `Estabelecimento`, o local é ativo e a autoria é nula. Cidade e UF são Salvador e BA.

| Prioridade | Tag | Classificação |
|---|---|---|
| 1 | `healthcare` | Saúde |
| 2 | `amenity` | Alimentação para restaurantes, cafés e serviços afins. Saúde para clínicas, hospitais e farmácias. Educação para instituições de ensino. Cultura para bibliotecas, teatros e cinemas. Comércio para mercados, bancos e afins |
| 3 | `tourism` | Hospedagem para acomodações, Cultura para museus e galerias, Lazer para atrações e parques temáticos |
| 4 | `leisure` | Lazer |
| 5 | `shop` | Alimentação para padarias, confeitarias e afins. Saúde para produtos médicos, ópticas e afins. Comércio para as demais lojas |
| 6 | `place` | Lazer para praças |

O primeiro mapeamento aplicável é selecionado e a tag original fica no relatório. Tags sem mapeamento passam para a próxima prioridade. Se nenhuma classificar o registro, a categoria é Outros.

A API e o importador usam o mesmo raio de 50 m, Haversine, normalização e regras de similaridade documentadas na [API de locais](locais.md). A categoria serve de desempate. O importador compara os registros entre si, inclusive representações OSM de tipos diferentes, e compara com os locais existentes no banco quando disponível. A mesma chave já gravada é ignorada, inclusive se o local estiver inativo. Chaves repetidas no arquivo precisam de uma revisão da fonte.

Casos semelhantes ficam bloqueados por padrão. Após conferir o relatório, crie um arquivo com uma chave OSM revisada por linha, como `node/123`. Linhas vazias e comentários iniciados por `#` são aceitos. A aprovação vale para a chave explicitamente listada e só libera possíveis duplicidades com campos válidos, bairro identificado e chave única. Uma chave já existente continua bloqueada.

```bash
dotnet run --project Sensorial.Importer -- --dry-run --aprovados aprovados.txt --output relatorios-osm/revisado
```

## Importação manual

Depois de revisar o relatório e conferir o [esquema do Supabase](locais-supabase.sql), use uma conexão com permissão de leitura e inserção. Confirme especialmente a restrição única de `osm_tipo` e `osm_id`.

```bash
dotnet run --project Sensorial.Importer -- --import --aprovados aprovados.txt --output relatorios-osm/importacao
```

O console revalida a base e exige que o operador digite `IMPORTAR` no terminal. Grava apenas inserções, em lotes de até 100 registros, com transação e nova verificação dos candidatos e das chaves. O bloqueio transacional é o mesmo do cadastro comunitário. Uma falha interrompe a execução e registra o lote afetado. Lotes já confirmados são preservados e suas chaves são reconhecidas na próxima execução. O importador não modifica locais comunitários nem avaliações e não roda na Web API ou no Render.

## Procedência

Os limites de bairros vieram do **IBGE**. A base de estabelecimentos é **© OpenStreetMap contributors**, licenciada sob ODbL, extraída anteriormente via Overpass. O importador lê a extração versionada sem chamar a Overpass nem reescrever o arquivo. Origem e par tipo/ID preservam a procedência e permitem distinguir os dados OSM dos comunitários. Avaliações são dados separados, associados ao identificador interno. Preserve a atribuição e as obrigações da ODbL ao publicar ou redistribuir os dados. [Créditos e licença do OpenStreetMap](https://www.openstreetmap.org/copyright)
