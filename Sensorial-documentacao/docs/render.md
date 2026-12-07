# Publicação do Sensorial no Render

O serviço Docker executa o ASP.NET Core e serve o Angular na mesma origem. A interface usa `/api` para acessar o back-end. O PostgreSQL existente no Supabase continua externo ao contêiner.

## Criar o serviço

1. No Render, crie um **Web Service** e conecte o repositório Git. Selecione o branch que contém o Dockerfile.
2. Selecione **Docker** como runtime e **Free** como tipo de instância. Use a raiz do repositório como contexto de build e o arquivo `./Dockerfile`. Deixe o comando Docker padrão da imagem.
3. Configure **Health Check Path** como `/health`. O endpoint verifica se o processo está respondendo. O teste de conexão com o Supabase é separado.
4. Adicione as variáveis abaixo nas configurações de ambiente do serviço e inicie o deploy.
5. Abra `/health`, `/login` e `/cadastro` no domínio HTTPS do serviço. Para validar o banco, faça login com uma conta de teste e consulte `/api/locais`.

| Variável | Valor |
|---|---|
| `ConnectionStrings__DefaultConnection` | String de conexão Npgsql do banco existente. Use o **Session pooler** do Supabase se a conexão direta exigir IPv6 e o ambiente não tiver acesso. Configure TLS com validação do certificado conforme o endpoint e a CA do Supabase. |
| `Jwt__Key` | Chave aleatória exclusiva do ambiente, com pelo menos 32 bytes UTF-8. Pode ser gerada com `openssl rand -hex 32`. |
| `Jwt__Issuer` | Opcional. Padrão `Sensorial`. |
| `Jwt__Audience` | Opcional. Padrão `Sensorial.Api`. |
| `Jwt__ExpirationMinutes` | Opcional. Padrão `60`. |
| `ASPNETCORE_ENVIRONMENT` | `Production`, padrão da imagem. |
| `PORT` | Porta HTTP interna. Padrão `10000`. O serviço escuta em `0.0.0.0`. |
| `Swagger__Enabled` | Opcional. Defina `true` para habilitar `/swagger` e `/openapi/v1.json` em produção. Padrão desabilitado. |

O Render fornece `RENDER=true`. Nesse ambiente, a aplicação usa o protocolo informado pelo proxy, que termina o TLS e redireciona o tráfego público para HTTPS. Guarde a credencial do banco e a chave JWT nas variáveis privadas do serviço. Cadastre os valores para uso em runtime.

No plano gratuito, o primeiro acesso após um período de inatividade pode aguardar a inicialização do serviço.

## Build e teste local

A imagem usa Node 24 para compilar o Angular em `Sensorial/wwwroot/angular/dist/sensorial/browser`. O SDK .NET 10 publica a API e os arquivos compilados em `/app`. A imagem final usa o ASP.NET Core Runtime 10 e executa o processo com usuário sem privilégios. Os arquivos de configuração locais `appsettings*.json` ficam fora do contexto Docker. A imagem recebe configuração por variáveis de ambiente.

A partir da raiz, gere a imagem:

```bash
docker build -t sensorial:local .
```

Para testar a imagem sem conexão com o banco, gere uma chave temporária no terminal:

```bash
export Jwt__Key="$(openssl rand -hex 32)"
docker run --rm -p 127.0.0.1:10000:10000 -e Jwt__Key sensorial:local
```

Em outro terminal, confira `curl -i http://localhost:10000/health` e abra `http://localhost:10000/login`. Para testar operações de banco no contêiner, forneça também a variável `ConnectionStrings__DefaultConnection` no runtime.

Fora do Docker, o perfil local HTTPS e os User Secrets seguem disponíveis:

```bash
cd Sensorial/wwwroot/angular
npm ci
npm run build
cd ../../..
dotnet run --project Sensorial --launch-profile https
```

Abra `https://localhost:7201/login` ou `https://localhost:7201/swagger` em desenvolvimento.
