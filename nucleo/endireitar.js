// Contorno serrilhado do piso -> desenho limpo, com lados retos no esquadro do lugar.
// Os eixos x e y já são os das paredes (cenario.js). Metros.
import { areaDoPoligono, simplificar } from './contorno.js';

const CELULA = 0.04;
function dentro(x, y, ps) {
  let d = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const [a, b] = [ps[i], ps[j]];
    if ((a.y > y) !== (b.y > y) && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) d = !d;
  }
  return d;
}
function malha(ps, folga) {
  const [xs, ys] = [ps.map((p) => p.x), ps.map((p) => p.y)];
  const [x0, y0] = [Math.min(...xs) - folga, Math.min(...ys) - folga];
  const m = Math.max(CELULA, (Math.max(...xs) - x0) / 300, (Math.max(...ys) - y0) / 300);
  const [w, h] = [Math.ceil((Math.max(...xs) + folga - x0) / m), Math.ceil((Math.max(...ys) + folga - y0) / m)];
  const v = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v[j * w + i] = dentro(x0 + (i + 0.5) * m, y0 + (j + 0.5) * m, ps) ? 1 : 0;
  return { v, w, h, m, x0, y0 };
}
/** Cresce (`valor` 1) ou encolhe (0) a mancha com um quadrado de lado 2r + 1. */
function espalhar({ v, w, h, ...resto }, r, valor) {
  const passo = (a, n, linhas, em) => {
    const s = new Uint8Array(a.length);
    for (let l = 0; l < linhas; l++) {
      let ultimo = -1e9;
      for (let i = 0; i < n + r; i++) { if (i < n && a[em(l, i)] === valor) ultimo = i; if (i >= r) s[em(l, i - r)] = ultimo >= i - 2 * r ? valor : 1 - valor; }
    }
    return s;
  };
  return { v: passo(passo(v, w, h, (l, i) => l * w + i), h, w, (l, i) => i * w + l), w, h, ...resto };
}
/** Maior mancha -> lados alternados: { eixo: 'x' | 'y' que fica fixo, em, partes: [[posição, comprimento]] }. */
function lados({ v, w, h, m, x0, y0 }) {
  const cheio = (i, j) => i >= 0 && j >= 0 && i < w && j < h && v[j * w + i] === 1;
  const saem = new Map();
  const por = (a, b, c, d) => { const k = `${a},${b}`; saem.set(k, [...(saem.get(k) ?? []), [c, d]]); };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!cheio(i, j)) continue;
    if (!cheio(i, j - 1)) por(i, j, i + 1, j);
    if (!cheio(i + 1, j)) por(i + 1, j, i + 1, j + 1);
    if (!cheio(i, j + 1)) por(i + 1, j + 1, i, j + 1);
    if (!cheio(i - 1, j)) por(i, j + 1, i, j);
  }
  let maior = [];
  for (const inicio of saem.keys()) {
    const volta = [];
    let k = inicio;
    while (saem.get(k)?.length) { const [x, y] = saem.get(k).pop(); volta.push({ x, y }); k = `${x},${y}`; }
    if (volta.length > 3 && areaDoPoligono(volta) > (maior.length ? areaDoPoligono(maior) : 0)) maior = volta;
  }
  const ps = maior.filter((p, i) => { const [a, b] = [maior.at(i - 1), maior[(i + 1) % maior.length]]; return (p.x - a.x) * (b.y - p.y) !== (p.y - a.y) * (b.x - p.x); });
  return ps.map((a, i) => {
    const b = ps[(i + 1) % ps.length];
    const eixo = a.x === b.x ? 'x' : 'y';
    const em = eixo === 'x' ? x0 + a.x * m : y0 + a.y * m;
    return { eixo, em, partes: [[em, (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) * m]] };
  });
}
/** Onde fica a maior parte do lado: um trecho escondido por um objeto não o desloca. */
function meio(partes) {
  const l = [...partes].sort((a, b) => a[0] - b[0]);
  const total = l.reduce((s, p) => s + p[1], 0);
  let s = 0;
  for (const [em, c] of l) { s += c; if (s >= total / 2) return em; }
  return l.at(-1)[0];
}
const cantos = (l) => l.map((a, i) => { const b = l.at(i - 1); return a.eixo === 'x' ? { x: a.em, y: b.em } : { x: b.em, y: a.em }; });

/**
 * Piso que termina na linha de visão continua atrás do que tapa (um pilar, uma quina): completa o canto
 * em linha reta. `olho`: onde a câmera estava, no desenho. `borda[i]`: o ponto i está na beira da foto.
 * `outros`: pisos vizinhos, que não são invadidos. Devolve o mesmo `ps` quando não há o que completar.
 */
export function completar(ps, olho, borda = [], outros = []) {
  const fica = simplificar(ps, 0.2);
  const saida = [];
  let mudou = false;
  fica.forEach((i, k) => {
    const j = fica[(k + 1) % fica.length];
    const [a, b] = [ps[i], ps[j]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const tam = Math.hypot(dx, dy);
    const [vx, vy] = [(a.x + b.x) / 2 - olho.x, (a.y + b.y) / 2 - olho.y];
    const [rente, torto] = [Math.abs(dx * vy - dy * vx) / (tam * Math.hypot(vx, vy)), Math.min(Math.abs(dx), Math.abs(dy)) / tam];
    const canto = [{ x: a.x, y: b.y }, { x: b.x, y: a.y }].find((c) => !dentro((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, ps));
    const vale = tam > 0.6 && rente < 0.35 && torto > 0.26 && Math.abs(dx * dy) / 2 < 1.5 && !(borda[i] && borda[j]) && canto
      && !outros.some((o) => dentro((a.x + b.x + canto.x) / 3, (a.y + b.y + canto.y) / 3, o));
    if (vale) { saida.push(a, canto); mudou = true; return; }
    for (let q = i; q !== j; q = (q + 1) % ps.length) saida.push(ps[q]);
  });
  return mudou ? saida : ps;
}

/**
 * A beira da foto corta o piso torto, mas não é um lado dele: vira reta no esquadro, com a mesma área.
 * `borda[i]`: em que beira da foto está o ponto i, ou vazio.
 */
export function acertarBeira(ps, borda) {
  const novos = ps.map((p) => ({ ...p }));
  ps.forEach((a, i) => {
    const j = (i + 1) % ps.length;
    const [dx, dy] = [Math.abs(ps[j].x - a.x), Math.abs(ps[j].y - a.y)];
    if (!borda[i] || borda[i] !== borda[j] || Math.min(dx, dy) > 0.5 * Math.max(dx, dy)) return;
    const eixo = dx > dy ? 'y' : 'x';
    novos[i][eixo] = novos[j][eixo] = (a[eixo] + ps[j][eixo]) / 2;
  });
  return novos;
}

/** Retângulos que faltam num contorno limpo, nas quinas para dentro: onde pode haver um canteiro. */
export function recortes(ps) {
  const volta = Math.sign(ps.reduce((s, a, i) => { const b = ps[(i + 1) % ps.length]; return s + a.x * b.y - b.x * a.y; }, 0));
  const saida = [];
  ps.forEach((v, i) => {
    const [p, q] = [ps.at(i - 1), ps[(i + 1) % ps.length]];
    const [ax, ay, bx, by] = [v.x - p.x, v.y - p.y, q.x - v.x, q.y - v.y];
    if ((ax * by - ay * bx) * volta >= 0 || Math.abs(ax * bx + ay * by) > 1e-6) return; // só quina reta para dentro
    const r = [v, q, { x: p.x + q.x - v.x, y: p.y + q.y - v.y }, p].map((c) => ({ ...c }));
    const meio = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    if (dentro(meio.x, meio.y, ps) || saida.some((s) => Math.hypot(s.meio.x - meio.x, s.meio.y - meio.y) < 0.05)) return;
    saida.push({ pontos: r, meio });
  });
  return saida;
}

/** Área que está num desenho e não no outro. */
export function diferenca(a, b) {
  const { w, h, m, x0, y0 } = malha([...a, ...b], 0.05);
  let n = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const [x, y] = [x0 + (i + 0.5) * m, y0 + (j + 0.5) * m]; if (dentro(x, y, a) !== dentro(x, y, b)) n += 1; }
  return n * m * m;
}

/** O desenho com todos os lados no esquadro, pareça ou não com o que se viu. Recuos e pontas pequenos somem. */
export function tracar(ps) {
  const total = areaDoPoligono(ps);
  const largo = Math.min(0.3, Math.sqrt(total) * 0.08);
  let g = malha(ps, 3 * largo);
  const r = Math.max(1, Math.round(largo / g.m));
  g = espalhar(espalhar(g, r, 1), r, 0); // tapa recuos estreitos
  g = espalhar(espalhar(g, r, 0), r, 1); // corta pontas estreitas
  const l = lados(g);
  const teto = Math.min(0.7, Math.max(0.12, 0.05 * total)); // recanto de 1 m x 70 cm já é piso para comprar
  while (l.length > 4) {
    const n = l.length;
    const ps2 = cantos(l);
    const tam = (i) => { const [a, b] = [ps2[(i + n) % n], ps2[(i + 1 + n) % n]]; return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); };
    let melhor = { custo: Infinity };
    for (let i = 0; i < n; i++) { const custo = tam(i) * Math.min(tam(i - 1), tam(i + 1)); if (custo < melhor.custo) melhor = { custo, i }; }
    if (melhor.custo > teto) break;
    const { i } = melhor;
    const [a, b] = [l.at(i - 1), l[(i + 1) % n]];
    const partes = [...a.partes, ...b.partes];
    const junto = { eixo: a.eixo, em: meio(partes), partes };
    const some = new Set([a, l[i], b]);
    const resto = l.filter((q) => !some.has(q));
    const onde = l.slice(0, (i - 1 + n) % n).filter((q) => !some.has(q)).length;
    resto.splice(onde, 0, junto);
    l.splice(0, n, ...resto);
  }
  return cantos(l);
}
/**
 * Devolve os cantos do desenho limpo. Recuos e pontas pequenos somem; os grandes ficam.
 * Lugar que não é de esquadro volta como veio.
 */
export function endireitar(ps) {
  const total = areaDoPoligono(ps);
  if (ps.length < 4 || total < 0.3) return ps;
  const limpo = tracar(ps);
  // Uns 6 cm de tremida em volta não são forma: num piso pequeno já passam de 16% da área.
  const volta = limpo.reduce((s, a, i) => { const b = limpo[(i + 1) % limpo.length]; return s + Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }, 0);
  return limpo.length >= 4 && diferenca(limpo, ps) < Math.max(0.16 * total, 0.06 * volta) ? limpo : ps;
}

/** Lados de um contorno limpo, com o eixo em que são paralelos (null se tortos). */
const arestas = (ps) => ps.map((a, i) => { const b = ps[(i + 1) % ps.length]; return { a, b, eixo: Math.abs(a.x - b.x) < 1e-6 ? 'x' : Math.abs(a.y - b.y) < 1e-6 ? 'y' : null }; });
const junto = (p, q, o) => Math.min(Math.max(p.a[o], p.b[o]), Math.max(q.a[o], q.b[o])) - Math.max(Math.min(p.a[o], p.b[o]), Math.min(q.a[o], q.b[o]));

/** Pisos vizinhos dividem a mesma linha, com as mesmas pontas: tira a fresta ou a sobra entre eles. */
export function encostar(lista) {
  const novos = lista.map((ps) => ps.map((p) => ({ ...p })));
  const l = novos.map(arestas);
  l.forEach((la, i) => l.slice(i + 1).forEach((lb) => la.forEach((p) => lb.forEach((q) => {
    if (!p.eixo || p.eixo !== q.eixo) return;
    const o = p.eixo === 'x' ? 'y' : 'x';
    const tam = Math.min(Math.abs(p.a[o] - p.b[o]), Math.abs(q.a[o] - q.b[o]));
    if (Math.abs(p.a[p.eixo] - q.a[p.eixo]) > 0.25 || junto(p, q, o) < 0.6 * tam) return;
    // Vizinhos ficam em lados opostos da linha; do mesmo lado seriam pisos um sobre o outro.
    const lado = (s, ps) => Math.sign(ps.reduce((t, c) => t + c[p.eixo], 0) / ps.length - s.a[p.eixo]);
    if (lado(p, novos[i]) === lado(q, lb.map((r) => r.a))) return;
    const em = (p.a[p.eixo] + q.a[p.eixo]) / 2;
    for (const c of [p.a, p.b, q.a, q.b]) c[p.eixo] = em;
    // Pontas que quase coincidem também: a divisa tem uma medida só.
    for (const c of [p.a, p.b]) for (const d of [q.a, q.b]) {
      const [de, para] = [[c[o], d[o]], (c[o] + d[o]) / 2];
      if (de[0] === de[1] || Math.abs(de[0] - de[1]) > 0.2) continue;
      for (const [k, canto, ls] of [[0, c, la], [1, d, lb]]) {
        const vizinho = ls.flatMap((r) => (r.a === canto ? [r.b] : r.b === canto ? [r.a] : [])).find((v) => Math.abs(v[o] - de[k]) < 1e-6);
        canto[o] = para;
        if (vizinho) vizinho[o] = para;
      }
    }
  }))));
  return novos;
}

/**
 * Paredes vistas nas fotos -> paredes em pé sobre os lados do piso. `paredes`: [{ a, b, alto }].
 * As que não acompanham lado nenhum ficam de fora.
 */
export function apoiar(paredes, pisos) {
  const lados = pisos.flatMap(arestas);
  const saida = [];
  const tam = (p) => Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
  for (const p of [...paredes].sort((a, b) => tam(b) - tam(a))) {
    let melhor = null;
    for (const l of lados) {
      const L = tam(l);
      if (L < 0.3) continue;
      const [ux, uy] = [(l.b.x - l.a.x) / L, (l.b.y - l.a.y) / L];
      const [s, t] = [p.a, p.b].map((c) => ({ ao: (c.x - l.a.x) * ux + (c.y - l.a.y) * uy, fora: (c.x - l.a.x) * -uy + (c.y - l.a.y) * ux }));
      if (Math.abs(s.ao - t.ao) < 0.9 * tam(p)) continue; // não é paralela
      const [de, ate] = [Math.max(0, Math.min(s.ao, t.ao)), Math.min(L, Math.max(s.ao, t.ao))];
      const longe = Math.abs(s.fora + t.fora) / 2;
      if (longe > 0.6 || ate - de < 0.3) continue;
      const nota = (ate - de) - longe;
      if (nota > (melhor?.nota ?? -Infinity)) melhor = { nota, l, L, ux, uy, de: de < 0.4 ? 0 : de, ate: L - ate < 0.4 ? L : ate };
    }
    if (!melhor) continue;
    const { l, ux, uy, de, ate } = melhor;
    if (saida.some((q) => q.l === l && Math.min(q.ate, ate) - Math.max(q.de, de) > 0.4 * (ate - de))) continue;
    const em = (s) => ({ x: l.a.x + ux * s, y: l.a.y + uy * s });
    saida.push({ l, de, ate, a: em(de), b: em(ate), alto: p.alto });
  }
  return saida.map(({ a, b, alto }) => ({ a, b, alto }));
}
