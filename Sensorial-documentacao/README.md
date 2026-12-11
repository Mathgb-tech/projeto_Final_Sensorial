# Sensorial

Plataforma colaborativa de mapeamento de características sensoriais de estabelecimentos e espaços públicos. Busca aumentar a previsibilidade de visitas para pessoas com sensibilidades sensoriais, autistas ou não, sem diagnosticar ou garantir conforto.

## Stack
ASP.NET Core Web API (.NET 10), EF Core, Npgsql, PostgreSQL (Supabase), Swagger, JWT e BCrypt. Front-end Angular na Vercel e API no Render. Mapa público com MapTiler SDK JS, GeoJSON do IBGE para bairros de Salvador, base OpenStreetMap extraída por Overpass e complementação de endereços via ViaCEP.

## Execução local
Na pasta que contém o `.csproj`, execute `dotnet restore`, `dotnet user-secrets init` (se necessário), configure `ConnectionStrings:DefaultConnection` por User Secrets e execute `dotnet run --launch-profile https` (ou o perfil HTTP existente). Acesse `/swagger` em uma das URLs informadas no terminal. A senha do banco nunca deve ser versionada. Em outros ambientes, use a variável `ConnectionStrings__DefaultConnection` e `Jwt__Key`.

## Estado do projeto
Autenticação, perfil e telas iniciais Angular implementados. A API de locais oferece pesquisa e consulta por região e prepara os dados para a futura importação. O back-end identifica bairros e o importador OSM pode ser executado manualmente. O mapa público consulta a API de locais. O cadastro colaborativo usa seleção no mapa e consulta ViaCEP. A API de avaliações já oferece cadastro, edição, exclusão, listagem pública e perfil sensorial agregado. O mapa exibe perfis sensoriais e experiências da comunidade, permite gerenciar avaliações próprias e identifica os locais com avaliações. A validação territorial definitiva permanece planejada. Antes de publicar a nova API de locais, [confira o esquema do Supabase](docs/locais.md#esquema-no-supabase).

## Documentação

- [API de avaliações sensoriais e exemplos para Swagger](docs/avaliacoes.md)
- [API de recomendações por compatibilidade sensorial](docs/recomendacoes.md)
- [Requisitos](docs/requisitos.md)
- [Regras de negócio](docs/regras-de-negocio.md)
- [Arquitetura](docs/arquitetura.md)
- [SQL de referência](docs/database.sql)
- [Instruções para agentes](AGENTS.md)
- [Publicação no Render e na Vercel](docs/render.md)
- [API de locais e adequação do Supabase](docs/locais.md)
- [Serviço geográfico e importador OSM](docs/importador.md)
- [Mapa público e configuração do MapTiler](docs/mapa.md)
- [Cadastro colaborativo de locais](docs/cadastro-colaborativo.md)
