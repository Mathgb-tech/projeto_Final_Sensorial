import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origem = process.env.SENSORIAL_TEST_ORIGIN ?? 'http://localhost:4200';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const erros = [];
  page.on('pageerror', erro => erros.push(erro.message));
  await page.addInitScript(() => {
    window.gps = { iniciados: 0, encerrados: 0 };
    Object.defineProperties(navigator.geolocation, {
      watchPosition: { value: (atualizar, falhar) => {
        window.gps.atualizar = atualizar;
        window.gps.falhar = falhar;
        return ++window.gps.iniciados;
      } },
      clearWatch: { value: () => window.gps.encerrados++ },
    });
  });
  await page.route('https://api.maptiler.com/**', rota => rota.fulfill({ json: {
    version: 8, sources: {}, layers: [{ id: 'fundo', type: 'background',
      paint: { 'background-color': rota.request().url().includes('dark') ? '#142b27' : '#dcebe8' } }],
  } }));
  const local = { id: 17, nome: 'Biblioteca de teste', categoria: 'Educação', bairro: 'Pituba',
    latitude: -12.9751, longitude: -38.4691, totalAvaliacoes: 0, tipo: 'Estabelecimento' };
  const pedidos = [];
  let vazio = false;
  let segurar = null;
  await page.route('https://localhost:7201/**', async rota => {
    const req = rota.request();
    const url = new URL(req.url());
    const headers = {
      'access-control-allow-origin': origem, 'access-control-allow-methods': '*', 'access-control-allow-headers': '*',
    };
    if (req.method() === 'OPTIONS') return rota.fulfill({ status: 204, headers });
    pedidos.push(url);
    const encontrado = { ...local, ...(url.searchParams.get('raioMetros') === '100' ? { nome: 'Resposta obsoleta' } : {}),
      ...(url.searchParams.has('raioMetros') ? { distanciaMetros: 24.4 } : {}) };
    const json = url.pathname === '/api/auth/login'
      ? { accessToken: 'teste.eyJzdWIiOiIxIn0.fixtura', expiresAt: new Date(Date.now() + 600000).toISOString() }
      : url.pathname === '/api/locais/recomendacoes'
        ? [{ local: encontrado, estado: 'CompatibilidadeCalculada', compatibilidade: 92,
          caracteristicasComparaveis: 5, caracteristicasNecessarias: 5, respostasPorCaracteristica: {}, caracteristicasSemDados: [] }]
        : url.pathname === '/api/locais' ? (vazio && url.searchParams.has('raioMetros') ? [] : [encontrado])
          : url.pathname === '/api/locais/17' ? local
            : url.pathname.endsWith('/perfil-sensorial') ? { localId: 17, totalAvaliacoes: 0 } : [];
    if (segurar && url.searchParams.get('raioMetros') === '100') await segurar;
    await rota.fulfill({ json, headers }).catch(() => {});
  });

  const botao = nome => page.getByRole('button', { name: nome, exact: true });
  const mapa = () => page.evaluate(() => {
    const sdk = window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa;
    return { camera: [sdk.getCenter().toArray(), sdk.getZoom()],
      fontes: Object.keys(sdk.getStyle().sources), overlay: sdk.getStyle().sources['sensorial-localizacao']?.data };
  });
  const gps = (longitude = -38.469, accuracy = 6) => page.evaluate(([longitude, accuracy]) =>
    window.gps.atualizar({ coords: { latitude: -12.975, longitude, accuracy } }), [longitude, accuracy]);
  const pedidoRaio = (raio, filtro = () => true) => page.waitForRequest(req => {
    const url = new URL(req.url());
    return url.searchParams.get('raioMetros') === String(raio) && filtro(url);
  });

  await page.goto(origem + '/login');
  await page.locator('#login-email').fill('teste@example.test');
  await page.locator('#login-password').fill('Senha-para-teste');
  await botao('Entrar').click();
  await page.locator('app-mapa-canvas').waitFor();
  await page.waitForFunction(() => window.ng.getComponent(document.querySelector('app-mapa-canvas')).pronto());
  await botao('Minha localização').click();
  await gps();
  await page.getByText('Mapa centralizado na sua localização.').waitFor();
  assert.equal(await botao('Minha localização').getAttribute('aria-pressed'), 'true');

  const filtro = botao('Perto de mim');
  const inicial = pedidoRaio(50);
  await filtro.click();
  const params = new URL((await inicial).url()).searchParams;
  assert.equal(params.get('longitude'), '-38.469');
  assert.equal(params.get('latitude'), '-12.975');
  assert.equal(params.has('minLat'), false);
  await page.getByText('24 m em linha reta').waitFor();
  const camera = (await mapa()).camera;
  const antes = pedidos.length;
  await gps(-38.46902);
  assert.deepEqual((await mapa()).camera, camera);
  assert.equal(pedidos.length, antes);
  const distancia = page.getByRole('combobox', { name: 'Raio de proximidade' });
  assert.equal(await distancia.inputValue(), '50');
  const lento = Promise.withResolvers();
  segurar = lento.promise;
  const p100 = pedidoRaio(100);
  await distancia.selectOption('100');
  await p100;
  const p250 = pedidoRaio(250);
  await distancia.selectOption('250');
  await p250;
  lento.resolve();
  await page.getByText('24 m em linha reta').waitFor();
  assert.equal(await page.getByText('Resposta obsoleta').count(), 0);
  const p500 = pedidoRaio(500);
  await distancia.selectOption('500');
  await p500;
  await page.waitForFunction(() => {
    const sdk = window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa;
    const dados = sdk.getStyle().sources['sensorial-localizacao'].data;
    const raio = dados.features.find(item => item.properties.tipo === 'raio');
    return raio && Math.abs((raio.geometry.coordinates[0][0][1] + 12.975) * 111195 - 500) < 1;
  });

  const categoria = pedidoRaio(500, url => url.searchParams.get('categoria') === 'Educação');
  await botao('Educação').click();
  await categoria;
  for (const [rotulo, campo, texto] of [
    ['Bairro', 'bairro', 'Pituba'], ['Endereço', 'endereco', 'Rua da Barra'], ['CEP', 'cep', '41650010'],
    ['Nome do local', 'nome', 'Biblioteca'],
  ]) {
    await page.locator('#tipo-busca').click();
    await page.getByRole('menuitemradio', { name: rotulo, exact: true }).click();
    const filtrado = pedidoRaio(500, url => url.searchParams.get(campo) === texto);
    await page.locator('#busca-local').fill(texto);
    await filtrado;
  }
  const semTermo = pedidoRaio(500, url => !url.searchParams.has('nome'));
  await botao('Limpar pesquisa').click();
  await semTermo;
  const personalizado = pedidoRaio(500, url => url.pathname.endsWith('/recomendacoes'));
  await botao('Para mim').click();
  await personalizado;
  await page.locator('#resultado-17').click();
  await page.locator('.map-panel-detail').getByText('24 m em linha reta').waitFor();
  await page.locator('.map-panel-detail app-perfil-sensorial').waitFor();

  await botao('Acessibilidade').click();
  await page.getByLabel('Aparência').selectOption('escuro');
  await page.waitForFunction(() => {
    const sdk = window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa;
    return sdk.getPaintProperty('fundo', 'background-color') === '#142b27';
  });
  await page.keyboard.press('Escape');
  assert((await mapa()).fontes.includes('sensorial-localizacao'));
  await page.locator('.map-panel-detail').getByText('24 m em linha reta').waitFor();
  const contagem = pedidos.filter(p => p.searchParams.has('raioMetros')).length;
  await botao('Aproximar mapa').click();
  await page.waitForTimeout(450);
  assert.equal(pedidos.filter(p => p.searchParams.has('raioMetros')).length, contagem);

  await page.clock.install();
  const agora = new Date(Date.now() + 1000);
  await page.clock.pauseAt(agora);
  const mudou = pedidoRaio(500, url => url.searchParams.get('longitude') === '-38.467');
  await gps(-38.467);
  await page.clock.runFor(10100);
  await mudou;
  await page.clock.resume();

  await botao('Voltar aos resultados').click();
  await botao('Para mim').click();
  vazio = true;
  await distancia.selectOption('250');
  await page.getByText(/Nenhum local dentro do raio/).waitFor();
  await filtro.click();
  assert.equal(await page.getByText('24 m em linha reta').count(), 0);
  assert.equal(await botao('Minha localização').getAttribute('aria-pressed'), 'true');
  await botao('Minha localização').click();
  assert.equal(await page.evaluate(() => window.gps.encerrados), 1);
  assert.equal(await page.evaluate(() => window.gps.iniciados), 1);

  vazio = false;
  await botao('Minha localização').click();
  const aviso = page.getByText('Localização aproximada. Os resultados podem não corresponder à sua posição real.', { exact: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const precisao of [5, 100, 500, 2000]) {
      const longitude = -38.469 + precisao / 1_000_000;
      await gps(longitude, precisao);
      await filtro.click();
      // A opção atual já dispara uma consulta ao ativar o filtro.
      const raioInicial = Number(await distancia.inputValue());
      for (const raio of [raioInicial, ...[50, 100, 250, 500].filter(item => item !== raioInicial)]) {
        if (raio !== raioInicial) {
          const consulta = pedidoRaio(raio, url => Number(url.searchParams.get('longitude')) === longitude);
          await distancia.selectOption(String(raio));
          await consulta;
        }
        const esperado = '24 m em linha reta' + (precisao > raio ? ' (estimativa)' : '');
        await page.locator('#resultado-17').getByText(esperado, { exact: true }).waitFor();
        assert.equal(await aviso.isVisible(), precisao > raio);
        assert(pedidos.some(url => Number(url.searchParams.get('raioMetros')) === raio
          && Number(url.searchParams.get('longitude')) === longitude
          && Number(url.searchParams.get('latitude')) === -12.975));
        await page.waitForFunction(({ longitude, raio, precisao }) => {
          const sdk = window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa;
          const estilo = sdk.getStyle();
          const camadas = estilo.layers.map(camada => camada.id);
          const dados = estilo.sources['sensorial-localizacao'].data;
          const circulo = tipo => dados.features.find(item => item.properties.tipo === tipo)?.geometry.coordinates[0][0];
          const confereCirculo = (ponto, metros) => ponto && Math.abs(ponto[0] - longitude) < 1e-7
            && Math.abs((ponto[1] + 12.975) * 111195 - metros) < 1;
          return confereCirculo(circulo('raio'), raio) && confereCirculo(circulo('precisao'), precisao)
            && camadas.indexOf('sensorial-localizacao-raio-contorno') > camadas.indexOf('sensorial-localizacao-precisao-contorno');
        }, { longitude, raio, precisao });
      }
      if (precisao === 2000) {
        await page.locator('#resultado-17').click();
        const detalhes = page.locator('.map-panel-detail');
        await detalhes.getByText('24 m em linha reta (estimativa)', { exact: true }).waitFor();
        await detalhes.getByText('Localização aproximada. Os resultados podem não corresponder à sua posição real.').waitFor();
        await botao('Voltar aos resultados').click();
      }
      await filtro.click();
    }
  }
  await filtro.click();
  await page.evaluate(() => window.gps.falhar({ code: 1 }));
  await page.getByText(/Permissão de localização negada/).waitFor();
  await filtro.click();
  await filtro.click();
  await page.evaluate(() => window.gps.falhar({ code: 2 }));
  await page.getByText(/Sua localização está indisponível/).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(erros, []);
  console.log('OK acompanhamento, raios, filtros, tema, cancelamento, atualização por deslocamento e erros de GPS');
} finally {
  await browser.close();
}
