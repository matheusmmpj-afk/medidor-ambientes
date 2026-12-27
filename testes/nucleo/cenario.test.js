import assert from 'node:assert/strict';
import test from 'node:test';
import { classificar, lerFoto, proporMedidas } from '../../nucleo/cenario.js';
import { areaDoPoligono, linhasDeNivel, poligono } from '../../nucleo/contorno.js';
import { contornoDaFoto } from '../../nucleo/foto.js';
import { criarVista } from '../../nucleo/vista.js';
import { perto } from './ajuda.js';
import { fabricar, FOTO } from './cena.js';

const cena = fabricar();
const ler = (extra) => proporMedidas(classificar(lerFoto({ ...cena, ...extra })));
const IMG = { largura: 192, altura: 256, focal35: null };
const certos = { altura: [2, 2.2], piso: [1.1, 2.5, 3, 3.8, 4], parede: [0.8, 1.5] };

test('contorno: a máscara vira um polígono de cantos vivos, também encostada na borda', () => {
  const v = new Float32Array(40 * 30).map((_, i) => { const [x, y] = [(i % 40) + 0.5, Math.floor(i / 40) + 0.5]; return Math.min(x + 3, 25.3 - x, y - 5.2, 20.4 - y); });
  const [l] = linhasDeNivel(v, 40, 30);
  const p = poligono(l, 1.2).pontos;
  assert.equal(p.length, 4);
  perto(areaDoPoligono(p), 25.3 * 15.2, 12);
});
for (const [nome, extra] of [['sem saber a lente', {}], ['com a lente gravada na foto', { focal35: (FOTO.foco / FOTO.altura) * 34.6 }]]) {
  test(`foto calculada, ${nome}: acha piso, portão, muro e janela, e uma medida só dá o resto`, () => {
    const r = ler(extra);
    perto(r.orientacao[0], 0.75, 0.02); perto(r.orientacao[1], 0.35, 0.02);
    assert.deepEqual(r.regioes.map((q) => q.tipo).sort(), ['parede', 'parede', 'piso', 'piso', 'vao']);
    const altura = r.vaos.filter((v) => v.tipo === 'altura');
    assert.equal(altura.length, 2);
    const real = r.vaos.map((v) => v.valor * 2.3); // a câmera está a 2,30 m do piso
    r.vaos.forEach((v, k) => assert.ok(certos[v.tipo].some((c) => Math.abs(real[k] - c) < 0.02), `${v.tipo} ${real[k]}`));
    // Qualquer uma das medidas, sozinha, serve de régua para todas as outras.
    r.vaos.forEach((sei, k) => {
      const v = criarVista([{ ...sei, valor: real[k] }], IMG, { orientacao: r.orientacao, imprecisao: 0.3 });
      r.vaos.forEach((o, m) => perto(v.medir(o).valor, real[m], 0.02 * real[m], `${sei.tipo} -> ${o.tipo}`));
      const areas = r.regioes.filter((q) => q.tipo === 'piso').map((q) => v.area(q.pontos)).sort((a, b) => a.valor - b.valor);
      perto(areas[0].valor, 4.4, 0.1); perto(areas[1].valor, 12, 0.2);
      assert.ok(areas[1].erro < 2.5, `margem ${areas[1].erro}`);
    });
  });
}
test('parede: área e contorno saem no plano dela, com o piso embaixo', () => {
  const r = ler();
  const i = r.regioes.findIndex((q, k) => q.tipo === 'parede' && r.vaos.some((v) => v.regiao === k && v.tipo === 'altura'));
  const alt = r.vaos.find((v) => v.regiao === i && v.tipo === 'altura');
  const v = criarVista([{ ...alt, valor: 2 }], IMG, { orientacao: r.orientacao, imprecisao: 0.3 });
  const p = v.parede(r.regioes[i].base);
  const { cantos } = contornoDaFoto(p, r.regioes[i].pontos);
  assert.ok(Math.abs(cantos[0].y) < 1e-9 && cantos.every((c) => c.y > -0.05));
  perto(Math.max(...cantos.map((c) => c.y)), 2, 0.1);
  assert.ok(p.area(r.regioes[i].pontos).valor > 4);
});
test('foto sem piso não inventa medida', () => {
  const r = ler({ mascaras: cena.mascaras.slice(2) });
  assert.equal(r.vaos.length, 0);
});
