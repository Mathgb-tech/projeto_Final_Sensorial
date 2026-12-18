import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origem = process.env.SENSORIAL_TEST_ORIGIN ?? 'http://127.0.0.1:4200';
const api = '/api/locais';
const recomendacoes = api + '/recomendacoes';
const cep = '40000000';
const local = (id, nome, totalAvaliacoes) => ({
  id, nome, totalAvaliacoes, tipo: 'Estabelecimento', categoria: 'Alimentação',
  bairro: 'Pituba', endereco: 'Rua da Barra', cep, numero: '10', latitude: -12.975,
  longitude: id >= 10 && id <= 13 ? -38.469 + (id - 10) / 1000 : -38.47 + id / 10000,
});
const locais = [local(10, 'Z café', 2), local(11, 'A café', 1), local(12, 'M café', 2), local(13, 'N café', 0)];
const localPaginaSeguinte = local(999, 'Página seguinte', 1);
const dataVisita = '2025-12-09T14:00:00Z';
const relato = (id, nomeAutor, comentario = null) => ({
  id, nomeAutor, dataVisita, comentario, nivelRuido: 1, nivelIluminacao: 5, nivelAglomeracao: null,
  nivelOdores: null, luzesPiscantes: false, espacoTranquilo: true,
});
const comentarioLongo = ('O fluxo de visitantes varia durante o dia. '.repeat(10) + 'a'.repeat(65)).slice(0, 500);
const autorLongo = 'Ágata ' + 'Sobrenome'.repeat(11);
const perfil = {
  nome: 'Pessoa Teste', email: 'teste@example.com', tipoPerfil: 'NaoInformado', nivelSuporte: null,
  consentimentoPerfilEm: '2025-06-01T00:00:00Z',
  sensibilidades: { ruido: 4, iluminacao: 3, aglomeracao: 1, odores: 4, luzesPiscantes: 5 },
};
const jwt = id => 'teste.' + Buffer.from(JSON.stringify({ sub: String(id) })).toString('base64url') + '.isolado';
const estilo = {
  version: 8,
  sources: { salvador: { type: 'geojson', data: JSON.parse(await readFile(
    new URL('../../../../Data/GeoJson/salvador_bairros.geojson', import.meta.url), 'utf8',
  )), attribution: '© MapTiler · © OpenStreetMap contributors' } },
  layers: [
    { id: 'mar', type: 'background', paint: { 'background-color': '#dcebe8' } },
    { id: 'bairros', type: 'fill', source: 'salvador', paint: { 'fill-color': '#e8efe4' } },
    { id: 'limites', type: 'line', source: 'salvador', paint: { 'line-color': '#bfcec3', 'line-width': 1 } },
  ],
};

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce',
    hasTouch: true, isMobile: true, permissions: ['geolocation'],
    geolocation: { latitude: -12.975, longitude: -38.469 } });
  await page.addInitScript(() => {
    const animar = Element.prototype.animate;
    window.animacoesCompatibilidade = [];
    Element.prototype.animate = function (quadros, opcoes) {
      const animacao = animar.call(this, quadros, opcoes);
      if (this.classList.contains('anel-valor')) window.animacoesCompatibilidade.push(animacao);
      return animacao;
    };
  });
  const cdp = await page.context().newCDPSession(page);
  const erros = [];
  page.on('pageerror', erro => erros.push(erro.message));
  const pedidos = [];
  let conta = 1;
  let propria = null;
  let estado = 'normal';
  let indice = 92.53;
  let responderConsultaAntiga;
  let segurarRecomendacao;
  let testarExperiencias = false;
  const captura = async nome => {
    const pasta = process.env.SCREENSHOT_DIR;
    if (!pasta) return;
    await mkdir(pasta, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(pasta, nome + '.png') });
  };
  const recomendado = (item, valor) => {
    const ruido = Math.min(2, item.totalAvaliacoes);
    const luzesPiscantes = valor === null ? 0 : 1;
    const comparaveis = Number(ruido > 0) + Number(luzesPiscantes > 0);
    const respostasPorCaracteristica = { ruido, luzesPiscantes };
    return {
      local: item, compatibilidade: valor, estado: valor === null ? 'DadosInsuficientes' : 'CompatibilidadeCalculada',
      caracteristicasNecessarias: 2, caracteristicasComparaveis: comparaveis, cobertura: comparaveis * 50,
      caracteristicasSemDados: Object.entries(respostasPorCaracteristica)
        .filter(([, quantidade]) => quantidade === 0).map(([chave]) => chave),
      respostasPorCaracteristica,
    };
  };

  const responder = async rota => {
    const req = rota.request();
    const url = new URL(req.url());
    const { pathname, searchParams } = url;
    const metodo = req.method();
    if (url.origin === origem) return rota.continue();
    if (url.origin === 'https://api.maptiler.com') {
      pedidos.push({ rota: pathname, jwt: req.headers().authorization });
      return rota.fulfill({ json: pathname.endsWith('style.json') ? estilo : {} });
    }
    if (url.origin !== 'https://localhost:7201') return rota.abort();
    const headers = {
      'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
    };
    const json = (corpo, status = 200) => rota.fulfill({ status, json: corpo, headers });
    const vazio = () => rota.fulfill({ status: 204, headers });
    if (metodo === 'OPTIONS') return vazio();
    pedidos.push({ rota: pathname, metodo, params: Object.fromEntries(searchParams), jwt: req.headers().authorization });

    if (pathname === '/api/auth/login') {
      return json({ accessToken: jwt(conta), expiresAt: new Date(Date.now() + 600000).toISOString() });
    }
    if (pathname === '/api/usuarios/me/sensibilidades' && metodo === 'PUT') {
      perfil.sensibilidades = req.postDataJSON();
      indice = 78.2;
      return json(perfil);
    }
    if (pathname === '/api/usuarios/me') return json(perfil);
    if (pathname === api + '/possiveis-duplicados' && metodo === 'POST') return json([]);
    if (pathname === api && metodo === 'POST') {
      const novo = { ...local(55, 'Local colaborativo', 0), ...req.postDataJSON() };
      locais.push(novo);
      return json(novo, 201);
    }
    if (pathname === api) return json([...locais].reverse());

    if (pathname === recomendacoes) {
      const pendente = segurarRecomendacao;
      segurarRecomendacao = undefined;
      if (pendente) await pendente;
      const falhas = {
        consentimento: [403, 'consentimento_necessario'], sensibilidades: [400, 'sensibilidades_necessarias'],
        filtroInvalido: [400, undefined], expirada: [401, 'usuario_indisponivel'], falha: [503, undefined],
      };
      if (falhas[estado]) {
        const [status, codigo] = falhas[estado];
        return json({ codigo }, status);
      }
      if (searchParams.get('nome') === 'lenta') {
        await new Promise(resolve => { responderConsultaAntiga = resolve; });
        return json({ codigo: 'usuario_indisponivel' }, 401).catch(() => {});
      }
      if (searchParams.get('nome') === 'paginada') {
        const primeira = Array.from({ length: 50 }, (_, i) => local(100 + i, 'Paginada ' + (50 - i), 1));
        return searchParams.get('pagina') === '1' ? json(primeira.map(item => recomendado(item, 55)))
          : json([recomendado(primeira[0], 55), recomendado(localPaginaSeguinte, 99.98)]);
      }
      return json(locais.map((item, i) => recomendado(item, estado === 'insuficiente' ? null : [indice, 0][i] ?? null)));
    }

    const caminho = pathname.match(/^\/api\/locais\/(\d+)(.*)$/);
    if (!caminho) return json({}, 404);
    const item = [...locais, localPaginaSeguinte].find(({ id }) => id === Number(caminho[1]));
    if (!item) return json({}, 404);
    if (caminho[2] === '') return json(item);
    if (caminho[2] === '/perfil-sensorial') {
      const ruido = Math.min(2, item.totalAvaliacoes);
      const luzes = item.id < 12 ? 1 : 0;
      const media = { media: ruido ? 2 : null, quantidade: ruido };
      const frequencia = { sim: 0, nao: luzes, quantidade: luzes, percentualSim: luzes ? 0 : null };
      if (item.id === 12) {
        return json({ localId: item.id, totalAvaliacoes: item.totalAvaliacoes,
          ruido: { media: 3.33, quantidade: 2 }, iluminacao: { media: 1, quantidade: 2 },
          aglomeracao: { media: 5, quantidade: 1 }, odores: { media: null, quantidade: 0 },
          luzesPiscantes: { sim: 0, nao: 2, quantidade: 2, percentualSim: 0 },
          espacoTranquilo: { sim: 2, nao: 0, quantidade: 2, percentualSim: 100 } });
      }
      return json({ localId: item.id, totalAvaliacoes: item.totalAvaliacoes, ruido: media, iluminacao: media,
        aglomeracao: media, odores: media, luzesPiscantes: frequencia, espacoTranquilo: frequencia });
    }
    if (caminho[2] === '/avaliacoes' && metodo === 'GET') {
      if (testarExperiencias && item.id === 10) return json([
        relato(44, 'Pessoa visitante', 'A iluminação estava forte perto das janelas.'),
        { ...relato(43, 'Marina Alves'), nivelIluminacao: null, espacoTranquilo: null },
        relato(42, 'Alex Silva', 'O espaço estava tranquilo pela manhã. Perto do almoço, havia mais pessoas na entrada.'),
      ]);
      if (testarExperiencias && item.id === 12) return json(searchParams.get('pagina') === '1'
        ? Array.from({ length: 20 }, (_, i) => relato(100 - i, i ? `Visitante ${i + 1}` : autorLongo, i ? null : comentarioLongo))
        : [relato(80, 'Segunda página', 'Comentário público da segunda página.')]);
      const relatos = item.id === 10 || item.id === 12
        ? [relato(44, 'Pessoa visitante', 'O ambiente estava tranquilo antes do almoço.')] : [];
      if (propria?.localId === item.id) {
        const { id, dataVisita, comentario, nivelRuido, nivelIluminacao, nivelAglomeracao, nivelOdores,
          luzesPiscantes, espacoTranquilo } = propria;
        relatos.unshift({ id, dataVisita, comentario, nivelRuido, nivelIluminacao, nivelAglomeracao, nivelOdores,
          luzesPiscantes, espacoTranquilo, nomeAutor: perfil.nome });
      }
      return json(relatos);
    }
    if (caminho[2] === '/avaliacoes/minha' && metodo === 'GET') return propria ? json(propria) : json({}, 404);
    if (metodo === 'DELETE') {
      propria = null;
      indice = 52;
      item.totalAvaliacoes--;
      return vazio();
    }
    indice = metodo === 'POST' ? 64 : 43;
    if (metodo === 'POST') item.totalAvaliacoes++;
    propria = { id: 32, localId: item.id, ...req.postDataJSON() };
    return json(propria, metodo === 'POST' ? 201 : 200);
  };
  await page.route('**/*', responder);

  const botao = nome => page.getByRole('button', { name: nome, exact: true });
  const link = nome => page.getByRole('link', { name: nome, exact: true });
  const modo = page.locator('#personalizar-mapa');
  const busca = page.locator('#busca-local');
  const resultados = page.locator('.local-result strong');
  const indices = page.locator('.result-compatibilidade');
  const aviso = page.locator('#aviso-personalizacao');
  const atualizacao = page.locator('.compatibilidade').getByRole('status');
  const anel = page.locator('.anel-indice');
  const arco = anel.locator('.anel-valor');
  const totalAnimacoes = () => page.evaluate(() => window.animacoesCompatibilidade.length);
  const esperarAnimacao = async (total, valor) => {
    await page.waitForFunction(n => window.animacoesCompatibilidade.length === n, total);
    const efeito = await page.evaluate(() => {
      const ultimo = window.animacoesCompatibilidade.at(-1).effect;
      return { offsets: ultimo.getKeyframes().map(q => Number.parseFloat(q.strokeDashoffset)), duracao: ultimo.getTiming().duration };
    });
    assert.equal(efeito.duracao, 800);
    assert.equal(efeito.offsets[0], 100);
    assert(Math.abs(efeito.offsets[1] - (100 - valor)) < .001);
  };
  const abaPerfil = page.getByRole('tab', { name: 'Perfil sensorial', exact: true });
  const abaExperiencias = page.getByRole('tab', { name: 'Experiências', exact: true });
  const atrasarRecomendacao = () => {
    let responder;
    segurarRecomendacao = new Promise(resolve => { responder = resolve; });
    return () => responder();
  };
  const segmento = (campo, nome) => page.locator('app-avaliacao-formulario')
    .getByRole('group', { name: campo, exact: true }).getByRole('radio', { name: nome, exact: true });
  const verificar = async (nome, teste) => { await teste(); console.log('OK', nome); };
  const login = async () => {
    await page.locator('#login-email').fill('teste@example.com');
    await page.locator('#login-password').fill('senha-teste');
    await botao('Entrar').click();
    await botao('Sua conta').waitFor();
    assert.equal(await modo.getAttribute('aria-pressed'), 'false');
  };
  const consultar = async (rota, filtro, acao) => {
    const pedido = page.waitForRequest(req => {
      const url = new URL(req.url());
      return req.method() === 'GET' && url.pathname === rota &&
        Object.entries(filtro).every(([chave, valor]) => url.searchParams.get(chave) === valor);
    });
    await acao();
    return pedido;
  };
  const detalhar = async id => page.locator('#resultado-' + id).click();
  const alca = page.locator('#alca-painel');
  const sheet = page.locator('app-mapa-sheet');
  const esperarPosicao = posicao => page.locator(`app-mapa-sheet[data-posicao="${posicao}"]`).waitFor();
  const moverComToque = async (delta, cancelar = false) => {
    const caixa = await alca.boundingBox();
    const x = Math.round(caixa.x + caixa.width / 2);
    const y = Math.round(caixa.y + 15);
    const evento = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await evento('touchStart', [{ x, y }]);
    await evento('touchMove', [{ x, y: y + delta }]);
    await evento(cancelar ? 'touchCancel' : 'touchEnd');
  };

  await page.goto(origem + '/mapa');
  await verificar('painel inicial móvel acessível, arraste, cancelamento e controle por teclado', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await esperarPosicao('recolhido');
    await botao('Minha localização').waitFor();
    await page.locator('.legenda').waitFor();
    await page.waitForFunction(() => window.ng.getOwningComponent(document.querySelector('.map-page')).locais().length > 0);
    await captura('mobile-inicial-390x844');
    const controles = page.locator('.map-tools button');
    assert.deepEqual(await controles.evaluateAll(botoes => botoes.map(b => b.getAttribute('aria-label'))),
      ['Minha localização', 'Adicionar estabelecimento', 'Para mim']);
    const posicoes = await controles.evaluateAll(botoes => botoes.map(b => b.getBoundingClientRect().top));
    assert(posicoes[0] < posicoes[1] && posicoes[1] < posicoes[2]);
    await botao('Minha localização').tap();
    await page.getByText('Mapa centralizado na sua localização.').waitFor();
    const zoomAtual = () => page.evaluate(() => window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa.getZoom());
    const antesPinca = await zoomAtual();
    const pinca = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await pinca('touchStart', [{ x: 155, y: 400, id: 0 }, { x: 235, y: 400, id: 1 }]);
    await pinca('touchMove', [{ x: 115, y: 400, id: 0 }, { x: 275, y: 400, id: 1 }]);
    await pinca('touchMove', [{ x: 75, y: 400, id: 0 }, { x: 315, y: 400, id: 1 }]);
    await pinca('touchEnd');
    assert(await zoomAtual() > antesPinca);
    const antesTecla = await zoomAtual();
    await page.locator('canvas.maplibregl-canvas').press('Minus');
    await page.waitForFunction(zoom =>
      window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa.getZoom() < zoom, antesTecla);
    await modo.click();
    await botao('Dispensar aviso').click();
    await page.waitForFunction(() => document.activeElement.id === 'personalizar-mapa');
    await botao('Fechar resultados').click();
    await esperarPosicao('recolhido');
    assert.equal(await page.locator('#conteudo-painel').getAttribute('inert'), '');
    await botao('Opções da conta').tap();
    await link('Entrar').waitFor();
    await link('Criar conta').waitFor();
    await botao('Fechar menu da conta').tap();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'opcoes-conta');
    const antes = pedidos.filter(pedido => pedido.rota === api).length;
    await moverComToque(-100, true);
    await esperarPosicao('recolhido');
    assert.equal(await sheet.evaluate(el => el.style.getPropertyValue('--arraste')), '0px');
    await moverComToque(-100);
    await esperarPosicao('intermediario');
    await page.locator('#resultado-10').waitFor();
    const quadro = await sheet.boundingBox();
    assert(quadro.height / 844 > .44 && quadro.height / 844 < .52);
    await alca.press('End');
    await esperarPosicao('expandido');
    assert((await sheet.boundingBox()).height > quadro.height);
    await modo.waitFor({ state: 'hidden' });
    await moverComToque(100);
    await esperarPosicao('intermediario');
    await botao('Recolher painel').press('Enter');
    await esperarPosicao('recolhido');
    assert.equal(pedidos.filter(pedido => pedido.rota === api).length, antes);
    await page.setViewportSize({ width: 1440, height: 900 });
    await botao('Fechar resultados').click();
    await botao('Aproximar mapa').waitFor();
    await botao('Afastar mapa').waitFor();
  });

  await verificar('visitante continua na pesquisa pública sem enviar JWT', async () => {
    await modo.press('Enter');
    await aviso.filter({ hasText: 'Entre na sua conta para encontrar locais de acordo com suas sensibilidades.' }).waitFor();
    await link('Criar conta').last().waitFor();
    await page.locator('#resultado-10').waitFor();
    assert.equal(pedidos.some(pedido => pedido.rota === recomendacoes), false);
    await link('Entrar na conta').click();
    await login();
  });

  await verificar('região, filtros e ordenação ao alternar Para mim', async () => {
    const pedido = await consultar(recomendacoes, { pagina: '1', limite: '200' }, () => modo.click());
    for (const limite of ['minLat', 'maxLat', 'minLng', 'maxLng']) {
      assert(new URL(pedido.url()).searchParams.has(limite));
    }
    assert.equal(pedido.headers().authorization, 'Bearer ' + jwt(1));
    await indices.first().waitFor();
    await botao('Alimentação').click();
    await consultar(recomendacoes, { nome: 'café', categoria: 'Alimentação', pagina: '1', limite: '50' },
      () => busca.fill('café'));
    await indices.first().waitFor();
    assert.deepEqual(await resultados.allTextContents(), ['Z café', 'A café', 'M café', 'N café']);
    assert.deepEqual((await indices.allTextContents()).map(texto => texto.trim()), [
      '92,53/100 Compatibilidade estimada', '0/100 Compatibilidade estimada', 'Dados sensoriais insuficientes',
      'Dados sensoriais insuficientes',
    ]);
    const publico = await consultar(api, { nome: 'café', categoria: 'Alimentação', pagina: '1' }, () => modo.click());
    assert.equal(publico.headers().authorization, undefined);
    await indices.first().waitFor({ state: 'detached' });
    await modo.click();
    await indices.first().waitFor();
    await captura('recomendacoes-desktop');
  });

  await verificar('cinco faixas no painel, arco proporcional e animação ao selecionar e retornar à aba', async () => {
    for (const [valor, texto, titulo, cor, arquivo] of [
      [35, '35%', 'Baixa compatibilidade', 'rgb(184, 68, 68)', 'baixa'],
      [67.5, '67,5%', 'Compatibilidade razoável', 'rgb(178, 97, 34)', 'razoavel'],
      [78.67, '78,67%', 'Boa compatibilidade', 'rgb(146, 119, 20)', 'boa'],
      [92.35, '92,35%', 'Alta compatibilidade', 'rgb(97, 128, 35)', 'alta'],
      [98.5, '98,5%', 'Excelente compatibilidade', 'rgb(40, 102, 96)', 'excelente'],
    ]) {
      indice = valor;
      await busca.fill(`café ${valor}`);
      await indices.first().filter({ hasText: texto.replace('%', '/100') }).waitFor();
      await detalhar(10);
      await atualizacao.getByText(texto, { exact: true }).waitFor();
      await atualizacao.getByRole('heading', { name: titulo, exact: true }).waitFor();
      const desenho = await arco.evaluate(el => ({ cor: getComputedStyle(el).stroke,
        restante: parseFloat(getComputedStyle(el).strokeDashoffset),
        total: el.getAttribute('pathLength'), inicio: el.getAttribute('transform') }));
      assert.equal(desenho.cor, cor);
      assert(Math.abs(desenho.restante - (100 - valor)) < .001);
      assert.equal(desenho.total, '100');
      assert.equal(desenho.inicio, 'rotate(-90 50 50)');
      assert.equal(await totalAnimacoes(), 0);
      await captura('compatibilidade-' + arquivo);
      await botao('Voltar aos resultados').click();
    }
    indice = 92.53;
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await busca.fill('café');
    await indices.first().filter({ hasText: '92,53/100' }).waitFor();
    await detalhar(10);
    await atualizacao.getByText('92,53%', { exact: true }).waitFor();
    await esperarAnimacao(1, 92.53);
    await page.waitForFunction(() => window.animacoesCompatibilidade.at(-1).playState === 'finished');
    await botao('Ver detalhes da comparação').click();
    await page.getByRole('heading', { name: 'Respostas válidas por característica' }).waitFor();
    await botao('Ocultar detalhes da comparação').click();
    await anel.scrollIntoViewIfNeeded();
    assert.equal(await totalAnimacoes(), 1);
    await abaExperiencias.click();
    await abaPerfil.click();
    await esperarAnimacao(2, 92.53);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => window.animacoesCompatibilidade.at(-1).playState === 'idle');
    assert(Math.abs(await arco.evaluate(el => parseFloat(getComputedStyle(el).strokeDashoffset)) - 7.47) < .001);
    await abaExperiencias.click();
    await botao('Voltar aos resultados').click();
    await detalhar(11);
    await atualizacao.getByText('0%', { exact: true }).waitFor();
    assert.equal(await arco.evaluate(el => getComputedStyle(el).visibility), 'hidden');
    assert.equal(await totalAnimacoes(), 2);
    await botao('Voltar aos resultados').click();
  });

  await verificar('cobertura incompleta, detalhes e larguras responsivas', async () => {
    for (const [width, height] of [[320,568],[360,800],[390,844],[412,915],[768,1024],[844,390],[1280,800],[1440,900]]) {
      await page.setViewportSize({ width, height });
      const largura = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.equal(largura, width);
      const mobile = width <= 800 || (width <= 928 && height <= 512);
      await page.waitForFunction(esperado =>
        document.querySelector('.map-page').classList.contains('map-page-mobile') === esperado, mobile);
      const caixa = await (mobile ? busca : modo).boundingBox();
      const painel = await page.locator('#resultados-mapa').boundingBox();
      const categorias = await page.locator('.category-buttons').boundingBox();
      assert(caixa.x >= 0 && caixa.x + caixa.width < width);
      assert(caixa.y + caixa.height < painel.y);
      if (!mobile) assert(caixa.x + caixa.width <= categorias.x);
      if (mobile) {
        assert.equal(await botao('Aproximar mapa').count(), 0);
        assert.equal(await botao('Afastar mapa').count(), 0);
        await page.waitForFunction(() =>
          document.querySelector('.map-tools').getBoundingClientRect().bottom <=
          document.querySelector('app-mapa-sheet').getBoundingClientRect().top + .5);
      }
      assert.equal(await sheet.getAttribute('data-posicao'), mobile ? 'intermediario' : null);
      if (width <= 390) {
        await botao('Outros').focus();
        await page.waitForFunction(() => document.querySelector('.category-buttons').scrollLeft > 0);
        await botao('Perto de mim').focus();
        await page.waitForFunction(() => document.querySelector('.category-buttons').scrollLeft < 8);
      }
      await captura(`resultados-${width}x${height}`);
    }
    await detalhar(12);
    await page.getByRole('heading', { name: 'Compatibilidade com seu perfil' }).waitFor();
    await page.getByText(/1 de 2 necessárias/).waitFor();
    await atualizacao.getByText('Dados sensoriais insuficientes.').waitFor();
    assert.equal(await page.locator('.anel-indice').count(), 0);
    await botao('Ver detalhes da comparação').press('Enter');
    await page.getByText('0 · Sem dados', { exact: true }).waitFor();
    await botao('Ocultar detalhes da comparação').press('Enter');
    await page.getByRole('heading', { name: 'Perfil sensorial' }).waitFor();
    const painelSensorial = page.locator('app-perfil-sensorial');
    const barras = painelSensorial.locator('.barra-segmentada');
    assert.equal(await barras.count(), 3);
    const larguras = barra => barra.locator('i').evaluateAll(itens => itens.map(i => parseFloat(i.style.inlineSize)));
    const ruido = await larguras(barras.nth(0));
    assert.deepEqual(ruido.map(valor => Math.round(valor * 100) / 100), [100, 100, 100, 33, 0]);
    assert.deepEqual(await larguras(barras.nth(1)), [100, 0, 0, 0, 0]);
    assert.deepEqual(await larguras(barras.nth(2)), [100, 100, 100, 100, 100]);
    await painelSensorial.getByText('Sem dados', { exact: true }).first().waitFor();
    await painelSensorial.getByText('Nenhum visitante relatou presença').waitFor();
    await painelSensorial.getByText('Presença relatada por todos').waitFor();
    assert.deepEqual(await larguras(painelSensorial.locator('.barra-frequencia')), [0, 100]);
    await page.locator('#acao-avaliar').waitFor({ state: 'attached' });
    const antesExpandir = pedidos.filter(p => p.rota.startsWith('/api/')).length;
    const detalheRuido = page.locator('#dado-sensorial-ruido');
    await painelSensorial.getByText('3,3 Moderada', { exact: true }).waitFor();
    await detalheRuido.waitFor({ state: 'hidden' });
    await botao('Ver dados detalhados').press('Enter');
    await detalheRuido.filter({ hasText: /Média: 3,33\/5 · 2 respostas válidas/ }).waitFor();
    await page.locator('#dado-sensorial-luzesPiscantes').filter({ hasText: '0 de 2 respostas · 0%' }).waitFor();
    await page.locator('#dado-sensorial-espacoTranquilo').filter({ hasText: '2 de 2 respostas · 100%' }).waitFor();
    await abaExperiencias.click();
    await detalheRuido.waitFor({ state: 'hidden' });
    await abaPerfil.click();
    await detalheRuido.waitFor();
    assert.equal(pedidos.filter(p => p.rota.startsWith('/api/')).length, antesExpandir);
    await detalheRuido.scrollIntoViewIfNeeded();
    await captura('desktop-dados-expandidos');
    await botao('Ocultar dados detalhados').press('Enter');
    await detalheRuido.waitFor({ state: 'hidden' });
    await abaPerfil.scrollIntoViewIfNeeded();
    assert.equal(await abaPerfil.getAttribute('aria-selected'), 'true');
    assert.equal(await page.getByText('O ambiente estava tranquilo antes do almoço.').isVisible(), false);
    await captura('desktop-aba-perfil');
    await page.locator('#acao-avaliar').waitFor({ state: 'attached' });
    const inicio = pedidos.length;
    const obterZoom = () => page.evaluate(() => window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa.getZoom());
    const zoom = await obterZoom();
    await abaPerfil.press('ArrowRight');
    await page.getByText('O ambiente estava tranquilo antes do almoço.').waitFor();
    assert.equal(await abaExperiencias.getAttribute('aria-selected'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'aba-experiencias');
    await page.locator('.compatibilidade').waitFor({ state: 'hidden' });
    await captura('desktop-aba-experiencias');
    await abaExperiencias.press('Home');
    await atualizacao.waitFor();
    assert.equal(await obterZoom(), zoom);
    assert.equal(pedidos.length, inicio);
    await page.getByRole('heading', { name: 'M café', exact: true }).waitFor();
    assert.equal(await busca.inputValue(), 'café');
    await botao('Voltar aos resultados').click();
    await detalhar(11);
    await atualizacao.getByText('0%', { exact: true }).waitFor();
    await atualizacao.getByRole('heading', { name: 'Baixa compatibilidade', exact: true }).waitFor();
    await botao('Voltar aos resultados').click();
    await detalhar(13);
    await page.getByText('Este local ainda não possui avaliações sensoriais.').waitFor();
    await botao('Voltar aos resultados').click();
  });

  await verificar('paginação mantém ordem e deduplica e pesquisa por CEP, bairro e endereço', async () => {
    await busca.fill('paginada');
    await botao('Carregar mais locais').click();
    await page.getByText('Página seguinte', { exact: true }).waitFor();
    assert.equal(await resultados.count(), 51);
    assert.equal(await resultados.last().textContent(), 'Página seguinte');
    for (const [tipo, campo, entrada, valor] of [
      ['CEP', 'cep', '40000-000', cep], ['Bairro', 'bairro', 'Pituba', 'Pituba'],
      ['Endereço', 'endereco', 'Rua', 'Rua'],
    ]) {
      await busca.fill('');
      await page.locator('#tipo-busca').click();
      await page.getByRole('menuitemradio', { name: tipo, exact: true }).click();
      const req = await consultar(recomendacoes, { [campo]: valor }, () => busca.fill(entrada));
      assert.equal(new URL(req.url()).searchParams.has('minLat'), false);
    }
  });

  await verificar('falhas de consentimento e sensibilidades são distintas de filtros inválidos', async () => {
    estado = 'filtroInvalido';
    await consultar(recomendacoes, { endereco: 'outro' }, () => busca.fill('outro'));
    await page.getByRole('alert').getByText('Confira os dados informados e tente novamente.').waitFor();
    assert.equal(await modo.getAttribute('aria-pressed'), 'true');
    estado = 'consentimento';
    const responder = atrasarRecomendacao();
    await consultar(recomendacoes, { endereco: 'outro' }, () => botao('Tentar novamente').click());
    await botao('Fechar resultados').click();
    await page.waitForFunction(() => document.activeElement.id === 'abrir-resultados');
    responder();
    await aviso.filter({ hasText: /Autorize o uso das suas sensibilidades/ }).waitFor();
    await page.waitForFunction(() => document.activeElement.id === 'titulo-resultados');
    await page.locator('main > [role="status"]').filter({ hasText: /Autorize o uso das suas sensibilidades/ }).waitFor({ state: 'attached' });
    await link('Meu perfil').waitFor();
    assert.equal(await modo.getAttribute('aria-pressed'), 'false');
    estado = 'sensibilidades';
    await modo.click();
    await aviso.filter({ hasText: /Informe pelo menos uma sensibilidade/ }).waitFor();
    estado = 'insuficiente';
    await modo.click();
    await page.getByText(/Ainda faltam dados sensoriais/).waitFor();
    assert.equal(await resultados.count(), 4);
    estado = 'normal';
  });

  await verificar('guarda do rascunho e atualização após publicar, editar e excluir', async () => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await detalhar(10);
    assert.equal(await abaPerfil.getAttribute('aria-selected'), 'true');
    await abaExperiencias.click();
    await botao('Avaliar este local').click();
    const ruido = segmento('Ruído', '2 — Baixa');
    await segmento('Ruído', '1 — Muito baixa').check();
    await segmento('Ruído', '1 — Muito baixa').press('ArrowRight');
    assert(await ruido.isChecked());
    await segmento('Iluminação', '3 — Moderada').check();
    await segmento('Aglomeração', '4 — Alta').check();
    await segmento('Odores', '5 — Muito alta').check();
    await segmento('Odores', 'Não sei informar').check();
    await segmento('O local possui luzes piscantes?', 'Não').check();
    await segmento('O local possui um espaço tranquilo?', 'Sim').check();
    page.once('dialog', dialogo => dialogo.dismiss());
    await modo.click();
    assert.equal(await modo.getAttribute('aria-pressed'), 'true');
    assert(await ruido.isChecked());
    await abaPerfil.click();
    await ruido.waitFor({ state: 'hidden' });
    await abaExperiencias.click();
    assert(await ruido.isChecked());
    let total = 2;
    for (const [acao, novo] of [['Publicar avaliação', 64], ['Salvar alterações', 43], ['Confirmar exclusão', 52]]) {
      await abaExperiencias.click();
      if (acao === 'Salvar alterações') await botao('Editar minha avaliação').click();
      if (acao === 'Confirmar exclusão') await botao('Excluir minha avaliação').click();
      else await page.locator('textarea').fill(acao === 'Publicar avaliação' ? 'Meu relato público' : 'Meu relato público editado');
      if (acao === 'Confirmar exclusão') await botao(acao).click();
      else {
        const metodo = acao === 'Publicar avaliação' ? 'POST' : 'PUT';
        const pedido = page.waitForRequest(req => req.method() === metodo
          && new URL(req.url()).pathname.startsWith('/api/locais/10/avaliacoes'));
        await botao(acao).click();
        const { dataVisita, comentario, ...caracteristicas } = (await pedido).postDataJSON();
        assert.deepEqual(caracteristicas, {
          nivelRuido: 2, nivelIluminacao: 3, nivelAglomeracao: 4, nivelOdores: null,
          luzesPiscantes: false, espacoTranquilo: true,
        });
        assert(!Number.isNaN(Date.parse(dataVisita)));
        assert.equal(comentario, acao === 'Publicar avaliação' ? 'Meu relato público' : 'Meu relato público editado');
      }
      total += acao === 'Publicar avaliação' ? 1 : acao === 'Confirmar exclusão' ? -1 : 0;
      await page.getByText(`${total} avaliações publicadas`, { exact: true }).waitFor();
      const publicado = page.getByText(acao === 'Publicar avaliação' ? 'Meu relato público' : 'Meu relato público editado', { exact: true });
      await publicado.waitFor({ state: acao === 'Confirmar exclusão' ? 'hidden' : 'visible' });
      await anel.getByText(novo + '%', { exact: true }).waitFor({ state: 'attached' });
      const antes = await totalAnimacoes();
      await abaPerfil.click();
      await atualizacao.getByText(novo + '%', { exact: true }).waitFor();
      await esperarAnimacao(antes + 1, novo);
      await page.locator('app-perfil-sensorial').getByText(new RegExp(total + ' avaliações')).waitFor();
      await page.getByRole('heading', { name: 'Z café' }).waitFor();
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  await verificar('mutação na página 2 preserva detalhes e invalida o índice sem buscar outras páginas', async () => {
    await botao('Voltar aos resultados').click();
    await busca.fill('');
    await page.locator('#tipo-busca').click();
    await page.getByRole('menuitemradio', { name: 'Nome do local', exact: true }).click();
    await busca.fill('paginada');
    for (const acao of ['Publicar avaliação', 'Salvar alterações', 'Confirmar exclusão']) {
      await botao('Carregar mais locais').click();
      await detalhar(999);
      await atualizacao.getByText('99,98%', { exact: true }).waitFor();
      await abaExperiencias.click();
      if (acao === 'Publicar avaliação') {
        await botao('Avaliar este local').click();
        await segmento('Ruído', '2 — Baixa').check();
      }
      if (acao === 'Salvar alterações') await botao('Editar minha avaliação').click();
      if (acao === 'Confirmar exclusão') await botao('Excluir minha avaliação').click();
      const inicio = pedidos.length;
      const responder = atrasarRecomendacao();
      await consultar(recomendacoes, { nome: 'paginada', pagina: '1' }, () => botao(acao).click());
      await abaPerfil.click();
      await atualizacao.filter({ hasText: 'Atualizando compatibilidade…' }).waitFor();
      assert.equal(await atualizacao.getByText('99,98%').count(), 0);
      responder();
      await atualizacao.filter({ hasText: /precisa ser consultada novamente/ }).waitFor();
      await page.getByRole('heading', { name: 'Página seguinte', exact: true }).waitFor();
      await page.getByRole('heading', { name: 'Perfil sensorial' }).waitFor();
      assert.deepEqual(pedidos.slice(inicio).filter(p => p.rota === recomendacoes).map(p => p.params.pagina), ['1']);
      await botao('Voltar aos resultados').click();
    }
  });

  await verificar('movimento do mapa distingue atualização, comunicação e dados insuficientes', async () => {
    await busca.fill('');
    await detalhar(10);
    await atualizacao.getByText('52%', { exact: true }).waitFor();
    const anterior = await totalAnimacoes();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const repetir = atrasarRecomendacao();
    await consultar(recomendacoes, { pagina: '1', limite: '200' }, () => botao('Aproximar mapa').click());
    await atualizacao.filter({ hasText: 'Atualizando compatibilidade…' }).waitFor();
    repetir();
    await atualizacao.getByText('52%', { exact: true }).waitFor();
    assert.equal(await totalAnimacoes(), anterior);
    indice = 86.5;
    await botao('Afastar mapa').click();
    await atualizacao.getByText('86,5%', { exact: true }).waitFor();
    await esperarAnimacao(anterior + 1, 86.5);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const responder = atrasarRecomendacao();
    estado = 'falha';
    await consultar(recomendacoes, { pagina: '1', limite: '200' }, () => botao('Aproximar mapa').click());
    await atualizacao.filter({ hasText: 'Atualizando compatibilidade…' }).waitFor();
    responder();
    await atualizacao.filter({ hasText: /Não foi possível atualizar a compatibilidade/ }).waitFor();
    estado = 'insuficiente';
    await botao('Afastar mapa').click();
    await atualizacao.filter({ hasText: 'Dados sensoriais insuficientes.' }).waitFor();
    estado = 'normal';
  });

  await verificar('atualiza pelo perfil e ignora 401 atrasado da conta anterior', async () => {
    await botao('Sua conta').click();
    await link('Meu perfil').click();
    await botao('Perfil sensorial').click();
    await page.getByRole('group', { name: 'Ruídos', exact: true }).getByRole('radio', { name: '5 — Muito alta' }).check();
    await botao('Salvar sensibilidades').click();
    await page.getByText('Sensibilidades atualizadas.').waitFor();
    await link('Voltar ao mapa').click();
    assert.equal(await modo.getAttribute('aria-pressed'), 'false');
    await modo.click();
    await page.getByText('78,2/100', { exact: true }).waitFor();
    const cancelada = page.waitForEvent('requestfailed', {
      predicate: req => new URL(req.url()).pathname === recomendacoes && new URL(req.url()).searchParams.get('nome') === 'lenta',
    });
    await consultar(recomendacoes, { nome: 'lenta' }, () => busca.fill('lenta'));
    await botao('Sua conta').click();
    await botao('Sair').click();
    await cancelada;
    await link('Entrar').click();
    conta = 2;
    await login();
    responderConsultaAntiga?.();
    await modo.click();
    await page.getByText('78,2/100', { exact: true }).waitFor();
    assert.equal(pedidos.filter(p => p.rota === recomendacoes).at(-1).jwt, 'Bearer ' + jwt(2));
    estado = 'expirada';
    await busca.fill('sessão expirada');
    await aviso.filter({ hasText: /Sua sessão expirou/ }).waitFor();
    await link('Entrar na conta').waitFor();
    await page.locator('main > [role="status"]').filter({ hasText: /Sua sessão expirou/ }).waitFor({ state: 'attached' });
    assert.equal(new URL(page.url()).pathname, '/mapa');
    assert.equal(await modo.getAttribute('aria-pressed'), 'false');
    assert.equal(await busca.inputValue(), 'sessão expirada');
    assert.equal(await indices.count(), 0);
  });

  await verificar('fluxos móveis de pesquisa, câmera, formulários, cadastro e conta', async () => {
    estado = 'normal';
    await page.setViewportSize({ width: 390, height: 844 });
    await botao('Opções da conta').tap();
    await link('Entrar').tap();
    await login();
    await busca.fill('café');
    await esperarPosicao('intermediario');
    await page.locator('#resultado-10').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'busca-local');
    await modo.tap();
    await indices.first().waitFor();
    assert.equal(await modo.getAttribute('aria-pressed'), 'true');
    assert.equal(await modo.locator('.personalizacao-ativa').count(), 1);
    await modo.tap();
    await page.locator('#personalizar-mapa[aria-pressed="false"]').waitFor();
    await page.locator('#resultado-10').waitFor();
    await modo.tap();
    await indices.first().waitFor();
    await detalhar(10);
    await page.getByRole('heading', { name: 'Z café', exact: true }).waitFor();
    await page.waitForFunction(() => {
      const sdk = window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa;
      const painel = document.querySelector('app-mapa-sheet').getBoundingClientRect();
      const filtros = document.querySelector('.category-strip').getBoundingClientRect();
      const ponto = sdk.project([-38.469, -12.975]);
      return sdk.getZoom() >= 16 && ponto.y > filtros.bottom && ponto.y < painel.top;
    });
    await captura('mobile-local-selecionado');
    await botao('Fechar detalhes').click();
    await esperarPosicao('recolhido');
    const ponto = await page.evaluate(() => {
      const sdk = window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa;
      const posicao = sdk.project([-38.469, -12.975]);
      return { x: posicao.x, y: posicao.y };
    });
    await page.touchscreen.tap(ponto.x, ponto.y);
    await page.getByRole('heading', { name: 'Z café', exact: true }).waitFor();
    await alca.press('End');
    await esperarPosicao('expandido');
    await atualizacao.getByText('78,2%', { exact: true }).waitFor();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const antes = await totalAnimacoes();
    await abaExperiencias.tap();
    await abaPerfil.tap();
    await esperarAnimacao(antes + 1, 78.2);
    await alca.press('Home');
    await esperarPosicao('recolhido');
    await alca.press('End');
    await esperarPosicao('expandido');
    assert.equal(await totalAnimacoes(), antes + 1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await anel.scrollIntoViewIfNeeded();
    await captura('compatibilidade-mobile-390x844');
    await captura('mobile-aba-perfil');
    await page.locator('#conteudo-painel').evaluate(painel => {
      const resumo = painel.querySelector('.cabecalho-sintese').getBoundingClientRect();
      const abas = painel.querySelector('[role="tablist"]').getBoundingClientRect();
      painel.scrollTop += resumo.top - abas.bottom - 8;
    });
    await captura('mobile-sintese-recolhida');
    await botao('Ver dados detalhados').click();
    await page.locator('#dado-sensorial-ruido').scrollIntoViewIfNeeded();
    await captura('mobile-dados-expandidos');
    await botao('Ocultar dados detalhados').click();
    await abaExperiencias.tap();
    await page.getByText('O ambiente estava tranquilo antes do almoço.').waitFor();
    await esperarPosicao('expandido');
    await captura('mobile-aba-experiencias');
    await botao('Avaliar este local').click();
    const luzes = segmento('O local possui luzes piscantes?', 'Sim');
    await luzes.tap();
    assert(await luzes.isChecked());
    const semResposta = segmento('O local possui luzes piscantes?', 'Não sei informar');
    await semResposta.tap();
    assert(await semResposta.isChecked());
    const comentario = page.locator('textarea').first();
    await comentario.fill('Rascunho no painel móvel');
    assert(await page.locator('#conteudo-painel').evaluate(el => el.scrollTop > 0));
    await page.setViewportSize({ width: 390, height: 490 });
    await comentario.scrollIntoViewIfNeeded();
    const caixaComentario = await comentario.boundingBox();
    assert(caixaComentario.y > 0 && caixaComentario.y < 490);
    await page.setViewportSize({ width: 390, height: 844 });
    await alca.press('Home');
    await esperarPosicao('recolhido');
    await alca.press('End');
    await esperarPosicao('expandido');
    assert.equal(await comentario.inputValue(), 'Rascunho no painel móvel');
    page.once('dialog', dialogo => dialogo.dismiss());
    await botao('Fechar detalhes').click();
    assert.equal(await comentario.inputValue(), 'Rascunho no painel móvel');
    page.once('dialog', dialogo => dialogo.accept());
    await botao('Voltar aos resultados').click();
    await page.locator('#resultado-10').waitFor();
    assert.equal(await busca.inputValue(), 'café');

    await botao('Adicionar estabelecimento').tap();
    await esperarPosicao('intermediario');
    await botao('Cancelar cadastro').click();
    await page.waitForFunction(() => document.activeElement.id === 'cadastrar-local');
    await botao('Adicionar estabelecimento').tap();
    await esperarPosicao('intermediario');
    await botao('Usar centro do mapa').tap();
    await page.getByText(/Posição selecionada/).waitFor();
    await captura('mobile-cadastro-coordenadas');
    await botao('Confirmar posição').click();
    await esperarPosicao('expandido');
    await page.locator('#novo-nome').fill('Local colaborativo');
    await page.locator('#novo-tipo').selectOption('Estabelecimento');
    await page.locator('#nova-categoria').selectOption('Alimentação');
    await alca.press('Home');
    await esperarPosicao('recolhido');
    await alca.press('End');
    assert.equal(await page.locator('#novo-nome').inputValue(), 'Local colaborativo');
    await botao('Revisar cadastro').click();
    await page.getByText('Localização selecionada', { exact: true }).waitFor();
    await captura('mobile-cadastro-revisao');
    await botao('Confirmar cadastro').click();
    await page.getByRole('heading', { name: 'Local colaborativo', exact: true }).waitFor();
    await botao('Sua conta').tap();
    const contaMobile = page.getByRole('dialog', { name: 'Sua conta' });
    await contaMobile.getByText('Consentimento registrado').waitFor();
    assert.equal(await contaMobile.locator('.account-sensitivity').count(), 5);
    await captura('mobile-conta');
    await page.keyboard.press('Escape');
    await contaMobile.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'abrir-conta');
    await botao('Sua conta').tap();
    await botao('Sair').tap();
    await botao('Opções da conta').tap();
    await link('Entrar').waitFor();
    await botao('Fechar menu da conta').tap();
    await botao('Adicionar estabelecimento').tap();
    await page.waitForURL(url => url.pathname === '/login' && url.searchParams.get('acao') === 'cadastrar-local');
  });

  await verificar('relatos públicos, detalhes independentes, textos longos e total de duas páginas', async () => {
    testarExperiencias = true;
    locais[0].totalAvaliacoes = 3;
    locais[2].totalAvaliacoes = 21;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(origem + '/mapa');
    await busca.fill('café');
    await detalhar(10);
    await abaExperiencias.click();
    const lista = page.locator('#painel-experiencias');
    const cartoes = lista.getByRole('article');
    const expansores = lista.getByRole('button', { name: 'Detalhes sensoriais', exact: true });
    const detalhes = indice => cartoes.nth(indice).locator('dl');
    await lista.getByText('3 avaliações publicadas').waitFor();
    await lista.getByText('Avaliação sem comentário escrito.').first().waitFor();
    await lista.getByText('O espaço estava tranquilo pela manhã.', { exact: false }).waitFor();
    const ids = await expansores.evaluateAll(botoes => botoes.map(botao => botao.getAttribute('aria-controls')));
    assert.equal(new Set(ids).size, 3);
    assert.equal(await cartoes.first().locator('.avatar').textContent(), 'P');
    await detalhes(0).waitFor({ state: 'hidden' });
    await captura('experiencias-desktop-recolhidas');
    const antes = pedidos.length;
    await expansores.first().press('Enter');
    await detalhes(0).waitFor();
    assert.equal(await expansores.first().getAttribute('aria-expanded'), 'true');
    await detalhes(0).getByText('Muito baixa').waitFor();
    await detalhes(0).getByText('Muito alta').waitFor();
    assert.deepEqual(await detalhes(0).locator('app-barra-intensidade').evaluateAll(barras => barras.map(barra =>
      [...barra.querySelectorAll('i')].map(i => i.style.inlineSize))), [
      ['100%', '0%', '0%', '0%', '0%'], ['100%', '100%', '100%', '100%', '100%'],
    ]);
    assert.match(await detalhes(0).ariaSnapshot(), /Muito baixa\s*, 1 de 5/);
    assert.equal(await detalhes(0).getByText('Não', { exact: true }).count(), 1);
    assert.equal(await detalhes(0).getByText('Sim', { exact: true }).count(), 1);
    assert.equal(await detalhes(0).getByText('Aglomeração').count(), 0);
    await detalhes(1).waitFor({ state: 'hidden' });
    await captura('experiencias-desktop-expandidas');
    await expansores.nth(1).press('Space');
    await detalhes(1).waitFor();
    assert.equal(await detalhes(1).getByText('Espaço tranquilo').count(), 0);
    await detalhes(0).waitFor();
    await abaPerfil.click();
    await abaExperiencias.click();
    await detalhes(0).waitFor();
    await detalhes(1).waitFor();
    assert.equal(pedidos.slice(antes).filter(p => p.rota.startsWith(api)).length, 0);

    await page.setViewportSize({ width: 390, height: 844 });
    await alca.press('End');
    await esperarPosicao('expandido');
    await expansores.nth(1).click();
    await expansores.first().click();
    await lista.getByRole('heading', { name: 'Experiências da comunidade' }).scrollIntoViewIfNeeded();
    await captura('experiencias-mobile-recolhidas');
    await expansores.first().tap();
    await detalhes(0).waitFor();
    await captura('experiencias-mobile-expandidas');
    await botao('Voltar aos resultados').click();
    await detalhar(12);
    await abaExperiencias.click();
    await page.setViewportSize({ width: 320, height: 720 });
    await lista.getByText('21 avaliações publicadas').waitFor();
    await cartoes.first().getByRole('heading', { name: autorLongo }).waitFor();
    assert.equal(await cartoes.first().locator('.comentario').textContent(), comentarioLongo);
    assert.equal(await cartoes.count(), 20);
    assert.equal(await expansores.first().getAttribute('aria-expanded'), 'false');
    assert.equal(await lista.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await expansores.first().click();
    await botao('Ver mais experiências').click();
    await lista.getByText('Comentário público da segunda página.').waitFor();
    assert.equal(await cartoes.count(), 21);
    assert.equal(await expansores.first().getAttribute('aria-expanded'), 'true');
    assert.equal(await pedidos.filter(p => p.rota === `${api}/12/avaliacoes`).at(-1).jwt, undefined);

    await botao('Voltar aos resultados').click();
    await detalhar(13);
    await abaExperiencias.click();
    await lista.getByText('Ainda não há experiências publicadas para este local.').waitFor();
    await botao('Avaliar este local').waitFor();
    assert.equal(await cartoes.count(), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    testarExperiencias = false;
    locais[0].totalAvaliacoes = 2;
    locais[2].totalAvaliacoes = 2;
  });

  await verificar('login contextual volta à aba Experiências com o formulário aberto', async () => {
    await page.goto(origem + '/mapa');
    await busca.fill('café');
    await detalhar(10);
    await abaExperiencias.click();
    await botao('Avaliar este local').click();
    await page.waitForURL(url => url.pathname === '/login' && url.searchParams.get('acao') === 'avaliar-local');
    await login();
    await page.locator('#titulo-formulario-avaliacao').waitFor();
    assert.equal(await abaExperiencias.getAttribute('aria-selected'), 'true');
    await page.getByRole('heading', { name: 'Z café', exact: true }).waitFor();
  });

  await verificar('prévia desktop distingue marcadores, agrupamentos e seleção fixada', async () => {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const errosDesktop = [];
    desktop.on('pageerror', erro => errosDesktop.push(erro.message));
    await desktop.route('**/*', responder);
    estado = 'normal';
    // O cadastro colaborativo exercitado antes pode sobrepor os pontos desta cena.
    locais.splice(4);
    propria = null;
    indice = 92.53;
    await desktop.goto(origem + '/login');
    await desktop.locator('#login-email').fill('teste@example.com');
    await desktop.locator('#login-password').fill('senha-teste');
    await desktop.getByRole('button', { name: 'Entrar', exact: true }).click();
    await desktop.getByRole('button', { name: 'Sua conta' }).waitFor();
    await desktop.locator('#personalizar-mapa').click();
    const lista = desktop.locator('#resultados-mapa');
    await lista.locator('#resultado-13').waitFor();
    await desktop.waitForFunction(() => window.ng?.getComponent(document.querySelector('app-mapa-canvas'))?.pronto());

    const mapa = (acao, args) => desktop.evaluate(([fn, argumentos]) => {
      const sdk = window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa;
      if (fn === 'camera') return [sdk.getCenter().toArray(), sdk.getZoom()];
      if (fn === 'zoom') sdk.jumpTo({ center: [-38.468, -12.975], zoom: argumentos });
    }, [acao, args]);
    const estabilizarMapa = () => desktop.waitForFunction(() => {
      const elemento = document.querySelector('app-mapa-canvas');
      const sdk = window.ng.getComponent(elemento).mapa;
      const pagina = window.ng.getOwningComponent(elemento);
      return !sdk.isMoving() && sdk.loaded() && !pagina.carregando();
    });
    const ponto = async (camada, id) => {
      const posicao = await desktop.waitForFunction(([camada, id]) => {
        const sdk = window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa;
        const feature = sdk.queryRenderedFeatures({ layers: [camada] })
          .find(item => id === null || item.properties.id === id);
        if (!feature) return false;
        const { x, y } = sdk.project(feature.geometry.coordinates);
        return { x, y };
      }, [camada, id]);
      return posicao.jsonValue();
    };
    const individuais = id => ponto('sensorial-pontos', id);
    const apontar = ({ x, y }) => desktop.mouse.move(x, y);
    const clicar = ({ x, y }) => desktop.mouse.click(x, y);
    const fora = { x: 1050, y: 415 };
    const previa = desktop.locator('[data-previa]');
    const h = (nome, raiz = desktop) => raiz.getByRole('heading', { name: nome, exact: true });
    const pedidosDetalhes = () => pedidos.filter(p => /^\/api\/locais\/\d+/.test(p.rota)).length;

    await mapa('zoom', 12);
    await estabilizarMapa();
    const grupo = await ponto('sensorial-grupos', null);
    const antesGrupo = pedidosDetalhes();
    await apontar(grupo);
    await desktop.waitForTimeout(420);
    assert.equal(await previa.count(), 0);
    assert.equal(pedidosDetalhes(), antesGrupo);
    await clicar(grupo);
    await desktop.waitForFunction(() =>
      window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa.getZoom() > 12);

    await estabilizarMapa();
    await mapa('zoom', 16);
    await estabilizarMapa();
    const primeiro = await individuais(10);
    const segundo = await individuais(11);
    const vazio = await individuais(13);
    await desktop.clock.install();
    await desktop.clock.pauseAt(new Date(Date.now() + 1000));
    const antesRapido = pedidosDetalhes();
    await apontar(primeiro);
    await apontar(segundo);
    await apontar(fora);
    await desktop.clock.runFor(420);
    assert.equal(pedidosDetalhes(), antesRapido);
    await desktop.clock.resume();

    const camera = await mapa('camera');
    const campoBusca = desktop.locator('#busca-local');
    await campoBusca.focus();
    await apontar(primeiro);
    await h('Z café', previa).waitFor();
    await previa.getByRole('heading', { name: 'Como é o ambiente?' }).waitFor();
    assert.deepEqual(await mapa('camera'), camera);
    assert.equal(await campoBusca.evaluate(el => el === document.activeElement), true);
    assert.equal(await lista.isVisible(), false);
    assert.equal(await previa.getByRole('tab', { name: 'Experiências' }).count(), 0);
    await previa.getByRole('heading', { name: 'Compatibilidade com seu perfil' }).waitFor();
    if (process.env.SCREENSHOT_DIR) {
      await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
      await desktop.evaluate(() => document.fonts.ready);
      await desktop.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'previa-marcador-desktop.png') });
    }
    await apontar(fora);
    await previa.waitFor({ state: 'hidden' });
    await lista.locator('#resultado-10').waitFor();

    await apontar(primeiro);
    await h('Z café', previa).waitFor();
    await campoBusca.press('Escape');
    await previa.waitFor({ state: 'hidden' });
    await apontar(fora);
    await apontar(primeiro);
    await h('Z café', previa).waitFor();
    await previa.getByRole('heading', { name: 'Como é o ambiente?' }).waitFor();
    const antesFixar = pedidos.length;
    await clicar(primeiro);
    await previa.waitFor({ state: 'hidden' });
    await desktop.getByRole('tab', { name: 'Experiências', exact: true }).waitFor();
    await apontar(segundo);
    await desktop.waitForTimeout(420);
    assert.equal(await h('Z café').isVisible(), true);
    if (process.env.SCREENSHOT_DIR) {
      await desktop.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'selecao-fixada-desktop.png') });
    }
    assert.equal(pedidos.slice(antesFixar).filter(p =>
      [api + '/10', api + '/10/perfil-sensorial'].includes(p.rota)).length, 0);
    await clicar(segundo);
    await h('A café').waitFor();
    await desktop.getByRole('button', { name: 'Fechar detalhes' }).click();
    await apontar(vazio);
    await previa.getByText('Este local ainda não possui avaliações sensoriais.').waitFor();

    await mapa('zoom', 17);
    await previa.waitFor({ state: 'hidden' });
    await estabilizarMapa();
    const liberar = Promise.withResolvers();
    const segurar = async rota => {
      await liberar.promise;
      await responder(rota).catch(() => {});
    };
    await desktop.route(url => url.pathname === api + '/10', segurar);
    const pedidoAtrasado = desktop.waitForRequest(req => new URL(req.url()).pathname === api + '/10');
    await apontar(await individuais(10));
    await pedidoAtrasado;
    await apontar(await individuais(11));
    await h('A café', previa).waitFor();
    liberar.resolve();
    await previa.getByRole('heading', { name: 'Como é o ambiente?' }).waitFor();
    assert.equal(await h('Z café', previa).count(), 0);
    await desktop.setViewportSize({ width: 390, height: 844 });
    await previa.waitFor({ state: 'hidden' });
    await apontar(await individuais(11));
    await desktop.waitForTimeout(420);
    assert.equal(await previa.count(), 0);
    assert.deepEqual(errosDesktop, []);
    await desktop.close();
  });

  assert.equal(pedidos.some(p => p.rota === api && p.metodo === 'GET' && p.jwt), false);
  assert.equal(pedidos.some(p => p.rota.includes('style.json') && p.jwt), false);
  assert.equal(pedidos.some(p => p.rota === recomendacoes && (!p.jwt || 'usuarioId' in p.params || 'ruido' in p.params)), false);
  assert.deepEqual(erros, []);
} finally {
  await browser.close();
}
