import assert from 'node:assert/strict';
import test from 'node:test';
import { areaDoPoligono } from '../../nucleo/contorno.js';
import { agruparPisos, camera, compor, inverter, juntar, levar, somarPiso } from '../../nucleo/juntar.js';
import { perto } from './ajuda.js';
import { CAMERAS, FOTO, naFoto, pintar } from './cena.js';

const K = 1024 / FOTO.altura;
/** Foto `k` com a posição da câmera um pouco errada, como sai da leitura. */
function foto(k, erro = 0, liso = false) {
  const { inc, giro } = CAMERAS[k];
  const piso = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => { const p = naFoto(x, y, 0, k); return { x: p.x * K, y: p.y * K }; });
  const pisos = k === 0 ? [piso(1.5, 1.2, 4.5, 5), piso(0.4, 1.2, 1.5, 5)] : [piso(1.5, 1, 4.5, 3.4), piso(0.4, 1, 1.5, 3.4)];
  const f = { ...pintar(k, liso), pisos, linhas: [], lente: null };
  // Rumo que põe os eixos no esquadro das paredes, como a leitura da foto faz.
  const torto = (rumo) => {
    const c = camera([inc, giro, rumo, Math.log(FOTO.foco / FOTO.altura)], f);
    const [p, q] = [1.5, 4].map((x) => { const o = naFoto(x, 2, 0, k); return c.piso({ x: o.x * K, y: o.y * K }); });
    return Math.atan((q.y - p.y) / (q.x - p.x));
  };
  const rumo = [torto(0), -torto(0)].sort((p, q) => Math.abs(torto(p)) - Math.abs(torto(q)))[0];
  return { ...f, t: [inc + erro, giro - erro, rumo + erro, Math.log(FOTO.foco / FOTO.altura) + erro] };
}
test('duas fotos de lados opostos se encaixam pelas marcas do piso', () => {
  const certa = juntar(foto(0), foto(1));
  perto(certa.T.escala / (1.7 / 2.3), 1, 0.01);
  // Com a câmera de cada foto errada para um lado.
  const [a, b] = [foto(0, 0.01), foto(1, -0.01)];
  const j = juntar(a, b);
  assert.ok(j && j.pares > 60, `pares ${j?.pares}`);
  perto(j.T.escala / (1.7 / 2.3), 1, 0.04);
  perto(Math.abs(Math.atan2(Math.sin(j.T.giro), Math.cos(j.T.giro))), Math.PI, 0.03);
  // Um ponto do piso marcado nas duas cai no mesmo lugar, em metros.
  const [ca, cb] = [camera(j.a, a), camera(j.b, b)];
  for (const [x, y] of [[1.5, 2], [3, 2.5], [4, 3], [0.8, 3]]) {
    const em = (k) => { const p = naFoto(x, y, 0, k); return { x: p.x * K, y: p.y * K }; };
    const [P, Q] = [ca.piso(em(0)), levar(j.T, cb.piso(em(1)))];
    assert.ok(Math.hypot(P.x - Q.x, P.y - Q.y) * 2.3 < 0.05, `${x},${y}: ${Math.hypot(P.x - Q.x, P.y - Q.y) * 2.3}`);
    const volta = levar(inverter(j.T), Q);
    perto(volta.x, cb.piso(em(1)).x, 1e-9);
  }
});
test('a terceira foto entra pela segunda, que não sai do lugar', () => {
  const [a, b, c] = [foto(0, 0.01), foto(1, -0.01), foto(2, 0.01)];
  const j = juntar(a, b);
  const k = juntar({ ...b, t: j.b, firme: true }, c);
  assert.ok(k && k.pares > 40, `pares ${k?.pares}`);
  k.a.forEach((v, i) => perto(v, j.b[i], 1e-3));
  const T = compor(j.T, k.T);
  perto(T.escala / (2 / 2.3), 1, 0.05);
  const [ca, cc] = [camera(j.a, a), camera(k.b, c)];
  for (const [x, y] of [[1.6, 2], [3, 2.5], [4, 3]]) {
    const em = (n) => { const p = naFoto(x, y, 0, n); return { x: p.x * K, y: p.y * K }; };
    const [P, Q] = [ca.piso(em(0)), levar(T, cc.piso(em(2)))];
    const erro = Math.hypot(P.x - Q.x, P.y - Q.y) * 2.3;
    assert.ok(erro < 0.08, `${x},${y}: ${erro}`);
  }
});
test('piso liso com uma emenda reta não encaixa sozinho, mas dois pontos mostrados bastam', () => {
  const [a, b] = [foto(0, 0, true), foto(1, 0, true)];
  assert.equal(juntar(a, b), null);
  const par = ([x, y]) => { const [p, q] = [naFoto(x, y), naFoto(x, y, 0, 1)]; return { a: { x: p.x * K, y: p.y * K }, b: { x: q.x * K, y: q.y * K } }; };
  const j = juntar(a, b, [par([1.5, 1.4]), par([4.3, 3.2])]);
  perto(j.T.escala, 1.7 / 2.3, 0.01);
});
test('ladrilho repetido encaixa em vários lugares: não escolhe no chute', () => {
  const ladrilhado = (k) => {
    const f = foto(k, 0, true);
    const c = camera(f.t, f);
    const alto = CAMERAS[k].de[2];
    for (let j = 0; j < f.altura; j++) for (let i = 0; i < f.largura; i++) {
      const q = c.piso({ x: i + 0.5, y: j + 0.5 });
      if (q) f.luz[j * f.largura + i] = [q.x, q.y].some((v) => (((v * alto) % 0.5) + 0.5) % 0.5 < 0.012) ? 90 : 190;
    }
    return f;
  };
  assert.equal(juntar(ladrilhado(0), ladrilhado(1)), null);
});
test('o mesmo piso das duas fotos vira um contorno só, com o que cada uma esconde', () => {
  const r = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const lista = [{ foto: 0, pontos: r(0, 0, 3, 4) }, { foto: 0, pontos: r(-1, 0, 0, 4) }, { foto: 1, pontos: r(0.04, 1, 3.04, 5) }, { foto: 1, pontos: r(8, 8, 9, 9) }];
  assert.deepEqual(agruparPisos(lista).map((g) => g.sort()).sort(), [[0, 2], [1], [3]]);
  perto(areaDoPoligono(somarPiso([lista[0], lista[2]])), 15.1, 0.25); // 3 x 5, borda no meio do caminho
  // Com três fotos: a que serve de ponte junta as outras, e ninguém conta mais de uma vez.
  const tres = [{ foto: 'a', pontos: r(0, 0, 3, 2) }, { foto: 'b', pontos: r(0, 0.5, 3, 4) }, { foto: 'c', pontos: r(0.03, 3, 3.03, 6) }];
  assert.deepEqual(agruparPisos(tres).map((g) => g.sort()), [[0, 1, 2]]);
  perto(areaDoPoligono(somarPiso(tres)), 18, 0.35);
});
