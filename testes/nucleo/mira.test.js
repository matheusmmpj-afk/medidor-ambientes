import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alturaNaVertical, criarEstabilizador, direcaoDaCamera, pontoNoPiso } from '../../nucleo/mira.js';
import { GRAU, perto, recusa } from './ajuda.js';

const vetor = (v, [x, y, z], folga = 1e-9) => { perto(v.x, x, folga); perto(v.y, y, folga); perto(v.z, z, folga); };
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norma = (v) => { const n = Math.hypot(...v); return v.map((k) => k / n); };

/**
 * Simula o sensor por outro caminho: monta os eixos do aparelho a partir de para onde a câmera
 * olha e de quanto ele está girado em torno dela, e extrai alpha/beta/gamma da matriz.
 */
function sensor(alvo, giro) {
  const z = norma(alvo).map((k) => -k); // a tela fica do lado oposto ao da câmera
  const x0 = norma(cruz(Math.abs(z[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1], z));
  const y0 = cruz(z, x0);
  const x = x0.map((k, i) => k * Math.cos(giro) + y0[i] * Math.sin(giro));
  const y = cruz(z, x);
  let beta = Math.asin(Math.max(-1, Math.min(1, y[2])));
  let alpha;
  let gamma;
  if (Math.abs(y[2]) > 1 - 1e-12) { // gimbal: só a soma importa
    gamma = 0;
    alpha = Math.atan2(x[1], x[0]);
  } else {
    alpha = Math.atan2(-y[0], y[1]);
    gamma = Math.atan2(-x[2], z[2]);
    if (Math.abs(gamma) > Math.PI / 2) { // faixa da W3C: gamma em [-90, 90)
      gamma -= Math.sign(gamma) * Math.PI;
      beta = (beta >= 0 ? 1 : -1) * Math.PI - beta;
      alpha += Math.PI;
    }
  }
  return [((alpha / GRAU) + 720) % 360, beta / GRAU, gamma / GRAU];
}

test('direção em posições conhecidas', () => {
  vetor(direcaoDaCamera(0, 0, 0), [0, 0, -1]); // deitado na mesa: câmera para o chão
  vetor(direcaoDaCamera(0, 90, 0), [0, 1, 0]); // em pé: câmera para o norte
  vetor(direcaoDaCamera(90, 90, 0), [-1, 0, 0]); // alpha é anti-horário: oeste
  vetor(direcaoDaCamera(270, 90, 0), [1, 0, 0]);
  vetor(direcaoDaCamera(0, 45, 0), [0, Math.SQRT1_2, -Math.SQRT1_2]);
  vetor(direcaoDaCamera(0, 0, 90), [-1, 0, 0]); // de lado
  vetor(direcaoDaCamera(0, 135, 0), [0, Math.SQRT1_2, Math.SQRT1_2]); // para o teto
  // Gimbal: em beta = 90, girar alpha ou gamma dá na mesma.
  vetor(direcaoDaCamera(30, 90, 20), Object.values(direcaoDaCamera(50, 90, 0)));
});

test('ida e volta: canto, orientação simulada, canto', () => {
  const h = 1.4;
  let casos = 0;
  for (const dist of [0.3, 1, 2.5, 5, 9]) {
    for (let azimute = 0; azimute < 360; azimute += 15) {
      for (const giro of [0, 5, -20, 45, 90, -90, 135, 180]) {
        const canto = [dist * Math.cos(azimute * GRAU), dist * Math.sin(azimute * GRAU)];
        const angulos = sensor([...canto, -h], giro * GRAU);
        assert.ok(angulos[0] >= 0 && angulos[0] < 360 && Math.abs(angulos[1]) <= 180 && Math.abs(angulos[2]) <= 90 + 1e-9);
        const p = pontoNoPiso(direcaoDaCamera(...angulos), h);
        perto(p.x, canto[0], 1e-6);
        perto(p.y, canto[1], 1e-6);
        perto(p.distancia, dist, 1e-6);
        casos++;
      }
    }
  }
  assert.equal(casos, 960);
});

test('ida e volta colado em beta = 90, com o aparelho de lado', () => {
  for (const [alpha, beta, gamma] of [[10, 81, 0], [200, 89.9, 60], [359.9, 90.1, -75], [77, 90, 89], [0, 91, 88]]) {
    const d = direcaoDaCamera(alpha, beta, gamma);
    for (const giro of [0, 33, 90]) vetor(direcaoDaCamera(...sensor(Object.values(d), giro * GRAU)), Object.values(d));
  }
});

test('medida de um cômodo inteiro em volta da pessoa', () => {
  const h = 1.5;
  const cantos = [[-1, -1.5], [3, -1.5], [3, 1.5], [-1, 1.5]]
    .map(([x, y], i) => pontoNoPiso(direcaoDaCamera(...sensor([x, y, -h], i * 0.4)), h));
  perto(Math.hypot(cantos[1].x - cantos[0].x, cantos[1].y - cantos[0].y), 4);
  perto(Math.hypot(cantos[2].x - cantos[1].x, cantos[2].y - cantos[1].y), 3);
});

test('pontoNoPiso: null quando não desce o suficiente e erro que cresce com a distância', () => {
  const mirar = (graus, h = 1.4) => pontoNoPiso({ x: Math.cos(graus * GRAU), y: 0, z: -Math.sin(graus * GRAU) }, h);
  assert.equal(mirar(0), null);
  assert.equal(mirar(-30), null);
  assert.equal(mirar(7.9), null);
  assert.ok(mirar(8.1));
  perto(mirar(45).distancia, 1.4);
  perto(mirar(90).distancia, 0);
  // À mão, a 45°, h = 1,4: r = 1,97990; lado = 0,025917; longe = 0,036652; altura = 0,02.
  perto(mirar(45).erroEstimado, Math.hypot(0.025917, 0.036652, 0.02), 1e-5);
  [60, 45, 30, 20, 10].map((g) => mirar(g).erroEstimado).reduce((a, b) => { assert.ok(b > a); return b; });
  // Confere com o deslocamento real de 0,75° a 20°.
  const real = Math.abs(mirar(20 - 0.75).distancia - mirar(20).distancia);
  assert.ok(mirar(20).erroEstimado > real * 0.9 && mirar(20).erroEstimado < real * 1.5);
  perto(pontoNoPiso({ x: 5, y: 0, z: -5 }, 1.4).x, 1.4); // direção não unitária
});

test('alturaNaVertical: pé-direito, peitoril e mira ruim', () => {
  const h = 1.4;
  const teto = direcaoDaCamera(...sensor([2, 1.5, 2.7 - h], 0.5)); // parede a 2,5 m
  perto(alturaNaVertical(teto, h, 2.5), 2.7);
  perto(alturaNaVertical({ x: 1, y: 0, z: 0 }, h, 3), 1.4);
  perto(alturaNaVertical({ x: 3, y: 0, z: -0.4 }, h, 3), 1);
  assert.equal(alturaNaVertical({ x: 0, y: 0.05, z: 1 }, h, 3), null);
  assert.equal(alturaNaVertical({ x: 1, y: 0, z: -1 }, h, 3), null); // bate no piso antes
});

test('entradas inválidas da mira', () => {
  recusa(() => direcaoDaCamera(null, 10, 10), /sensor/);
  recusa(() => direcaoDaCamera(0, NaN, 0), /beta/);
  const d = { x: 0, y: 0.7, z: -0.7 };
  for (const h of [0, -1, NaN, null, '1.4']) recusa(() => pontoNoPiso(d, h), /Altura/);
  recusa(() => pontoNoPiso(d, 140), /em metros/);
  recusa(() => pontoNoPiso({ x: 0, y: 0, z: 0 }, 1), /Direção/);
  recusa(() => pontoNoPiso(null, 1), /Direção/);
  recusa(() => alturaNaVertical(d, 1.4, 0), /Distância/);
});

const para = (azimute, desce = 30) => ({
  x: Math.cos(desce * GRAU) * Math.cos(azimute * GRAU),
  y: Math.cos(desce * GRAU) * Math.sin(azimute * GRAU),
  z: -Math.sin(desce * GRAU),
});
const afastamento = (a, b) => (2 * Math.asin(Math.min(1, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / 2))) / GRAU;
const alimentar = (e, f, de, ate, passo) => { for (let t = de; t <= ate; t += passo) e.adicionar(f(t), t); };

test('estabilizador: começa vazio e exige tempo parado, em qualquer frequência', () => {
  assert.deepEqual(criarEstabilizador().leitura(), { direcao: null, estavel: false, desvio: null });
  for (const passo of [5, 16, 50, 200]) {
    const e = criarEstabilizador();
    alimentar(e, () => para(40), 0, 400, passo);
    assert.equal(e.leitura().estavel, false, `cedo demais a cada ${passo} ms`);
    alimentar(e, () => para(40), 400 + passo, 800, passo);
    const r = e.leitura();
    assert.equal(r.estavel, true, `a cada ${passo} ms`);
    perto(r.desvio, 0, 1e-7);
    perto(afastamento(r.direcao, para(40)), 0, 1e-6);
  }
});

test('estabilizador: mão com tremor normal estabiliza, e o tremor some da direção', () => {
  const e = criarEstabilizador();
  alimentar(e, (t) => para(10 + 0.3 * Math.sin(t * 0.0565), 30 + 0.2 * Math.cos(t * 0.05)), 0, 1500, 16);
  const r = e.leitura();
  assert.equal(r.estavel, true);
  assert.ok(r.desvio > 0 && r.desvio < 0.5 * GRAU);
  assert.ok(afastamento(r.direcao, para(10)) < 0.2);
});

test('estabilizador: tremor forte e giro lento não contam como parado', () => {
  const forte = criarEstabilizador();
  alimentar(forte, (t) => para(2 * Math.sin(t * 0.03)), 0, 1500, 16);
  assert.equal(forte.leitura().estavel, false);
  const lento = criarEstabilizador();
  alimentar(lento, (t) => para(3 * (t / 1000), 10), 0, 3000, 16); // 3° por segundo
  assert.equal(lento.leitura().estavel, false);
  // Mão alternando a cada leitura: a média dos vizinhos esconderia o tremor.
  const alterna = criarEstabilizador();
  alimentar(alterna, (t) => para((t / 16) % 2 ? 1.5 : -1.5), 0, 1600, 16);
  assert.equal(alterna.leitura().estavel, false);
});

test('estabilizador: a volta 0/360 não vira média de 180', () => {
  const e = criarEstabilizador();
  alimentar(e, (t) => direcaoDaCamera((t / 16) % 2 ? 0.2 : 359.8, 60, 0), 0, 1600, 16);
  const r = e.leitura();
  assert.equal(r.estavel, true);
  assert.ok(afastamento(r.direcao, direcaoDaCamera(0, 60, 0)) < 0.2);
});

test('estabilizador: descarta falha isolada e aceita mudança real', () => {
  const e = criarEstabilizador();
  alimentar(e, () => para(0), 0, 992, 16);
  e.adicionar(para(90), 1008);
  assert.ok(afastamento(e.leitura().direcao, para(0)) < 1e-6, 'a falha puxou a mira');
  assert.equal(e.leitura().estavel, false); // em dúvida, não libera
  e.adicionar(para(0), 1024);
  assert.equal(e.leitura().estavel, true);

  alimentar(e, () => para(60), 1040, 1500, 16);
  assert.equal(e.leitura().estavel, false);
  alimentar(e, () => para(60), 1500, 2600, 16);
  const r = e.leitura();
  assert.equal(r.estavel, true);
  assert.ok(afastamento(r.direcao, para(60)) < 0.1);
});

test('estabilizador: sensor que silencia com o celular imóvel, lacuna e relógio', () => {
  const e = criarEstabilizador();
  e.adicionar(para(5), 1000);
  assert.equal(e.leitura().estavel, false);
  assert.equal(e.leitura(1300).estavel, false);
  assert.equal(e.leitura(1700).estavel, true); // sem evento novo, a última direção vale
  e.adicionar(para(12), 5000); // voltou em outro lugar: não pode sair estável de primeira
  assert.equal(e.leitura().estavel, false);
  e.adicionar(para(50), 4990); // fora de ordem: ignorada
  assert.ok(afastamento(e.leitura().direcao, para(12)) < 0.1);
  e.adicionar(para(50), 10); // relógio novo: recomeça
  assert.ok(afastamento(e.leitura().direcao, para(50)) < 1e-6);
  e.reiniciar();
  assert.equal(e.leitura().direcao, null);
  recusa(() => e.adicionar({ x: NaN, y: 0, z: 0 }, 0), /Direção/);
  recusa(() => e.adicionar(para(0), undefined), /Horário/);
  recusa(() => criarEstabilizador({ janelaMs: 0 }), /janelaMs/);
});
