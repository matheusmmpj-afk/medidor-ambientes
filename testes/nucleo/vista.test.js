import assert from 'node:assert/strict';
import test from 'node:test';
import { contornoDaFoto } from '../../nucleo/foto.js';
import { criarVista } from '../../nucleo/vista.js';
import { perto, recusa } from './ajuda.js';

const IMG = { largura: 4000, altura: 3000, focal35: 13 };
/** Câmera em `de` (x, y no piso, z para cima) olhando para `para`, com a foto girada. */
function camera(de, para, giro = 0, foco = (13 / 34.6) * 4000) {
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const uni = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
  const vet = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const esc = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const f = uni(sub(para, de));
  const d = uni(vet(f, [0, 0, 1]));
  const u = vet(d, f);
  return (x, y, z = 0) => {
    const v = sub([x, y, z], de);
    const [a, b, w] = [esc(v, d), -esc(v, u), esc(v, f)];
    const [c, s] = [Math.cos(giro), Math.sin(giro)];
    return { x: 2000 + (foco * (a * c - b * s)) / w, y: 1500 + (foco * (a * s + b * c)) / w };
  };
}
// Garagem: portão no fundo (y = 6), calçada de 1,5 m à esquerda, concreto de 4 m à direita.
const vistas = { reta: camera([2.5, -0.5, 1.7], [2.7, 3, 0]), girada: camera([0.8, -0.3, 2.3], [2.6, 3, 0], 0.4), alta: camera([5, 0, 3], [2, 3.5, 0], -0.3) };
const muro = (f) => ({ tipo: 'altura', a: f(5.5, 6), b: f(5.5, 6, 2.8), valor: 2.8 });
const portao = (f) => ({ tipo: 'piso', a: f(2, 6), b: f(4.8, 6), valor: 2.8 });
const calcada = (f) => ({ tipo: 'piso', a: f(0, 2.5), b: f(1.5, 2.5), valor: 1.5 });
const concreto = (f) => [f(1.5, 1), f(5.5, 1), f(5.5, 6), f(1.5, 6)];

test('uma altura e uma largura soltas bastam para a área, em qualquer posição', () => {
  for (const [nome, f] of Object.entries(vistas)) {
    for (const outra of [portao, calcada]) {
      const v = criarVista([muro(f), outra(f)], IMG);
      const a = v.area(concreto(f));
      // Medidas todas longe da câmera deixam folga: pode desviar um pouco, sempre dentro da margem.
      perto(a.valor, 20, Math.min(0.6, a.erro), `${nome} ± ${a.erro}`);
      assert.ok(a.erro < 4, `${nome}: ${a.erro}`);
      const { cantos, margem } = contornoDaFoto(v, concreto(f));
      perto(cantos[1].x, 4, margem); perto(cantos[2].y, 5, margem);
      assert.ok(v.medidas.every((m) => m.combina));
    }
  }
});
test('três medidas, uma delas perto da câmera, acertam em cheio', () => {
  for (const f of Object.values(vistas)) perto(criarVista([muro(f), portao(f), calcada(f)], IMG).area(concreto(f)).valor, 20, 0.15);
});
test('mais medidas diminuem a margem, e uma errada é apontada', () => {
  const f = vistas.girada;
  const area = (...m) => criarVista(m.map((k) => k(f)), IMG).area(concreto(f)).erro;
  assert.ok(area(muro, portao, calcada) < area(muro, portao));
  assert.ok(area(portao) > 3 * area(muro, portao), 'só uma medida: margem grande');
  const errada = criarVista([muro(f), calcada(f), { ...portao(f), valor: 3.6 }], IMG);
  assert.ok(errada.medidas.some((m) => !m.combina)); // com três, não dá para ter certeza de qual é
});
test('cantos retos: uma largura no piso basta', () => {
  const f = vistas.girada;
  const [a, b, c, d] = concreto(f);
  const retos = [{ a: d, b: a, c: b }, { a, b, c }, { a: b, b: c, c: d }, { a: c, b: d, c: a }];
  const v = criarVista([portao(f)], IMG, { retos });
  perto(v.area(concreto(f)).valor, 20, 0.2);
});
test('altura sem valor serve de prumo', () => {
  const f = vistas.girada;
  const prumo = (x) => ({ tipo: 'altura', a: f(x, 6), b: f(x, 6, 2), valor: null });
  const com = criarVista([portao(f), prumo(0.2), prumo(5.5)], IMG).area(concreto(f));
  perto(com.valor, 20, 0.6);
  assert.ok(com.erro < criarVista([portao(f)], IMG).area(concreto(f)).erro);
});
test('sem saber a lente: três medidas ainda acham, e a margem cobre', () => {
  for (const f of Object.values(vistas)) {
    const a = criarVista([muro(f), portao(f), calcada(f), { tipo: 'altura', a: f(0, 5), b: f(0, 5, 2.2), valor: 2.2 }], { ...IMG, focal35: null }).area(concreto(f));
    assert.ok(Math.abs(a.valor - 20) < Math.max(0.5, a.erro * 2), `${a.valor} ± ${a.erro}`);
  }
});
test('marcas tremidas: o erro real fica dentro de 3 margens', () => {
  let semente = 7;
  const acaso = () => { semente = (semente * 16807) % 2147483647; return (semente / 2147483647 - 0.5) * 7; };
  const f = vistas.girada;
  const treme = (p) => ({ x: p.x + acaso(), y: p.y + acaso() });
  for (let i = 0; i < 12; i++) {
    const ms = [muro(f), portao(f), calcada(f)].map((m) => ({ ...m, a: treme(m.a), b: treme(m.b) }));
    const a = criarVista(ms, IMG).area(concreto(f).map(treme));
    assert.ok(Math.abs(a.valor - 20) < 3 * a.erro, `${a.valor} ± ${a.erro}`);
  }
});
test('além do horizonte é null; entradas ruins são recusadas', () => {
  const f = vistas.reta;
  const v = criarVista([muro(f), portao(f)], IMG);
  assert.equal(v.ponto({ x: 2000, y: -2500 }), null);
  recusa(() => criarVista([], IMG), /pelo menos uma/);
  recusa(() => criarVista([{ ...portao(f), valor: 0 }], IMG));
  recusa(() => criarVista([{ ...portao(f), b: portao(f).a }], IMG), /juntos/);
});
