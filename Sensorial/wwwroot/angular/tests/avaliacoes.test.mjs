import assert from 'node:assert/strict';
import test from 'node:test';
import { destinoProtegido, indicaDemonstracao, intencaoDeAcesso, intencaoAvaliar, localDaIntencao, parametrosDeAcesso, sujeitoJwt } from '../src/app/auth-destino.ts';
import {
  carregarMaisAvaliacoes, dataVisitaLocal, faixaDaIntensidade, formularioDaAvaliacao, intensidadeValida, mensagemAvaliacao,
  resumoFrequencia, temCaracteristica, textoFrequencia, textoMedia, visitaEmUtc,
} from '../src/app/avaliacoes/avaliacoes-dados.ts';

test('síntese de frequência distingue ausência de dados, zero, parte, maioria e todos', () => {
  assert.equal(resumoFrequencia({ sim: 0, quantidade: 0 }), 'Sem dados');
  assert.equal(resumoFrequencia({ sim: 0, quantidade: 3 }), 'Nenhum visitante relatou presença');
  assert.equal(resumoFrequencia({ sim: 1, quantidade: 2 }), 'Presença relatada por parte dos visitantes');
  assert.equal(resumoFrequencia({ sim: 2, quantidade: 3 }), 'Presença relatada pela maioria');
  assert.equal(resumoFrequencia({ sim: 3, quantidade: 3 }), 'Presença relatada por todos');
});

const api = 'https://sensorial-api.example/api';
const site = 'https://sensorial.example/';
const url = api + '/locais/12';
const dados = {
  nivelRuido: null, nivelIluminacao: null, nivelAglomeracao: null, nivelOdores: null,
  luzesPiscantes: null, espacoTranquilo: null, comentario: null, dataVisita: '2025-06-01T13:30:45.123456Z',
};

test('o JWT é enviado somente aos métodos privados de avaliações na origem e no caminho da API', () => {
  for (const [recurso, metodo] of [['/avaliacoes', 'POST'], ...['GET', 'PUT', 'DELETE'].map(m => ['/avaliacoes/minha', m])])
    assert.equal(destinoProtegido(url + recurso, metodo, api + '/', site), 'avaliacao');
  for (const [destino, metodo] of [
    [url + '/avaliacoes/minha', 'POST'],
    [url + '/avaliacoes/minha-extra', 'PUT'],
    [url + '/avaliacoes/minha/1', 'DELETE'],
    [url.replace('/api/', '/api-outro/') + '/avaliacoes/minha', 'GET'],
    [url.replace('/12', '/-1') + '/avaliacoes/minha', 'GET'],
    [url.replace('/12', '/%31%32') + '/avaliacoes/minha', 'GET'],
    [url.replace('https://', 'http://') + '/avaliacoes/minha', 'GET'],
    [url.replace('example/', 'example:8080/') + '/avaliacoes/minha', 'GET'],
    [url.replace('example/', 'example@externo.test/') + '/avaliacoes/minha', 'DELETE'],
    ['https://api.maptiler.com/api/locais/12/avaliacoes/minha', 'GET'],
    ['https://viacep.com.br/api/locais/12/avaliacoes', 'POST'],
    ['/api/locais/12/avaliacoes/minha', 'GET'],
  ]) assert.equal(destinoProtegido(destino, metodo, api, site), null, destino);
});

test('intenção aceita somente ação de avaliação e um ID inteiro válido', () => {
  assert.deepEqual(intencaoAvaliar(12), { acao: 'avaliar-local', local: 12 });
  assert.equal(localDaIntencao('avaliar-local', '12'), 12);
  for (const id of [null, '', '0', '-1', '2.5', '2147483648', 'https://externo.test']) {
    assert.equal(localDaIntencao('avaliar-local', id), null);
  }
  assert.equal(localDaIntencao('cadastrar-local', '12'), null);
});

test('login e cadastro só propagam intenções internas reconhecidas', () => {
  assert.deepEqual(intencaoDeAcesso('cadastrar-local', '12'), { acao: 'cadastrar-local' });
  assert.deepEqual(intencaoDeAcesso('avaliar-local', '12'), { acao: 'avaliar-local', local: 12 });
  for (const [acao, local] of [['avaliar-local', '-1'], ['avaliar-local', null], ['https://example.com', '12'], [null, '12']])
    assert.equal(intencaoDeAcesso(acao, local), undefined);
  assert.equal(parametrosDeAcesso(null, null, 'inicio'), undefined);
  assert.deepEqual(parametrosDeAcesso(null, null, 'perfil'), { retorno: 'perfil' });
  assert.deepEqual(parametrosDeAcesso('avaliar-local', '12', 'inicio'), { acao: 'avaliar-local', local: 12 });
  assert.equal(parametrosDeAcesso(null, null, 'https://example.com'), undefined);
});

test('identifica a conta do rascunho por sub e rejeita tokens sem sujeito numérico', () => {
  const token = sub => 'header.' + Buffer.from(JSON.stringify({ sub })).toString('base64url') + '.sig';
  assert.equal(sujeitoJwt(token('12')), '12');
  assert.equal(sujeitoJwt(token('25')), '25');
  assert.equal(sujeitoJwt(token(12)), null);
  assert.equal(sujeitoJwt(token('')), null);
  assert.equal(sujeitoJwt('inválido'), null);
});

test('característica false é válida e comentário sozinho não atende a validação', () => {
  assert.equal(temCaracteristica(dados), false);
  assert.equal(temCaracteristica({ ...dados, comentario: 'Experiência' }), false);
  assert.equal(temCaracteristica({ ...dados, luzesPiscantes: false }), true);
  assert.equal(temCaracteristica({ ...dados, espacoTranquilo: false }), true);
  assert.equal(temCaracteristica({ ...dados, nivelOdores: 3 }), true);
  [null, 1, 2, 3, 4, 5].forEach(valor => assert.equal(intensidadeValida(valor), true));
  [0, -1, 6, 1.5, NaN, '4'].forEach(valor => assert.equal(intensidadeValida(valor), false));
});

test('edição mantém null e false e remove dados definidos pelo servidor do contrato de entrada', () => {
  const entrada = formularioDaAvaliacao({
    ...dados, luzesPiscantes: false, id: 88, localId: 12, dataRegistro: '2025-12-01T15:00:00Z',
  });
  assert.deepEqual(Object.keys(entrada).sort(), Object.keys(dados).sort());
  assert.equal(entrada.luzesPiscantes, false);
  assert.equal(entrada.espacoTranquilo, null);
  assert.equal(entrada.nivelRuido, null);
  assert.match(entrada.dataVisita, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.equal(visitaEmUtc(entrada.dataVisita, Date.parse('2025-06-01T14:00Z'), dados.dataVisita),
    dados.dataVisita);
});

test('converte o horário do dispositivo para UTC e rejeita data inexistente ou futura', t => {
  const original = process.env.TZ;
  t.after(() => { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; });
  process.env.TZ = 'America/Bahia';
  const agora = Date.parse('2025-06-01T13:30:45.789Z');
  assert.equal(dataVisitaLocal(new Date(agora)), '2025-06-01T10:30');
  assert.equal(visitaEmUtc('2025-06-01T10:30', agora), '2025-06-01T13:30:00.000Z');
  assert.equal(visitaEmUtc('2025-06-01T10:31', agora), null);
  assert.equal(visitaEmUtc('2025-06-01T10:29', agora, dados.dataVisita), '2025-06-01T13:29:00.000Z');
  assert.equal(visitaEmUtc('2025-06-01T10:30', agora, '2025-06-01T13:30:59Z'), null);
  assert.equal(visitaEmUtc('2025-06-01T10:30:01', agora), null);
  assert.equal(visitaEmUtc('2025-06-01T10:30:00', agora), null);
  assert.equal(visitaEmUtc('2025-02-30T10:30', agora), null);
  assert.equal(visitaEmUtc('2025-06-01', agora), null);
  assert.equal(visitaEmUtc('2025-06-01T10:30-03:00', agora), null);
  process.env.TZ = 'America/New_York';
  assert.equal(visitaEmUtc('2025-03-09T02:30', agora), null);
  const depoisDaMudanca = Date.parse('2025-11-02T08:00:00Z');
  assert.equal(visitaEmUtc('2025-11-02T01:30', depoisDaMudanca), '2025-11-02T05:30:00.000Z');
  assert.equal(visitaEmUtc('2025-11-02T01:30', depoisDaMudanca, '2025-11-02T06:30:00.123456Z'),
    '2025-11-02T06:30:00.123456Z');
});

test('média ausente e frequência zero recebem mensagens diferentes', () => {
  assert.equal(textoMedia(null), 'Sem dados');
  assert.equal(textoMedia(3.5), '3,5 de 5');
  assert.match(textoFrequencia({ sim: 0, nao: 0, quantidade: 0, percentualSim: null }), /não há respostas/);
  assert.equal(textoFrequencia({ sim: 0, nao: 2, quantidade: 2, percentualSim: 0 }),
    'Nenhuma presença relatada (0%) em 2 respostas.');
  assert.match(textoFrequencia({ sim: 3, nao: 7, quantidade: 10, percentualSim: 30 }), /3 de 10 respostas.*30%/);
});

test('faixas de intensidade arredondam meios para cima e preservam a média publicada', () => {
  const casos = [
    [1, 'Muito baixa'], [1.49, 'Muito baixa'], [1.5, 'Baixa'],
    [2.49, 'Baixa'], [2.5, 'Moderada'], [3.49, 'Moderada'],
    [3.5, 'Alta'], [4.49, 'Alta'], [4.5, 'Muito alta'], [5, 'Muito alta'],
  ];
  for (const [media, rotulo] of casos) assert.equal(faixaDaIntensidade(media), rotulo);
  assert.equal(faixaDaIntensidade(null), '');
  assert.equal(textoMedia(2.49), '2,49 de 5');
  assert.equal(textoFrequencia({ sim: 1, nao: 8, quantidade: 9, percentualSim: 11.11 }),
    '1 de 9 respostas indicou presença (11,11%).');
});

test('continua a paginação somente depois de uma página completa e dentro do limite da API', () => {
  assert.equal(carregarMaisAvaliacoes(1, 20), true);
  assert.equal(carregarMaisAvaliacoes(2, 19), false);
  assert.equal(carregarMaisAvaliacoes(2, 0), false);
  assert.equal(carregarMaisAvaliacoes(10000, 20), false);
});

test('erros 400, 401, 404, 409 e 500 têm estados orientados à ação', () => {
  assert.match(mensagemAvaliacao(400), /Revise/);
  assert.match(mensagemAvaliacao(401), /Entre novamente/);
  assert.match(mensagemAvaliacao(404), /não está mais disponível/);
  assert.match(mensagemAvaliacao(409), /editá-la/);
  assert.match(mensagemAvaliacao(500), /Tente novamente/);
  assert.equal(mensagemAvaliacao(0), mensagemAvaliacao(500));
});

test('consultas exatas dos locais aceitam token de demonstração somente na origem da API', () => {
  for (const destino of [api + '/locais?raioMetros=100', url, url + '/avaliacoes?pagina=1', url + '/perfil-sensorial'])
    assert.equal(destinoProtegido(destino, 'GET', api, site), 'consulta-locais');
  for (const destino of [url + '/avaliacoes/12', url.replace('https:', 'http:'), url.replace('example/', 'example@externo.test/')])
    assert.equal(destinoProtegido(destino, 'GET', api, site), null);
  const token = corpo => 'e30.' + Buffer.from(JSON.stringify(corpo)).toString('base64url') + '.assinatura';
  assert.equal(indicaDemonstracao(token({ sensorial_demo: '1' })), true);
  assert.equal(indicaDemonstracao(token({ sub: '12' })), false);
  assert.equal(indicaDemonstracao(null), false);
});
