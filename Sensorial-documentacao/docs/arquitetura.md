# Arquitetura

Angular (Vercel) → HTTPS/JSON → Controllers → Services → Repositories → AppDbContext/EF Core → Npgsql → PostgreSQL/Supabase.

A Web API ASP.NET Core roda no Render. O PostgreSQL continua no Supabase. A API permite as origens configuradas do front-end via CORS. Veja as [instruções de publicação](render.md).

Projeto .NET 10 existente; mantenha versões instaladas compatíveis. Controllers lidam com HTTP; DTOs definem contratos e impedem exposição de entidades; Services validam regras; Repositories concentram consultas simples. Models representam as três tabelas existentes. Não há necessidade de arquitetura distribuída ou generic repository complexo.

## Banco
Schema public; tabelas usuarios, locais, avaliacoes. Identidades inteiras, campos SMALLINT mapeados como short?, coordenadas decimal(9,6), timestamps UTC, booleanos anuláveis. A tabela de avaliações usa a identidade inteira `id` como chave primária e uma restrição única em `(usuario_id, local_id)`. Vínculos de avaliações preservam as regras existentes. A autoria de locais comunitários admite nulos e usa ON DELETE SET NULL. Média não persistida. RLS e revogação de acesso anon/authenticated previstos; conexão administrativa pode ignorar RLS, portanto autorização na API é indispensável. Para produção, usar credencial de menor privilégio apropriada e validar TLS com CA confiável. Não modificar configuração remota automaticamente.

## Arquitetura geográfica

- **MapTiler SDK JS** renderiza o mapa no Angular e fornece os limites da região visível para a API. O usuário seleciona a posição dos cadastros no próprio mapa.
- **GeoJSON do IBGE** fornece os polígonos usados na identificação de bairros no back-end. A validação definitiva de Salvador exige uma base municipal oficial separada. Os limites retangulares do endpoint servem para consulta, e a validação territorial será feita por polígonos em etapa futura.
- **OpenStreetMap e Overpass API** foram a fonte e o meio de extração da base inicial. O importador manual lê o GeoJSON versionado e preserva tipo/ID OSM, atribuição e procedência, manter os dados importados distinguíveis dos comunitários e observar a ODbL. Atualizações por tipo/ID OSM manterão o ID interno e as avaliações existentes.
- **ViaCEP** complementa endereços no Angular, mantendo o bairro definitivo sob responsabilidade do back-end. A pesquisa atual usa o CEP armazenado em PostgreSQL.

Locais das duas origens compartilham o mesmo identificador interno e recebem avaliações pela mesma associação. O PostgreSQL calcula os agregados por estímulo sob demanda, e a consulta de locais projeta a contagem de avaliações. A exclusão de uma avaliação remove o registro.

## Estado da implementação

Implementados: cadastro e autenticação JWT, perfil privado, interface inicial Angular, API de locais comunitários, listagem e pesquisa de locais ativos, consulta paginada por região e detecção de possíveis duplicidades. A verificação do esquema local no Supabase é pré-requisito para publicar esta versão. Veja o [guia de locais](locais.md).

A identificação de bairros no cadastro e o importador manual em .NET 10 estão implementados. O mapa público já oferece consulta e pesquisa. O cadastro pelo mapa usa ViaCEP para sugerir endereço. O painel Angular consome a [API de avaliações](avaliacoes.md) ao selecionar um local e atualiza a fonte GeoJSON quando a contagem muda. A validação territorial definitiva continua planejada. Consulte o [guia do importador](importador.md). O endpoint de saúde verifica o processo. Nenhum teste automatizado deve usar o banco remoto por padrão.
