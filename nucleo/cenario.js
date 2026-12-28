// Entende a foto: junta contornos e profundidade para achar a posição da câmera, separar piso do que
// está em pé e propor o que medir. Tudo em pixels da foto; metros só depois, com uma medida real.
import { areaDoPoligono, linhasDeNivel, poligono } from './contorno.js';
import { acertarBeira, diferenca, tracar } from './endireitar.js';
import { esconder } from './escondido.js';

const esc = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vet = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const uni = (a) => { const n = Math.hypot(...a) || 1; return a.map((v) => v / n); };
const GRAU = Math.PI / 180;

/** Plano d = a·x + b·y + c nos pixels de dentro, ignorando os que destoam. x, y centrados, em lados da foto. */
function plano(mascara, prof) {
  const { v, w, h } = mascara;
  const L = Math.max(w, h);
  const ps = [];
  const passo = Math.max(1, Math.floor(Math.sqrt(mascara.pixels / 900)));
  for (let y = 0; y < h; y += passo) for (let x = 0; x < w; x += passo) {
    if (v[y * w + x] < 2) continue;
    const i = Math.min(prof.lado - 1, Math.floor(((x + 0.5) / w) * prof.lado));
    const j = Math.min(prof.lado - 1, Math.floor(((y + 0.5) / h) * prof.lado));
    ps.push([(x + 0.5 - w / 2) / L, (y + 0.5 - h / 2) / L, prof.dados[j * prof.lado + i], 1]);
  }
  if (ps.length < 12) return null;
  let r = [0, 0, 0];
  for (let volta = 0; volta < 8; volta++) {
    const m = [[1e-9, 0, 0, 0], [0, 1e-9, 0, 0], [0, 0, 1e-9, 0]];
    for (const [x, y, d, p] of ps) { const q = [x, y, 1, d]; for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) m[i][k] += p * q[i] * q[k]; }
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let q = i; q < 4; q++) m[k][q] -= f * m[i][q]; }
    r = m.map((l, i) => l[3] / l[i]);
    const e = ps.map(([x, y, d]) => Math.abs(d - r[0] * x - r[1] * y - r[2]));
    const s = [...e].sort((a, b) => a - b)[e.length >> 1] * 1.5 + 1e-6;
    ps.forEach((p, i) => { p[3] = e[i] < s ? 1 : (s / e[i]) ** 2; });
  }
  const e = ps.map(([x, y, d]) => Math.abs(d - r[0] * x - r[1] * y - r[2])).sort((a, b) => a - b)[ps.length >> 1];
  const ds = ps.map((p) => p[2]).sort((a, b) => a - b);
  return { a: r[0], b: r[1], c: r[2], desvio: e, meio: ds[ds.length >> 1] };
}

/** Eixos do ambiente vistos da câmera: para cima e os dois lados das paredes. */
export function eixos([inc, giro, rumo]) {
  const cima = [Math.sin(giro) * Math.cos(inc), -Math.cos(giro) * Math.cos(inc), -Math.sin(inc)];
  const direita = uni([1 - cima[0] * cima[0], -cima[0] * cima[1], -cima[0] * cima[2]]);
  const frente = vet(cima, direita);
  const [c, s] = [Math.cos(rumo), Math.sin(rumo)];
  return [cima, direita.map((v, i) => v * c + frente[i] * s), frente.map((v, i) => v * c - direita[i] * s)];
}
/** Direção do plano voltada para a câmera, dado o foco e o que a profundidade soma no infinito. */
const normal = (p, f, B) => uni([-p.a * f, -p.b * f, -(p.c - B)]);
const manso = (e) => { const q = e * e; return q / (1 + q); }; // erro grande para de pesar

function custo(t, dados) {
  const [inc, giro, , lnf, B] = t;
  const E = eixos(t);
  const f = Math.exp(lnf);
  let c = 0.02 * ((inc - 0.4) / 0.6) ** 2 + 0.05 * (giro / 0.4) ** 2 + 0.5 * ((lnf - dados.lnf) / dados.folga) ** 2;
  // Ninguém fotografa de cabeça para baixo: fora disto não é a vertical que foi achada.
  c += 40 * Math.max(0, Math.abs(giro) - 0.9) + 40 * Math.max(0, inc - 1.45) + 40 * Math.max(0, -0.5 - inc);
  for (const p of dados.planos) {
    const n = normal(p, f, B);
    const melhor = Math.max(Math.abs(esc(n, E[1])), Math.abs(esc(n, E[2])), esc(n, E[0]));
    c += p.peso * manso(Math.acos(Math.min(1, melhor)) / (6 * GRAU));
  }
  for (const l of dados.linhas) {
    const N = uni(vet([l.a.x, l.a.y, f], [l.b.x, l.b.y, f]));
    const e = Math.min(Math.abs(esc(N, E[0])), Math.abs(esc(N, E[1])), Math.abs(esc(N, E[2])));
    c += l.peso * manso(e / (0.8 * GRAU));
  }
  return c;
}

/** Descida por eixos com passo que encolhe: simples e sem derivada, para um custo com quinas. */
function descer(t, dados, voltas) {
  let x = [...t];
  let c = custo(x, dados);
  const passo = [0.08, 0.08, 0.1, 0.1 * Math.min(1, dados.folga * 3), dados.alcance * 0.04];
  for (let v = 0; v < voltas; v++) {
    let andou = false;
    const antes = [...x];
    for (let i = 0; i < 5; i++) for (const s of [1, -1]) {
      const y = [...x]; y[i] += s * passo[i];
      const cy = custo(y, dados);
      if (cy < c) { x = y; c = cy; andou = true; break; }
    }
    if (andou) { const y = x.map((q, i) => 2 * q - antes[i]); const cy = custo(y, dados); if (cy < c) { x = y; c = cy; } } else for (let i = 0; i < 5; i++) passo[i] *= 0.5;
    if (passo[0] < 2e-5) break;
  }
  return { t: x, c };
}

/** Posição da câmera: { t: [inclinação, giro, rumo, ln foco, soma], c, seguro }. Foco em lados da foto. */
export function orientar(planos, linhas, focal35, alcance, piso) {
  const f0 = (focal35 ?? 19) / 34.6;
  const dados = { planos, linhas, lnf: Math.log(f0), folga: focal35 ? 0.04 : 0.35, alcance };
  const cand = [];
  for (const mm of focal35 ? [focal35] : [13, 18, 25]) for (let inc = -0.3; inc < 1.45; inc += 0.17) for (let giro = -0.75; giro < 0.8; giro += 0.15) {
    for (let r = 0; r < 6; r++) for (const B of [-0.05, 0.03, 0.12]) {
      const t = [inc, giro, (r * 15) * GRAU, Math.log(mm / 34.6), piso + B * alcance];
      cand.push({ t, c: custo(t, dados) });
    }
  }
  cand.sort((a, b) => a.c - b.c);
  const boas = [];
  for (const k of cand) { if (boas.length >= 14) break; if (!boas.some((b) => Math.abs(b.t[0] - k.t[0]) + Math.abs(b.t[1] - k.t[1]) < 0.16)) boas.push(k); }
  return boas.map((k) => descer(k.t, dados, 160)).sort((a, b) => a.c - b.c);
}

/** `verde`: onde há planta, na grade w x h; sem ele, um canteiro pode passar por objeto. */
export function lerFoto({ w, h, mascaras, prof, focal35 = null, verde = null }) {
  const L = Math.max(w, h);
  const ds = Float32Array.from(prof.dados).sort();
  const [baixo, alto] = [ds[Math.floor(ds.length * 0.01)], ds[Math.floor(ds.length * 0.9)]];
  const alcance = alto - baixo;
  const coisas = [];
  for (const m of mascaras) {
    const masc = { v: m.logits, w, h, pixels: m.pixels };
    const p = plano(masc, prof);
    const l = linhasDeNivel(m.logits, w, h).sort((a, b) => areaDoPoligono(b) - areaDoPoligono(a))[0];
    if (!p || !l) continue;
    const pol = poligono(l, 1.6);
    if (pol) coisas.push({ m, p, l, pol, pixels: m.pixels });
  }
  const centro = (q) => ({ x: (q.x - w / 2) / L, y: (q.y - h / 2) / L });
  const naBorda = (a, b) => [(q) => q.x < 1.5, (q) => q.y < 1.5, (q) => q.x > w - 1.5, (q) => q.y > h - 1.5].some((f) => f(a) && f(b));
  const linhas = [];
  for (const c of coisas) for (const s of c.pol.lados) {
    const t = Math.hypot(s.a.x - s.b.x, s.a.y - s.b.y);
    if (t < 14 || s.folga > 0.8 || naBorda(s.a, s.b)) continue;
    linhas.push({ a: centro(s.a), b: centro(s.b), peso: Math.min(1, t / 60) });
  }
  const planos = coisas.filter((c) => c.p.desvio < alcance * 0.03).map((c) => ({ ...c.p, peso: 3 * Math.sqrt(c.pixels / (w * h)), de: c }));
  return { coisas, linhas, planos, alcance, solucoes: orientar(planos, linhas, focal35, alcance, baixo), L, w, h, prof, verde };
}

/** Separa piso, coisas em pé e o resto. */
export function classificar(r) {
  const { t } = r.solucoes[0];
  const E = eixos(t);
  const f = Math.exp(t[3]);
  const B = t[4];
  for (const c of r.coisas) {
    const n = normal(c.p, f, B);
    c.graus = [esc(n, E[0]), Math.abs(esc(n, E[1])), Math.abs(esc(n, E[2]))].map((v) => Math.acos(Math.min(1, v)) / GRAU);
    c.plana = c.p.desvio < r.alcance * 0.03;
    c.tipo = c.graus[0] < 25 ? 'chao' : c.plana && Math.min(c.graus[1], c.graus[2]) < 30 ? 'parede' : 'outro';
  }
  const chao = r.coisas.filter((c) => c.tipo === 'chao').sort((a, b) => b.pixels - a.pixels)[0];
  for (const c of r.coisas) {
    if (c.tipo !== 'chao') continue;
    let [sx, sy, q] = [0, 0, 0];
    c.m.logits.forEach((v, i) => { if (v > 0) { sx += (i % r.w) + 0.5; sy += Math.floor(i / r.w) + 0.5; q += 1; } });
    const [x, y] = [(sx / q - r.w / 2) / r.L, (sy / q - r.h / 2) / r.L];
    const em = (p) => p.a * x + p.b * y + p.c - B;
    c.nivel = em(chao.p) / em(c.p); // 1 = na altura do piso principal
    if (Math.abs(c.nivel - 1) > 0.15) c.tipo = 'outro';
  }
  return r;
}

/** Reta que passa por mais pontos. Devolve a função que diz a que distância dela um ponto está. */
function pe(ps) {
  let melhor = { n: -1 };
  ps.forEach((a, i) => ps.slice(i + 1).forEach((b) => {
    const t = Math.hypot(b.x - a.x, b.y - a.y);
    if (t < 4) return;
    const d = (p) => Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / t;
    const n = ps.filter((p) => d(p) < 0.6).length + t / 1000;
    if (n > melhor.n) melhor = { n, d };
  }));
  return melhor.d ?? (() => 0);
}

/** Tira a coisa que é só um pedaço de outra maior. `parte`: a partir de que fração do tamanho dela. */
function semPedacos(lista, parte) {
  const ficam = [];
  for (const c of [...lista].sort((a, b) => b.pixels - a.pixels)) {
    const dentro = (q) => { let s = 0; c.m.logits.forEach((v, i) => { if (v > 0 && q.m.logits[i] > 0) s += 1; }); return s > 0.8 * c.pixels; };
    if (!ficam.some((q) => c.pixels > parte * q.pixels && dentro(q))) ficam.push(c);
  }
  return ficam;
}

/** Piso atrás de objetos, uma máscara (ou null) por piso. A profundidade ganha escala pelo próprio piso. */
function escondidos({ w, h, L, prof, verde }, pisos, E, f, B) {
  if (!pisos.length) return [];
  const raio = (i) => [((i % w) + 0.5 - w / 2) / L, (Math.floor(i / w) + 0.5 - h / 2) / L, f];
  const em = (v, n) => Math.min(prof.lado - 1, Math.floor(((v + 0.5) / n) * prof.lado));
  const perto = (i) => prof.dados[em(Math.floor(i / w), h) * prof.lado + em(i % w, w)] - B; // cresce com 1/distância
  const razoes = [];
  pisos[0].m.logits.forEach((v, i) => { if (v > 1) razoes.push(perto(i) / -esc(E[0], raio(i))); });
  const escala = razoes.sort((a, b) => a - b)[razoes.length >> 1];
  const na = (q, k) => ({ x: esc(E[1], q) * k, y: esc(E[2], q) * k, z: 1 + esc(E[0], q) * k });
  return esconder({
    w, h, verde, pisos: pisos.map((c) => c.m.logits),
    ponto: (i) => { const d = perto(i) / escala; return d > 0.05 ? na(raio(i), 1 / d) : null; },
    chao: (i) => { const q = raio(i); const d = -esc(E[0], q); return d > 0.03 ? na(q, 1 / d) : null; },
  });
}

/** Pontos em que a reta p + s·d cruza o polígono, em s crescente. */
function cruzamentos(pol, p, d) {
  const s = [];
  pol.forEach((a, i) => {
    const b = pol[(i + 1) % pol.length];
    const [ea, eb] = [(a.x - p.x) * d.y - (a.y - p.y) * d.x, (b.x - p.x) * d.y - (b.y - p.y) * d.x];
    if ((ea > 0) === (eb > 0)) return;
    const t = ea / (ea - eb);
    s.push((a.x + (b.x - a.x) * t - p.x) * d.x + (a.y + (b.y - a.y) * t - p.y) * d.y);
  });
  return s.sort((a, b) => a - b);
}
/**
 * O maior valor que se repete: numa calçada com canteiro é a largura livre, não a do trecho estreito.
 * Devolve o item do meio desse grupo e a parte da lista que concorda com ele, ou null.
 */
function patamar(lista, minimo) {
  const ordem = lista.map((q) => q.valor).sort((a, b) => b - a);
  for (const m of ordem) {
    const grupo = lista.filter((q) => Math.abs(q.valor / m - 1) < 0.06);
    if (grupo.length >= Math.max(3, lista.length * minimo)) return { ...grupo[grupo.length >> 1], acordo: grupo.length / lista.length };
  }
  return null;
}

/**
 * O que dá para medir na foto. Pontos voltam em pixels da grade (w x h).
 * { orientacao: [inc, giro, ln foco em lados da foto], rumo, linhas, regioes: [{ tipo, pontos, comprimentos }],
 *   vaos: [{ tipo: 'altura' | 'piso' | 'parede', a, b, valor, regiao, base? }] }; valor em alturas da
 * câmera. Piso com um pedaço atrás de objetos traz `pontos` já com ele, `vistos` sem ele e `escondido`, os
 * contornos do pedaço. `base` são dois pontos da parede rentes ao piso (regiões de parede também têm).
 */
export function proporMedidas(r) {
  const p = propor(r);
  const rumo = melhorRumo(p.regioes.filter((q) => q.tipo === 'piso'), r);
  if (rumo === null) return p;
  r.solucoes[0].t = r.solucoes[0].t.map((v, i) => (i === 2 ? rumo : v));
  return propor(classificar(r));
}

/**
 * De perto as linhas da foto confundem para que lado as paredes estão. O rumo certo é o que deixa o piso desenhado no
 * esquadro mais parecido com o que se viu, e com menos cantos. Devolve null quando o que já se tem serve.
 */
function melhorRumo(pisos, { solucoes, w, h, L }) {
  const { t } = solucoes[0];
  const nota = (graus) => {
    const E = eixos([t[0], t[1], graus * GRAU]);
    let [fora, total, cantos] = [0, 0, 0];
    for (const { pontos } of pisos) {
      const borda = pontos.map((p) => (p.x < 2 ? 'e' : p.x > w - 2 ? 'd' : p.y < 2 ? 'c' : p.y > h - 2 ? 'b' : ''));
      const ps = acertarBeira(pontos.map((p) => {
        const q = [(p.x - w / 2) / L, (p.y - h / 2) / L, Math.exp(t[3])];
        const k = -1.5 / esc(E[0], q); // uns metros: câmera na altura do peito
        return { x: esc(E[1], q) * k, y: esc(E[2], q) * k };
      }), borda);
      const limpo = tracar(ps);
      fora += diferenca(limpo, ps); total += areaDoPoligono(ps); cantos += limpo.length;
    }
    return fora / total + 0.01 * cantos;
  };
  if (!pisos.length) return null;
  const atual = t[2] / GRAU;
  const de = nota(atual);
  let melhor = { graus: atual, nota: de };
  const tentar = (graus) => { const n = nota(graus); if (n < melhor.nota) melhor = { graus, nota: n }; };
  for (let g = 3; g < 90; g += 3) tentar(atual + g);
  const perto = melhor.graus;
  for (const d of [-2, -1, 1, 2]) tentar(perto + d);
  const giro = Math.abs(((melhor.graus - atual + 45) % 90) - 45);
  return giro > 5 && melhor.nota < de - 0.02 ? melhor.graus * GRAU : null;
}

function propor(r) {
  const { w, h, L } = r;
  const { t } = r.solucoes[0];
  const E = eixos(t);
  const f = Math.exp(t[3]);
  const raio = (p) => [(p.x - w / 2) / L, (p.y - h / 2) / L, f];
  const chao = (p) => { const q = raio(p); const k = -1 / esc(E[0], q); return k > 0 && k < 60 ? q.map((v) => v * k) : null; };
  const foto = (P) => (P[2] > 0.02 ? { x: w / 2 + (P[0] * f * L) / P[2], y: h / 2 + (P[1] * f * L) / P[2] } : null);
  const borda = (p, m = 2.5) => p.x < m || p.y < m || p.x > w - m || p.y > h - m;
  const pisos = semPedacos(r.coisas.filter((c) => c.tipo === 'chao'), 0).filter((c, _, l) => c.pixels > Math.max(0.01 * w * h, 0.06 * l[0].pixels));
  /** Largura e comprimento de uma forma plana, medidos por dentro dela. */
  const atravessar = (planta, volta) => ['x', 'y'].map((eixo) => {
    const outro = eixo === 'x' ? 'y' : 'x';
    const vs = planta.map((q) => q[outro]);
    const [m0, m1] = [Math.min(...vs), Math.max(...vs)];
    const cordas = [];
    for (let k = 1; k < 40; k++) {
      const p = { [eixo]: 0, [outro]: m0 + ((m1 - m0) * k) / 40 };
      const s = cruzamentos(planta, p, { x: 0, y: 0, [eixo]: 1 });
      if (s.length !== 2) continue;
      const [a, b] = s.map((v) => volta({ ...p, [eixo]: v }));
      if (!a || !b || borda(a) || borda(b)) continue;
      cordas.push({ a, b, valor: s[1] - s[0] });
    }
    return cordas.length > 5 ? patamar(cordas, 0.2) : null;
  }).filter(Boolean);
  const comEscondido = (c, mais) => {
    if (!mais) return {};
    const maior = (m) => poligono(linhasDeNivel(m, w, h).sort((a, b) => areaDoPoligono(b) - areaDoPoligono(a))[0], 1.6)?.pontos;
    const pontos = maior(c.m.logits.map((v, i) => (mais[i] ? Math.max(v, 2) : v)));
    const escondido = linhasDeNivel(Float32Array.from(mais, (v) => (v ? 1 : -1)), w, h).filter((l) => areaDoPoligono(l) > 12);
    return pontos && escondido.length && !pontos.map(chao).includes(null) ? { pontos, vistos: c.pol.pontos, escondido } : {};
  };
  const noPiso = (p) => pisos.some((c) => {
    for (const [dx, dy] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const [x, y] = [Math.floor(p.x + dx), Math.floor(p.y + dy)];
      if (x >= 0 && y >= 0 && x < w && y < h && c.m.logits[y * w + x] > 0) return true;
    }
    return false;
  });
  const regioes = [];
  const vaos = [];
  const tapados = escondidos(r, pisos, E, f, t[4]);
  for (const c of pisos) {
    const P = c.pol.pontos.map(chao);
    if (P.includes(null)) continue;
    const i = regioes.push({ tipo: 'piso', pontos: c.pol.pontos, pixels: c.pixels, ...comEscondido(c, tapados[pisos.indexOf(c)]) }) - 1;
    const planta = P.map((q) => ({ x: esc(q, E[1]), y: esc(q, E[2]) }));
    const volta = (q) => foto(E[1].map((v, k) => v * q.x + E[2][k] * q.y - E[0][k]));
    atravessar(planta, volta).forEach((p) => vaos.push({ tipo: 'piso', regiao: i, peso: c.pixels, ...p }));
  }
  const soltas = []; // em pé, mas sem encostar no piso: janelas
  const apoiadas = [];
  for (const c of semPedacos(r.coisas.filter((q) => q.tipo === 'parede'), 0.6)) {
    const pol = c.pol.pontos;
    // Percorre a coisa de lado a lado, sempre no prumo: cada linha dá um pé e um alto.
    let colunas = [];
    const eixo = c.graus[1] < c.graus[2] ? E[2] : E[1]; // ao longo da parede
    for (let k = 0; k < 60; k++) {
      const l = c.l[Math.floor((k * c.l.length) / 60)];
      const Q = raio(l);
      const cima = foto(Q.map((v, q) => v + E[0][q] * 0.02));
      const n = Math.hypot(cima.x - l.x, cima.y - l.y);
      const d = { x: (cima.x - l.x) / n, y: (cima.y - l.y) / n };
      const s = cruzamentos(pol, l, d);
      if (s.length < 2) continue;
      const em = (v) => ({ x: l.x + d.x * v, y: l.y + d.y * v });
      const [base, alto] = [em(s[0]), em(s.at(-1))];
      const P = chao(base);
      if (!P || borda(base) || !noPiso(em(s[0] - 3))) continue;
      const q = raio(alto);
      const nn = vet(q, E[0]);
      colunas.push({ a: base, b: alto, P, ao: esc(P, eixo), valor: borda(alto) ? null : esc(vet(P, q), nn) / esc(nn, nn) });
    }
    if (colunas.length < 4) { soltas.push({ c, eixo }); continue; }
    if (c.pixels < w * h * 0.01) continue;
    // O pé é uma linha reta. Junto às laterais em pé alguns pontos escapam dela: ficam de fora.
    const fora = pe(colunas.map((q) => q.a));
    colunas = colunas.filter((q) => fora(q.a) < 0.8);
    for (const p of pol) {
      const P = chao(p);
      if (P && !borda(p) && fora(p) < 1.2) colunas.push({ a: p, P, ao: esc(P, eixo), valor: null });
    }
    colunas.sort((a, b) => a.ao - b.ao);
    // Vista quase de perfil, o pé e o prumo se confundem na foto: qualquer medida sairia errada.
    const [p0, p1, meio] = [colunas[0].a, colunas.at(-1).a, colunas.filter((q) => q.b).at(0)];
    const [vb, vp] = [[p1.x - p0.x, p1.y - p0.y], [meio.b.x - meio.a.x, meio.b.y - meio.a.y]];
    if (Math.abs(vb[0] * vp[1] - vb[1] * vp[0]) < 0.4 * Math.hypot(...vb) * Math.hypot(...vp)) continue;
    const i = regioes.push({ tipo: 'parede', pontos: pol, pixels: c.pixels, base: { a: colunas[0].a, b: colunas.at(-1).a } }) - 1;
    apoiadas.push({ c, eixo, i, ao: colunas.at(-1).ao - colunas[0].ao });
    // Subindo pela lateral em pé, várias colunas saem do mesmo pé: só vale a mais alta de cada um.
    const altas = colunas.filter((q) => q.valor > 0.05 && !colunas.some((o) => o !== q && o.valor > q.valor && Math.hypot(o.a.x - q.a.x, o.a.y - q.a.y) < 0.7));
    const p = altas.length > 3 && patamar(altas, 0.4);
    if (p) vaos.push({ tipo: 'altura', regiao: i, peso: c.pixels, ...p });
    const [e, d] = [colunas[0], colunas.at(-1)];
    const largura = d.ao - e.ao;
    if (largura > 0.05 && !borda(e.a, 5) && !borda(d.a, 5)) {
      vaos.push({ tipo: 'piso', regiao: i, peso: c.pixels, a: e.a, b: d.a, valor: Math.hypot(...d.P.map((v, k) => v - e.P[k])) });
    }
  }
  for (const { c, eixo } of soltas) {
    // Janela mede no plano da parede em que está: mesma direção e mesma profundidade no lugar dela.
    const pol = c.pol.pontos;
    const [x, y] = ['x', 'y'].map((k) => pol.reduce((s, p) => s + p[k], 0) / pol.length);
    const em = (q) => q.p.a * ((x - w / 2) / L) + q.p.b * ((y - h / 2) / L) + q.p.c - t[4];
    const dona = apoiadas.filter((q) => q.eixo === eixo && q.ao > 0.2 && Math.abs(em(q.c) / em(c) - 1) < 0.08).sort((a, b) => b.c.pixels - a.c.pixels)[0];
    if (!dona) continue;
    const { base } = regioes[dona.i];
    const A = chao(base.a);
    const u = uni(chao(base.b).map((v, k) => v - A[k]));
    const nn = vet(u, E[0]);
    const planta = pol.map((p) => { const q = raio(p); const k = esc(A, nn) / esc(q, nn); const d = q.map((v, o) => v * k - A[o]); return { x: esc(d, u), y: esc(d, E[0]) }; });
    const [xs, ys] = [planta.map((p) => p.x), planta.map((p) => p.y)];
    const caixa = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    if (Math.min(...ys) < 0.05 || areaDoPoligono(planta) < 0.75 * caixa) continue; // mancha, não janela
    const i = regioes.push({ tipo: 'vao', pontos: pol, pixels: c.pixels, base }) - 1;
    atravessar(planta, (q) => foto(A.map((v, k) => v + u[k] * q.x + E[0][k] * q.y)))
      .forEach((p) => vaos.push({ tipo: 'parede', regiao: i, base, peso: c.pixels, ...p }));
  }
  for (const q of regioes) {
    if (q.tipo !== 'piso') continue;
    const P = q.pontos.map(chao).map((v) => ({ x: esc(v, E[1]), y: esc(v, E[2]) }));
    q.area = areaDoPoligono(P);
  }
  // As mais visíveis primeiro; curtas demais na foto não servem de régua.
  const bons = vaos.filter((v) => Math.hypot(v.a.x - v.b.x, v.a.y - v.b.y) > 14).sort((a, b) => b.peso - a.peso)
    .map(({ tipo, regiao, a, b, valor, base }) => ({ tipo, regiao, a, b, valor, ...(base && { base }) }));
  return { orientacao: [t[0], t[1], t[3]], rumo: t[2], linhas: r.linhas, regioes, vaos: bons };
}
