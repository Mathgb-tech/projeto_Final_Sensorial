import assert from 'node:assert/strict';
import test from 'node:test';
import { firstValueFrom, Observable, of } from 'rxjs';
import { carregarPaginas, ContagensLocais, estaNaArea, geoJson, NAVEGACAO, TAMANHO_PAGINA } from '../src/app/mapa/locais-dados.ts';

const local = (id, latitude = -12.975, longitude = -38.47) => ({ id, latitude, longitude, totalAvaliacoes: 0 });
const paginaCompleta = inicio => Array.from({ length: TAMANHO_PAGINA }, (_, i) => local(inicio + i));

test('GeoJSON usa longitude, latitude e o identificador interno', () => {
  const pontos = geoJson([local(51)]);
  assert.deepEqual(pontos.features, [{
    type: 'Feature', id: 51, properties: { id: 51, totalAvaliacoes: 0 },
    geometry: { type: 'Point', coordinates: [-38.47, -12.975] },
  }]);
  assert.deepEqual(geoJson([]).features, []);
});

test('carregamento regional para na primeira página incompleta e remove IDs repetidos', async () => {
  const pedidos = [];
  const resultado = await firstValueFrom(carregarPaginas(pagina => {
    pedidos.push(pagina);
    return of(pagina === 1 ? paginaCompleta(1) : [local(200), local(201)]);
  }, item => item.id));
  assert.deepEqual(pedidos, [1, 2]);
  assert.equal(resultado.locais.length, 201);
  assert.equal(resultado.incompleto, false);
});

test('carregamento regional limita a consulta a 600 locais e sinaliza página cheia', async () => {
  const pedidos = [];
  const resultado = await firstValueFrom(carregarPaginas(pagina => {
    pedidos.push(pagina);
    return of(paginaCompleta(1 + (pagina - 1) * TAMANHO_PAGINA));
  }, item => item.id));
  assert.deepEqual(pedidos, [1, 2, 3]);
  assert.equal(resultado.locais.length, 600);
  assert.equal(resultado.incompleto, true);
});

test('cancelar a consulta encerra a página em andamento e impede emissão obsoleta', () => {
  let cancelada = false;
  const subscription = carregarPaginas(pagina => pagina === 1 ? of(paginaCompleta(1))
    : new Observable(() => () => { cancelada = true; }), item => item.id)
    .subscribe({ next: () => assert.fail('Uma consulta cancelada não emite resultados.') });
  assert.equal(cancelada, false);
  subscription.unsubscribe();
  assert.equal(cancelada, true);
});

test('geolocalização é limitada à área de navegação, incluindo as bordas', () => {
  assert.equal(estaNaArea(-12.975, -38.47), true);
  assert.equal(estaNaArea(NAVEGACAO.maxLat, NAVEGACAO.minLng), true);
  assert.equal(estaNaArea(-23.55, -46.63), false);
});

test('resposta antiga não restaura a contagem anterior após a primeira ou última avaliação', () => {
  const contagens = new ContagensLocais();
  const antesDaPrimeira = contagens.iniciarConsulta();
  const original = local(51);
  contagens.registrar(51, 1);
  const comAvaliacao = contagens.aplicar(original, antesDaPrimeira);
  assert.equal(geoJson([comAvaliacao]).features[0].properties.totalAvaliacoes, 1);
  assert.equal(geoJson([original]).features[0].properties.totalAvaliacoes, 0);
  assert.equal(contagens.aplicar(local(52), antesDaPrimeira).totalAvaliacoes, 0);

  const antesDaUltima = contagens.iniciarConsulta();
  contagens.registrar(51, 0);
  assert.equal(geoJson([contagens.aplicar(comAvaliacao, antesDaUltima)]).features[0].properties.totalAvaliacoes, 0);
  const depoisDaUltima = contagens.iniciarConsulta();
  assert.equal(contagens.aplicar(comAvaliacao, depoisDaUltima).totalAvaliacoes, 1);
});
