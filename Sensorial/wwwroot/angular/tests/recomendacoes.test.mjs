import assert from 'node:assert/strict';
import test from 'node:test';
import { firstValueFrom, of } from 'rxjs';
import { destinoProtegido } from '../src/app/auth-destino.ts';
import { carregarPaginas, TAMANHO_PAGINA } from '../src/app/mapa/locais-dados.ts';
import { indiceEstimado, pendenciaRecomendacao } from '../src/app/mapa/recomendacoes-dados.ts';
import { apresentarCompatibilidade } from '../src/app/mapa/compatibilidade-visual.ts';

test('somente GET na rota exata da origem da API é uma recomendação protegida', () => {
  const api = 'https://api.sensorial.test/api';
  const base = 'https://sensorial.test/';
  const classificar = (url, metodo = 'GET') => destinoProtegido(url, metodo, api, base);
  const rota = api + '/locais/recomendacoes';
  assert.equal(classificar(rota + '?bairro=Pituba&pagina=2'), 'recomendacao');
  assert.equal(classificar(rota, 'POST'), null);
  assert.equal(classificar(api + '/locais'), 'consulta-locais');
  for (const url of [rota + '/', rota + '/1', rota + '-publicas', '/api/locais/recomendacoes',
    'http://api.sensorial.test/api/locais/recomendacoes', 'https://api.sensorial.test:444/api/locais/recomendacoes',
    'https://api.sensorial.test.outra.test/api/locais/recomendacoes',
    'https://credencial@api.sensorial.test/api/locais/recomendacoes',
    'https://viacep.com.br/ws/40000000/json/']) {
    assert.equal(classificar(url), null, url);
  }
});

test('índice usa a precisão visual local e distingue zero de dados insuficientes', () => {
  const calculado = { estado: 'CompatibilidadeCalculada', compatibilidade: 92.53, cobertura: 100 };
  assert.equal(indiceEstimado(calculado), '92,53/100');
  assert.equal(indiceEstimado({ ...calculado, compatibilidade: 99.98 }), '99,98/100');
  assert.equal(indiceEstimado({ ...calculado, compatibilidade: 100 }), '100/100');
  assert.equal(calculado.compatibilidade, 92.53);
  assert.equal(indiceEstimado({ ...calculado, compatibilidade: 0 }), '0/100');
  assert.equal(indiceEstimado({ ...calculado, compatibilidade: null }), null);
  assert.equal(indiceEstimado({ ...calculado, estado: 'DadosInsuficientes', cobertura: 50 }), null);
});

test('apresenta as cinco faixas com a precisão original nos limites', () => {
  const faixas = [
    { valores: [0, 35, 59.99], textos: ['0%', '35%', '59,99%'], cor: '#B84444', titulo: 'Baixa compatibilidade',
      descricao: 'Este ambiente pode não atender bem às suas necessidades sensoriais. Considere outras opções.' },
    { valores: [60, 77.99], textos: ['60%', '77,99%'], cor: '#B26122', titulo: 'Compatibilidade razoável',
      descricao: 'Este local pode ser uma opção, mas alguns estímulos merecem sua atenção.' },
    { valores: [78, 85.99], textos: ['78%', '85,99%'], cor: '#927714', titulo: 'Boa compatibilidade',
      descricao: 'As características relatadas indicam uma boa compatibilidade com suas sensibilidades.' },
    { valores: [86, 95.99], textos: ['86%', '95,99%'], cor: '#618023', titulo: 'Alta compatibilidade',
      descricao: 'O ambiente apresenta características bastante alinhadas às suas necessidades sensoriais.' },
    { valores: [96, 100], textos: ['96%', '100%'], cor: '#286660', titulo: 'Excelente compatibilidade',
      descricao: 'Os relatos disponíveis indicam uma excelente compatibilidade com seu perfil sensorial.' },
  ];
  for (const { valores, textos, ...faixa } of faixas) {
    for (const [i, valor] of valores.entries()) {
      assert.deepEqual(apresentarCompatibilidade(valor), { valor, percentual: textos[i], minimo: valores[0], ...faixa });
    }
  }
  assert.equal(apresentarCompatibilidade(77.85).titulo, 'Compatibilidade razoável');
  for (const ausente of [null, NaN, Infinity, -1, 100.01]) assert.equal(apresentarCompatibilidade(ausente), null);
});

test('somente os códigos de domínio com o status correspondente bloqueiam a personalização', () => {
  assert.equal(pendenciaRecomendacao(403, 'consentimento_necessario'), 'consentimento');
  assert.equal(pendenciaRecomendacao(400, 'sensibilidades_necessarias'), 'sensibilidades');
  assert.equal(pendenciaRecomendacao(400, undefined), null);
  assert.equal(pendenciaRecomendacao(400, 'consentimento_necessario'), null);
  assert.equal(pendenciaRecomendacao(401, 'usuario_indisponivel'), null);
});

test('consulta regional mantém a ordem das páginas e deduplica pelo ID dentro de local', async () => {
  const ids = [];
  const pagina1 = Array.from({ length: TAMANHO_PAGINA }, (_, i) => ({ local: { id: 300 - i }, compatibilidade: 50 }));
  const repetido = { local: { id: 300 }, compatibilidade: 40 };
  const novo = { local: { id: 1 }, compatibilidade: null };
  const resultado = await firstValueFrom(carregarPaginas(pagina => {
    ids.push(pagina);
    return of(pagina === 1 ? pagina1 : [repetido, novo]);
  }, item => item.local.id));
  assert.deepEqual(ids, [1, 2]);
  assert.equal(resultado.incompleto, false);
  assert.deepEqual(resultado.locais, [repetido, ...pagina1.slice(1), novo]);
});
