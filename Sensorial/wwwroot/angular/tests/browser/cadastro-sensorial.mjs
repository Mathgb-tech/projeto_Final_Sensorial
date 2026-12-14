import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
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
  await page.route('**/*', rota => {
    const url = new URL(rota.request().url());
    return url.origin === urlSite.origin || url.origin === api ? rota.continue() : rota.abort();
  });
  const putsConsentimento = [];
  page.on('request', req => {
    if (req.method() === 'PUT' && new URL(req.url()).pathname.endsWith('/consentimento')) putsConsentimento.push(req);
  });
  const botao = nome => page.getByRole('button', { name: nome, exact: true });
  const link = nome => page.getByRole('link', { name: nome, exact: true });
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
    await botao('Preencher perfil opcional').click();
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
    acao = 'Criar conta', tipoPerfil = 'NaoInformado', nivelSuporte = null,
  } = {}) {
    const cadastro = await resposta('POST', '/api/auth/cadastro', () => botao(acao).click());
    assert.equal(cadastro.status(), 201);
    assert.deepEqual(cadastro.request().postDataJSON(), {
      perfil: { nome: 'Pessoa de teste', email, tipoPerfil, nivelSuporte },
      senha, consentimento: autoriza, sensibilidades: valores,
    });
    await campo('login-email').fill(email);
    await campo('login-password').fill(senha);
    const login = await resposta('POST', '/api/auth/login', () => botao('Entrar').click());
    assert.equal(login.status(), 200);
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

  {
    const email = await iniciar('sem-perfil');
    await cadastrar(email, false, null);
    await botao('Fechar menu da conta').click();
    await recomendar(403, 'consentimento_necessario');
    console.log('OK cadastro sem perfil, login e 403 de consentimento');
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
    await botao('Voltar').click();
    await cadastrar(email, true, sensibilidades, { tipoPerfil: 'Autista', nivelSuporte: 1 });
    await page.locator('#menu-conta').getByText('Muito alta · 5 de 5', { exact: true }).first().waitFor();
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
    await cadastrar(email, false, null, { acao: 'Criar conta sem perfil sensorial' });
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
    assert.equal(await campo('odores').locator('option:checked').textContent(), 'Sem resposta');
    await cadastrar(email, false, null);
    console.log('OK desmarcar limpa classificação sensível, suporte e sensibilidades');
  }
  {
    const email = await iniciar('uma-sensibilidade');
    await abrirPerfilOpcional();
    await consentimento.check();
    await preencher({ luzesPiscantes: 3 });
    await cadastrar(email, true, { ...semSensibilidades, luzesPiscantes: 3 });
    await link('Meu perfil').click();
    await page.getByText(/Consentimento registrado em/).waitFor();
    assert.match(await campo('perfil-luzesPiscantes').locator('option:checked').textContent(), /3 · Moderada/);
    await link('Voltar ao mapa').click();
    await recomendar(200);
    await botao('Sua conta').click();
    await link('Meu perfil').click();
    await botao('Retirar consentimento').click();
    const retirada = await resposta('PUT', '/api/usuarios/me/consentimento', () => botao('Confirmar retirada').click());
    assert.equal(retirada.status(), 200);
    const perfil = await retirada.json();
    assert.equal(perfil.consentimentoPerfilEm, null);
    assert.deepEqual(perfil.sensibilidades, semSensibilidades);
    await page.getByText('Consentimento não registrado.').waitFor();
    await link('Voltar ao mapa').click();
    await recomendar(403, 'consentimento_necessario');
    const publica = await resposta('GET', '/api/locais', () => campo('busca-local').fill('café'));
    assert.equal(publica.status(), 200);
    assert.equal(publica.request().headers().authorization, undefined);
    console.log('OK uma sensibilidade, Meu perfil, retirada e pesquisa pública HTTP 200');
  }
} finally {
  await browser.close();
}
