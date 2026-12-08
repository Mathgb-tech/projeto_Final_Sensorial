# Publicação do Sensorial no Render e na Vercel

O Angular roda na Vercel e acessa a Web API ASP.NET Core no Render por HTTPS. Apenas a API se conecta ao PostgreSQL do Supabase. Cada serviço tem um build separado.

## Back-end no Render

1. Crie ou atualize um **Web Service** conectado ao repositório. Selecione **Docker** e, para o MVP, **Free**.
2. Use a raiz do repositório como contexto e `./Dockerfile` como Dockerfile Path. Deixe o comando Docker padrão da imagem.
3. Defina **Health Check Path** como `/health`. Esse endpoint mede a disponibilidade do processo sem abrir conexão com o Supabase.
4. Configure as variáveis abaixo, publique o serviço e copie sua origem HTTPS para configurar a Vercel.

| Variável | Valor |
|---|---|
| `ConnectionStrings__DefaultConnection` | String Npgsql do banco existente. Se a conexão direta exigir IPv6, use um endpoint compatível, como o Session pooler do Supabase. Configure TLS conforme o endpoint e a CA do Supabase. |
| `Jwt__Key` | Chave privada, exclusiva do ambiente, de pelo menos 32 bytes UTF-8. Gere com `openssl rand -hex 32`. |
| `Jwt__Issuer` | Opcional. Padrão `Sensorial`. |
| `Jwt__Audience` | Opcional. Padrão `Sensorial.Api`. |
| `Jwt__ExpirationMinutes` | Opcional. Padrão `60`. |
| `ASPNETCORE_ENVIRONMENT` | `Production`, padrão da imagem. |
| `PORT` | Opcional. Padrão `10000`. A API escuta em `0.0.0.0`. |
| `Swagger__Enabled` | Opcional. Defina `true` para expor `/swagger` e `/openapi/v1.json`. Desabilitado por padrão em produção. |
| `Cors__AllowedOrigins__0` | Origem HTTPS exata do site na Vercel, por exemplo `https://sensorial.vercel.app`, sem caminho nem barra final. |

O Render fornece `RENDER=true` e termina o TLS no proxy. Guarde as credenciais exclusivamente nas variáveis privadas do serviço. O Dockerfile restaura e publica a API .NET 10. O diretório Angular inteiro fica fora do contexto Docker e da publicação do .NET.

### CORS

Quando souber a URL da Vercel, salve a origem no Render e aplique a configuração. Para um domínio personalizado ou preview autorizado, adicione outra variável indexada, como `Cors__AllowedOrigins__1`. Em produção, a política aceita somente as origens HTTPS cadastradas. Em `Development`, inclui também `http://localhost:4200`. Os métodos autorizados para chamadas do navegador são GET, POST e PUT, e os cabeçalhos são Accept, Authorization e Content-Type. O perfil envia o JWT no cabeçalho Authorization. Previews com URL variável precisam de uma origem específica autorizada.

## Front-end na Vercel

Importe o mesmo repositório e use:

| Configuração | Valor |
|---|---|
| Root Directory | `Sensorial/wwwroot/angular` |
| Framework Preset | `Angular` |
| Node.js Version | `24.x` |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist/sensorial/browser`, relativa ao Root Directory |
| Variável `API_BASE_URL` | Origem HTTPS pública do Render, por exemplo `https://sensorial-api.onrender.com` |
| Variável `MAPTILER_API_KEY` | Chave pública do MapTiler para o mapa, com domínios autorizados no MapTiler Cloud. |

Configure `API_BASE_URL` no escopo **Production**. Configure também em **Preview** se quiser gerar builds nessa modalidade. Informe a origem sem o sufixo `/api`. O build adiciona o sufixo e incorpora a URL pública ao JavaScript. Após mudar a URL, gere um novo deploy. A Vercel precisa somente dessa URL pública. Chaves JWT e credenciais do banco ficam no Render.

O `vercel.json` configura o fallback para `index.html` em navegações diretas. Depois de publicar, abra `/login` e `/cadastro` na Vercel, atualize cada página e teste o acesso ao perfil. Consulte `/health` no domínio do Render. Valide o banco com uma conta de teste e consulte `/api/locais`.

## Desenvolvimento local

Na raiz do repositório, com os User Secrets da API já configurados:

```bash
dotnet dev-certs https --trust
dotnet run --project Sensorial --launch-profile https
```

Em outro terminal:

```bash
cd Sensorial/wwwroot/angular
npm ci
npm start
```

Abra `http://localhost:4200/login`. O build de desenvolvimento chama `https://localhost:7201/api`. O Swagger local fica em `https://localhost:7201/swagger`.

Para compilar o front-end de produção localmente, execute `API_BASE_URL=https://seu-backend.onrender.com npm run build` na pasta Angular, substituindo a origem pelo endereço real.

Os detalhes da configuração do mapa estão no [guia do MapTiler](mapa.md).
