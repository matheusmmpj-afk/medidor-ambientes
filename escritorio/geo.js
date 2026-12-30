const Geo = (() => {
  const T = window.THREE;
  const junta = (p, n) => { for (let i = 0; i < p.length; i += 9) { const a = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]], b = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]], m = k => n[i + k] + n[i + 3 + k] + n[i + 6 + k];
    if ((a[1] * b[2] - a[2] * b[1]) * m(0) + (a[2] * b[0] - a[0] * b[2]) * m(1) + (a[0] * b[1] - a[1] * b[0]) * m(2) < 0) for (const v of [p, n]) for (let k = 0; k < 3; k++) { const t = v[i + 3 + k]; v[i + 3 + k] = v[i + 6 + k]; v[i + 6 + k] = t; } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n), 3)); return g; };
  let sem = 7; const rnd = () => { sem = sem + 0x6D2B79F5 | 0; let t = Math.imul(sem ^ sem >>> 15, 1 | sem); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const entre = (a, b) => a + rnd() * (b - a);

  let simples = false;
  function caixa(w, h, d, r = Math.min(.035, Math.min(w, h, d) * .22)) {
    if (Math.min(w, h, d) < (simples ? .16 : .045)) return new T.BoxGeometry(w, h, d);
    const M = [w / 2, h / 2, d / 2], p = [], n = [];
    const v = (e, s) => M.map((m, i) => s[i] * (i === e ? m : m - r)), N = (e, s) => [0, 1, 2].map(i => i === e ? s[e] : 0);
    const tri = (...q) => { for (const [e, s] of q) { p.push(...v(e, s)); n.push(...N(e, s)); } }, S = [-1, 1];
    for (let e = 0; e < 3; e++) { const a = (e + 1) % 3, b = (e + 2) % 3; for (const s of S) { const c = (x, y) => { const o = []; o[e] = s; o[a] = x; o[b] = y; return [e, o]; }; tri(c(-1, -1), c(1, -1), c(1, 1)); tri(c(-1, -1), c(1, 1), c(-1, 1)); } }
    for (let e = 0; e < 3; e++) { const a = (e + 1) % 3, b = (e + 2) % 3; for (const x of S) for (const y of S) { const c = (f, z) => { const o = []; o[e] = z; o[a] = x; o[b] = y; return [f, o]; }; tri(c(a, -1), c(b, -1), c(b, 1)); tri(c(a, -1), c(b, 1), c(a, 1)); } }
    for (const x of S) for (const y of S) for (const z of S) tri([0, [x, y, z]], [1, [x, y, z]], [2, [x, y, z]]);
    return junta(p, n);
  }
  function torno(perfil, lados = 20, suave = false) { if (simples) lados = Math.max(8, Math.round(lados * .6));
    const k = perfil.length - 1, seg = [];
    for (let i = 0; i < k; i++) { const dr = perfil[i + 1][0] - perfil[i][0], dy = perfil[i + 1][1] - perfil[i][1], l = Math.hypot(dr, dy) || 1; seg.push({ n: [dy / l, -dr / l], l }); }
    const maior = Math.max(...seg.map(s => s.l)), p = [], n = [];
    const media = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    const ponta = seg.map((s, i) => suave ? [i ? media(seg[i - 1].n, s.n) : s.n, i < k - 1 ? media(s.n, seg[i + 1].n) : s.n] : s.l < maior * .2 && i && i < k - 1 ? [seg[i - 1].n, seg[i + 1].n] : [s.n, s.n]);
    for (let j = 0; j < lados; j++) {
      const a = j / lados * Math.PI * 2, b = (j + 1) / lados * Math.PI * 2, P = (q, t) => [Math.cos(t) * q[0], q[1], Math.sin(t) * q[0]], N = (m, t) => [Math.cos(t) * m[0], m[1], Math.sin(t) * m[0]];
      for (let i = 0; i < k; i++) { const q = perfil[i], r = perfil[i + 1], [m, o] = ponta[i]; for (const [c, t, z] of [[q, a, m], [r, a, o], [r, b, o], [q, a, m], [r, b, o], [q, b, m]]) { p.push(...P(c, t)); n.push(...N(z, t)); } }
    }
    return junta(p, n);
  }
  function cilindro(r1, r2, h, lados) {
    const b = Math.min(.03, Math.min(r1 || r2, r2, h) * .22);
    if (r1 < .07 || h < .05) return new T.CylinderGeometry(r1, r2, h, r2 < .1 ? Math.min(lados, 10) : lados);
    return torno([[0, -h / 2], [r2 - b, -h / 2], [r2, -h / 2 + b], [r1, h / 2 - b], [r1 - b, h / 2], [0, h / 2]], lados);
  }
  const V = a => new T.Vector3(...a);
  const tubo = (pts, r, seg = 24, lados = 8) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(V)), seg, r, lados, false);
  function setor(r1, r2, a0, a1, h, bis = .025) {
    const s = new T.Shape(); s.absarc(0, 0, r2, a0, a1, false); s.absarc(0, 0, r1, a1, a0, true); s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: h - bis * 2, bevelEnabled: bis > 0, bevelThickness: bis, bevelSize: bis, bevelSegments: 2, curveSegments: 28 }); g.translate(0, 0, bis); g.rotateX(-Math.PI / 2); return g;
  }
  function engrenagem(r, dentes, h, furo) {
    const s = new T.Shape(), n = dentes * 4; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = i % 4 < 2 ? r : r * .86; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } s.closePath();
    const f = new T.Path(); f.absarc(0, 0, furo, 0, Math.PI * 2, true); s.holes.push(f);
    return new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: .02, bevelSize: .02, bevelSegments: 1, curveSegments: 20 });
  }
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  function ruido(x, y) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; }
  const fbm = (x, y) => ruido(x, y) * .55 + ruido(x * 2.1 + 9, y * 2.1) * .3 + ruido(x * 4.3, y * 4.3 + 5) * .15;
  function terreno(w, d, alt, passo = .28) { if (simples) passo *= 1.6;
    const g = new T.PlaneGeometry(w, d, Math.round(w / passo), Math.round(d / passo)); g.rotateX(-Math.PI / 2); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), b = Math.min(1, Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)) / .8); p.setY(i, Math.max(0, fbm(x * .9 + 20, z * .9 + 7) - .3) * alt * b); }
    g.computeVertexNormals(); return g;
  }
  function pedra(r) { const g = new T.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = .75 + hash(Math.round(x * 90) + r * 13, Math.round(y * 90 + z * 170)) * .45; p.setXYZ(i, x * k, y * k * .7, z * k); } g.computeVertexNormals(); return g; }
  function moita(r) {
    const q = new T.IcosahedronGeometry(r, simples ? 2 : 4), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, k = .78 + fbm(x * 2.6 + z * 1.7 + 30, y * 2.6 - z * 1.3 + r * 40) * .42 + ruido(x * 9 + z * 6 + 50, y * 9 + z * 5 + 50) * .13; p.setXYZ(i, x * r * k, y * r * k * .85, z * r * k); }
    q.computeVertexNormals(); return q;
  }
  function folha(comp, larg, curva) {
    const p = [], n = 7; const q = t => { const a = t * curva; return [Math.sin(a) * comp * t * .8, Math.cos(a * .8) * comp * t]; };
    for (let i = 0; i < n; i++) { const [x0, y0] = q(i / n), [x1, y1] = q((i + 1) / n), w0 = larg * Math.sin(Math.PI * (.12 + .88 * i / n)), w1 = larg * Math.sin(Math.PI * (.12 + .88 * (i + 1) / n)); for (const e of [.012, -.012]) { const o = e; p.push(x0 + o, y0, -w0, x1 + o, y1, -w1, x1 + o, y1, w1, x0 + o, y0, -w0, x1 + o, y1, w1, x0 + o, y0, w0); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); g.computeVertexNormals(); const N = g.attributes.normal; for (let i = 0; i < N.count; i++) if (i % 12 > 5) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); return g;
  }
  function galhada(r, h, pontas) {
    const p = []; for (let i = 0; i < pontas * 2; i++) { const P = k => { const a = k / (pontas * 2) * Math.PI * 2, q = r * (k % 2 ? .74 : 1) * (.92 + hash(k % (pontas * 2), r * 9) * .16); return [Math.cos(a) * q, k % 2 ? .1 * h : 0, Math.sin(a) * q]; }, a = P(i), b = P(i + 1); p.push(0, h, 0, ...b, ...a, ...a, ...b, 0, h * .22, 0); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); g.computeVertexNormals(); return g;
  }
  function tufo(n) {
    const p = []; for (let i = 0; i < n; i++) { const a = i * 2.4 + entre(0, .6), r = entre(0, .07), c = Math.cos(a), s = Math.sin(a), h = entre(.16, .3), t = entre(.05, .15), w = .013, x = c * r, z = s * r, P = (l, q, y) => [x + c * q - s * l, y, z + s * q + c * l]; p.push(...P(-w, 0, 0), ...P(w, 0, 0), ...P(w * .7, t * .35, h * .6), ...P(-w, 0, 0), ...P(w * .7, t * .35, h * .6), ...P(-w * .7, t * .35, h * .6), ...P(-w * .7, t * .35, h * .6), ...P(w * .7, t * .35, h * .6), ...P(0, t, h)); }
    const g = new T.BufferGeometry(), q = new Float32Array(p.length); for (let i = 0; i < q.length; i += 3) { q[i + 1] = 1; } g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new T.BufferAttribute(q, 3)); return g;
  }
  function lingote(w, h, d) { const g = caixa(w, h, d, .02), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 - (p.getY(i) / h + .5) * .24; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); return g; }
  return { simplifica(v) { simples = v; }, tufo, lingote, caixa, torno, cilindro, tubo, setor, engrenagem, terreno, pedra, moita, folha, galhada, fbm, rnd, entre };
})();
