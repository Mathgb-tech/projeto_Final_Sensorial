# Sensorial

## 1. Descrição do projeto

O Sensorial é uma plataforma colaborativa de mapeamento sensorial de estabelecimentos e espaços públicos de Salvador (BA). Seu objetivo é permitir que pessoas com diferentes sensibilidades conheçam as características dos ambientes antes de visitá-los, favorecendo a previsibilidade e a autonomia.

O sistema oferece um mapa interativo com pesquisa de locais, avaliações sensoriais da comunidade, cadastro colaborativo e recomendações personalizadas de acordo com o perfil do usuário. O índice de compatibilidade é estimativo e não garante conforto sensorial.

## 2. Tecnologias utilizadas

| Tecnologia | Finalidade |
| --- | --- |
| C# e ASP.NET Core Web API (.NET 10) | Back-end e API REST |
| Angular 21 e TypeScript | Front-end |
| PostgreSQL (Supabase) | Banco de dados |
| Entity Framework Core e Npgsql | Acesso ao banco de dados |
| JWT e BCrypt | Autenticação e proteção de senhas |
| Swagger | Documentação e testes da API |
| MapTiler SDK JS | Mapa interativo |
| OpenStreetMap, IBGE e ViaCEP | Dados geográficos e consulta de endereços |
| Render e Vercel | Hospedagem do back-end e do front-end |

## 3. Instruções de execução

**Pré-requisitos:** Git, SDK .NET 10, Node.js 24 com npm, acesso a um banco PostgreSQL com o esquema do Sensorial previamente preparado e uma chave pública do MapTiler.

### Back-end

Clone o repositório e acesse a pasta da API:

```bash
git clone https://github.com/Mathgb-tech/projeto_Final_Sensorial.git
cd projeto_Final_Sensorial/Sensorial
dotnet restore
```

O repositório é privado enquanto essa configuração estiver ativa; o usuário precisará de acesso autorizado.

Configure a conexão do banco e uma chave JWT privada de pelo menos 32 bytes por meio de User Secrets. Substitua os valores entre sinais de menor e maior pelas credenciais do seu ambiente:

```bash
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "<string de conexão PostgreSQL>"
dotnet user-secrets set "Jwt:Key" "<chave privada de pelo menos 32 bytes>"
dotnet dev-certs https --trust
dotnet run --launch-profile https
```

Acesse o Swagger em [https://localhost:7201/swagger](https://localhost:7201/swagger).

O banco deve estar preparado antes da execução. Consulte a documentação do esquema em `Sensorial-documentacao/docs/locais.md` e `Sensorial-documentacao/docs/database.sql`. O SQL de referência não deve ser executado diretamente no banco existente. Não versione credenciais.

### Dados sintéticos de homologação

O console .NET 10 seleciona estabelecimentos existentes e gera usuários e avaliações fictícias em um banco isolado. Consulte o [guia do Seeder](Sensorial-documentacao/docs/seeder.md) para simular, inserir ou limpar a massa.

### Front-end

Em outro terminal, a partir da raiz do repositório, execute:

```bash
cd Sensorial/wwwroot/angular
npm ci
```

No Windows (PowerShell), configure a chave e inicie a aplicação:

```powershell
$env:MAPTILER_API_KEY = "<chave pública do MapTiler>"
npm start
```

No Linux ou macOS, use:

```bash
MAPTILER_API_KEY="<chave pública do MapTiler>" npm start
```

Acesse [http://localhost:4200](http://localhost:4200). O front-end utiliza a API local em `https://localhost:7201/api`.

## 4. Endpoints da API

As rotas identificadas como **JWT** exigem autenticação mediante o cabeçalho `Authorization: Bearer <token>`, utilizando o token obtido no login.

### Autenticação e usuário

| Método | Endpoint | Acesso | Descrição |
| --- | --- | --- | --- |
| POST | `/api/auth/cadastro` | Público | Cadastra um usuário. |
| POST | `/api/auth/login` | Público | Autentica o usuário e retorna o token JWT. |
| GET | `/api/usuarios/me` | JWT | Consulta os dados e o perfil do usuário autenticado. |
| PUT | `/api/usuarios/me` | JWT | Atualiza os dados da conta. |
| PUT | `/api/usuarios/me/sensibilidades` | JWT | Atualiza as sensibilidades individuais. |
| PUT | `/api/usuarios/me/consentimento` | JWT | Registra ou retira o consentimento para dados sensoriais. |

### Locais e recomendações

| Método | Endpoint | Acesso | Descrição |
| --- | --- | --- | --- |
| GET | `/api/locais` | Público | Lista e pesquisa locais, com filtros por nome, CEP, bairro, endereço, categoria e proximidade. |
| GET | `/api/locais/{id}` | Público | Consulta os detalhes de um local. |
| POST | `/api/locais` | JWT | Cadastra um novo local. |
| POST | `/api/locais/possiveis-duplicados` | JWT | Verifica possíveis duplicidades no cadastro. |
| GET | `/api/locais/recomendacoes` | JWT | Lista locais priorizados por compatibilidade sensorial com o perfil do usuário. |

### Avaliações sensoriais

| Método | Endpoint | Acesso | Descrição |
| --- | --- | --- | --- |
| GET | `/api/locais/{id}/perfil-sensorial` | Público | Consulta o perfil sensorial agregado do local. |
| GET | `/api/locais/{id}/avaliacoes` | Público | Lista avaliações e relatos da comunidade. |
| POST | `/api/locais/{id}/avaliacoes` | JWT | Registra uma avaliação sensorial. |
| GET | `/api/locais/{id}/avaliacoes/minha` | JWT | Consulta a própria avaliação. |
| PUT | `/api/locais/{id}/avaliacoes/minha` | JWT | Atualiza a própria avaliação. |
| DELETE | `/api/locais/{id}/avaliacoes/minha` | JWT | Exclui a própria avaliação. |

Consulte o Swagger para verificar os parâmetros, formatos das requisições e respostas da API.
