import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origem = process.env.SENSORIAL_TEST_ORIGIN ?? 'http://localhost:4200';
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

try {
  const pagina = await navegador.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  const erros = [];
  let negarEscuro = false;
  pagina.on('pageerror', erro => erros.push(erro.message));
  await pagina.route('https://api.maptiler.com/**', rota => {
    const escuro = new URL(rota.request().url()).pathname.includes('dark');
    return rota.fulfill(escuro && negarEscuro ? { status: 403 } : { json: {
      version: 8, sources: {}, layers: [{ id: 'fundo-teste', type: 'background',
        paint: { 'background-color': escuro ? '#142b27' : '#dcebe8' } }],
    } });
  });
  const local = { id: 17, nome: 'Biblioteca de teste', categoria: 'Educação', bairro: 'Pituba',
    latitude: -12.975, longitude: -38.469, totalAvaliacoes: 0, tipo: 'Estabelecimento' };
  await pagina.route('https://localhost:7201/**', rota => {
    const caminho = new URL(rota.request().url()).pathname;
    const json = caminho === '/api/locais' ? [local] : caminho === '/api/locais/17' ? local
      : caminho === '/api/locais/17/perfil-sensorial' ? { localId: 17, totalAvaliacoes: 0 } : [];
    return rota.fulfill({ json });
  });

  const disparador = pagina.getByRole('button', { name: 'Acessibilidade', exact: true });
  const painel = pagina.getByRole('dialog', { name: 'Acessibilidade' });
  const tema = painel.getByLabel('Aparência');
  const mapa = () => pagina.evaluate(() => {
    const sdk = window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa;
    return {
      centro: sdk.getCenter().toArray(), zoom: sdk.getZoom(),
      estilo: sdk.getPaintProperty('fundo-teste', 'background-color'),
      pontos: !!sdk.getLayer('sensorial-pontos'),
      grupos: !!sdk.getLayer('sensorial-grupos'),
      rascunho: !!sdk.getLayer('sensorial-ponto-cadastro'),
    };
  });
  const captura = async nome => {
    if (!process.env.SCREENSHOT_DIR) return;
    await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
    await pagina.evaluate(() => document.fonts.ready);
    await pagina.screenshot({ path: join(process.env.SCREENSHOT_DIR, nome + '.png') });
  };

  await pagina.goto(origem + '/mapa');
  await pagina.locator('app-mapa-canvas').waitFor();
  await pagina.waitForFunction(() =>
    window.ng?.getComponent(document.querySelector('app-mapa-canvas'))?.pronto());
  await pagina.getByRole('button', { name: 'Ver lista da região' }).click();
  await pagina.locator('#resultado-17').click();
  await pagina.getByRole('heading', { name: 'Biblioteca de teste' }).waitFor();
  await pagina.waitForFunction(() => !window.ng.getComponent(document.querySelector('app-mapa-canvas')).mapa.isMoving());
  const claro = await mapa();
  await disparador.press('Enter');
  await painel.waitFor();
  await captura('claro-desktop');
  await tema.selectOption('escuro');
  await pagina.waitForFunction(() => window.ng.getComponent(document.querySelector('app-mapa-canvas'))
    .mapa.getPaintProperty('fundo-teste', 'background-color') === '#142b27');
  assert.deepEqual(await mapa(), { ...claro, estilo: '#142b27' });
  await pagina.getByRole('heading', { name: 'Biblioteca de teste' }).waitFor({ state: 'attached' });
  await captura('escuro-desktop');
  await painel.getByLabel('Alto contraste').check();
  await painel.getByLabel('Tamanho do texto').selectOption('extragrande');
  await painel.getByLabel('Reduzir movimento').check();
  await pagina.keyboard.press('Escape');
  assert.equal(await disparador.evaluate(el => el === document.activeElement), true);
  await pagina.reload();
  await pagina.waitForFunction(() => document.documentElement.dataset.tema === 'escuro');
  assert.equal(await pagina.evaluate(() => getComputedStyle(document.documentElement).fontSize), '20px');

  await pagina.goto(origem + '/login');
  await pagina.locator('#login-email').waitFor();
  const ativo = pagina.locator('.imagem.ativa img');
  const foto = await ativo.getAttribute('src');
  await pagina.waitForTimeout(4800);
  assert.equal(await ativo.getAttribute('src'), foto);
  await pagina.getByRole('button', { name: 'Próximo slide' }).click();
  await pagina.waitForFunction(anterior => {
    const imagem = document.querySelector('.imagem.ativa img');
    return imagem && imagem.getAttribute('src') !== anterior;
  }, foto);

  await pagina.setViewportSize({ width: 390, height: 844 });
  for (const rota of ['/', '/login', '/cadastro', '/mapa']) {
    await pagina.goto(origem + rota);
    const alvo = rota === '/mapa' ? '.map-account' : 'header';
    await pagina.locator(alvo).getByRole('button', { name: 'Acessibilidade', exact: true }).waitFor();
    assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth), 390, rota);
  }
  await disparador.click();
  await captura('contraste-mobile');
  await tema.selectOption('sistema');
  await pagina.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await pagina.waitForFunction(() => document.documentElement.dataset.tema === 'escuro');
  await painel.getByRole('button', { name: 'Restaurar configurações padrão' }).click();
  await pagina.waitForFunction(() => document.documentElement.dataset.tema === 'claro'
    && document.documentElement.dataset.texto === 'padrao' && !document.documentElement.hasAttribute('data-contraste'));
  assert.equal(await pagina.locator('html').getAttribute('data-movimento-reduzido'), '');
  negarEscuro = true;
  await pagina.goto(origem + '/mapa');
  await pagina.locator('app-mapa-canvas').waitFor();
  await pagina.waitForFunction(() => window.ng?.getComponent(document.querySelector('app-mapa-canvas'))?.pronto());
  await disparador.click();
  const antesDaFalha = await mapa();
  const falhaEscuro = pagina.waitForResponse(resposta => resposta.status() === 403 && resposta.url().includes('dark'));
  await tema.selectOption('escuro');
  await falhaEscuro;
  assert.deepEqual(await mapa(), antesDaFalha);
  assert.deepEqual(erros, []);
  for (const variante of [
    { tema: 'claro', texto: 'padrao', contraste: false },
    { tema: 'escuro', texto: 'extragrande', contraste: false },
    { tema: 'claro', texto: 'extragrande', contraste: true },
    { tema: 'escuro', texto: 'extragrande', contraste: true },
  ]) {
    await pagina.evaluate(valor => localStorage.setItem('sensorial.acessibilidade', JSON.stringify(valor)), variante);
    for (const rota of ['/', '/login', '/cadastro']) {
      await pagina.goto(origem + rota);
      await disparador.waitFor();
      assert.equal(await disparador.count(), 1, rota);
      assert.equal(await pagina.locator('.acessibilidade-rodape, footer app-painel-acessibilidade').count(), 0, rota);
      assert.equal((await disparador.textContent()).trim(), '');
      for (const width of [320, 375, 390, 768, 1024, 1440]) {
        await pagina.setViewportSize({ width, height: 900 });
        const contexto = `${rota} ${width} ${JSON.stringify(variante)}`;
        const medidas = await disparador.evaluate((botao, inicio) => {
          const cabecalho = botao.closest('header');
          const area = botao.getBoundingClientRect();
          const imagem = cabecalho.querySelector('img').getBoundingClientRect();
          const antes = botao.closest('app-painel-acessibilidade').nextElementSibling;
          return {
            dentro: area.left >= 0 && area.right <= innerWidth && area.top >= 0 && area.bottom <= innerHeight,
            toque: area.width >= 44 && area.height >= 44,
            adjacente: !inicio || (antes?.textContent.trim() === 'Entrar' && area.right <= antes.getBoundingClientRect().left),
            logoLivre: area.right <= imagem.left || imagem.right <= area.left || area.bottom <= imagem.top || imagem.bottom <= area.top,
            centroLogo: Math.abs(imagem.left + imagem.width / 2
              - (cabecalho.getBoundingClientRect().left + cabecalho.clientWidth / 2)),
            largura: document.documentElement.scrollWidth,
          };
        }, rota === '/');
        assert(medidas.dentro && medidas.toque && medidas.adjacente && medidas.logoLivre, JSON.stringify({ contexto, medidas }));
        if (rota !== '/') assert(medidas.centroLogo <= 1, contexto);
        assert.equal(medidas.largura, width, contexto);
      }
      await disparador.press('Enter');
      await painel.waitFor();
      await pagina.keyboard.press('Escape');
      assert.equal(await disparador.evaluate(el => el === document.activeElement), true, rota);
    }
  }
  await pagina.setViewportSize({ width: 320, height: 844 });
  const posicaoBotao = () => disparador.evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x: x + scrollX, y: y + scrollY, width, height };
  });
  const posicaoAntes = await posicaoBotao();
  for (const [seletor, valor] of [
    ['#reg-name', 'Pessoa de teste'], ['#reg-email', 'pessoa@example.test'],
    ['#reg-password', 'Senha-para-teste'], ['#reg-confirmation', 'Senha-para-teste'],
  ]) await pagina.locator(seletor).fill(valor);
  await pagina.getByRole('button', { name: 'Continuar', exact: true }).click();
  await pagina.getByRole('heading', { name: 'Personalize sua experiência.', exact: true }).waitFor();
  assert.deepEqual(await posicaoBotao(), posicaoAntes);
  console.log('OK botão no cabeçalho em seis larguras, tamanho extragrande e ambas as etapas do cadastro');
  console.log('OK temas, persistência, foco, movimento, mobile, camadas e fallback cartográfico');
} finally {
  await navegador.close();
}
