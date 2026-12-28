// Encaixa duas fotos do mesmo lugar. Cada foto vira uma vista de cima do piso; as manchas, trincas e
// emendas do piso dizem como uma cai sobre a outra. Depois as duas câmeras são acertadas juntas.
// Medidas em alturas da câmera de cada foto; metros só depois, com uma medida real.
import { eixos } from './cenario.js';
import { linhasDeNivel, poligono } from './contorno.js';

const esc = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const N = 128; // malha da vista de cima
const M = 256; // com folga para deslizar uma sobre a outra

/** Câmera de uma foto: leva do piso (x, y) para pixels e de volta. `t` = [inclinação, giro, rumo, ln foco]. */
export function camera([inc, giro, rumo, lnf], { largura, altura }) {
  const E = eixos([inc, giro, rumo]);
  const L = Math.max(largura, altura);
  const f = Math.exp(lnf) * L;
  const levarPonto = (x, y, z) => [0, 1, 2].map((k) => E[1][k] * x + E[2][k] * y + E[0][k] * (z - 1));
  return {
    /** Coordenadas homogêneas na foto, de 0 a 1: divide as duas primeiras pela terceira. */
    projetar(x, y, z) { const P = levarPonto(x, y, z); return [(P[2] * 0.5 + (f * P[0]) / largura), P[2] * 0.5 + (f * P[1]) / altura, P[2]]; },
    /** Ponto da foto na parede em pé sobre a linha A-B do piso: { x, y, z } ou null. */
    parede(A, B, p) {
      const r = [p.x - largura / 2, p.y - altura / 2, f];
      const [rx, ry, rz] = [esc(E[1], r), esc(E[2], r), esc(E[0], r)];
      const [nx, ny] = [B.y - A.y, A.x - B.x];
      const k = (A.x * nx + A.y * ny) / (rx * nx + ry * ny);
      return k > 0 && k * f < 40 ? { x: rx * k, y: ry * k, z: 1 + rz * k } : null;
    },
    foto(x, y, z = 0) {
      const P = levarPonto(x, y, z);
      return P[2] > 0.03 ? { x: largura / 2 + (f * P[0]) / P[2], y: altura / 2 + (f * P[1]) / P[2] } : null;
    },
    piso(p) {
      const r = [p.x - largura / 2, p.y - altura / 2, f];
      const k = -1 / esc(E[0], r);
      return k > 0 && k * f < 40 ? { x: k * esc(E[1], r), y: k * esc(E[2], r) } : null;
    },
  };
}
const dentro = (x, y, ps) => {
  let d = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) if ((ps[i].y > y) !== (ps[j].y > y) && x < ps[i].x + ((ps[j].x - ps[i].x) * (y - ps[i].y)) / (ps[j].y - ps[i].y)) d = !d;
  return d;
};

// ---------- vista de cima ----------
function borrar(v, n, r) {
  const passe = (de, ao, outro) => {
    const s = new Float32Array(n * n);
    for (let a = 0; a < n; a++) {
      let soma = 0;
      for (let b = -r; b < n; b++) {
        if (b + r < n) soma += de[a * outro + (b + r) * ao];
        if (b - r - 1 >= 0) soma -= de[a * outro + (b - r - 1) * ao];
        if (b >= 0) s[a * outro + b * ao] = soma / (2 * r + 1);
      }
    }
    return s;
  };
  return passe(passe(v, 1, n), n, 1);
}
/** Piso visto de cima, sem a luz geral: só o desenho dele. `volta(x, y)`: metros da malha -> piso da foto. */
function tapete(f, cam, n, volta) {
  const luz = new Float32Array(n * n);
  const vale = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = volta(i, j);
    const p = cam.foto(q.x, q.y);
    if (!p || p.x < 1 || p.y < 1 || p.x > f.largura - 2 || p.y > f.altura - 2 || !f.pisos.some((s) => dentro(p.x, p.y, s))) continue;
    const [px, py] = [p.x - 0.5, p.y - 0.5]; // o valor de um pixel é o do meio dele
    const [x, y] = [Math.floor(px), Math.floor(py)];
    const [u, v] = [px - x, py - y];
    const o = y * f.largura + x;
    luz[j * n + i] = Math.log(16 + (f.luz[o] * (1 - u) + f.luz[o + 1] * u) * (1 - v) + (f.luz[o + f.largura] * (1 - u) + f.luz[o + f.largura + 1] * u) * v);
    vale[j * n + i] = 1;
  }
  const media = (r) => { const [a, b] = [borrar(luz, n, r), borrar(vale, n, r)]; return a.map((q, k) => (b[k] > 1e-6 ? q / b[k] : 0)); };
  const [perto, longe] = [media(1), media(Math.round(n / 14))];
  return { vale, desenho: luz.map((_, k) => (vale[k] ? Math.max(-0.4, Math.min(0.4, perto[k] - longe[k])) : 0)) };
}

// ---------- correlação por Fourier ----------
const COS = Float64Array.from({ length: M / 2 }, (_, k) => Math.cos((2 * Math.PI * k) / M));
const SEN = Float64Array.from({ length: M / 2 }, (_, k) => Math.sin((2 * Math.PI * k) / M));
const TROCA = Uint16Array.from({ length: M }, (_, i) => { let r = 0; for (let b = 1; b < M; b <<= 1) r = (r << 1) | (i & b ? 1 : 0); return r; });
function trocar(v, p, q) { const t = v[p]; v[p] = v[q]; v[q] = t; }
/** Transformada das linhas (`ao` = 1, `entre` = M) ou das colunas (o contrário), só das `quantas` primeiras. */
function fftDe(re, im, inv, colunas, quantas) {
  // Nas colunas, cada passo anda pela linha inteira antes de descer: na ordem da memória é bem mais rápido.
  const [ao, entre] = colunas ? [M, 1] : [1, M];
  for (let i = 0; i < M; i++) {
    const j = TROCA[i];
    if (i < j) for (let c = 0; c < quantas; c++) { const [p, q] = [i * ao + c * entre, j * ao + c * entre]; trocar(re, p, q); trocar(im, p, q); }
  }
  for (let t = 2; t <= M; t <<= 1) {
    const m = t >> 1;
    const passo = M / t;
    const bloco = (ini, fim) => {
      for (let i = 0; i < M; i += t) for (let k = 0; k < m; k++) {
        const c = COS[k * passo];
        const s = inv ? SEN[k * passo] : -SEN[k * passo];
        let p = (i + k) * ao + ini * entre;
        let q = (i + k + m) * ao + ini * entre;
        for (let n = ini; n < fim; n++) {
          const a = re[q] * c - im[q] * s;
          const b = re[q] * s + im[q] * c;
          re[q] = re[p] - a; im[q] = im[p] - b; re[p] += a; im[p] += b;
          p += entre; q += entre;
        }
      }
    };
    if (colunas) bloco(0, quantas); else for (let l = 0; l < quantas; l++) bloco(l, l + 1);
  }
}
/** `linhas`: as de baixo estão vazias e não precisam de conta. */
function fft2(re, im, inv = false, linhas = M) {
  fftDe(re, im, inv, false, linhas);
  fftDe(re, im, inv, true, M);
}
/** Espectros de desenho, máscara e desenho ao quadrado, dois a dois em cada transformada. */
function espectros({ desenho, vale }) {
  const novo = () => new Float64Array(M * M);
  const par = (a, b) => {
    const [re, im] = [novo(), novo()];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { re[j * M + i] = a[j * N + i]; if (b) im[j * M + i] = b[j * N + i]; }
    fft2(re, im, false, N);
    return [re, im];
  };
  const [zr, zi] = par(desenho, vale);
  const [ar, ai, br, bi] = [novo(), novo(), novo(), novo()];
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const [k, o] = [j * M + i, ((M - j) % M) * M + ((M - i) % M)];
    ar[k] = (zr[k] + zr[o]) / 2; ai[k] = (zi[k] - zi[o]) / 2;
    br[k] = (zi[k] + zi[o]) / 2; bi[k] = (zr[o] - zr[k]) / 2;
  }
  return { d: [ar, ai], v: [br, bi], q: par(desenho.map((x) => x * x), null) };
}
/** Correlação dos dois tapetes em todos os deslocamentos; só conta onde os dois têm piso. */
function deslizar(A, B, minimo) {
  // Dois resultados reais por transformada inversa: re = a, im = b.
  const juntas = ([ar, ai], [br, bi], [cr, ci], [er, ei]) => {
    const [re, im] = [new Float64Array(M * M), new Float64Array(M * M)];
    for (let k = 0; k < M * M; k++) {
      const [x, y] = [ar[k] * br[k] + ai[k] * bi[k], ai[k] * br[k] - ar[k] * bi[k]];
      const [u, v] = [cr[k] * er[k] + ci[k] * ei[k], ci[k] * er[k] - cr[k] * ei[k]];
      re[k] = x - v; im[k] = y + u;
    }
    fft2(re, im, true);
    for (let k = 0; k < M * M; k++) { re[k] /= M * M; im[k] /= M * M; }
    return [re, im];
  };
  const [n, ab] = juntas(A.v, B.v, A.d, B.d);
  const [a, b] = juntas(A.d, B.v, A.v, B.d);
  const [aa, bb] = juntas(A.q, B.v, A.v, B.q);
  const saida = new Float32Array(M * M).fill(-1);
  for (let k = 0; k < M * M; k++) {
    if (n[k] < minimo) continue;
    const [va, vb] = [aa[k] - (a[k] * a[k]) / n[k], bb[k] - (b[k] * b[k]) / n[k]];
    // Pouca sobreposição acerta por acaso: a nota encolhe com o tamanho dela.
    if (va > 1e-6 * n[k] && vb > 1e-6 * n[k]) saida[k] = ((ab[k] - (a[k] * b[k]) / n[k]) / Math.sqrt(va * vb)) * Math.sqrt(1 - minimo / (2 * n[k]));
  }
  return saida;
}

const girar = (T, q) => ({ x: T.escala * (q.x * Math.cos(T.giro) - q.y * Math.sin(T.giro)) + T.x, y: T.escala * (q.x * Math.sin(T.giro) + q.y * Math.cos(T.giro)) + T.y });
export const levar = girar;
/** O encaixe ao contrário: da primeira foto para a segunda. */
export function inverter(T) {
  const V = { escala: 1 / T.escala, giro: -T.giro, x: 0, y: 0 };
  const o = girar(V, T);
  return { ...V, x: -o.x, y: -o.y };
}
/** O desenho comum é o da foto que não se move. */
export const IGUAL = Object.freeze({ escala: 1, giro: 0, x: 0, y: 0 });
/** Primeiro `B`, depois `A`. */
export const compor = (A, B) => ({ escala: A.escala * B.escala, giro: A.giro + B.giro, ...girar(A, B) });
const caixa = (f, cam) => {
  const ps = f.pisos.flat().map((p) => cam.piso(p)).filter(Boolean);
  const [xs, ys] = [ps.map((p) => p.x), ps.map((p) => p.y)];
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, lado: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) };
};

/** Procura o encaixe em todos os giros de 90°, tamanhos e deslocamentos. Melhores primeiro. */
function procurar(a, b, ca, cb) {
  const [qa, qb] = [caixa(a, ca), caixa(b, cb)];
  const m = (Math.max(qa.lado, 1) * 1.05) / N;
  const A = tapete(a, ca, N, (i, j) => ({ x: qa.x + (i - N / 2) * m, y: qa.y + (j - N / 2) * m }));
  const EA = espectros(A);
  const cheios = A.vale.reduce((s, v) => s + v, 0);
  const achados = [];
  for (let e = -8; e <= 8; e++) {
    const escala = 1.06 ** e; // altura de uma câmera em relação à outra
    for (let k = 0; k < 4; k++) {
      const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k];
      const B = tapete(b, cb, N, (i, j) => { const [x, y] = [((i - N / 2) * m) / escala, ((j - N / 2) * m) / escala]; return { x: qb.x + x * c + y * s, y: qb.y - x * s + y * c }; });
      const nb = B.vale.reduce((t, v) => t + v, 0);
      const r = deslizar(EA, espectros(B), 0.3 * Math.min(cheios, nb));
      for (let vez = 0; vez < 2; vez++) {
        let o = 0;
        for (let i = 1; i < r.length; i++) if (r[i] > r[o]) o = i;
        if (r[o] <= 0) break;
        const [dx, dy] = [((o % M) + M / 2) % M - M / 2, (Math.floor(o / M) + M / 2) % M - M / 2];
        const T = { escala, giro: (k * Math.PI) / 2, x: 0, y: 0 };
        const g = girar(T, qb);
        T.x = qa.x + dx * m - g.x; T.y = qa.y + dy * m - g.y;
        achados.push({ T, nota: r[o] });
        for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) r[((((o % M) + i + M) % M) + ((Math.floor(o / M) + j + M) % M) * M)] = -1;
      }
    }
  }
  achados.sort((p, q) => q.nota - p.nota);
  return { achados, centro: qb, m };
}

// ---------- ajuste fino ----------
/** Pares de pontos do piso iguais nas duas fotos, achados por pedacinhos da vista de cima. */
function casar(a, b, ca, cb, T, raio) {
  const n = 256;
  const qa = caixa(a, ca);
  const m = (Math.max(qa.lado, 1) * 1.05) / n;
  const V = inverter(T);
  const ponto = (i, j) => ({ x: qa.x + (i - n / 2) * m, y: qa.y + (j - n / 2) * m });
  const A = tapete(a, ca, n, ponto);
  const B = tapete(b, cb, n, (i, j) => girar(V, ponto(i, j)));
  const W = 9;
  // Somas corridas de B: quantos valem, o desenho e o quadrado dele em qualquer quadrado de uma vez.
  const somas = [B.vale, B.desenho, B.desenho.map((v) => v * v)].map((v) => {
    const c = new Float64Array((n + 1) * (n + 1));
    for (let j = 0; j < n; j++) for (let i = 0, linha = 0; i < n; i++) { linha += v[j * n + i]; c[(j + 1) * (n + 1) + i + 1] = c[j * (n + 1) + i + 1] + linha; }
    return c;
  });
  const L = 2 * W + 1;
  const q = L * L;
  const soma = (c, x, y) => c[(y + L) * (n + 1) + x + L] - c[y * (n + 1) + x + L] - c[(y + L) * (n + 1) + x] + c[y * (n + 1) + x];
  const pedaco = new Float64Array(q); // o de A, já sem a média
  /** Guarda o pedaço de A em volta de (i, j) e devolve a variação dele; 0 se não serve. */
  const pegar = (i, j) => {
    let media = 0;
    for (let y = -W, o = 0; y <= W; y++) for (let x = -W; x <= W; x++, o++) { const k = (j + y) * n + i + x; if (!A.vale[k]) return 0; media += pedaco[o] = A.desenho[k]; }
    media /= q;
    let va = 0;
    for (let o = 0; o < q; o++) { pedaco[o] -= media; va += pedaco[o] * pedaco[o]; }
    return va / q < 4e-5 ? 0 : va;
  };
  const nota = (i, j, u, v, va) => {
    const [x, y] = [i + u - W, j + v - W];
    if (soma(somas[0], x, y) < q - 0.5) return -1;
    const sb = soma(somas[1], x, y);
    const vb = soma(somas[2], x, y) - (sb * sb) / q;
    if (vb / q < 4e-5) return -1;
    let ab = 0;
    for (let l = 0, o = 0; l < L; l++) for (let k = (y + l) * n + x, f = k + L; k < f; k++, o++) ab += pedaco[o] * B.desenho[k];
    return ab / Math.sqrt(va * vb);
  };
  /** Um pedaço só com uma linha reta desliza ao longo dela sem mudar: não serve de marca. */
  const marca = (i, j) => {
    let [xx, xy, yy] = [0, 0, 0];
    for (let y = -W; y <= W; y++) for (let x = -W; x <= W; x++) {
      const k = (j + y) * n + i + x;
      if (!A.vale[k - 1] || !A.vale[k + 1] || !A.vale[k - n] || !A.vale[k + n]) continue;
      const [gx, gy] = [A.desenho[k + 1] - A.desenho[k - 1], A.desenho[k + n] - A.desenho[k - n]];
      xx += gx * gx; xy += gx * gy; yy += gy * gy;
    }
    const [meia, raiz] = [(xx + yy) / 2, Math.hypot((xx - yy) / 2, xy)];
    return meia - raiz > 0.06 * (meia + raiz);
  };
  const pares = [];
  const R = raio;
  for (let j = W + R; j < n - W - R; j += 9) for (let i = W + R; i < n - W - R; i += 9) {
    if (!A.vale[j * n + i] || !marca(i, j)) continue;
    const va = pegar(i, j);
    if (!va) continue;
    let melhor = { s: -1 };
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const s = nota(i, j, u, v, va); if (s > melhor.s) melhor = { s, u, v }; }
    if (melhor.s < 0.55 || Math.abs(melhor.u) === R || Math.abs(melhor.v) === R) continue;
    const meio = (l, r) => { const d = l + r - 2 * melhor.s; return d < 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0; };
    const u = melhor.u + meio(nota(i, j, melhor.u - 1, melhor.v, va), nota(i, j, melhor.u + 1, melhor.v, va));
    const v = melhor.v + meio(nota(i, j, melhor.u, melhor.v - 1, va), nota(i, j, melhor.u, melhor.v + 1, va));
    const [P, Q] = [ponto(i, j), girar(V, ponto(i + u, j + v))];
    pares.push({ a: ca.foto(P.x, P.y), b: cb.foto(Q.x, Q.y), peso: melhor.s });
  }
  return { pares, m };
}

function resolver(H, g) {
  const m = H.map((l, i) => [...l, g[i]]);
  for (let c = 0; c < m.length; c++) {
    let p = c;
    for (let i = c + 1; i < m.length; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i;
    [m[c], m[p]] = [m[p], m[c]];
    for (let i = 0; i < m.length; i++) if (i !== c) { const f = m[i][c] / m[c][c]; for (let j = c; j <= m.length; j++) m[i][j] -= f * m[c][j]; }
  }
  return m.map((l, i) => l[m.length] / l[i]);
}
/** Acerta juntas a posição das duas câmeras e o encaixe: os pares têm de cair no mesmo lugar do piso. */
function acertar(a, b, T, pares, folga) {
  const x0 = [...a.t, ...b.t, Math.log(T.escala), T.giro, T.x, T.y];
  const mesmaLente = (a.lente ?? null) === (b.lente ?? null) && Math.abs(a.t[3] - b.t[3]) < 0.2;
  const reto = Math.round(T.giro / (Math.PI / 2)) * (Math.PI / 2); // as duas fotos já estão no esquadro do lugar
  // `firme`: a câmera de `a` já foi acertada com outra foto e não sai do lugar.
  const solta = [...(a.firme ? [1e-4, 1e-4, 1e-4, 1e-4] : [0.03, 0.03, 0.02, a.lente ? 0.03 : 0.06]), 0.03, 0.03, 0.02, b.lente ? 0.03 : 0.06];
  const de = (x) => ({ escala: Math.exp(x[8]), giro: x[9], x: x[10], y: x[11] });
  const residuos = (x) => {
    const [ca, cb, E] = [camera(x.slice(0, 4), a), camera(x.slice(4, 8), b), de(x)];
    const r = solta.map((s, i) => (x[i] - x0[i]) / s);
    // Quinas e batentes continuam no prumo e no esquadro: sem isto, o piso sozinho deixaria inclinar.
    for (const [f, o] of [[a, 0], [b, 4]]) {
      const E3 = eixos(x.slice(o, o + 3));
      const lente = Math.exp(x[o + 3]);
      for (const { a: p, b: q, peso } of f.linhas ?? []) {
        const n = [p.y * lente - lente * q.y, lente * q.x - p.x * lente, p.x * q.y - p.y * q.x];
        const e = Math.min(...E3.map((v) => Math.abs(esc(n, v)))) / Math.hypot(...n) / 0.007;
        r.push((2 * peso * e) / Math.sqrt(1 + e * e));
      }
    }
    r.push((x[9] - reto) / 0.02);
    if (mesmaLente) r.push((x[3] - x[7]) / 0.005); // o piso sozinho confunde lente com altura da câmera
    for (const p of pares) {
      const [P, Q] = [ca.piso(p.a), cb.piso(p.b)];
      if (!P || !Q) { r.push(9, 9); continue; }
      const q = girar(E, Q);
      const e = [(q.x - P.x) / folga, (q.y - P.y) / folga];
      const w = p.peso / Math.sqrt(1 + (e[0] ** 2 + e[1] ** 2) / 9); // par errado pesa pouco
      r.push(e[0] * w, e[1] * w);
    }
    return r;
  };
  const custo = (r) => r.reduce((s, v) => s + v * v, 0);
  let x = x0;
  let r = residuos(x);
  let amor = 1e-3;
  for (let volta = 0; volta < 25; volta++) {
    const J = x.map((_, i) => { const y = [...x]; y[i] += 1e-5; return residuos(y).map((v, k) => (v - r[k]) / 1e-5); });
    const H = J.map((p, i) => J.map((q, k) => p.reduce((s, v, o) => s + v * q[o], 0) * (i === k ? 1 + amor : 1) + (i === k ? 1e-9 : 0)));
    const d = resolver(H, J.map((p) => -p.reduce((s, v, o) => s + v * r[o], 0)));
    const y = x.map((v, i) => v + d[i]);
    const ry = residuos(y);
    if (custo(ry) < custo(r)) { const ganho = custo(r) - custo(ry); x = y; r = ry; amor = Math.max(1e-6, amor / 5); if (ganho < 1e-5) break; } else { amor *= 8; if (amor > 1e6) break; }
  }
  const E = de(x);
  const [ca, cb] = [camera(x.slice(0, 4), a), camera(x.slice(4, 8), b)];
  const erros = pares.map((p) => { const [P, Q] = [ca.piso(p.a), cb.piso(p.b)]; if (!P || !Q) return 9; const q = girar(E, Q); return Math.hypot(q.x - P.x, q.y - P.y); });
  return { a: x.slice(0, 4), b: x.slice(4, 8), T: E, erros };
}

/**
 * `a`, `b`: { luz (cinza, largura x altura), largura, altura, pisos: [contornos em pixels], t: [inclinação,
 * giro, rumo, ln foco], linhas (de cenario.js), lente (equivalente em 35 mm, ou null) }. `pontos`: [{ a, b }], pelo menos 2 pontos do piso iguais nas duas
 * fotos, quando a pessoa mostrou; sem eles o encaixe é procurado. `a.firme`: a posição de `a` não muda.
 * Devolve { a, b (posições acertadas), T (do piso de b para o de a), pares, erro, nota } ou null.
 */
export function juntar(a, b, pontos = null) {
  let [ca, cb] = [camera(a.t, a), camera(b.t, b)];
  let tentativas;
  if (pontos) {
    const [P, Q] = [pontos.map((p) => ca.piso(p.a)), pontos.map((p) => cb.piso(p.b))];
    if (P.includes(null) || Q.includes(null)) return null;
    const [u, v] = [{ x: P[1].x - P[0].x, y: P[1].y - P[0].y }, { x: Q[1].x - Q[0].x, y: Q[1].y - Q[0].y }];
    const T = { escala: Math.hypot(u.x, u.y) / Math.hypot(v.x, v.y), giro: Math.atan2(u.y, u.x) - Math.atan2(v.y, v.x), x: 0, y: 0 };
    if (!(T.escala > 0.2 && T.escala < 5)) return null;
    const g = girar(T, Q[0]);
    T.x = P[0].x - g.x; T.y = P[0].y - g.y;
    tentativas = [{ T, nota: null }];
  } else tentativas = procurar(a, b, ca, cb).achados;
  const saidas = [];
  const meio = caixa(b, cb);
  const mesmo = (S, T) => { // o mesmo encaixe, a menos do ajuste fino
    const [p, q] = [girar(S, meio), girar(T, meio)];
    return Math.abs(Math.log(S.escala / T.escala)) < 0.15 && Math.cos(S.giro - T.giro) > 0.9 && Math.hypot(p.x - q.x, p.y - q.y) < 0.06 * S.escala * meio.lado;
  };
  let feitas = 0;
  for (const { T, nota } of tentativas) {
    if (feitas === 5 || nota < 0.6 * tentativas[0].nota) break;
    if (saidas.some((s) => mesmo(s.T, T))) continue;
    feitas += 1;
    let r = { a: a.t, b: b.t, T };
    let pares = [];
    let folga = 0;
    [ca, cb] = [camera(a.t, a), camera(b.t, b)];
    for (const raio of [12, 6, 4]) {
      const c = casar(a, b, ca, cb, r.T, raio);
      if (c.pares.length < 12) { pares = []; break; }
      ({ pares, m: folga } = c);
      r = acertar(a, b, r.T, pares, folga);
      [ca, cb] = [camera(r.a, a), camera(r.b, b)];
    }
    if (!pares.length) { if (pontos) saidas.push({ a: a.t, b: b.t, T, pares: 0, erro: null, nota }); continue; }
    const bons = r.erros.filter((e) => e < 2.5 * folga).length;
    saidas.push({ a: r.a, b: r.b, T: r.T, pares: bons, erro: [...r.erros].sort((p, q) => p - q)[r.erros.length >> 1], nota });
  }
  const melhor = saidas.sort((p, q) => q.pares - p.pares)[0];
  if (pontos || !melhor) return melhor ?? null;
  // Ladrilho igual encaixa também um ladrilho para o lado: na dúvida, quem decide é a pessoa.
  const duvida = saidas.some((s) => !mesmo(s.T, melhor.T) && s.pares > 0.6 * melhor.pares);
  return melhor.pares >= 25 && !duvida ? melhor : null;
}

// ---------- somar as áreas ----------
/** Distância até a borda do contorno, positiva dentro. */
function fundo(x, y, ps) {
  let d = Infinity;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const [ax, ay, dx, dy] = [ps[j].x, ps[j].y, ps[i].x - ps[j].x, ps[i].y - ps[j].y];
    const s = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(x - ax - dx * s, y - ay - dy * s));
  }
  return dentro(x, y, ps) ? d : -d;
}
const area = (ps) => Math.abs(ps.reduce((s, a, i) => { const b = ps[(i + 1) % ps.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;

/**
 * Pisos de várias fotos no mesmo desenho -> grupos que são o mesmo piso. `lista`: [{ foto, pontos }].
 * Devolve [[índices]].
 */
export function agruparPisos(lista) {
  const grupo = lista.map((_, i) => i);
  const raiz = (i) => (grupo[i] === i ? i : raiz(grupo[i]));
  lista.forEach((a, i) => lista.forEach((b, j) => {
    if (j <= i || a.foto === b.foto) return;
    const menor = area(a.pontos) < area(b.pontos) ? a : b;
    const outro = menor === a ? b : a;
    const [xs, ys] = [menor.pontos.map((p) => p.x), menor.pontos.map((p) => p.y)];
    const [x0, y0, w, h] = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    let [n, juntos] = [0, 0];
    for (let v = 0.5; v < 30; v++) for (let u = 0.5; u < 30; u++) {
      const [x, y] = [x0 + (w * u) / 30, y0 + (h * v) / 30];
      if (dentro(x, y, menor.pontos)) { n += 1; if (dentro(x, y, outro.pontos)) juntos += 1; }
    }
    if (juntos > 0.25 * n) grupo[raiz(i)] = raiz(j); // pisos vizinhos mal se tocam; o trecho comum não pode contar duas vezes
  }));
  const mapa = new Map();
  lista.forEach((_, i) => mapa.set(raiz(i), [...(mapa.get(raiz(i)) ?? []), i]));
  return [...mapa.values()];
}

/**
 * Um contorno só para o mesmo piso visto de mais de uma foto, em metros. Onde as bordas quase concordam,
 * fica a do meio; onde uma foto não vê (atrás de um muro, fora do quadro), vale a outra.
 */
export function somarPiso(partes) {
  if (partes.length === 1) return partes[0].pontos;
  const todos = partes.flatMap((p) => p.pontos);
  const [xs, ys] = [todos.map((p) => p.x), todos.map((p) => p.y)];
  const [x0, y0] = [Math.min(...xs) - 0.1, Math.min(...ys) - 0.1];
  const m = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0, 0.5) / 180;
  const [w, h] = [Math.ceil((Math.max(...xs) - x0 + 0.1) / m), Math.ceil((Math.max(...ys) - y0 + 0.1) / m)];
  const v = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const f = new Map();
    for (const p of partes) f.set(p.foto, Math.max(f.get(p.foto) ?? -Infinity, fundo(x0 + (i + 0.5) * m, y0 + (j + 0.5) * m, p.pontos)));
    const alto = Math.max(...f.values());
    let [puxa, peso] = [0, -1]; // cada foto que quase concorda com a mais funda puxa a borda; a própria não conta
    for (const d of f.values()) { const s = 1 - Math.max(0, Math.min(1, (alto - d - 0.12) / 0.25)); puxa += s * (d - alto); peso += s; }
    v[j * w + i] = (alto + puxa / (1 + Math.max(1, peso))) / m;
  }
  const l = linhasDeNivel(v, w, h).sort((a, b) => area(b) - area(a))[0];
  const p = l && poligono(l, Math.max(1, 0.035 / m));
  return p ? p.pontos.map((q) => ({ x: x0 + q.x * m, y: y0 + q.y * m })) : partes[0].pontos;
}
