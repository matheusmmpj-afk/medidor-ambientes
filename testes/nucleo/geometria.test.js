import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  area, autoIntersecta, calibrarParede, cantoPorParedes, deAR, erroDeFechamento, escalar,
  esquadrejar, paredes, perimetro, resumo, retangulo,
} from '../../nucleo/geometria.js';
import { GRAU, L, girar, perto, pontosPerto, recusa } from './ajuda.js';

const inverso = [...L].reverse();
const porta = { id: 'p', tipo: 'porta', parede: 0, posicao: 0.5, largura: 0.8, altura: 2.1 };
const janela = { id: 'j', tipo: 'janela', parede: 1, posicao: 0.5, largura: 1, altura: 1.2, peitoril: 1 };

test('retângulo e L, nos dois sentidos, girados e longe da origem', () => {
  perto(area(retangulo(4, 3)), 12);
  perto(perimetro(retangulo(4, 3)), 14);
  for (const c of [L, inverso, girar(L, 0.7), girar(inverso, 2.9)]) {
    perto(area(c), 10);
    perto(perimetro(c), 14);
    assert.equal(autoIntersecta(c), false);
  }
  perto(area(L.map((p) => ({ x: p.x + 1e6, y: p.y - 1e6 }))), 10, 1e-6);
  perto(area([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 4 }]), 6);
});

test('paredes na ordem, com fechamento, comprimento e direção', () => {
  const p = paredes(L);
  assert.deepEqual(p.map((w) => w.comprimento), [4, 2, 2, 1, 2, 3]);
  assert.deepEqual(p.map((w) => w.i), [0, 1, 2, 3, 4, 5]);
  perto(p[1].angulo, Math.PI / 2);
  perto(Math.abs(p[2].angulo), Math.PI);
  assert.deepEqual(p[5].b, L[0]);
});

test('contorno inválido é recusado', () => {
  recusa(() => area([{ x: 0, y: 0 }, { x: 1, y: 0 }]), /3 cantos/);
  recusa(() => area(null), /3 cantos/);
  recusa(() => area([{ x: 0, y: 0 }, { x: 1, y: NaN }, { x: 0, y: 1 }]), /Canto 2/);
  recusa(() => area([{ x: 0, y: 0 }, null, { x: 0, y: 1 }]), /Canto 2/);
  recusa(() => area([{ x: 0, y: 0 }, { x: '1', y: 0 }, { x: 0, y: 1 }]), /Canto 2/);
  recusa(() => area(new Array(4)), /Canto 1/);
  recusa(() => perimetro([...L, L[0]]), /mesmo lugar/);
  recusa(() => area([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }]), /cruzam/); // sem área
});

test('autoIntersecta: laço, encosto e parede que volta sobre si', () => {
  const laco = [{ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 2, y: 0 }, { x: 0, y: 2 }];
  assert.equal(autoIntersecta(laco), true);
  recusa(() => area(laco), /cruzam/);
  recusa(() => resumo({ cantos: laco }), /cruzam/);
  assert.equal(autoIntersecta([
    { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 2, y: 0 }, { x: 0, y: 3 },
  ]), true);
  assert.equal(autoIntersecta([
    { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3 },
  ]), true);
  // Um canto no meio de uma parede reta é permitido.
  assert.equal(autoIntersecta([
    { x: 0, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 },
  ]), false);
});

test('escalar e calibrar mantêm a forma', () => {
  perto(area(escalar(L, 2)), 40);
  const c = calibrarParede(L, 1, 2.2); // fator 1,1
  perto(paredes(c)[1].comprimento, 2.2);
  perto(area(c), 12.1);
  paredes(c).forEach((p, i) => perto(p.angulo, paredes(L)[i].angulo));
  for (const f of [0, -1, NaN, Infinity]) recusa(() => escalar(L, f), /escala/);
  recusa(() => calibrarParede(L, 6, 2), /não existe/);
  recusa(() => calibrarParede(L, 0, 0), /Medida/);
  recusa(() => retangulo(-1, 2), /Largura/);
});

const direcoes = (c) => paredes(c).map((p) => p.angulo);
const emEsquadro = (a, b) => perto(Math.sin(2 * (a - b)), 0, 1e-9, 'esquadro:');
const maiorMudanca = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));

test('esquadrejar corrige retângulo e L tortos, em qualquer giro e sentido', () => {
  const erro = [[0.03, -0.05], [-0.04, 0.02], [0.05, 0.04], [-0.03, -0.03], [0.02, 0.05], [0.04, -0.02]];
  for (const base of [retangulo(4, 3), L, inverso]) {
    for (const giro of [0, 0.3, 0.8, 2, -1.2]) {
      const torto = girar(base, giro).map((p, i) => ({ x: p.x + erro[i][0], y: p.y + erro[i][1] }));
      const reto = esquadrejar(torto);
      const d = direcoes(reto);
      d.forEach((a) => emEsquadro(a, d[0]));
      assert.ok(maiorMudanca(reto, torto) < 0.09, 'moveu demais');
      perto(area(reto), area(torto), 0.35);
      assert.notDeepEqual(reto, torto);
    }
  }
});

test('esquadrejar não mexe no que já está certo e preserva parede inclinada', () => {
  pontosPerto(esquadrejar(girar(L, 0.5)), girar(L, 0.5), 1e-12);
  const triangulo = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: Math.sqrt(3) }];
  pontosPerto(esquadrejar(triangulo), triangulo, 1e-12);
  // Chanfro de 45° em um cômodo com as outras paredes levemente tortas.
  const torto = [
    { x: 0, y: 0.05 }, { x: 4, y: -0.04 }, { x: 4.05, y: 2 }, { x: 3, y: 3.05 }, { x: -0.04, y: 3 },
  ];
  const reto = esquadrejar(torto);
  perto(direcoes(reto)[2], direcoes(torto)[2], 1e-9, 'chanfro:');
  const d = direcoes(reto);
  [0, 1, 3, 4].forEach((i) => emEsquadro(d[i], d[0]));
  assert.ok(maiorMudanca(reto, torto) < 0.1);
  // Parede 15° fora do esquadro está além dos 8° padrão.
  const trapezio = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4 + 3 * Math.tan(15 * GRAU), y: 3 }, { x: 0, y: 3 }];
  pontosPerto(esquadrejar(trapezio), trapezio, 1e-12);
});

test('esquadrejar respeita a tolerância pedida e não altera a entrada', () => {
  const c = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4 + 3 * Math.tan(5 * GRAU), y: 3 }, { x: 0, y: 3 }];
  const copia = structuredClone(c);
  pontosPerto(esquadrejar(c, 3 * GRAU), c, 1e-12);
  const reto = esquadrejar(c, 6 * GRAU);
  emEsquadro(direcoes(reto)[1], direcoes(reto)[0]);
  assert.deepEqual(c, copia);
  recusa(() => esquadrejar(c, -1), /Tolerância/);
  recusa(() => esquadrejar(c, Math.PI / 4), /45/);
});

test('esquadrejar nunca estraga contornos sorteados', () => {
  let s = 7;
  const sorteio = () => (s = (s * 16807) % 2147483647) / 2147483647;
  let mudaram = 0;
  for (let k = 0; k < 500; k++) {
    const n = 3 + Math.floor(sorteio() * 8);
    const c = Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * (i + 0.8 * sorteio())) / n;
      const r = 1 + 4 * sorteio();
      return { x: r * Math.cos(a), y: r * Math.sin(a) };
    });
    if (autoIntersecta(c)) continue;
    const e = esquadrejar(c);
    assert.equal(autoIntersecta(e), false);
    assert.ok(maiorMudanca(e, c) <= Math.sin(8 * GRAU) * 10 + 1e-9);
    if (maiorMudanca(e, c) > 1e-6) mudaram++;
  }
  assert.ok(mudaram > 100); // o sorteio exercita mesmo o ajuste
});

test('resumo: contas à mão', () => {
  const r = resumo({ cantos: L, peDireito: 2.5, aberturas: [porta, janela] });
  perto(r.areaPiso, 10);
  perto(r.perimetro, 14);
  perto(r.areaParedeBruta, 35);
  perto(r.areaAberturas, 2.88); // 0,8 x 2,1 + 1 x 1,2
  perto(r.areaParedeLiquida, 32.12);
  perto(r.volume, 25);
  perto(r.rodape, 13.2); // só a porta desconta
});

test('sem pé-direito, parede e volume são null e não zero', () => {
  for (const peDireito of [null, undefined]) {
    const r = resumo({ cantos: L, peDireito, aberturas: [porta] });
    assert.equal(r.areaParedeBruta, null);
    assert.equal(r.areaParedeLiquida, null);
    assert.equal(r.volume, null);
    perto(r.areaAberturas, 1.68);
    perto(r.rodape, 13.2);
  }
  recusa(() => resumo({ cantos: L, peDireito: 0 }), /Pé-direito/);
  recusa(() => resumo({ cantos: L, peDireito: NaN }), /Pé-direito/);
  recusa(() => resumo(null), /3 cantos/);
});

test('aberturas: limites da parede, do teto e sobreposição', () => {
  const com = (...aberturas) => () => resumo({ cantos: L, peDireito: 2.5, aberturas });
  recusa(com({ ...porta, posicao: 3.3 }), /fim da parede/);
  assert.doesNotThrow(com({ ...porta, posicao: 3.2 })); // 3,2 + 0,8 = 4, exato
  assert.doesNotThrow(com({ ...porta, parede: 5, posicao: 2.2 })); // parede que fecha o contorno
  recusa(com({ ...porta, posicao: -0.1 }), /posição/);
  recusa(com({ ...porta, parede: 6 }), /não existe/);
  recusa(com({ ...porta, parede: 1.5 }), /não existe/);
  recusa(com({ ...porta, altura: 2.6 }), /teto/);
  recusa(com({ ...janela, peitoril: undefined }), /peitoril/);
  recusa(com({ ...janela, tipo: 'arco' }), /porta ou janela/);
  recusa(com(porta, { ...porta, id: 'q', posicao: 1.2 }), /mesmo lugar/);
  assert.doesNotThrow(com(porta, { ...porta, id: 'q', posicao: 1.3 })); // encostadas
  assert.doesNotThrow(com(porta, { ...janela, parede: 0, peitoril: 2.1, altura: 0.3 })); // bandeira
  recusa(() => resumo({ cantos: L, aberturas: {} }), /lista de aberturas/);
});

test('deAR vê de cima sem espelhar', () => {
  // A frente é -z e a direita é +x. Volta anti-horária vista de cima.
  const c = deAR([
    { x: 0, y: -1.4, z: 0 }, { x: 4, y: -1.4, z: 0 }, { x: 4, y: -1.4, z: -3 }, { x: 0, y: -1.4, z: -3 },
  ]);
  assert.deepEqual(c, retangulo(4, 3));
  recusa(() => deAR([{ x: 0, y: 0, z: 0 }]), /3 cantos/);
  recusa(() => deAR([{ x: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }]), /Ponto 1/);
  recusa(() => deAR(null), /lista/);
});

test('cantoPorParedes acha o canto escondido', () => {
  const p = (x, y) => ({ x, y });
  pontosPerto([cantoPorParedes(p(4, 0), p(4, 1), p(0, 3), p(2, 3))], [p(4, 3)]);
  // Mesma resposta com os pontos em outra ordem e o conjunto girado.
  const g = girar([p(4, 1), p(4, 0), p(2, 3), p(0, 3)], 0.6);
  pontosPerto([cantoPorParedes(...g)], girar([p(4, 3)], 0.6));
  pontosPerto([cantoPorParedes(p(0, 0), p(1, 1), p(4, 0), p(3, 1))], [p(2, 2)]); // y = x e y = 4 - x
  recusa(() => cantoPorParedes(p(0, 0), p(2, 0), p(0, 1), p(2, 1)), /paralelas/);
  recusa(() => cantoPorParedes(p(0, 0), p(2, 0), p(0, 1), p(2, 1.2)), /paralelas/); // 5,7°
  recusa(() => cantoPorParedes(p(0, 0), p(0.1, 0), p(0, 1), p(0, 3)), /primeira.*próximos/);
  recusa(() => cantoPorParedes(p(0, 0), p(1, 0), p(0, 1), p(0, 1)), /segunda.*próximos/);
  recusa(() => cantoPorParedes(p(0, 0), p(1, 0), p(0, 1), null), /Ponto 4/);
});

test('erroDeFechamento informa distância e porcentagem do perímetro', () => {
  const e = erroDeFechamento(L, { x: 0.12, y: -0.16 });
  perto(e.distancia, 0.2);
  perto(e.percentual, 20 / 14);
  assert.deepEqual(erroDeFechamento(L, L[0]), { distancia: 0, percentual: 0 });
  recusa(() => erroDeFechamento(L, { x: 1 }), /remarcado/);
});
