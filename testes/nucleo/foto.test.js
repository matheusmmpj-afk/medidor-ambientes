import assert from 'node:assert/strict';
import test from 'node:test';
import { contornoDaFoto, criarRegua, lerFocal35, ordenarReferencia } from '../../nucleo/foto.js';
import { limparAmbiente } from '../../nucleo/modelo.js';
import { perto, recusa } from './ajuda.js';

/** Câmera de verdade: ponto (x, y) do plano z = 0, câmera em `de` olhando para `para`. */
function camera(de, para, foco = 1500, cima = [0, 1, 0]) {
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const uni = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
  const vet = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const esc = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const f = uni(sub(para, de));
  const d = uni(vet(f, cima));
  const u = vet(d, f);
  return (x, y) => { const v = sub([x, y, 0], de); return { x: 1500 + (foco * esc(v, d)) / esc(v, f), y: 2000 - (foco * esc(v, u)) / esc(v, f) }; };
}
const retangulo = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

test('parede fotografada de lado e de baixo volta ao tamanho real', () => {
  const foto = camera([-0.6, 1.1, 3], [1.4, 1.5, 0]);
  const regua = criarRegua(retangulo(1.2, 1, 0.297, 0.21).map((p) => foto(...p)), 0.297, 0.21);
  const parede = retangulo(0, 0, 3.2, 2.6).map((p) => foto(...p));
  perto(regua.distancia(parede[0], parede[1]).valor, 3.2, 1e-6);
  for (const pontos of [parede, [...parede].reverse(), [parede[2], parede[3], parede[0], parede[1]]]) {
    const { cantos } = contornoDaFoto(regua, pontos);
    cantos.forEach((c, i) => { perto(c.x, [0, 3.2, 3.2, 0][i], 1e-6); perto(c.y, [0, 0, 2.6, 2.6][i], 1e-6); });
  }
});
test('piso em perspectiva forte: longe fica em cima, sem espelhar', () => {
  // o plano é o piso; a câmera está 1,5 m acima dele, atrás do cômodo
  const foto = camera([1, -1, 1.5], [1.2, 1.6, 0], 1500, [0, 0, 1]);
  const regua = criarRegua(retangulo(0.8, 0.6, 0.6, 0.6).map((p) => foto(...p)), 0.6, 0.6);
  const L = [[0, 0], [2.4, 0], [2.4, 3], [1.2, 3], [1.2, 1.8], [0, 1.8]];
  const { cantos } = contornoDaFoto(regua, L.map((p) => foto(...p)));
  cantos.forEach((c, i) => { perto(c.x, L[i][0], 1e-6); perto(c.y, L[i][1], 1e-6); });
  assert.equal(regua.ponto({ x: 1500, y: -4000 }), null, 'acima do horizonte');
});
test('folha torta na parede: o lado de baixo da parede fica deitado', () => {
  const foto = camera([1, 1.2, 3], [1, 1.2, 0]);
  const g = 0.06;
  const folha = retangulo(0, 0, 0.21, 0.297).map(([x, y]) => foto(1 + x * Math.cos(g) - y * Math.sin(g), 1 + x * Math.sin(g) + y * Math.cos(g)));
  const { cantos } = contornoDaFoto(criarRegua(folha, 0.21, 0.297), retangulo(0, 0, 2, 2.5).map((p) => foto(...p)));
  perto(cantos[1].x, 2, 1e-6); perto(cantos[1].y, 0); perto(cantos[2].y, 2.5, 1e-6);
});
test('margem: referência maior e mais marcada erra menos, e cobre o erro real', () => {
  const foto = camera([1.6, 1.3, 3], [1.6, 1.3, 0]);
  const fim = [foto(0, 0), foto(3.2, 0)];
  const a4 = retangulo(1.5, 1, 0.297, 0.21).map((p) => foto(...p));
  const pequena = criarRegua(a4, 0.297, 0.21).distancia(...fim).erro;
  const porta = criarRegua(retangulo(1, 0, 0.8, 2.1).map((p) => foto(...p)), 0.8, 2.1).distancia(...fim).erro;
  assert.ok(porta < pequena / 2, `${porta} e ${pequena}`);
  assert.ok(pequena > 0.01 && pequena < 0.6);
  const torta = a4.map((p, i) => ({ x: p.x + (i % 2 ? 1.5 : -1.5), y: p.y + (i > 1 ? 1.5 : -1.5) }));
  const erro = Math.abs(criarRegua(torta, 0.297, 0.21).distancia(...fim).valor - 3.2);
  assert.ok(erro < pequena * 3);
});
test('recusa referência ruim', () => {
  recusa(() => ordenarReferencia([{ x: 0, y: 0 }]), /4 cantos/);
  recusa(() => ordenarReferencia([[0, 0], [10, 0], [20, 0], [10, 10]].map(([x, y]) => ({ x, y }))), /retângulo/);
  recusa(() => criarRegua(retangulo(0, 0, 10, 10).map(([x, y]) => ({ x, y })), 0, 1), /Largura/);
  recusa(() => ordenarReferencia([0, 1, 2, NaN].map((x) => ({ x, y: 1 }))));
});
test('ambiente por foto guarda a margem', () => {
  const data = '2026-12-27T12:00:00.000Z';
  const a = { id: 'a', projetoId: 'p', nome: 'X', criadoEm: data, alteradoEm: data, metodo: 'foto', tipo: 'parede', margem: 0.04, aberturas: [], cantos: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 2 }] };
  assert.equal(limparAmbiente(a).margem, 0.04);
  assert.equal(limparAmbiente({ ...a, margem: undefined }).margem, null);
  recusa(() => limparAmbiente({ ...a, margem: -1 }));
});

const FOTO = { largura: 3000, altura: 4000 };
const lente = (px) => (px / 4000) * 34.6;
test('uma medida só: o pé-direito dá a largura, e a largura dá o pé-direito', () => {
  for (const [de, para] of [[[-0.6, 1.1, 3], [1.4, 1.5, 0]], [[1.6, 1.4, 4], [1.6, 1.3, 0]], [[4, 1.6, 2.5], [1.8, 1.2, 0]]]) {
    const cantos = retangulo(0, 0, 3.2, 2.6).map((p) => camera(de, para)(...p));
    const img = { ...FOTO, focal35: lente(1500) };
    const a = criarRegua(cantos, null, 2.6, 2, img);
    perto(a.largura, 3.2, 1e-6);
    perto(criarRegua(cantos, 3.2, null, 2, img).altura, 2.6, 1e-6);
    perto(contornoDaFoto(a, a.referencia).cantos[2].x, 3.2, 1e-6);
    assert.ok(a.distancia(a.referencia[0], a.referencia[1]).erro < 0.15);
  }
});
test('sem a lente: descobre pela perspectiva; de frente quase não faz falta', () => {
  const torto = retangulo(0, 0, 3.2, 2.6).map((p) => camera([-0.8, 3, 3], [1.4, 1, 0])(...p));
  perto(criarRegua(torto, null, 2.6, 2, FOTO).largura, 3.2, 1e-6);
  const frente = retangulo(0, 0, 3.2, 2.6).map((p) => camera([1.6, 1.4, 4], [1.6, 1.3, 0])(...p));
  perto(criarRegua(frente, null, 2.6, 2, FOTO).largura, 3.2, 0.03);
  // De lado e na altura dos olhos a lente não aparece: a margem precisa cobrir o erro.
  const lado = retangulo(0, 0, 3.2, 2.6).map((p) => camera([-0.6, 1.3, 3], [1.4, 1.3, 0])(...p));
  const r = criarRegua(lado, null, 2.6, 2, FOTO);
  const d = r.distancia(r.referencia[0], r.referencia[1]);
  assert.ok(Math.abs(d.valor - 3.2) < d.erro * 1.5, `${d.valor} ± ${d.erro}`);
});
test('uma medida: exige alguma e a foto', () => {
  const q = retangulo(0, 0, 10, 10).map(([x, y]) => ({ x, y }));
  recusa(() => criarRegua(q, null, null, 2, FOTO), /pelo menos uma/);
  recusa(() => criarRegua(q, 1, null, 2), /foto/);
});
test('lê a lente do EXIF e ignora arquivo estranho', () => {
  const b = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 52, 0x45, 0x78, 0x69, 0x66, 0, 0,
    0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x69, 0x87, 4, 0, 1, 0, 0, 0, 26, 0, 0, 0, 0, 0, 0, 0,
    1, 0, 5, 0xa4, 3, 0, 1, 0, 0, 0, 13, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xda]);
  assert.equal(lerFocal35(b.buffer), 13);
  assert.equal(lerFocal35(b.slice(0, 45).buffer), null);
  assert.equal(lerFocal35(new Uint8Array(3).buffer), null);
  assert.equal(lerFocal35(new Uint8Array(0).buffer), null);
});
