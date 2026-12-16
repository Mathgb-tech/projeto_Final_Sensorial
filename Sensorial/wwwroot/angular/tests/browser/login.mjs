import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origem = process.env.SENSORIAL_TEST_ORIGIN ?? 'http://localhost:4200';
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });

try {
  const pagina = await navegador.newPage({ reducedMotion: 'reduce' });
  const erros = [];
  const pedidos = [];
  const erroDaApi = Promise.withResolvers();
  pagina.on('pageerror', erro => erros.push(erro.message));
  pagina.on('request', pedido => pedidos.push(new URL(pedido.url()).pathname));
  await pagina.route('https://localhost:7201/**', async rota => {
    const headers = {
      'access-control-allow-origin': origem, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
    };
    if (rota.request().method() === 'OPTIONS') return rota.fulfill({ status: 204, headers });
    assert.equal(new URL(rota.request().url()).pathname, '/api/auth/login');
    assert.deepEqual(rota.request().postDataJSON(), { email: 'pessoa@example.test', senha: 'Senha-para-teste' });
    await erroDaApi.promise;
    return rota.fulfill({ status: 401, headers, json: {} });
  });
  const link = nome => pagina.getByRole('link', { name: nome, exact: true });
  const botao = nome => pagina.getByRole('button', { name: nome, exact: true });
  const titulo = pagina.getByRole('heading', { name: 'Bem-vindo de volta.', level: 1 });
  const formulario = pagina.locator('form');
  const painel = pagina.getByRole('complementary', { name: 'Apresentação do Sensorial' });
  const email = pagina.getByLabel('E-mail', { exact: true });
  const senha = pagina.getByLabel('Senha', { exact: true });
  const pasta = process.env.SCREENSHOT_DIR;

  for (const [width, height] of [[360, 800], [390, 844], [768, 1024], [1024, 800], [1440, 900]]) {
    await pagina.setViewportSize({ width, height });
    pedidos.length = 0;
    await pagina.goto(origem + '/login');
    await titulo.waitFor();
    const logo = pagina.getByRole('img', { name: 'Sensorial', exact: true });
    await logo.evaluate(img => img.decode());
    const caixaLogo = await logo.boundingBox();
    assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth), width);
    assert((await formulario.boundingBox()).width <= 420);
    assert.equal(await painel.isVisible(), width > 832);
    if (width > 832) {
      assert(Math.abs((await painel.boundingBox()).width / width - .55) < .01);
      assert(caixaLogo.width >= 220 && caixaLogo.width <= 260);
      await pagina.waitForFunction(() => performance.getEntriesByName(new URL('/imagens/autenticacao/elevador-lacerda.webp', location.href).href).length > 0);
    } else {
      assert(caixaLogo.width >= 180 && caixaLogo.width <= 220);
      assert.equal(pedidos.some(pedido => pedido.startsWith('/imagens/autenticacao/')), false);
    }
    assert.equal(await pagina.locator('.auth-content').count(), 0);
    if (pasta) {
      await mkdir(pasta, { recursive: true });
      await pagina.evaluate(() => document.fonts.ready);
      await pagina.screenshot({ fullPage: true, path: join(pasta, 'login-' + width + '.png') });
    }
  }
  assert.equal(pedidos.some(pedido => pedido.includes('maptiler') || pedido.startsWith('/api/')), false);
  console.log('OK desktop e mobile em cinco larguras, logos proporcionais e carrossel no desktop');

  await pagina.setViewportSize({ width: 390, height: 430 });
  await pagina.keyboard.press('Tab');
  assert.equal(await pagina.locator(':focus').textContent(), 'Ir para o conteúdo');
  await pagina.keyboard.press('Enter');
  assert.equal(await pagina.locator(':focus').getAttribute('id'), 'conteudo');
  await pagina.keyboard.press('Tab');
  assert.equal(await pagina.locator(':focus').getAttribute('id'), 'login-email');
  await pagina.keyboard.press('Tab');
  assert.equal(await pagina.locator(':focus').getAttribute('id'), 'login-password');
  await pagina.keyboard.press('Tab');
  assert.equal(await pagina.locator(':focus').getAttribute('aria-label'), 'Mostrar senha');
  await botao('Entrar').click();
  await pagina.waitForFunction(() => document.activeElement.id === 'login-email');
  assert.equal(await email.getAttribute('aria-describedby'), 'login-email-error');
  assert.equal(await senha.getAttribute('aria-describedby'), 'login-password-error');
  await pagina.getByText('Informe um e-mail válido.').waitFor();
  await pagina.getByText('Informe sua senha.').waitFor();
  assert.equal(pedidos.includes('/api/auth/login'), false);
  await email.fill('pessoa@example.test');
  await senha.fill('Senha-para-teste');
  await botao('Mostrar senha').press('Space');
  await botao('Ocultar senha').waitFor();
  assert.equal(await senha.getAttribute('type'), 'text');
  await botao('Ocultar senha').press('Enter');
  await botao('Mostrar senha').waitFor();
  assert.equal(await senha.getAttribute('type'), 'password');
  assert.equal(await senha.inputValue(), 'Senha-para-teste');
  await botao('Entrar').click();
  const aguardando = botao('Entrando…');
  await aguardando.waitFor();
  assert.equal(await aguardando.isDisabled(), true);
  erroDaApi.resolve();
  await pagina.getByRole('alert').filter({ hasText: 'E-mail ou senha inválidos.' }).waitFor();
  assert.equal(await botao('Entrar').isEnabled(), true);
  await link('Explorar mapa').scrollIntoViewIfNeeded();
  assert(await pagina.evaluate(() => window.scrollY > 0));
  console.log('OK teclado, erros associados aos campos, senha, carregamento e rolagem com altura reduzida');

  await pagina.goto(origem + '/login?acao=avaliar-local&local=12');
  await pagina.getByText('Entre para avaliar o local que você selecionou.').waitFor();
  await link('Cadastre-se').click();
  await pagina.waitForURL(url => url.pathname === '/cadastro' && url.searchParams.get('local') === '12');
  await pagina.getByRole('heading', { name: 'Crie sua conta.', exact: true }).waitFor();
  await pagina.goto(origem + '/login');
  await link('Voltar à Home').click();
  await pagina.waitForURL(url => url.pathname === '/');
  assert.deepEqual(erros, []);
  console.log('OK navegação inferior, cadastro isolado e contexto de avaliação');
} finally {
  await navegador.close();
}
