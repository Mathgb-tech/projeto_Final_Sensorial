# Arquitetura

Angular (Vercel) → HTTPS/JSON → Controllers → Services → Repositories → AppDbContext/EF Core → Npgsql → PostgreSQL/Supabase.

A Web API ASP.NET Core roda no Render. O PostgreSQL continua no Supabase. A API permite as origens configuradas do front-end via CORS. Veja as [instruções de publicação](render.md).

Projeto .NET 10 existente; mantenha versões instaladas compatíveis. Controllers lidam com HTTP; DTOs definem contratos e impedem exposição de entidades; Services validam regras; Repositories concentram consultas simples. Models representam as três tabelas existentes. Não há necessidade de arquitetura distribuída ou generic repository complexo.

## Banco
Schema public; tabelas usuarios, locais, avaliacoes. Identidades inteiras, campos SMALLINT mapeados como short?, coordenadas decimal(9,6), timestamps UTC, booleanos anuláveis. Unicidade usuario_id/local_id. Vínculos de avaliações preservam as regras existentes. A autoria de locais comunitários admite nulos e usa ON DELETE SET NULL. Média não persistida. RLS e revogação de acesso anon/authenticated previstos; conexão administrativa pode ignorar RLS, portanto autorização na API é indispensável. Para produção, usar credencial de menor privilégio apropriada e validar TLS com CA confiável. Não modificar configuração remota automaticamente.

## Arquitetura geográfica

- **MapTiler SDK JS** renderizará o mapa no Angular e fornecerá os limites da região visível para a API. O usuário selecionará a posição dos cadastros no próprio mapa.
- **GeoJSON do IBGE** fornecerá polígonos para identificar bairros e validar Salvador no back-end. Os limites retangulares do endpoint servem para consulta, e a validação territorial será feita por polígonos em etapa futura.
- **OpenStreetMap e Overpass API** serão a fonte e o meio de extração da base inicial. A extração futura deverá preservar tipo/ID OSM, atribuição e procedência, manter os dados importados distinguíveis dos comunitários e observar a ODbL. Atualizações por tipo/ID OSM manterão o ID interno e as avaliações existentes.
- **ViaCEP** complementará endereços em etapa posterior. A pesquisa atual usa o CEP armazenado em PostgreSQL.

Locais das duas origens compartilham o mesmo identificador interno e poderão receber avaliações pela mesma associação. As médias serão calculadas por estímulo, sob demanda, sobre avaliações válidas e ativas.

## Estado da implementação

Implementados: cadastro e autenticação JWT, perfil privado, interface inicial Angular, API de locais comunitários, listagem e pesquisa de locais ativos, consulta paginada por região e detecção de possíveis duplicidades. A verificação do esquema local no Supabase é pré-requisito para publicar esta versão. Veja o [guia de locais](locais.md).

Planejados: mapa, validação territorial e identificação de bairros, importação, consulta ViaCEP e módulo de avaliações. O endpoint de saúde verifica o processo. Nenhum teste automatizado deve usar o banco remoto por padrão.
