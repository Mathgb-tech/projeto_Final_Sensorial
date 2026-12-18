import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Requer Angular e API locais com banco descartável. O teste cadastra contas no banco informado à API.
assert.equal(process.env.SENSORIAL_CADASTRO_TESTE_LOCAL, '1', 'Use somente com uma API local e banco de teste isolado.');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origem = process.env.SENSORIAL_TEST_ORIGIN ?? 'http://localhost:4200';
const urlSite = new URL(origem);
assert(['127.0.0.1', 'localhost'].includes(urlSite.hostname));
const api = 'https://localhost:7201';
const semSensibilidades = { ruido: null, iluminacao: null, aglomeracao: null, odores: null, luzesPiscantes: null };
const sensibilidades = { ruido: 5, iluminacao: 3, aglomeracao: 4, odores: 2, luzesPiscantes: 5 };
const senha = 'SenhaDeTeste123!';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
try {
  const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  page.on('dialog', dialogo => dialogo.accept());
  const mapaCapturas = process.env.SCREENSHOT_DIR && JSON.parse(await readFile(
    new URL('../../../../Data/GeoJson/salvador_bairros.geojson', import.meta.url), 'utf8',
  ));
  await page.route('**/*', rota => {
    const url = new URL(rota.request().url());
    if (mapaCapturas && url.origin === 'https://api.maptiler.com' && url.pathname.endsWith('style.json')) {
      return rota.fulfill({ json: {
        version: 8,
        sources: { bairros: { type: 'geojson', data: mapaCapturas, attribution: 'IBGE' } },
        layers: [
          { id: 'mar', type: 'background', paint: { 'background-color': '#d3e7eb' } },
          { id: 'terra', type: 'fill', source: 'bairros', paint: { 'fill-color': '#e9efe0' } },
          { id: 'bairros', type: 'line', source: 'bairros', paint: { 'line-color': '#bdcdb8' } },
        ],
      } });
    }
    return url.origin === urlSite.origin || url.origin === api ? rota.continue() : rota.abort();
  });
  const putsConsentimento = [];
  page.on('request', req => {
    if (req.method() === 'PUT' && new URL(req.url()).pathname.endsWith('/consentimento')) putsConsentimento.push(req);
  });
  const botao = nome => page.getByRole('button', { name: nome, exact: true });
  const link = nome => page.getByRole('link', { name: nome, exact: true });
  const meuPerfil = page.locator('#menu-conta').getByRole('link', { name: 'Meu perfil', exact: true });
  const consentimento = page.locator('#consent');
  const campo = nome => page.locator('#' + nome);

  async function resposta(metodo, caminho, acao) {
    const evento = page.waitForResponse(resp => {
      const url = new URL(resp.url());
      return url.origin === api && url.pathname === caminho && resp.request().method() === metodo;
    });
    await acao();
    return evento;
  }

  async function iniciar(nome) {
    const email = nome + '-' + randomUUID() + '@example.test';
    await page.goto(origem + '/cadastro');
    await campo('reg-name').fill('Pessoa de teste');
    await campo('reg-email').fill(email);
    await campo('reg-password').fill(senha);
    await campo('reg-confirmation').fill(senha);
    return email;
  }

  async function abrirPerfilOpcional() {
    await botao('Continuar').click();
    await page.getByRole('heading', { name: 'Privacidade e consentimento', exact: true }).waitFor();
  }

  async function captura(nome) {
    if (!process.env.SCREENSHOT_DIR) return;
    await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ fullPage: true, path: join(process.env.SCREENSHOT_DIR, nome + '.png') });
  }

  async function preencher(valores) {
    const prefixos = ['1 ·', '2 ·', '3 ·', '4 ·', '5 ·'];
    for (const [nome, valor] of Object.entries(valores)) {
      const opcoes = await campo(nome).locator('option').allTextContents();
      const rotulo = opcoes.find(opcao => opcao.trim().startsWith(prefixos[valor - 1])).trim();
      await campo(nome).selectOption({ label: rotulo });
    }
  }

  async function cadastrar(email, autoriza, valores, {
    acao = 'Finalizar cadastro', tipoPerfil = 'NaoInformado', nivelSuporte = null,
  } = {}) {
    const cadastro = await resposta('POST', '/api/auth/cadastro', () => botao(acao).click());
    assert.equal(cadastro.status(), 201);
    assert.deepEqual(cadastro.request().postDataJSON(), {
      perfil: { nome: 'Pessoa de teste', email, tipoPerfil, nivelSuporte },
      senha, consentimento: autoriza, sensibilidades: valores,
    });
    await page.waitForURL(url => url.pathname === '/login');
    await campo('login-email').fill(email);
    await campo('login-password').fill(senha);
    const login = await resposta('POST', '/api/auth/login', () => botao('Entrar').click());
    assert.equal(login.status(), 200);
    await page.waitForURL(url => url.pathname === '/mapa');
    await botao('Sua conta').waitFor();
    assert.equal(await botao('Para mim').getAttribute('aria-pressed'), 'false');
    const perfil = await resposta('GET', '/api/usuarios/me', () => botao('Sua conta').click());
    assert.equal(perfil.status(), 200);
    const dados = await perfil.json();
    assert.equal(dados.email, email);
    assert.equal(dados.tipoPerfil, tipoPerfil);
    assert.equal(dados.nivelSuporte, nivelSuporte);
    assert.equal(Boolean(dados.consentimentoPerfilEm), autoriza);
    assert.deepEqual(dados.sensibilidades, { ...semSensibilidades, ...valores });
    assert.equal(putsConsentimento.length, 0);
  }

  async function recomendar(status, codigo) {
    const resp = await resposta('GET', '/api/locais/recomendacoes', () => botao('Para mim').click());
    assert.equal(resp.status(), status);
    const corpo = await resp.json();
    if (codigo) {
      assert.equal(corpo.codigo, codigo);
      await page.locator('#aviso-personalizacao').waitFor();
      assert.equal(await botao('Para mim').getAttribute('aria-pressed'), 'false');
    } else {
      assert(Array.isArray(corpo));
      assert.equal(await botao('Para mim').getAttribute('aria-pressed'), 'true');
    }
  }

  for (const [width, height] of [[360, 640], [390, 844], [768, 1024], [1024, 800], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.goto(origem + '/cadastro');
    await page.getByRole('heading', { name: 'Crie sua conta.', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(await page.getByRole('complementary', { name: 'Apresentação do Sensorial' }).isVisible(), width > 832);
    if (width === 390 || width === 1440) await captura('etapa-1-' + width);

    await botao('Continuar').press('Enter');
    await page.waitForFunction(() => document.activeElement.id === 'reg-name');
    assert.equal(await campo('reg-name').getAttribute('aria-describedby'), 'name-error');
    await campo('reg-name').fill('Pessoa de teste');
    await campo('reg-email').fill('pessoa@example.test');
    await campo('reg-password').fill(senha);
    await campo('reg-confirmation').fill('Confirmação diferente');
    await botao('Continuar').press('Enter');
    await page.waitForFunction(() => document.activeElement.id === 'reg-confirmation');
    await page.getByText('Repita a mesma senha.').waitFor();

    await campo('reg-confirmation').fill(senha);
    await botao('Mostrar senha').press('Space');
    await botao('Ocultar senha').waitFor();
    assert.equal(await campo('reg-password').getAttribute('type'), 'text');
    assert.equal(await campo('reg-confirmation').getAttribute('type'), 'password');
    await botao('Ocultar senha').press('Enter');
    await botao('Mostrar confirmação de senha').press('Space');
    await botao('Ocultar confirmação de senha').waitFor();
    assert.equal(await campo('reg-confirmation').getAttribute('type'), 'text');
    await abrirPerfilOpcional();
    await page.waitForFunction(() => document.activeElement.id === 'step-heading');
    assert.equal(await campo('reg-name').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.locator('#registration-steps [aria-current="step"]').filter({ hasText: 'Perfil sensorial opcional' }).waitFor();
    await page.locator('#registration-steps .complete').filter({ hasText: 'Concluída' }).waitFor();
    assert.equal(await consentimento.isChecked(), false);
    assert.equal(await campo('ruido').isDisabled(), true);
    assert.equal(await campo('ruido').locator('option').count(), 6);
    if (width === 390 || width === 1440) {
      await campo('step-heading').blur();
      await page.evaluate(() => window.scrollTo(0, 0));
      await captura('etapa-2-' + width);
    }
    await botao('Voltar').click();
    await page.waitForFunction(() => document.activeElement.id === 'step-heading');
    assert.equal(await campo('reg-name').inputValue(), 'Pessoa de teste');
    assert.equal(await campo('reg-email').inputValue(), 'pessoa@example.test');
    assert.equal(await campo('reg-password').inputValue(), senha);
    assert.equal(await campo('reg-confirmation').inputValue(), senha);
    assert.equal(await campo('reg-confirmation').getAttribute('type'), 'password');
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  console.log('OK duas etapas em cinco larguras, foco, senhas, erros de campo e dados preservados ao voltar');

  {
    const email = await iniciar('sem-perfil');
    await abrirPerfilOpcional();
    await cadastrar(email, false, null, { acao: 'Pular e concluir sem perfil sensorial' });
    await botao('Fechar menu da conta').click();
    await recomendar(403, 'consentimento_necessario');
    console.log('OK cadastro sem perfil, login e 403 de consentimento');

    await iniciar('email-duplicado');
    await campo('reg-email').fill(email);
    await abrirPerfilOpcional();
    const repetido = await resposta('POST', '/api/auth/cadastro', () => botao('Finalizar cadastro').click());
    assert.equal(repetido.status(), 409);
    await page.getByRole('alert').filter({ hasText: 'Esse e-mail já está cadastrado.' }).waitFor();
    await page.waitForFunction(() => document.activeElement.id === 'reg-email');
    assert.equal(await campo('reg-email').inputValue(), email);
    assert.equal(await campo('reg-name').inputValue(), 'Pessoa de teste');
    assert.equal(await campo('reg-password').inputValue(), senha);
    console.log('OK e-mail duplicado volta à primeira etapa e focaliza o campo com erro');
  }
  {
    const email = await iniciar('perfil-completo');
    await abrirPerfilOpcional();
    assert.equal(await consentimento.isChecked(), false);
    assert.equal(await campo('reg-profile').locator('option[value="Autista"]').isDisabled(), true);
    for (const nome of Object.keys(sensibilidades)) assert.equal(await campo(nome).isDisabled(), true);
    await page.setViewportSize({ width: 390, height: 844 });
    await captura('cadastro-sem-consentimento');
    await page.setViewportSize({ width: 1280, height: 900 });
    await consentimento.check();
    await campo('reg-profile').selectOption('Autista');
    await campo('support').selectOption({ label: 'Nível 1' });
    await preencher(sensibilidades);
    await captura('cadastro-com-consentimento');
    await botao('Voltar').click();
    await abrirPerfilOpcional();
    assert.equal(await consentimento.isChecked(), true);
    assert.equal(await campo('reg-profile').inputValue(), 'Autista');
    assert.equal(await campo('ruido').locator('option:checked').textContent(), '5 · Muito alta');
    await cadastrar(email, true, sensibilidades, { tipoPerfil: 'Autista', nivelSuporte: 1 });
    await page.locator('#menu-conta').getByText('Muito alta', { exact: true }).first().waitFor();
    await botao('Fechar menu da conta').click();
    await recomendar(200);
    console.log('OK navegação entre etapas, JSON completo, perfil persistido e recomendações HTTP 200');
  }
  {
    const email = await iniciar('consentiu-sem-resposta');
    await abrirPerfilOpcional();
    await consentimento.check();
    await cadastrar(email, true, null);
    await botao('Fechar menu da conta').click();
    await recomendar(400, 'sensibilidades_necessarias');
    console.log('OK consentimento sem respostas retorna 400 de sensibilidades');
  }
  {
    const email = await iniciar('pulou-perfil');
    await abrirPerfilOpcional();
    await consentimento.check();
    await preencher({ iluminacao: 4 });
    await botao('Voltar').click();
    await abrirPerfilOpcional();
    await cadastrar(email, false, null, { acao: 'Pular e concluir sem perfil sensorial' });
    console.log('OK opção explícita de criar conta sem perfil sensorial');
  }
  {
    const email = await iniciar('desmarcou');
    await abrirPerfilOpcional();
    await consentimento.check();
    await campo('reg-profile').selectOption('Autista');
    await campo('support').selectOption({ label: 'Nível 1' });
    await preencher({ odores: 3 });
    await consentimento.uncheck();
    assert.equal(await campo('odores').isDisabled(), true);
    assert.equal(await campo('reg-profile').inputValue(), 'NaoInformado');
    await campo('support').waitFor({ state: 'detached' });
    assert.equal(await campo('odores').locator('option:checked').textContent(), 'Não informado');
    await cadastrar(email, false, null);
    console.log('OK desmarcar limpa classificação sensível, suporte e sensibilidades');
  }
  {
    const email = await iniciar('uma-sensibilidade');
    await abrirPerfilOpcional();
    await consentimento.check();
    await preencher({ luzesPiscantes: 3 });
    await cadastrar(email, true, { ...semSensibilidades, luzesPiscantes: 3 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await meuPerfil.click();
    await campo('perfil-nome').waitFor();
    await campo('perfil-nome').fill('Maria Clara Santos');
    const emailAtualizado = 'maria.' + randomUUID().slice(0, 6) + '@example.test';
    await campo('perfil-email').fill(emailAtualizado);
    await botao('Salvar alterações').click();
    await page.getByText('Dados da conta atualizados.').waitFor();
    assert.equal(await campo('perfil-email').inputValue(), emailAtualizado);
    await captura('conta-desktop');
    await botao('Perfil sensorial').click();
    await campo('perfil-tipo').selectOption('Autista');
    await campo('perfil-suporte').selectOption({ label: 'Nível 2' });
    await botao('Salvar dados do perfil').click();
    await page.getByText('Dados da conta atualizados.').waitFor();

    const estimulo = nome => page.getByRole('group', { name: nome, exact: true });
    const luzes = estimulo('Luzes piscantes');
    assert.equal(await luzes.getByRole('radio', { name: '3 — Moderada' }).isChecked(), true);
    await luzes.getByRole('radio', { name: '3 — Moderada' }).press('ArrowRight');
    assert.equal(await luzes.getByRole('radio', { name: '4 — Alta' }).isChecked(), true);
    await luzes.getByRole('radio', { name: 'Não informado' }).check();
    for (const [nome, nivel] of [['Ruídos', '2 — Baixa'], ['Iluminação', '3 — Moderada'],
      ['Aglomerações', '1 — Muito baixa'], ['Odores', '4 — Alta']]) {
      await estimulo(nome).getByRole('radio', { name: nivel, exact: true }).check();
    }
    const atualizacao = await resposta('PUT', '/api/usuarios/me/sensibilidades', () => botao('Salvar sensibilidades').click());
    assert.equal(atualizacao.status(), 200);
    assert.equal(atualizacao.request().postDataJSON().luzesPiscantes, null);
    await page.getByText('Sensibilidades atualizadas.').waitFor();
    await botao('Minha conta').click();
    await campo('perfil-nome').fill('Rascunho');
    await botao('Perfil sensorial').click();
    await botao('Minha conta').click();
    assert.equal(await campo('perfil-nome').inputValue(), 'Maria Clara Santos');
    await botao('Perfil sensorial').click();
    await captura('sensorial-desktop');
    await botao('Privacidade').click();
    await page.getByText(/Consentimento registrado em/).waitFor();
    await captura('privacidade-desktop');
    await link('Voltar ao mapa').click();
    await recomendar(200);
    await botao('Sua conta').click();
    await page.locator('app-mapa-conta app-barra-intensidade').first().waitFor();
    assert.equal(await page.locator('app-mapa-conta app-barra-intensidade').count(), 4);
    await captura('menu-desktop');
    await page.setViewportSize({ width: 390, height: 844 });
    if (!await meuPerfil.isVisible()) await botao('Sua conta').click();
    await page.locator('app-mapa-conta app-barra-intensidade').first().waitFor();
    await captura('menu-mobile');
    await meuPerfil.click();
    await page.locator('#titulo-perfil').waitFor();
    const acessibilidade = botao('Acessibilidade');
    async function verificarAcessibilidadePerfil() {
      assert.equal(await acessibilidade.count(), 1);
      assert.equal(await page.locator('.profile-top').getByRole('button', { name: 'Acessibilidade' }).count(), 1);
      assert.equal(await page.locator('footer app-painel-acessibilidade, .acessibilidade-rodape').count(), 0);
      const caixa = await acessibilidade.boundingBox();
      assert(caixa && caixa.y >= 0 && caixa.y + caixa.height <= page.viewportSize().height && caixa.width >= 44);
    }
    await verificarAcessibilidadePerfil();
    await captura('inicio-mobile');
    for (const [nome, arquivo] of [['Minha conta', 'conta'], ['Perfil sensorial', 'sensorial'], ['Privacidade', 'privacidade']]) {
      await botao(nome).click();
      await verificarAcessibilidadePerfil();
      await acessibilidade.press('Enter');
      const painel = page.getByRole('dialog', { name: 'Acessibilidade' });
      await painel.waitFor();
      await page.keyboard.press('Escape');
      await painel.waitFor({ state: 'hidden' });
      assert(await acessibilidade.evaluate(el => el === document.activeElement));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await captura(arquivo + '-mobile');
      await page.setViewportSize({ width: 320, height: 740 });
      await verificarAcessibilidadePerfil();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
      await page.setViewportSize({ width: 390, height: 844 });
      await botao('Voltar ao perfil').click();
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await botao('Privacidade').click();
    await verificarAcessibilidadePerfil();
    assert.equal(await botao('Confirmar retirada').count(), 0);
    await botao('Retirar consentimento').click();
    await captura('confirmacao-desktop');
    const retirada = await resposta('PUT', '/api/usuarios/me/consentimento', () => botao('Confirmar retirada').click());
    assert.equal(retirada.status(), 200);
    const perfil = await retirada.json();
    assert.equal(perfil.consentimentoPerfilEm, null);
    assert.deepEqual(perfil.sensibilidades, semSensibilidades);
    await page.getByText('Consentimento não registrado.').waitFor();
    await captura('sem-consentimento-desktop');
    await link('Voltar ao mapa').click();
    await recomendar(403, 'consentimento_necessario');
    const publica = await resposta('GET', '/api/locais', () => campo('busca-local').fill('café'));
    assert.equal(publica.status(), 200);
    assert.equal(publica.request().headers().authorization, undefined);
    await botao('Sua conta').click();
    await meuPerfil.click();
    await botao('Privacidade').click();
    const concessao = await resposta('PUT', '/api/usuarios/me/consentimento',
      () => botao('Autorizar tratamento dos dados sensíveis').click());
    assert.equal(concessao.status(), 200);
    await botao('Sair da conta').click();
    await page.waitForURL(url => url.pathname === '/mapa');
    await link('Entrar').waitFor();
    console.log('OK conta, perfil sensorial, consentimento, proteção de rascunho, logout e recomendações');
  }
} finally {
  await browser.close();
}
