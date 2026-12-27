// Móveis na planta: retângulos com x, y no centro, em metros, e rotação em radianos (sentido
// anti-horário visto de cima). Largura no eixo x do móvel, profundidade no eixo y.
import { ErroDeMedida, exigirNumero, exigirPositivo } from './erros.js';
import { area, paredes } from './geometria.js';

const TOLERANCIA = 0.001; // encostar não é colidir: 1 mm

function validarMovel(m, k = 0) {
  const nome = `Móvel ${k + 1}`;
  return {
    id: m?.id,
    nome: m?.nome,
    x: exigirNumero(m?.x, `${nome}, posição`),
    y: exigirNumero(m?.y, `${nome}, posição`),
    largura: exigirPositivo(m.largura, `${nome}, largura`),
    profundidade: exigirPositivo(m.profundidade, `${nome}, profundidade`),
    rotacao: exigirNumero(m.rotacao ?? 0, `${nome}, rotação`),
  };
}

/** Confere os móveis e devolve cópias limpas. Lista ausente vale como vazia. */
export function validarMoveis(moveis) {
  if (moveis == null) return [];
  if (!Array.isArray(moveis)) throw new ErroDeMedida('A lista de móveis é inválida.');
  return Array.from(moveis, validarMovel);
}

/** Os 4 cantos na planta, em sentido anti-horário, a partir do de trás à esquerda (-x, -y). */
export function cantosDoMovel(movel) {
  const m = validarMovel(movel);
  const { u, v } = eixos(m);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({
    x: m.x + (i * m.largura * u.x + j * m.profundidade * v.x) / 2,
    y: m.y + (i * m.largura * u.y + j * m.profundidade * v.y) / 2,
  }));
}

function eixos(m) {
  const cos = Math.cos(m.rotacao);
  const sen = Math.sin(m.rotacao);
  return { u: { x: cos, y: sen }, v: { x: -sen, y: cos } };
}

const escalarDe = (p, e) => p.x * e.x + p.y * e.y;

/** A parede ab passa por dentro do móvel, descontada a tolerância? (corte de Liang-Barsky) */
function paredeAtravessa(m, a, b) {
  const { u, v } = eixos(m);
  let entra = 0;
  let sai = 1;
  for (const [eixo, tamanho] of [[u, m.largura], [v, m.profundidade]]) {
    const meio = Math.max(tamanho / 2 - TOLERANCIA, tamanho / 4); // móvel minúsculo não some
    const p = escalarDe({ x: a.x - m.x, y: a.y - m.y }, eixo);
    const d = escalarDe({ x: b.x - a.x, y: b.y - a.y }, eixo);
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(p) >= meio) return false;
      continue;
    }
    const t1 = (-meio - p) / d;
    const t2 = (meio - p) / d;
    entra = Math.max(entra, Math.min(t1, t2));
    sai = Math.min(sai, Math.max(t1, t2));
  }
  return entra < sai;
}

function pontoDentro(p, lados) {
  let dentro = false;
  for (const { a, b } of lados) {
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x)) dentro = !dentro;
  }
  return dentro;
}

/** Eixos separadores: dois retângulos só se invadem se as sombras se misturam nos quatro eixos. */
function colidem(m1, m2) {
  const c1 = cantosDoMovel(m1);
  const c2 = cantosDoMovel(m2);
  return [m1, m2].flatMap((m) => Object.values(eixos(m))).every((e) => {
    const s1 = c1.map((p) => escalarDe(p, e));
    const s2 = c2.map((p) => escalarDe(p, e));
    return Math.min(Math.max(...s1), Math.max(...s2)) - Math.max(Math.min(...s1), Math.min(...s2)) > TOLERANCIA + 1e-9;
  });
}

/**
 * Para cada móvel: `dentro` é true quando ele cabe inteiro no cômodo, sem parede passando por ele
 * (vale para cômodo em L), e `colideCom` traz os ids dos móveis que ele invade.
 */
export function verificarMoveis(ambiente) {
  area(ambiente?.cantos); // recusa contorno inválido ou cruzado
  const lados = paredes(ambiente.cantos);
  const moveis = validarMoveis(ambiente.moveis);
  return moveis.map((m) => ({
    id: m.id,
    // Sem parede atravessando, o móvel está todo de um lado só: basta conferir o centro.
    dentro: !lados.some(({ a, b }) => paredeAtravessa(m, a, b)) && pontoDentro(m, lados),
    colideCom: moveis.filter((o) => o !== m && colidem(m, o)).map((o) => o.id),
  }));
}
