# Instruções para agentes — Sensorial

Leia README.md, docs/requisitos.md, docs/regras-de-negocio.md, docs/arquitetura.md e docs/database.sql antes de modificar o projeto. Respeite o escopo solicitado na tarefa atual. O responsável deseja construir o MVP primeiro.

- Inspecione a solução, o csproj, os Models, AppDbContext, Program.cs e pacotes existentes. Preserve a infraestrutura que funciona; não recrie o projeto.
- Use ASP.NET Core com Controllers, EF Core/Npgsql e o PostgreSQL existente no Supabase. Preserve nomes snake_case no banco, PascalCase em C# e as três entidades Usuario, Local, Avaliacao. Não use Supabase Auth ou acesso direto do Angular ao banco.
- Não execute migrations, EnsureCreated, EnsureDeleted, scripts DDL ou operações sobre o banco remoto sem autorização expressa. docs/database.sql é referência, não um script de inicialização automática. Relate divergências de esquema antes de alterá-lo.
- Mantenha Controllers enxutos, DTOs explícitos, Services para regras de negócio e Repositories simples para persistência. Use DI, async/await e LINQ. Evite dependências ou abstrações desnecessárias.
- Nunca exponha senha, hash, token, e-mail alheio, diagnóstico, nível de suporte ou sensibilidades em respostas públicas. Não registre esses dados em logs. Use BCrypt para senhas e JWT com validação de assinatura, emissor, audiência e expiração. Obtenha o ID do autor pelo token validado, nunca pelo corpo da requisição.
- Segredos ficam em User Secrets ou variáveis de ambiente. Não solicite credenciais reais no chat, não as inclua em commits, fixtures ou documentação. Se o ambiente não tiver credenciais, execute testes isolados e informe a limitação; não invente resultados.
- Consentimento específico e voluntário para dados sensíveis; permita cadastro e uso sem fornecê-los. Perfil privado e editável. Retirada do consentimento deve limpar os campos sensíveis e redefinir perfil sensível para NaoInformado em operação consistente. Não derive sensibilidades do nível de suporte.
- Valide entradas e restrições no serviço/API; trate conflitos de unicidade também no banco. Retorne HTTP 400, 401, 403, 404, 409 conforme apropriado; não exponha detalhes internos de exceções.
- Não implemente recomendações automáticas, IA, mapas de calor, rotas, chat, pagamentos ou outras funcionalidades futuras sem pedido explícito. Não inicie o front-end numa tarefa exclusivamente de back-end.
- Execute dotnet build e testes disponíveis; acrescente testes relevantes isolados, sem usar dados reais. Não afirme ter executado testes que não executou. Informe arquivos alterados, decisões, resultados, limitações e passos manuais. Não faça push ou merge sem solicitação.

- Consulte docs/locais.md antes de alterar a API de locais. Use bounds somente para consulta, nunca para validar o território de Salvador. A validação definitiva e a identificação de bairros dependem dos polígonos do IBGE no back-end.
- Preserve a procedência, a atribuição ODbL e o identificador interno estável dos locais importados. Cadastros públicos gravam origem COMUNIDADE e obtêm a autoria do JWT. Preserve registros antigos com autoria nula.

- Consulte docs/importador.md para trabalhar com os GeoJSON. Preserve as bases originais. O importador é um console manual e separado do Render. Use somente o dry-run em tarefas de desenvolvimento. A execução de importações reais requer autorização expressa.
