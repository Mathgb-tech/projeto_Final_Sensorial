# Seeder pelo SQL Editor do Supabase

Publique primeiro a versão da API que filtra avaliações simuladas. Para acessar a demonstração, publique também o Angular correspondente e configure `Demonstracao__Habilitada=true` no Render. Antes de reverter para uma API anterior ao isolamento, execute a limpeza.

1. No SQL Editor do projeto correto, execute o arquivo inteiro [01_preview.sql](01_preview.sql). Ele lista até 2.000 estabelecimentos, com os totais da seleção e os cenários disponíveis. O script usa apenas leitura. Pelo menos cinco locais sem avaliações são necessários para os cinco cenários.
2. Em um terminal interativo, na raiz do repositório, gere os três hashes com o mesmo BCrypt.Net usado na API. O comando pode restaurar o pacote do NuGet na primeira execução. Ele não usa conexão com o banco, e a senha digitada não aparece na tela, no histórico de comandos ou nos argumentos do processo.

   ```bash
   dotnet run --file Sensorial-documentacao/docs/seeder-sql/gerar-hashes.cs
   ```

3. Em uma cópia privada de [02_insert.sql](02_insert.sql), troque cada valor `COLE_HASH_*` pelo BCrypt correspondente, mantendo as aspas simples. Execute o arquivo inteiro e guarde o relatório com os IDs dos cenários. Evite versionar ou compartilhar a cópia preenchida. A segunda execução com a massa existente não grava novos registros. Em caso de colisão ou contas reservadas incompletas, a operação é cancelada.
4. Entre no Sensorial com `seeder-perfil-ruido@sensorial.invalid` ou `seeder-perfil-iluminacao@sensorial.invalid` e a senha digitada no gerador. Os sete avaliadores recebem um hash para uma senha aleatória descartada. Os cenários de cobertura completa apresentam compatibilidades 100, 50 e 0, com os extremos invertidos entre perfis.
5. Depois da apresentação, execute o arquivo inteiro [03_cleanup.sql](03_cleanup.sql). A limpeza remove avaliações com autor reservado e comentário de simulação exato. Contas com outros vínculos ficam preservadas. O relatório informa as quantidades removidas.

Os scripts usam as tabelas `public.usuarios`, `public.locais` e `public.avaliacoes` com as colunas já mapeadas na API. A seleção segue o Seeder e é recalculada no momento da inserção. Use o relatório da inserção se houver atividade entre o preview e a gravação. O SQL usa sua própria sequência pseudoaleatória com semente 42 e não garante os mesmos valores aleatórios do .NET. Nenhum script cria tabelas, extensões ou outros objetos no banco.
