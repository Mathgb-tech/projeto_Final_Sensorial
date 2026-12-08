import assert from 'node:assert/strict';
import test from 'node:test';
import { destinoProtegido } from '../src/app/auth-destino.ts';
import { cepDeSalvador, normalizarCep, situacaoViaCep } from '../src/app/mapa/cep.ts';

const api = 'https://sensorial-api.example/api';
const pagina = 'https://sensorial.example/';

test('JWT é reservado às rotas e métodos protegidos da API', () => {
  assert.equal(destinoProtegido(api + '/locais', 'POST', api, pagina), 'cadastro');
  assert.equal(destinoProtegido(api + '/locais/possiveis-duplicados?teste=1', 'POST', api, pagina), 'cadastro');
  assert.equal(destinoProtegido(api + '/usuarios/me', 'GET', api, pagina), 'usuarios');
  assert.equal(destinoProtegido(api + '/usuarios/me/consentimento', 'PUT', api, pagina), 'usuarios');
  assert.equal(destinoProtegido(api + '/usuarios/me/sensibilidades', 'PUT', api, pagina), 'usuarios');
  for (const [url, metodo] of [
    [api + '/locais', 'GET'],
    [api + '/locais/12', 'GET'],
    [api + '/locais/outro', 'POST'],
    [api + '/usuarios/meiro', 'GET'],
    ['https://sensorial-api.example.evil.test/api/locais', 'POST'],
    ['https://sensorial-api.example@externo.test/api/locais', 'POST'],
    ['http://sensorial-api.example/api/locais', 'POST'],
    ['https://sensorial-api.example:8080/api/locais', 'POST'],
    ['https://viacep.com.br/ws/40020000/json/', 'GET'],
    ['https://api.maptiler.com/maps/streets/style.json', 'GET'],
    ['/api/locais', 'POST'],
  ]) assert.equal(destinoProtegido(url, metodo, api, pagina), null, url);
});

test('ViaCEP recebe somente oito dígitos e distingue o município e a UF', () => {
  assert.equal(normalizarCep('40.020-000'), '40020000');
  assert.equal(normalizarCep('4002000'), null);
  assert.equal(normalizarCep('40020-00x'), null);
  assert.equal(cepDeSalvador({ localidade: ' Salvador ', uf: 'ba' }), true);
  assert.equal(cepDeSalvador({ localidade: 'Lauro de Freitas', uf: 'BA' }), false);
  assert.equal(cepDeSalvador({ localidade: 'Salvador', uf: 'SP' }), false);
});

test('ViaCEP distingue inexistente, resposta incompleta e CEP de outro município', () => {
  assert.equal(situacaoViaCep({ erro: true }), 'nao-encontrado');
  assert.equal(situacaoViaCep({ erro: 'true' }), 'nao-encontrado');
  assert.equal(situacaoViaCep(null), 'incompleto');
  assert.equal(situacaoViaCep({ localidade: 'Salvador' }), 'incompleto');
  assert.equal(situacaoViaCep({ localidade: 'Camaçari', uf: 'BA' }), 'fora');
  assert.equal(situacaoViaCep({ localidade: 'Salvador', uf: 'BA' }), 'salvador');
});
