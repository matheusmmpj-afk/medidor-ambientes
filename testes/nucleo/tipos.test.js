import assert from 'node:assert/strict';
import test from 'node:test';
import { alturaNaParede } from '../../nucleo/ar.js';
import { paraCSV, paraSVG } from '../../nucleo/exportar.js';
import { extensao, paredeDeFrente, resumo } from '../../nucleo/geometria.js';
import { limparAmbiente } from '../../nucleo/modelo.js';
import { verificarMoveis } from '../../nucleo/moveis.js';
import { perto, recusa } from './ajuda.js';

const data = '2026-12-27T12:00:00.000Z';
const base = { id: 'a', projetoId: 'p', nome: 'X', criadoEm: data, alteradoEm: data, metodo: 'ar', aberturas: [], calibrado: false, peDireito: null };
const parede = { ...base, tipo: 'parede', cantos: paredeDeFrente(3, 2.6) };

test('parede: área própria, sem piso, volume nem rodapé', () => {
  const r = resumo(parede);
  perto(r.area, 7.8); perto(r.areaParedeLiquida, 7.8);
  assert.deepEqual([r.areaPiso, r.volume, r.rodape], [null, null, null]);
  const e = extensao(parede.cantos);
  perto(e.largura, 3); perto(e.altura, 2.6);
});
test('área aberta: só piso, mesmo com pé-direito gravado', () => {
  const r = resumo({ ...parede, tipo: 'area', peDireito: 2.5 });
  perto(r.areaPiso, 7.8);
  assert.deepEqual([r.areaParedeLiquida, r.volume, r.rodape], [null, null, null]);
});
test('tipo: guarda, completa o antigo e recusa desconhecido', () => {
  assert.equal(limparAmbiente(parede).tipo, 'parede');
  assert.equal(limparAmbiente({ ...parede, tipo: undefined }).tipo, 'comodo');
  recusa(() => limparAmbiente({ ...parede, tipo: 'teto' }), /Tipo/);
});
test('exporta parede sem chamar a área de piso', () => {
  const linha = paraCSV([parede]).split('\r\n')[1];
  assert.equal(linha, '"X";"Realidade aumentada";"Não";;11,20;;7,80;0,00;7,80;;;0;0;"";"Parede";3,00;2,60;');
  assert.match(paraSVG(parede), /7,80 m²/);
});
test('armário na parede: cabe justo e não cabe com 1 cm a mais', () => {
  const com = (l) => verificarMoveis({ ...parede, moveis: [{ id: 'm', nome: 'A', x: 1.5, y: 1.3, largura: l, profundidade: 2.6, rotacao: 0 }] })[0].dentro;
  assert.equal(com(3), true);
  assert.equal(com(3.01), false);
});
test('alturaNaParede: qualquer ponto do alto, em parede torta; fora, de lado e atrás', () => {
  const [a, b] = [{ x: -1, z: -2 }, { x: 1, z: -3 }];
  const o = { x: 0.4, y: 1.5, z: 0.3 };
  for (const t of [0, 0.3, 1]) {
    const p = { x: a.x + (b.x - a.x) * t, y: 2.45, z: a.z + (b.z - a.z) * t };
    const r = alturaNaParede(o, { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z }, a, b, 0.05);
    perto(r.altura, 2.4); perto(r.fora, 0, 1e-9);
  }
  const alem = alturaNaParede(o, { x: 3 - o.x, y: 0, z: -4 - o.z }, a, b, 0);
  perto(alem.fora, Math.hypot(2, 1));
  assert.equal(alturaNaParede(o, { x: 0, y: 0, z: 1 }, a, b, 0), null);
  assert.equal(alturaNaParede(o, { x: 2, y: 0, z: -1 }, a, b, 0), null);
  recusa(() => alturaNaParede(o, { x: 0, y: 0, z: -1 }, a, a, 0));
});
