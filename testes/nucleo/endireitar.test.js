import assert from 'node:assert/strict';
import test from 'node:test';
import { areaDoPoligono } from '../../nucleo/contorno.js';
import { apoiar, encostar, endireitar } from '../../nucleo/endireitar.js';
import { perto } from './ajuda.js';

const P = (l) => l.map(([x, y]) => ({ x, y }));
/** Serrilha cada lado, sempre do mesmo jeito. */
const serrar = (ps, tam = 0.04) => ps.flatMap((a, i) => {
  const b = ps[(i + 1) % ps.length];
  return Array.from({ length: 12 }, (_, k) => { const d = ((k * 7 + i * 5) % 9 - 4) / 4 * tam; return { x: a.x + ((b.x - a.x) * k) / 12 + d, y: a.y + ((b.y - a.y) * k) / 12 - d }; });
});
const caixa = (ps) => [Math.min(...ps.map((p) => p.x)), Math.min(...ps.map((p) => p.y)), Math.max(...ps.map((p) => p.x)), Math.max(...ps.map((p) => p.y))];

test('retângulo serrilhado, com objeto no canto e ponta vazada, volta a ter 4 lados', () => {
  const ps = P([[0, 0], [3.4, 0], [3.5, 0.3], [4.2, -0.6], [5, -0.7], [5, 2.6], [4.6, 2.7], [4.7, 3.1], [5, 3.2], [5, 4.2], [4.3, 5], [0, 5]]);
  const r = endireitar(serrar(ps, 0.02));
  assert.equal(r.length, 4);
  [0, 0, 5, 5].forEach((v, i) => perto(caixa(r)[i], v, 0.12));
});
test('"L" de verdade continua "L", nos dois sentidos de volta', () => {
  const ps = P([[0, 0], [1.3, 0], [1.3, 5], [0.45, 5], [0.45, 2.1], [0, 2.1]]);
  for (const q of [ps, [...ps].reverse()]) {
    const r = endireitar(serrar(q));
    assert.equal(r.length, 6);
    perto(areaDoPoligono(r), areaDoPoligono(ps), 0.2);
  }
});
test('lugar fora de esquadro fica como veio', () => {
  const ps = P([[0, 0], [5, 0], [0, 5]]);
  assert.equal(endireitar(ps), ps);
});
test('pisos vizinhos dividem a mesma linha; separados não se mexem', () => {
  const [a, b, c] = encostar([P([[1.04, 0], [4, 0], [4, 5], [1.04, 5]]), P([[0, 0.1], [0.96, 0.1], [0.96, 5], [0, 5]]), P([[6, 0], [7, 0], [7, 5], [6, 5]])]);
  perto(a[0].x, 1, 1e-9); perto(b[1].x, 1, 1e-9); perto(c[0].x, 6, 1e-9); perto(a[1].x, 4, 1e-9);
  // a ponta quase igual (0 e 0,1) virou uma só, sem entortar nenhum dos dois
  for (const p of [a[0], a[1], b[0], b[1]]) perto(p.y, 0.05, 1e-9);
});
test('paredes ficam em pé sobre os lados do piso; as tortas e as repetidas saem', () => {
  const piso = P([[0, 0], [4, 0], [4, 5], [0, 5]]);
  const q = (x0, y0, x1, y1, alto) => ({ a: { x: x0, y: y0 }, b: { x: x1, y: y1 }, alto });
  const r = apoiar([q(4.1, 0.2, 4.2, 4.9, 2.8), q(4.1, 1, 4.1, 3, 2.5), q(1, 5.2, 3, 5.15, 2.2), q(0, 5, 1, 4, 2), q(9, 0, 9, 5, 2)], [piso]);
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].a.x, r[0].b.x, r[0].alto], [4, 4, 2.8]);
  perto(Math.abs(r[0].a.y - r[0].b.y), 5, 1e-9);
  perto(Math.abs(r[1].a.x - r[1].b.x), 2, 0.01); perto(r[1].a.y, 5, 1e-9);
});
