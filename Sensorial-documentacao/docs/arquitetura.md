# Arquitetura

Angular (Vercel) → HTTPS/JSON → Controllers → Services → Repositories → AppDbContext/EF Core → Npgsql → PostgreSQL/Supabase.

A Web API ASP.NET Core roda no Render. O PostgreSQL continua no Supabase. A API permite as origens configuradas do front-end via CORS. Veja as [instruções de publicação](render.md).

Projeto .NET 10 existente; mantenha versões instaladas compatíveis. Controllers lidam com HTTP; DTOs definem contratos e impedem exposição de entidades; Services validam regras; Repositories concentram consultas simples. Models representam as três tabelas existentes. Não há necessidade de arquitetura distribuída ou generic repository complexo.

## Banco
Schema public; tabelas usuarios, locais, avaliacoes. Identidades inteiras, campos SMALLINT mapeados como short?, coordenadas decimal(9,6), timestamps UTC, booleanos anuláveis. Unicidade usuario_id/local_id. Chaves estrangeiras sem cascade. Média não persistida. RLS e revogação de acesso anon/authenticated previstos; conexão administrativa pode ignorar RLS, portanto autorização na API é indispensável. Para produção, usar credencial de menor privilégio apropriada e validar TLS com CA confiável. Não modificar configuração remota automaticamente.

## Desenvolvimento
1. Cadastro/login/perfil privado; JWT, BCrypt e testes.
2. Locais e pesquisa.
3. Avaliações e médias.
4. Angular e mapa.
5. Integração, segurança e revisão.

Endpoints de teste de conexão e contagem existentes são temporários; remover ou restringir ao ambiente de desenvolvimento antes de publicar. Consulta de contagens não valida todas as colunas ou escritas. Nenhum teste automatizado deve usar o banco remoto por padrão.
