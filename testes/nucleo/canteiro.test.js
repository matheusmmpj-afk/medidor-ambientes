import assert from 'node:assert/strict';
import test from 'node:test';
import { agrupar, calcular } from '../../app/conjunto.js';
import { IGUAL } from '../../nucleo/juntar.js';
import { recortes } from '../../nucleo/endireitar.js';
import { paraCSV } from '../../nucleo/exportar.js';
import { resumo } from '../../nucleo/geometria.js';
import { perto } from './ajuda.js';
import { CAMERAS, FOTO, naFoto } from './cena.js';

const P = (l) => l.map(([x, y]) => ({ x, y }));
const L = [[0.4, 1.2], [1.5, 1.2], [1.5, 5], [0.9, 5], [0.9, 2.4], [0.4, 2.4]]; // falta 0,5 x 2,6 no canto

test('recorte do "L" é o retângulo que falta, nos dois sentidos; retângulo não tem recorte', () => {
  for (const q of [P(L), P(L).reverse()]) {
    const [r, ...resto] = recortes(q);
    assert.equal(resto.length, 0);
    perto(r.meio.x, 0.65, 1e-9); perto(r.meio.y, 3.7, 1e-9);
  }
  assert.deepEqual(recortes(P([[0, 0], [2, 0], [2, 3], [0, 3]])), []);
});

const RUMO = -0.2438654791; // põe os eixos no esquadro das paredes, como a leitura da foto faz

/** Foto com um piso em "L"; `planta`: pinta de verde o canto que falta. */
function trabalho(planta) {
  const { inc, giro } = CAMERAS[0];
  const [largura, altura] = [300, 400];
  const k = altura / FOTO.altura;
  const verde = new Uint8Array(largura * altura);
  if (planta) for (let x = 0.4; x < 0.9; x += 0.005) for (let y = 2.4; y < 5; y += 0.005) for (const z of [0, 0.2, 0.4]) {
    const p = naFoto(x, y, z);
    const [i, j] = [Math.floor(p.x * k), Math.floor(p.y * k)];
    if (i >= 0 && j >= 0 && i < largura && j < altura) verde[j * largura + i] = 1;
  }
  const r = { tipo: 'piso', pontos: L.map(([x, y]) => naFoto(x, y)) };
  const lf = Math.log(FOTO.foco / FOTO.altura);
  const f = { foto: { width: FOTO.largura, height: FOTO.altura }, focal35: null, regioes: [r], vaos: [], verde, k, largura, altura, t: [inc, giro, RUMO, lf], T: IGUAL };
  const t = { fotos: [f], grupos: [] };
  f.vaos = [{ tipo: 'piso', regiao: r, a: naFoto(0.4, 1.2), b: naFoto(1.5, 1.2), base: null, valor: 1.1 }, { tipo: 'altura', a: naFoto(1.5, 5), b: naFoto(1.5, 5, 2.2), base: null, valor: 2.2 }];
  t.grupos = [];
  agrupar(t);
  return t;
}
test('recorte com planta vira canteiro, separado do piso', () => {
  const t = trabalho(true);
  assert.deepEqual(t.grupos.map((g) => [g.tipo, g.nome, g.conta]), [['piso', 'Piso 1', true], ['canteiro', 'Canteiro', true]]);
  const c = calcular(t);
  perto(c.area(t.grupos[1]).valor, 1.3, 0.15);
  perto(c.area(t.grupos[0]).valor, 1.1 * 3.8 - 1.3, 0.2);
  assert.ok(c.gravavel(t.grupos[1]).cantos.length === 4);
  t.grupos[1].nome = 'Horta';
  agrupar(t);
  assert.equal(t.grupos[1].nome, 'Horta', 'refazer os grupos guarda o nome');
});
test('recorte sem planta é só um recorte', () => {
  assert.deepEqual(trabalho(false).grupos.map((g) => g.tipo), ['piso']);
});
test('canteiro salvo tem área, mas não área de piso', () => {
  const a = { nome: 'Canteiro', tipo: 'canteiro', metodo: 'foto', cantos: P([[0, 0], [0.5, 0], [0.5, 3], [0, 3]]), aberturas: [], peDireito: null };
  const r = resumo(a);
  assert.deepEqual([r.area, r.areaPiso, r.rodape], [1.5, null, null]);
  assert.match(paraCSV([a]).trim(), /"Canteiro";;;1,50$/);
});
