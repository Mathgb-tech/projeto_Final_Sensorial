import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origem = process.env.SENSORIAL_TEST_ORIGIN ?? 'http://localhost:4200';
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });

try {
  const pagina = await navegador.newPage({ reducedMotion: 'reduce' });
  const conta = { nome: 'Pessoa Teste', email: 'teste@example.test', tipoPerfil: 'NaoInformado',
    nivelSuporte: null, consentimentoPerfilEm: null, sensibilidades: null };
  const erros = [];
  pagina.on('pageerror', erro => erros.push(erro.message));
  const pedidos = [];
  await pagina.route('**/*', rota => {
    const url = new URL(rota.request().url());
    if (url.origin === origem) return rota.continue();
    if (url.origin !== 'https://localhost:7201') return rota.abort();

    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (rota.request().method() === 'OPTIONS') return rota.fulfill({ status: 204, headers });
    pedidos.push(url.pathname);
    switch (url.pathname) {
      case '/api/auth/cadastro': return rota.fulfill({ status: 201, headers });
      case '/api/auth/login':
        return rota.fulfill({ headers, json: { accessToken: 'teste.eyJzdWIiOiIxIn0.demo', expiresAt: new Date(Date.now() + 600000).toISOString() } });
      case '/api/usuarios/me': return rota.fulfill({ headers, json: conta });
      case '/api/locais': return rota.fulfill({ headers, json: [] });
      default: return rota.fulfill({ status: 404, headers });
    }
  });

  const link = nome => pagina.getByRole('link', { name: nome, exact: true });
  const botao = nome => pagina.getByRole('button', { name: nome, exact: true });
  const titulo = pagina.getByRole('heading', { name: 'Conheça o ambiente antes de chegar.', level: 1 });
  const entrar = async () => {
    await pagina.locator('#login-email').fill(conta.email);
    await pagina.locator('#login-password').fill('SenhaDeTeste123!');
    await botao('Entrar').click();
  };
  const aguardarRota = caminho => pagina.waitForURL(url => url.pathname === caminho);
  const criarConta = async () => {
    await pagina.locator('#reg-name').fill(conta.nome);
    await pagina.locator('#reg-email').fill(conta.email);
    await pagina.locator('#reg-password').fill('SenhaDeTeste123!');
    await pagina.locator('#reg-confirmation').fill('SenhaDeTeste123!');
    await botao('Continuar').click();
    await botao('Finalizar cadastro').click();
    await aguardarRota('/login');
  };

  await pagina.goto(origem);
  await titulo.waitFor();
  await pagina.keyboard.press('Tab');
  assert.equal(await pagina.locator(':focus').textContent(), 'Ir para o conteúdo');
  await pagina.keyboard.press('Enter');
  assert.equal(await pagina.locator(':focus').getAttribute('id'), 'conteudo');
  await pagina.locator('#conteudo').blur();
  for (const [largura, altura] of [[360,800], [390,844], [768,1024], [1024,900], [1440,900]]) {
    await pagina.setViewportSize({ width: largura, height: altura });
    assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth), largura);
    assert.equal(await pagina.locator('main h1').count(), 1);
    const imagens = await pagina.locator('main img').evaluateAll(async elementos => {
      await Promise.all(elementos.map(img => {
        img.loading = 'eager';
        return img.decode();
      }));
      return elementos.map(img => ({ ok: img.naturalWidth > 0, alt: img.alt }));
    });
    assert.equal(imagens.length, 5);
    assert(imagens.every(img => img.ok && img.alt));
    if (process.env.SCREENSHOT_DIR) {
      await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
      await pagina.evaluate(() => document.fonts.ready);
      await pagina.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'home-' + largura + '.png'), fullPage: true });
    }
  }
  assert.deepEqual(pedidos, []);
  assert.equal(await pagina.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
  await pagina.emulateMedia({ reducedMotion: 'no-preference' });
  assert.equal(await pagina.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'smooth');
  await pagina.emulateMedia({ reducedMotion: 'reduce' });
  for (const [rotulo, ancora] of [['Sobre o projeto', 'sobre'], ['Funcionalidades', 'funcionalidades'], ['Como funciona', 'como-funciona']]) {
    await link(rotulo).first().press('Enter');
    await pagina.waitForURL(url => url.hash === '#' + ancora);
    await pagina.waitForFunction(id => document.activeElement.id === id, ancora);
  }
  console.log('OK Home pública, teclado, âncoras, movimento reduzido e cinco larguras');

  await link('Explorar mapa').last().click();
  await aguardarRota('/mapa');
  await pagina.locator('#busca-local').waitFor();
  await pagina.goBack();
  await titulo.waitFor();
  await link('Entrar').click();
  await aguardarRota('/login');
  await link('Explorar mapa').click();
  await aguardarRota('/mapa');
  await pagina.goBack();
  await aguardarRota('/login');
  await entrar();
  await aguardarRota('/mapa');

  await pagina.goto(origem + '/mapa');
  await pagina.locator('#entrar-mapa').click();
  await aguardarRota('/login');
  await entrar();
  await aguardarRota('/mapa');

  for (const acesso of ['/login', '/login?retorno=inicio']) {
    await pagina.goto(origem + acesso);
    await entrar();
    await aguardarRota('/mapa');
  }
  console.log('OK login pela Home, pelo mapa e por acesso direto abre o mapa, inclusive com retorno legado');

  await pagina.goto(origem);
  await link('Entrar').click();
  await link('Cadastre-se').click();
  await aguardarRota('/cadastro');
  assert.equal(new URL(pagina.url()).searchParams.has('retorno'), false);
  await criarConta();
  await entrar();
  await aguardarRota('/mapa');
  await botao('Sua conta').click();
  await link('Meu perfil').click();
  await aguardarRota('/meu-perfil');
  await link('Voltar ao mapa').click();
  await aguardarRota('/mapa');
  console.log('OK cadastro e login com destino ao mapa, perfil autenticado e retorno ao mapa');

  await pagina.goto(origem + '/meu-perfil');
  await aguardarRota('/login');
  assert.equal(new URL(pagina.url()).searchParams.get('retorno'), 'perfil');
  await entrar();
  await aguardarRota('/meu-perfil');

  await pagina.goto(origem + '/?acao=cadastrar-local');
  await pagina.waitForURL(url => url.pathname === '/login' && url.searchParams.get('acao') === 'cadastrar-local');
  await link('Cadastre-se').click();
  await criarConta();
  assert.equal(new URL(pagina.url()).searchParams.get('acao'), 'cadastrar-local');
  await entrar();
  await aguardarRota('/mapa');
  await pagina.locator('#titulo-cadastro-local').waitFor();
  await pagina.goto(origem + '/login?acao=avaliar-local&local=12');
  await link('Cadastre-se').click();
  await criarConta();
  assert.equal(new URL(pagina.url()).searchParams.get('acao'), 'avaliar-local');
  assert.equal(new URL(pagina.url()).searchParams.get('local'), '12');
  console.log('OK perfil protegido e contexto de contribuição durante cadastro e login');
  assert.deepEqual(erros, []);
} finally {
  await navegador.close();
}
