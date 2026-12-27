import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paraCSV, paraSVG } from '../../nucleo/exportar.js';
import { L, girar, recusa } from './ajuda.js';

const sala = {
  id: 'a', projetoId: 'p', nome: 'Sala', metodo: 'mira', cantos: L, peDireito: 2.5, calibrado: true,
  aberturas: [
    { id: '1', tipo: 'porta', parede: 0, posicao: 0.5, largura: 0.8, altura: 2.1, peitoril: 0 },
    { id: '2', tipo: 'janela', parede: 5, posicao: 0.5, largura: 1.2, altura: 1, peitoril: 1.1 },
  ],
  observacao: 'ok',
  moveis: [{ id: 'm', nome: 'Mesa <1>', x: 1, y: 1.5, largura: 1, profundidade: 0.6, rotacao: 0.3 }],
};

test('CSV: formato brasileiro com valores à mão', () => {
  const csv = paraCSV([sala]);
  assert.ok(csv.startsWith('\uFEFF"Ambiente";"Método"'));
  assert.ok(csv.endsWith('\r\n'));
  assert.equal(csv.split('\r\n')[1], '"Sala";"Mira";"Sim";10,00;14,00;2,50;35,00;2,88;32,12;25,00;13,20;1;1;"ok";"Cômodo";;;');
  const sem = paraCSV([{ ...sala, peDireito: null, observacao: undefined, moveis: undefined }]).split('\r\n')[1];
  assert.equal(sem, '"Sala";"Mira";"Sim";10,00;14,00;;;2,88;;;13,20;1;1;"";"Cômodo";;;');
  assert.equal(paraCSV([]).split('\r\n').length, 2);
});

test('CSV: fórmula vira texto no nome e na observação; aspas e ponto e vírgula não quebram', () => {
  for (const mau of ['=1+1', '+1', '-1', '@SUM(A1)', ' =1', '\t=1', '\r=1', '＝1']) {
    const csv = paraCSV([{ ...sala, nome: mau, observacao: mau }]);
    assert.equal(csv.split(`"'${mau}"`).length, 3, JSON.stringify(mau));
  }
  const l = paraCSV([{ ...sala, nome: 'a";=1+1;"b', observacao: 'linha 1\nlinha 2' }]);
  assert.ok(l.includes('"a"";=1+1;""b";"Mira"'));
  assert.ok(l.includes('"linha 1\nlinha 2"'));
  recusa(() => paraCSV(null), /lista/);
  recusa(() => paraCSV([{ ...sala, cantos: [] }]), /3 cantos/);
});

test('SVG: cotas, nome, área, aberturas e móveis', () => {
  const svg = paraSVG(sala);
  for (const t of ['4,00 m', '3,00 m', '1,00 m', '10,00 m²', '>Sala<', 'P1: porta 0,80 × 2,10 m', 'J1: janela 1,20 × 1,00 m, peitoril 1,10 m', 'Mesa &lt;1&gt;']) {
    assert.ok(svg.includes(t), t);
  }
  assert.equal(svg.match(/class="medida"/g).length, 6);
  assert.equal(svg.match(/class="porta"/g).length, 1);
  assert.equal(svg.match(/class="janela"/g).length, 1);
  assert.equal(svg.match(/class="movel"/g).length, 1);
  assert.ok(!/NaN|undefined|Infinity/.test(svg));
  assert.ok(!paraSVG(sala, { cotas: false }).includes('class="medida"'));
  assert.ok(!paraSVG(sala, { fundo: null }).includes('<rect'));
});

test('SVG: escape de XML e caracteres proibidos', () => {
  const svg = paraSVG({ ...sala, nome: '<script>"&\'\u0000\uD800' }, { fundo: '"><x' });
  assert.ok(svg.includes('<title>&lt;script&gt;&quot;&amp;&apos;: 10,00 m²</title>'));
  assert.ok(!svg.includes('<script') && !svg.includes('<x') && !svg.includes('\u0000'));
});

test('SVG: tudo cabe na folha, em qualquer giro e sentido', () => {
  const sem = { ...sala, aberturas: [], moveis: [] };
  for (const cantos of [L, [...L].reverse()]) {
    for (let a = 0; a < 6.2; a += 0.37) {
      const svg = paraSVG({ ...sem, cantos: girar(cantos, a) });
      const [x, y, w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
      const pontos = [
        ...svg.matchAll(/translate\(([-\d.]+) ([-\d.]+)\)/g),
        ...svg.matchAll(/x[12]="([-\d.]+)" y[12]="([-\d.]+)"/g),
      ];
      assert.ok(pontos.length > 30);
      for (const [, px, py] of pontos) assert.ok(+px >= x && +px <= x + w && +py >= y && +py <= y + h);
    }
  }
  recusa(() => paraSVG(sala, { largura: 50 }), /200/);
  recusa(() => paraSVG({ ...sala, moveis: [{ x: 1 }] }), /Móvel 1/);
});
