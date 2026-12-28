import assert from 'node:assert/strict';
import test from 'node:test';
import { esconder, vegetacao } from '../../nucleo/escondido.js';
import { agrupar, calcular } from '../../app/conjunto.js';
import { IGUAL } from '../../nucleo/juntar.js';
import { perto } from './ajuda.js';
import { CAMERAS, FOTO, naFoto } from './cena.js';

const [w, h] = [240, 240]; // perto da malha de 256 da leitura
const LENTE = 0.6;
/**
 * Câmera a 1 de altura, olhando `inc` graus para baixo, num canto de sala: parede no fundo (y = 2) e à esquerda (x = -1).
 * `coisas`: caixas no chão [x0, x1, y0, y1, alto]. `porta`: vão no fundo, com o piso seguindo depois da soleira.
 */
function sala(coisas = [], { porta = null, verdes = false, inc = 35 } = {}) {
  const raio = (i) => { const [u, v] = [((i % w) + 0.5) / w - 0.5, (Math.floor(i / w) + 0.5) / h - 0.5]; const [c, s] = [Math.cos((inc * Math.PI) / 180), Math.sin((inc * Math.PI) / 180)]; return [u, LENTE * c - v * s, -LENTE * s - v * c]; };
  const acerta = (i) => {
    const d = raio(i);
    let melhor = { t: Infinity };
    const tenta = (t, tipo, cabe) => { const p = { x: d[0] * t, y: d[1] * t, z: 1 + d[2] * t }; if (t > 1e-6 && t < melhor.t && cabe(p)) melhor = { t, tipo, p }; };
    tenta(-1 / d[2], 'piso', (p) => p.y < 2);
    tenta(2 / d[1], 'parede', (p) => p.z > (porta && p.x > porta[0] && p.x < porta[1] ? 9 : 0));
    if (porta) { tenta(-0.9 / d[2], 'fora', (p) => p.y >= 2 && p.x > porta[0] && p.x < porta[1]); tenta(3 / d[1], 'fora', (p) => p.z > 0.1); }
    tenta(-1 / d[0], 'parede', (p) => p.z > 0 && p.y < 2);
    for (const [x0, x1, y0, y1, alto] of coisas) {
      const cabe = (p) => p.x > x0 - 1e-6 && p.x < x1 + 1e-6 && p.y > y0 - 1e-6 && p.y < y1 + 1e-6 && p.z > 0 && p.z < alto + 1e-6;
      tenta((alto - 1) / d[2], 'coisa', cabe); tenta(y0 / d[1], 'coisa', cabe); tenta(x0 / d[0], 'coisa', cabe); tenta(x1 / d[0], 'coisa', cabe);
    }
    return melhor;
  };
  const vistos = Array.from({ length: w * h }, (_, i) => acerta(i));
  const piso = Float32Array.from(vistos, (v) => (v.tipo === 'piso' ? 3 : -3));
  const chao = (i) => { const d = raio(i); return d[2] < -0.03 ? { x: -d[0] / d[2], y: -d[1] / d[2] } : null; };
  const verde = Uint8Array.from(vistos, (v) => (verdes && v.tipo === 'coisa' ? 1 : 0));
  return { mascara: esconder({ w, h, pisos: [piso], chao, verde, ponto: (i) => vistos[i].p ?? null })[0], vistos, chao };
}

test('piso atrás de uma caixa no canto vai até as duas paredes, e não passa delas', () => {
  const { mascara, vistos, chao } = sala([[-0.95, -0.3, 1.4, 1.9, 0.4]]);
  let [faltou, sobrou, certos] = [0, 0, 0];
  vistos.forEach((v, i) => {
    if (v.tipo === 'piso') { assert.equal(mascara[i], 0); return; }
    const c = chao(i);
    const atras = v.tipo === 'coisa' && c && c.x > -1 && c.y < 2;
    if (atras && mascara[i]) certos += 1; else if (atras) faltou += 1; else if (mascara[i]) sobrou += 1;
  });
  assert.ok(certos > 300, `${certos}`);
  assert.ok(faltou < 0.12 * certos && sobrou < 0.06 * certos, `faltou ${faltou}, sobrou ${sobrou}, certos ${certos}`);
});
test('sem ver um bom trecho de parede por cima do objeto, não chuta', () => {
  assert.equal(sala([[-0.95, -0.3, 1.4, 1.9, 0.4]], { inc: 50 }).mascara, null);
});
test('sala vazia, soleira de porta e canteiro não ganham piso', () => {
  assert.equal(sala().mascara, null);
  assert.equal(sala([], { porta: [-0.4, 0.4] }).mascara, null);
  assert.equal(sala([[-0.95, -0.3, 1.4, 1.9, 0.4]], { verdes: true }).mascara, null);
});
test('desligar o que está atrás do objeto volta ao piso visto, e refazer os grupos lembra disso', () => {
  const { inc, giro } = CAMERAS[0];
  const cantos = (l) => l.map(([x, y]) => naFoto(x, y));
  const tudo = cantos([[0.4, 1.2], [2.4, 1.2], [2.4, 5], [0.4, 5]]);
  const r = { tipo: 'piso', pontos: tudo, vistos: cantos([[0.4, 1.2], [2.4, 1.2], [2.4, 5], [1.4, 5], [1.4, 3.5], [0.4, 3.5]]), escondido: [cantos([[0.4, 3.5], [1.4, 3.5], [1.4, 5], [0.4, 5]])] };
  const f = {
    foto: { width: FOTO.largura, height: FOTO.altura }, focal35: null, regioes: [r], t: [inc, giro, -0.2438654791, Math.log(FOTO.foco / FOTO.altura)], T: IGUAL,
    vaos: [{ tipo: 'piso', regiao: r, a: tudo[0], b: tudo[1], base: null, valor: 2 }, { tipo: 'altura', a: naFoto(1.5, 5), b: naFoto(1.5, 5, 2.2), base: null, valor: 2.2 }],
  };
  const t = { fotos: [f], grupos: [] };
  agrupar(t);
  const com = calcular(t);
  perto(com.area(t.grupos[0]).valor, 7.6, 0.3); perto(com.escondida(t.grupos[0]), 1.5, 0.2);
  const margem = com.area(t.grupos[0]).erro;
  t.grupos[0].soVisto = true;
  agrupar(t);
  const sem = calcular(t);
  perto(sem.area(t.grupos[0]).valor, 6.1, 0.3);
  assert.ok(margem > sem.area(t.grupos[0]).erro, 'o que foi deduzido aumenta a margem');
  r.aMao = true;
  assert.equal(calcular(t).escondida(t.grupos[0]), 0, 'contorno feito à mão não tem parte deduzida');
});
test('planta é o que é bem mais verde que o resto', () => {
  const v = vegetacao(Uint8ClampedArray.from([60, 110, 40, 255, 130, 130, 125, 255, 200, 190, 160, 255]));
  assert.deepEqual([...v], [1, 0, 0]);
  perto(v.length, 3, 0);
});
