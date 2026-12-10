# Interface pública do mapa

A rota `/` exibe o mapa de Salvador e a lista pública da API de locais. `/login` e `/cadastro` continuam públicos, e `/meu-perfil` exige JWT. Entrar e sair levam ao mapa público. O token permanece em memória e as consultas de locais não enviam o JWT.

## Configuração local

Use Node 24. Na raiz do repositório, com a API configurada nos User Secrets:

```bash
dotnet run --project Sensorial --launch-profile https
```

Em outro terminal:

```bash
cd Sensorial/wwwroot/angular
npm ci
MAPTILER_API_KEY='<chave pública do MapTiler>' npm start
```

No PowerShell, use `$env:MAPTILER_API_KEY='<chave pública do MapTiler>'` antes de `npm start`. Abra `http://localhost:4200`. A API de desenvolvimento permanece em `https://localhost:7201/api`. Sem chave, a aplicação abre a lista e a pesquisa e informa que o mapa está indisponível.

## Vercel e MapTiler Cloud

Mantenha o Root Directory `Sensorial/wwwroot/angular`, `npm ci` na instalação, `npm run build` no build e `dist/sensorial/browser` na publicação. O `vercel.json` continua tratando os links diretos. Configure no escopo Production, e em Preview se usado:

| Variável | Valor |
|---|---|
| `API_BASE_URL` | Origem HTTPS pública do Render, sem `/api` |
| `MAPTILER_API_KEY` | Chave pública do navegador para o MapTiler Cloud |

O mesmo script injeta a chave por `SENSORIAL_MAPTILER_API_KEY` no desenvolvimento e no build. O bundle expõe essa chave ao navegador por definição. No MapTiler Cloud, restrinja a chave aos domínios autorizados de produção, preview e desenvolvimento conforme o uso. Mudanças nas variáveis exigem novo build. O front-end não usa credenciais do Supabase.

## Pesquisa e carregamento

O seletor envia `nome`, `cep`, `bairro` ou `endereco` para `GET /api/locais`, junto à categoria quando selecionada. A pesquisa percorre toda a base por páginas de 50 locais acionadas em **Carregar mais locais**. Enquanto uma pesquisa estiver ativa, mover o mapa não restringe os resultados. **Limpar pesquisa** volta a usar os limites da região visível.

Na navegação por região, a interface aguarda 300 ms depois da movimentação. Os quatro limites são enviados juntos. A chamada usa até três páginas de 200 locais e para assim que uma página vier incompleta. Uma terceira página cheia indica que a vista pode conter mais de 600 registros e que o usuário deve aproximar o mapa. O cliente descarta IDs repetidos e cancela consultas antigas quando o foco da pesquisa ou o mapa muda.

O MapTiler SDK é carregado quando a página tem chave. O worker empacotado pelo SDK é servido na mesma origem da aplicação. Uma única fonte GeoJSON com longitude e latitude agrupa os marcadores por zoom e usa os IDs internos. A lista pode ser usada sem renderização cartográfica. Selecionar um local consulta `GET /api/locais/{id}`. A atribuição cartográfica permanece visível. Para criar um local em três etapas, consulte o [guia de cadastro colaborativo](cadastro-colaborativo.md).

A geolocalização é solicitada apenas ao clicar em **Minha localização**. A posição é usada no navegador para mover o mapa. Os limites de navegação são aproximados e a API continua responsável pela validação territorial definitiva. Os marcadores preenchidos com detalhe central representam locais com avaliações. Os marcadores de contorno representam locais sem avaliações. A seleção recebe destaque no contorno, e o cadastro conserva o marcador dourado. Os clusters contam os locais agrupados. O painel consulta o perfil sensorial e as experiências somente para o local selecionado. Veja o [fluxo de avaliações](avaliacoes.md#interface-no-mapa). O mapa preserva o crédito do MapTiler e do OpenStreetMap. [Atribuição OpenStreetMap](https://www.openstreetmap.org/copyright)

## Interface centrada no mapa

A faixa flutuante usa os parâmetros existentes de nome, CEP, bairro e endereço. A opção de categoria é única e pode ser desmarcada. A lista informa a quantidade já carregada e distingue a região visível da busca em Salvador. Fechar o painel preserva a pesquisa, os filtros e a câmera. Enquanto a consulta geográfica estiver ativa, **Ver lista da região** abre os locais que já foram carregados.

No perfil do local, o rótulo de intensidade usa o inteiro mais próximo na escala de 1 a 5, com meios arredondados para cima. A média numérica devolvida pela API e a quantidade de respostas continuam visíveis. Uma média nula aparece como **Sem dados**. A frequência de luzes piscantes e espaço tranquilo informa o total de respostas válidas, inclusive quando houve respostas e 0% indicou presença.

O menu **Sua conta** consulta `GET /api/usuarios/me` quando aberto durante uma sessão válida. O Angular mantém o JWT em memória e apaga os dados exibidos no menu ao fechá-lo ou encerrar a sessão. Rascunhos de contribuição ficam vinculados à conta que os iniciou durante o fluxo de reautenticação.

## Validação

`npm test` roda os testes de conversão GeoJSON, paginação, teto de carregamento, cancelamento e área de navegação com o executor nativo do Node. Para o build local de produção:

```bash
API_BASE_URL=https://seu-backend.onrender.com MAPTILER_API_KEY='<chave pública>' npm run build
```
