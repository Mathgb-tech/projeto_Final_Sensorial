import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origem = process.env.SENSORIAL_TEST_ORIGIN ?? 'http://localhost:4200';
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
const titulos = [
  'Conheça Salvador no seu ritmo.',
  'Explore no seu próprio ritmo.',
  'Conheça o ambiente antes de chegar.',
  'Descubra lugares compatíveis com você.',
];
const nomePainel = 'Apresentação do Sensorial';

try {
  const pagina = await navegador.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const erros = [];
  pagina.on('pageerror', erro => erros.push(erro.message));
  await pagina.clock.install();
  await pagina.goto(origem + '/login');

  const painel = pagina.getByRole('complementary', { name: nomePainel });
  const botao = nome => painel.getByRole('button', { name: nome, exact: true });
  const anterior = botao('Slide anterior');
  const proximo = botao('Próximo slide');

  async function verificarSlide(indice) {
    const slide = painel.getByRole('group', { name: (indice + 1) + ' de 4', exact: true });
    await slide.getByText(titulos[indice], { exact: true }).waitFor();
    assert.equal(await painel.locator('[aria-current="true"]').getAttribute('aria-label'),
      (indice + 1) + ' de 4: ' + titulos[indice]);
    assert.equal(await painel.locator('.legenda.ativa').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  }

  await verificarSlide(0);
  assert.equal(await painel.locator('.imagem.ativa img').getAttribute('fetchpriority'), 'high');
  await pagina.clock.fastForward(9000);
  await verificarSlide(0);
  for (const [indice, titulo] of titulos.entries()) {
    await botao((indice + 1) + ' de 4: ' + titulo).click();
    await verificarSlide(indice);
    await painel.locator('.imagem.ativa img').evaluate(img => img.decode());
    const pasta = process.env.SCREENSHOT_DIR;
    if (pasta) {
      await mkdir(pasta, { recursive: true });
      await pagina.evaluate(() => document.fonts.ready);
      await pagina.mouse.move(0, 0);
      await pagina.screenshot({ path: join(pasta, 'slide-' + (indice + 1) + '.png') });
    }
  }
  await proximo.click();
  await verificarSlide(0);
  await anterior.click();
  await verificarSlide(3);
  await anterior.press('ArrowRight');
  await verificarSlide(0);
  assert.equal(await anterior.evaluate(el => el === document.activeElement), true);

  await botao('Iniciar reprodução automática').click();
  await pagina.clock.fastForward(7700);
  await verificarSlide(0);
  await pagina.clock.fastForward(300);
  await verificarSlide(1);
  const email = pagina.getByRole('textbox', { name: 'E-mail', exact: true });
  await email.fill('pessoa@example.test');
  await pagina.clock.fastForward(9000);
  await verificarSlide(1);
  assert.equal(await email.inputValue(), 'pessoa@example.test');
  assert.equal(await email.evaluate(el => el === document.activeElement), true);
  await proximo.focus();

  async function alterarVisibilidade(oculta) {
    await pagina.evaluate(hidden => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, oculta);
  }
  await alterarVisibilidade(true);
  await pagina.clock.fastForward(9000);
  await verificarSlide(1);
  await alterarVisibilidade(false);
  await pagina.clock.runFor(8050);
  await verificarSlide(2);

  await botao('Pausar reprodução automática').click();
  await email.focus();
  await proximo.focus();
  await alterarVisibilidade(true);
  await alterarVisibilidade(false);
  await pagina.clock.fastForward(17000);
  await verificarSlide(2);

  await pagina.goto(origem + '/cadastro');
  await verificarSlide(0);
  await proximo.click();
  await verificarSlide(1);
  await pagina.setViewportSize({ width: 1024, height: 650 });
  await pagina.locator('#reg-name').fill('Pessoa de teste');
  await pagina.locator('#reg-email').fill('pessoa@example.test');
  await pagina.locator('#reg-password').fill('Senha-para-teste');
  await pagina.locator('#reg-confirmation').fill('Senha-para-teste');
  await pagina.getByRole('button', { name: 'Continuar', exact: true }).click();
  await pagina.getByRole('heading', { name: 'Personalize sua experiência.', exact: true }).waitFor();
  await pagina.evaluate(() => window.scrollTo(0, 150));
  assert(await pagina.evaluate(() => window.scrollY > 0));
  assert.equal((await painel.boundingBox()).y, 0);
  await verificarSlide(1);
  assert.deepEqual(erros, []);
  console.log('OK navegação, teclado, pausa, movimento reduzido e carrossel compartilhado');

  const animada = await navegador.newPage({ viewport: { width: 1024, height: 768 }, reducedMotion: 'no-preference' });
  await animada.goto(origem + '/login');
  await animada.getByRole('button', { name: 'Próximo slide', exact: true }).click();
  const transicoes = await animada.locator('app-auth-carousel').evaluate(carrossel => {
    const animacoes = carrossel.getAnimations({ subtree: true });
    for (const animacao of animacoes) animacao.pause();

    const legendas = [...carrossel.querySelectorAll('.legenda')];
    const sobrepostas = [100, 180, 250, 400].some(instante => {
      for (const animacao of animacoes) animacao.currentTime = instante;
      return legendas.filter(el => Number(getComputedStyle(el).opacity) > .01).length > 1;
    });
    return {
      sobrepostas,
      propriedades: animacoes.map(animacao => animacao.transitionProperty),
      duracoes: animacoes.map(animacao => animacao.effect.getComputedTiming().endTime).sort((a, b) => a - b),
    };
  });
  assert.deepEqual(transicoes, {
    sobrepostas: false,
    propriedades: Array(4).fill('opacity'),
    duracoes: [180, 500, 500, 500],
  });
  await animada.close();

  const fallback = await navegador.newPage({ viewport: { width: 1024, height: 768 } });
  await fallback.route('**/elevador-lacerda.webp', rota => rota.abort());
  const cartografia = fallback.waitForResponse('**/imagens/login/salvador.svg');
  await fallback.goto(origem + '/login');
  await fallback.getByText(titulos[0], { exact: true }).waitFor();
  assert.equal((await cartografia).ok(), true);
  assert.equal(await fallback.locator('.imagem.ativa.fallback').count(), 1);

  for (const [width, height] of [[320, 740], [390, 844], [832, 400]]) {
    const mobile = await navegador.newPage({ viewport: { width, height } });
    const pedidos = [];
    mobile.on('request', pedido => pedidos.push(new URL(pedido.url()).pathname));
    for (const rota of ['/login', '/cadastro']) {
      await mobile.goto(origem + rota);
      await mobile.locator('form').waitFor();
      assert.equal(await mobile.getByRole('complementary', { name: nomePainel }).count(), 0);
      assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), width);
    }
    assert.equal(pedidos.some(url => url.includes('/imagens/autenticacao/') ||
      url.endsWith('/salvador.svg') || url.endsWith('/home/mapa.webp')), false);
    await mobile.close();
  }
  console.log('OK fallback e telas pequenas sem requisições de imagens do carrossel');
} finally {
  await navegador.close();
}
