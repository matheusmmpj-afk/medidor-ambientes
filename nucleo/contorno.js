// Da máscara (valores > 0 dentro) para polígonos: linha de nível, simplificação e retas ajustadas.

/** Linhas de nível 0 da grade, fechadas, em coordenadas da grade (centro do pixel = +0,5). */
export function linhasDeNivel(v, w, h) {
  // Uma moldura negativa fecha as formas que encostam na borda da foto.
  const em = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -4 : Math.max(-4, Math.min(4, v[y * w + x])));
  const liga = new Map(); // ponto na aresta -> próximo ponto
  const chave = (x, y, vertical) => ((y + 1) * (w + 2) + x + 1) * 2 + vertical;
  const ponto = new Map();
  const corte = (x, y, vertical) => {
    const k = chave(x, y, vertical);
    if (!ponto.has(k)) {
      const [a, b] = [em(x, y), vertical ? em(x, y + 1) : em(x + 1, y)];
      const t = a / (a - b);
      ponto.set(k, vertical ? { x: x + 0.5, y: y + t + 0.5 } : { x: x + t + 0.5, y: y + 0.5 });
    }
    return k;
  };
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const [a, b, c, d] = [em(x, y) > 0, em(x + 1, y) > 0, em(x + 1, y + 1) > 0, em(x, y + 1) > 0];
    const n = a + b * 2 + c * 4 + d * 8;
    if (n === 0 || n === 15) continue;
    const [cima, dir, baixo, esq] = [() => corte(x, y, 0), () => corte(x + 1, y, 1), () => corte(x, y + 1, 0), () => corte(x, y, 1)];
    const seg = (p, q) => liga.set(p(), q()); // dentro sempre do mesmo lado
    switch (n) {
      case 1: seg(cima, esq); break; case 2: seg(dir, cima); break; case 3: seg(dir, esq); break;
      case 4: seg(baixo, dir); break; case 5: seg(cima, esq); seg(baixo, dir); break; case 6: seg(baixo, cima); break;
      case 7: seg(baixo, esq); break; case 8: seg(esq, baixo); break; case 9: seg(cima, baixo); break;
      case 10: seg(dir, cima); seg(esq, baixo); break; case 11: seg(dir, baixo); break; case 12: seg(esq, dir); break;
      case 13: seg(cima, dir); break; case 14: seg(esq, cima); break;
    }
  }
  const linhas = [];
  while (liga.size) {
    let [k] = liga.keys();
    const l = [];
    while (liga.has(k)) { l.push(ponto.get(k)); const p = liga.get(k); liga.delete(k); k = p; }
    if (l.length > 3) linhas.push(l);
  }
  return linhas;
}

export const areaDoPoligono = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;

const longe = (p, a, b) => { const [dx, dy] = [b.x - a.x, b.y - a.y]; const l = Math.hypot(dx, dy); return l ? Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / l : Math.hypot(p.x - a.x, p.y - a.y); };

/** Douglas-Peucker em linha fechada. Devolve os índices que ficam. */
export function simplificar(l, folga) {
  const n = l.length;
  // Começa pelos dois pontos mais afastados: são cantos de verdade.
  let [i0, i1, m] = [0, 0, -1];
  for (let volta = 0; volta < 2; volta++) { m = -1; l.forEach((p, i) => { const d = Math.hypot(p.x - l[i0].x, p.y - l[i0].y); if (d > m) { m = d; i1 = i; } }); if (!volta) i0 = i1; }
  if (i0 > i1) [i0, i1] = [i1, i0];
  const ficam = new Set([i0, i1]);
  const dividir = (a, b) => {
    let [pior, onde] = [folga, -1];
    for (let i = a + 1; i < b; i++) { const d = longe(l[i % n], l[a % n], l[b % n]); if (d > pior) { pior = d; onde = i; } }
    if (onde >= 0) { ficam.add(onde % n); dividir(a, onde); dividir(onde, b); }
  };
  dividir(i0, i1);
  dividir(i1, i0 + n);
  return [...ficam].sort((a, b) => a - b);
}

/** Reta que melhor passa pelos pontos: { x, y, dx, dy } (ponto e direção). */
function reta(ps) {
  const n = ps.length;
  const x = ps.reduce((s, p) => s + p.x, 0) / n;
  const y = ps.reduce((s, p) => s + p.y, 0) / n;
  let [a, b, c] = [0, 0, 0];
  for (const p of ps) { a += (p.x - x) ** 2; b += (p.x - x) * (p.y - y); c += (p.y - y) ** 2; }
  const g = Math.atan2(2 * b, a - c) / 2;
  return { x, y, dx: Math.cos(g), dy: Math.sin(g) };
}
const cruzar = (r, s) => {
  const d = r.dx * s.dy - r.dy * s.dx;
  if (Math.abs(d) < 0.12) return null; // quase paralelas
  const t = ((s.x - r.x) * s.dy - (s.y - r.y) * s.dx) / d;
  return { x: r.x + r.dx * t, y: r.y + r.dy * t };
};

/**
 * Polígono limpo: lados viram retas ajustadas aos pontos do contorno e os cantos, o encontro delas.
 * Devolve { pontos, lados: [{ a, b, folga }] }, folga = desvio médio dos pontos até a reta.
 */
export function poligono(l, folga) {
  const n = l.length;
  const idx = simplificar(l, folga);
  if (idx.length < 3) return null;
  const trechos = idx.map((i, k) => {
    const j = idx[(k + 1) % idx.length] + (k === idx.length - 1 ? n : 0);
    const ps = [];
    // As pontas ficam arredondadas na máscara: a reta usa só o miolo.
    const sobra = Math.floor((j - i) * 0.12);
    for (let q = i + sobra; q <= j - sobra; q++) ps.push(l[q % n]);
    const r = ps.length > 3 ? reta(ps) : null;
    return { i: l[i], j: l[j % n], r, desvio: r ? Math.sqrt(ps.reduce((s, p) => s + ((p.x - r.x) * r.dy - (p.y - r.y) * r.dx) ** 2, 0) / ps.length) : folga };
  });
  const pontos = trechos.map((t, k) => {
    const antes = trechos[(k + trechos.length - 1) % trechos.length];
    const c = t.r && antes.r && cruzar(antes.r, t.r);
    return c && Math.hypot(c.x - t.i.x, c.y - t.i.y) < folga * 4 ? c : { ...t.i };
  });
  return { pontos, lados: trechos.map((t, k) => ({ a: pontos[k], b: pontos[(k + 1) % pontos.length], folga: t.desvio })) };
}
