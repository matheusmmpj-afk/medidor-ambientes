// Apoio dos testes.
import assert from 'node:assert/strict';
import { ErroDeMedida } from '../../nucleo/erros.js';

export const GRAU = Math.PI / 180;

export function perto(real, esperado, folga = 1e-9, nota = '') {
  assert.ok(Math.abs(real - esperado) <= folga, `${nota} esperado ${esperado}, veio ${real}`);
}

export function pontosPerto(real, esperado, folga = 1e-9) {
  assert.equal(real.length, esperado.length);
  real.forEach((p, i) => {
    perto(p.x, esperado[i].x, folga, `x do ponto ${i}:`);
    perto(p.y, esperado[i].y, folga, `y do ponto ${i}:`);
  });
}

export const recusa = (f, mensagem = /./) => assert.throws(f, (e) => {
  assert.ok(e instanceof ErroDeMedida, `veio ${e?.name}: ${e?.message}`);
  assert.match(e.message, mensagem);
  return true;
});

export const girar = (cantos, a) => cantos.map(({ x, y }) => ({
  x: x * Math.cos(a) - y * Math.sin(a),
  y: x * Math.sin(a) + y * Math.cos(a),
}));

/** L de 4 x 3 sem o canto de 2 x 1 no alto à direita: área 12 - 2 = 10, perímetro 14. */
export const L = [
  { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 3 }, { x: 0, y: 3 },
];
