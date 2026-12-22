# Seeder de homologação

O `Sensorial.Seeder` é um console .NET 10 executado manualmente, separado do Render. Por padrão, use um PostgreSQL isolado com o esquema do Sensorial já preparado e estabelecimentos ativos já cadastrados. O console grava somente em usuários e avaliações. Ele dispensa migrations e preserva os registros dos estabelecimentos.

Para preparar a demonstração diretamente pelo Supabase, veja os [scripts do SQL Editor](seeder-sql/README.md).

## Configuração e comandos

Configure `SENSORIAL_SEEDER_CONNECTION` no ambiente local com uma conexão PostgreSQL dedicada que informe o host, o banco e o usuário explicitamente. O host deve ser `127.0.0.1`, `::1` ou `localhost`, e o nome do banco deve ser `sensorial_homologacao` ou começar com `sensorial_teste_`. Para um banco remoto de homologação, use um túnel autorizado em loopback com destino ao ambiente isolado. Confirme o destino antes de abrir o túnel. O console ignora `ConnectionStrings__DefaultConnection` e User Secrets de outros projetos.

Para inserir, configure também `SENSORIAL_SEEDER_PASSWORD` com uma senha exclusiva da homologação, de pelo menos 12 caracteres e até 72 bytes. Ela permite entrar com as duas contas controladas e é armazenada apenas como hash BCrypt. As sete contas que assinam as avaliações recebem uma senha aleatória descartada pelo console. Os comandos abaixo partem da raiz do repositório e pressupõem que as variáveis já estão configuradas.

```bash
dotnet run --project Sensorial.Seeder -- --seed 42 --limit 2000
dotnet run --project Sensorial.Seeder -- --insert --seed 42 --limit 2000
dotnet run --project Sensorial.Seeder -- --cleanup
```

O primeiro comando usa uma transação somente leitura e imprime um relatório JSON. `--dry-run` é opcional. `--limit` aceita valores de 1 a 2.000. O seed padrão é `42`. Para reproduzir as visitas em outro dia, use `--reference-utc AAAA-MM-DD` com a mesma data UTC dos dois planejamentos, os mesmos parâmetros e a mesma base de locais e avaliações. A data de registro é a hora real da execução.

A inserção usa lotes de 250 avaliações em uma transação única. O console serializa operações de escrita do Seeder no mesmo banco. Uma nova inserção com contas do Seeder ainda presentes só retorna o que já existe. Para gerar outra massa, limpe os dados e execute a inserção novamente. O relatório de planejamento ou inserção inclui os IDs dos cenários. Relatórios de execuções repetidas e de limpeza contabilizam os locais com avaliações marcadas já registradas. Guarde o relatório inicial para consultar o ID reservado sem avaliações.

## Demonstração no Supabase

Publique primeiro a API desta versão e confirme que todas as instâncias estão atualizadas. Publique também esta versão do Angular para usar os dados de demonstração no mapa. A API oculta avaliações simuladas de visitantes e usuários comuns mesmo com a demonstração desabilitada. A versão anterior da API não contém esse filtro. Remova os dados simulados antes de voltar a uma versão anterior.

| Onde | Variável | Valor |
| --- | --- | --- |
| Render, API | `Demonstracao__Habilitada` | `true` para habilitar as duas contas de demonstração. O padrão é `false`. |
| Terminal do Seeder | `SENSORIAL_SEEDER_DEMO_CONNECTION` | Conexão PostgreSQL dedicada. Banco `postgres`, porta `5432`, `SSL Mode=VerifyFull` e senha. Use host direto do Supabase ou o pooler em modo sessão. Configure `Root Certificate` caso o certificado necessário esteja fora da cadeia confiável do sistema. |
| Terminal do Seeder | `SENSORIAL_SEEDER_DEMO_PROJECT_REF` | Referência de 20 caracteres do projeto Supabase. O console confere a referência no host direto ou no sufixo do usuário do pooler. |
| Terminal do Seeder | `SENSORIAL_SEEDER_PASSWORD` | Senha exclusiva das duas contas. Necessária para inserção. |

```bash
dotnet run --project Sensorial.Seeder -- --demo --seed 42 --limit 2000
dotnet run --project Sensorial.Seeder -- --insert --demo --seed 42 --limit 2000
dotnet run --project Sensorial.Seeder -- --cleanup --demo
```

`--demo` escolhe exclusivamente a conexão remota dedicada. Sem `--insert` ou `--cleanup`, o console inicia transação somente leitura. Confira o relatório antes de inserir. O Seeder reconhece as mesmas marcações das versões anteriores e, se houver contas reservadas com os dados esperados, evita uma segunda inserção. A limpeza exige a identidade do autor e o marcador exato no comentário. Registros fora desse conjunto são preservados.

## Contrato para o Angular

- Após o login, o booleano `modoDemonstracao` de `GET /api/usuarios/me` indica se o futuro aviso deve ser exibido. A API valida o JWT, a identidade da conta e a configuração no servidor. A sessão de demonstração permite apenas consultas.
- O Angular envia `Authorization: Bearer <token>` à origem configurada da API nas consultas de listagem, detalhes, perfil sensorial e avaliações públicas quando o JWT traz o indicador de demonstração. O endpoint de recomendações continua exigindo JWT. Os endpoints e formatos atuais são preservados. Uma sessão autorizada recebe as avaliações reais e as simuladas. Sem autorização, os mesmos endpoints mostram apenas as reais.
- Ao mudar a sessão de demonstração, o mapa descarta resultados de locais, contadores, experiências e recomendações mantidos no cliente antes de consultar novamente. As respostas da API dessas consultas usam `Cache-Control: no-store`.

## Seleção e cenários

A seleção prioriza os estabelecimentos ativos sem avaliações. Dentro de cada prioridade, o Seeder alterna categorias e, dentro de cada categoria, bairros. Bairros sem identificação entram em um grupo próprio. Os padrões de avaliações são hipotéticos e variam por categoria, com alguns campos nulos. Cada local avaliado recebe de três a sete avaliações sintéticas de autores distintos. Um local reservado fica com zero avaliações.

Em uma base isolada com pelo menos cinco estabelecimentos sem avaliações e limite suficiente, o relatório lista os cinco cenários abaixo. Com menos locais disponíveis, o Seeder mantém a ordem da tabela e usa apenas os cenários possíveis. Mantenha outras gravações suspensas nesses locais enquanto valida os resultados conhecidos.

| Cenário | `seeder-perfil-ruido@sensorial.invalid` | `seeder-perfil-iluminacao@sensorial.invalid` |
| --- | --- | --- |
| Sem avaliações | Sem índice | Sem índice |
| Ruído baixo e iluminação alta | 100 | 0 |
| Intensidades moderadas | 50 | 50 |
| Ruído alto e iluminação baixa | 0 | 100 |
| Somente odores informados | Dados insuficientes | Dados insuficientes |

As contas têm consentimento cadastrado e sensibilidade 5 apenas para o estímulo indicado. Com qualquer uma delas, “Para mim” deve apresentar os três cenários completos na ordem 100, 50 e 0, com os locais de compatibilidade alta e baixa invertidos entre os perfis. Compare os IDs indicados no relatório. Outros estabelecimentos do banco podem aparecer intercalados.

## Limpeza e teste automatizado

A limpeza identifica as contas pelo par de nome e e-mail reservados e as avaliações pelo autor sintético e pelo comentário de simulação. Preserve essas marcações. Avaliações sem o comentário reservado são preservadas, assim como contas que ainda possuam avaliações ou autoria de locais. Um e-mail reservado associado a outro nome bloqueia a operação. Os estabelecimentos permanecem intactos.

O teste de integração do Seeder requer `SENSORIAL_SEEDER_TEST_POSTGRES` apontando para um banco local descartável chamado `sensorial_teste_seeder`, com o esquema preparado e sem locais. Prepare um banco descartável novo antes de repetir esse teste. Para a suíte relacional existente, use separadamente `SENSORIAL_TEST_POSTGRES` com o banco `sensorial_teste_avaliacoes`. Sem as configurações, os respectivos testes relacionais são ignorados.
