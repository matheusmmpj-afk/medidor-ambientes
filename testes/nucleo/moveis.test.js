import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cantosDoMovel, verificarMoveis } from '../../nucleo/moveis.js';
import { L, girar, pontosPerto, recusa } from './ajuda.js';

const movel = (id, x, y, largura, profundidade, rotacao = 0) => ({ id, nome: id, x, y, largura, profundidade, rotacao });
const dentro = (m, cantos = L) => verificarMoveis({ cantos, moveis: [m] })[0].dentro;

test('cantosDoMovel: reto e girado em sentido anti-horário', () => {
  pontosPerto(cantosDoMovel(movel('a', 2, 1, 2, 1)), [{ x: 1, y: 0.5 }, { x: 3, y: 0.5 }, { x: 3, y: 1.5 }, { x: 1, y: 1.5 }]);
  pontosPerto(cantosDoMovel(movel('a', 2, 1, 2, 1, Math.PI / 2)), [{ x: 2.5, y: 0 }, { x: 2.5, y: 2 }, { x: 1.5, y: 2 }, { x: 1.5, y: 0 }]);
});

test('dentro: cômodo em L, nos dois sentidos e girado', () => {
  for (const cantos of [L, [...L].reverse()]) {
    assert.equal(dentro(movel('a', 1, 1.5, 1, 1), cantos), true);
    assert.equal(dentro(movel('a', 3, 2.5, 0.5, 0.5), cantos), false); // no recorte do L
    assert.equal(dentro(movel('a', 9, 9, 1, 1), cantos), false);
    assert.equal(dentro(movel('a', 2, 2, 1, 1), cantos), false); // em cima da quina (2, 2)
    // Os quatro cantos do móvel estão dentro do L, mas a quina entra no meio do lado comprido.
    const quina = movel('a', 1.9, 1.9, 2, 0.5, -Math.PI / 4);
    for (const c of cantosDoMovel(quina)) {
      assert.ok(c.x > 0 && c.y > 0 && c.x < 4 && c.y < 3 && !(c.x > 2 && c.y > 2));
    }
    assert.equal(dentro(quina, cantos), false);
    assert.equal(dentro({ ...quina, x: 1.8, y: 1.8 }, cantos), true); // recuado, passa rente
  }
  const a = 0.9;
  const [c1, c2] = girar([{ x: 1, y: 1.5 }, { x: 1.9, y: 1.9 }], a);
  assert.equal(dentro(movel('a', c1.x, c1.y, 2, 3, a), girar(L, a)), true); // encostado em três paredes
  assert.equal(dentro(movel('a', c2.x, c2.y, 2, 0.5, a - Math.PI / 4), girar(L, a)), false);
});

test('dentro: móvel maior que o cômodo, que não toca nenhuma parede', () => {
  assert.equal(dentro(movel('a', 2, 1.5, 20, 20)), false);
});

test('encostar na parede vale; passar mais de 1 mm não', () => {
  assert.equal(dentro(movel('a', 0.5, 0.5, 1, 1)), true);
  assert.equal(dentro(movel('a', 0.4995, 0.5, 1, 1)), true);
  assert.equal(dentro(movel('a', 0.498, 0.5, 1, 1)), false);
  assert.equal(dentro(movel('a', 1.5, 2.5, 1, 1)), true); // encostado no recorte
});

test('colisão: sobrepostos, encostados, girados e iguais', () => {
  const v = (...moveis) => verificarMoveis({ cantos: L, moveis }).map((r) => r.colideCom);
  assert.deepEqual(v(movel('a', 1, 1, 1, 1), movel('b', 1.5, 1.2, 1, 1), movel('c', 3.4, 1, 1, 1)), [['b'], ['a'], []]);
  assert.deepEqual(v(movel('a', 1, 1, 1, 1), movel('b', 2, 1, 1, 1)), [[], []]); // encostados
  assert.deepEqual(v(movel('a', 1, 1, 1, 1), movel('b', 1.9995, 1, 1, 1)), [[], []]);
  assert.deepEqual(v(movel('a', 1, 1, 1, 1), movel('b', 1.998, 1, 1, 1)), [['b'], ['a']]);
  assert.deepEqual(v(movel('a', 1, 1, 1, 1), movel('b', 1, 1, 1, 1)), [['b'], ['a']]);
  // Losango: as caixas retas se misturam, os móveis não. Na diagonal, encostam a 0,5·√2 + 0,5
  // = 1,2071, ou seja, com 0,8536 de diferença em x e em y.
  const losango = (d) => movel('b', 1 + d, 1 + d, 1, 1, Math.PI / 4);
  assert.deepEqual(v(movel('a', 1, 1, 1, 1), losango(0.86)), [[], []]);
  assert.deepEqual(v(movel('a', 1, 1, 1, 1), losango(0.84)), [['b'], ['a']]);
  // Em cruz: nenhum canto de um dentro do outro.
  assert.deepEqual(v(movel('a', 2, 1, 2, 0.2), movel('b', 2, 1, 0.2, 1.5)), [['b'], ['a']]);
});

test('sem móveis e entradas inválidas', () => {
  assert.deepEqual(verificarMoveis({ cantos: L }), []);
  recusa(() => verificarMoveis({ cantos: L, moveis: [movel('a', 1, 1, 0, 1)] }), /Móvel 1, largura/);
  recusa(() => verificarMoveis({ cantos: L, moveis: [movel('a', NaN, 1, 1, 1)] }), /posição/);
  recusa(() => verificarMoveis({ cantos: L, moveis: 'x' }), /lista de móveis/);
  recusa(() => verificarMoveis(null), /3 cantos/);
});
