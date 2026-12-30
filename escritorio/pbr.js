const Pbr = (() => {
  const T = window.THREE; let N = 256;
  const TAB = new Float32Array(4096); { let q = 12345; for (let i = 0; i < 4096; i++) { q = Math.imul(q, 1103515245) + 12345 & 0x7fffffff; TAB[i] = (q >> 8 & 0xffff) / 65536; } }
  const h2 = (x, y, s) => TAB[(Math.imul(x, 1619) ^ Math.imul(y, 31337) ^ Math.imul(s + 1, 6971)) & 4095];
  function rp(u, v, px, py, s = 0) { const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), H = (m, n) => h2((m % px + px) % px, (n % py + py) % py, s); return (H(i, j) * (1 - a) + H(i + 1, j) * a) * (1 - b) + (H(i, j + 1) * (1 - a) + H(i + 1, j + 1) * a) * b; }
  const nuvem = (u, v, p, s = 0) => rp(u, v, p, p, s) * .5 + rp(u, v, p * 2, p * 2, s + 1) * .28 + rp(u, v, p * 4, p * 4, s + 2) * .15 + rp(u, v, p * 8, p * 8, s + 3) * .07;
  function celulas(u, v, p) { let m = 9, k = 9; const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const q = ((i + a) % p + p) % p, w = ((j + b) % p + p) % p, d = Math.hypot(i + a + h2(q, w, 1) - x, j + b + h2(q, w, 2) - y); if (d < m) { k = m; m = d; } else if (d < k) k = d; } return Math.min(1, (k - m) * 2.2); }
  const TAU = Math.PI * 2;
  const DEF = {
    tinta: { a: (u, v) => nuvem(u, v, 16), esc: 1.2, rug: .5, rel: .5, cor: .06, var: .15 },
    reboco: { a: (u, v) => nuvem(u, v, 8) * .6 + nuvem(u, v, 32, 9) * .4, esc: 1.6, rug: .82, rel: 2.2, cor: .3, var: .2 },
    concreto: { a: (u, v) => { const n = nuvem(u, v, 5), f = celulas(u, v, 26); return n * .75 + (f < .12 ? 0 : .25); }, esc: 2.2, rug: .9, rel: 2.4, cor: .42, var: .15 },
    madeira: { a: (u, v) => { const t = rp(u, v, 2, 6) * 1.6 + rp(u, v, 3, 18, 4) * .5; return .5 + .3 * Math.sin((v * 9 + t) * TAU) * (.6 + rp(u, v, 4, 40, 2) * .4) + rp(u, v, 5, 96, 3) * .22 - .1; }, esc: 1.5, rug: .46, rel: 1.1, cor: .5, var: .28 },
    metal: { a: (u, v) => rp(u, v, 3, 128) * .6 + rp(u, v, 6, 64, 3) * .4, esc: 1, rug: .34, metal: .92, rel: .5, cor: .12, var: .3 },
    pintado: { a: (u, v) => { const n = nuvem(u, v, 7, 4); return n < .3 ? n * 2 : .6 + n * .4; }, esc: 1.6, rug: .4, metal: 1, gasto: 1, rel: .7, cor: .22, var: .35 },
    ouro: { a: (u, v) => nuvem(u, v, 10, 2), esc: .8, rug: .22, metal: 1, rel: .5, cor: .1, var: .3 },
    tecido: { a: (u, v) => .5 + .25 * Math.sin(u * 48 * TAU) * Math.sin(v * 48 * TAU) + nuvem(u, v, 12) * .25, esc: .9, rug: .95, rel: 1.6, cor: .25, var: .05 },
    couro: { a: (u, v) => celulas(u, v, 28) * .8 + nuvem(u, v, 6) * .2, esc: .8, rug: .4, rel: .5, cor: .1, var: .25 },
    borracha: { a: (u, v) => nuvem(u, v, 24), esc: .8, rug: .78, rel: 1, cor: .1, var: .1 },
    marmore: { a: (u, v) => 1 - Math.pow(1 - Math.abs(Math.sin((u + v + nuvem(u, v, 4) * 1.5) * TAU * 1)), 7) * .8, esc: 3, rug: .14, rel: .05, cor: -.5, var: .12 },
    ceramica: { a: (u, v) => nuvem(u, v, 6), esc: 2, rug: .2, rel: .25, cor: .1, var: .18 },
    terra: { a: (u, v) => nuvem(u, v, 9) * .7 + celulas(u, v, 22) * .3, esc: 2.4, rug: .97, rel: 3.6, cor: .5, var: .05 },
    tijolo: { a: (u, v) => { const l = v * 8, i = Math.floor(l), c = u * 4 + (i % 2) * .5, f = c - Math.floor(c), g = l - i; return f < .05 || g < .1 ? 0 : .62 + h2(Math.floor(c) % 4, i, 5) * .2 + nuvem(u, v, 16) * .18; }, esc: 1.2, rug: .9, rel: 2.6, cor: .4, var: .1 },
    folha: { a: (u, v) => rp(u, v, 4, 64) * .5 + nuvem(u, v, 10) * .5, esc: .8, rug: .62, rel: 1.4, cor: .4, var: .2 },
    agulha: { a: (u, v) => rp(u, v, 4, 64) * .5 + nuvem(u, v, 10) * .5, esc: .8, rug: .66, rel: 1.4, cor: .4, var: .2 },
    gente: { a: (u, v) => nuvem(u, v, 20), esc: .7, rug: .72, rel: .7, cor: .1, var: .1 }
  };
  function texturas(d, aniso) {
    const H = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = d.a(x / N, y / N);
    const viz = (x, y) => { let s = 0; for (const q of [N >> 6, N >> 5]) for (const [a, b] of [[q, 0], [-q, 0], [0, q], [0, -q]]) s += H[((y + b + N) % N) * N + (x + a + N) % N]; return s / 8; };
    const cor = new Uint8Array(N * N * 4), nor = new Uint8Array(N * N * 4), rug = new Uint8Array(N * N * 4), L = v => Math.max(0, Math.min(255, v * 255));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, k = i * 4, h = H[i], dx = (H[y * N + (x + 1) % N] - H[y * N + (x + N - 1) % N]) * d.rel * N / 128, dy = (H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]) * d.rel * N / 128, l = 1 / Math.hypot(dx, dy, 1);
      const c = d.cor < 0 ? 1 + d.cor * h : 1 - d.cor * (1 - h); cor[k] = cor[k + 1] = cor[k + 2] = L(c); nor[k] = L(.5 - dx * l * .5); nor[k + 1] = L(.5 - dy * l * .5); nor[k + 2] = L(.5 + l * .5);
      rug[k] = L(1 - Math.max(0, viz(x, y) - h) * Math.min(2.4, d.rel)); rug[k + 1] = L(1 - d.var * h); rug[k + 2] = d.gasto ? (h < .5 ? 255 : 30) : 255; cor[k + 3] = nor[k + 3] = rug[k + 3] = 255;
    }
    return [cor, nor, rug].map(b => { const t = new T.DataTexture(b, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; });
  }
  function ambiente(ren) {
    const s = new T.Scene(), c = (cor, f) => new T.MeshBasicMaterial({ color: new T.Color(cor).multiplyScalar(f), side: T.DoubleSide }), b = (x, y, z, w, h, d, m) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); s.add(o); };
    b(0, 0, 0, 40, 24, 40, c('#59636b', .55)); b(0, -11, 0, 39, .5, 39, c('#2a2724', .5)); b(0, 11, 0, 15, .5, 15, c('#fff3e0', 7)); b(-18, 3, 4, .5, 9, 13, c('#ff9a55', 5)); b(5, 4, -18, 15, 7, .5, c('#8fc4ff', 4)); b(18, 5, 8, .5, 10, 5, c('#ffffff', 5)); b(-4, 2, 18, 9, 3, .5, c('#ffe2c0', 4));
    const g = new T.PMREMGenerator(ren), t = g.fromScene(s, .03).texture; g.dispose(); return t;
  }
  const ESPELHA = { marmore: .62, ceramica: .4, tinta: .42, madeira: .24, metal: .4, borracha: .1 };
  let prontos = {}, env, an = 4, simples = false;
  const RELEVO = ['madeira', 'tijolo', 'concreto', 'terra', 'reboco'], POLIDO = ['metal', 'ouro', 'pintado', 'marmore', 'ceramica'];
  return {
    inicia(ren, leve) { N = leve ? 128 : 512; simples = leve; env = ambiente(ren); an = Math.min(leve ? 2 : 8, ren.capabilities.getMaxAnisotropy()); return env; },
    nuvem() { const n = 128, d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const h = Math.max(0, Math.min(1, (nuvem(i % n / n, (i / n | 0) / n, 4, 20) - .5) * 1.7 + .5)); d.fill(h * 255, i * 4, i * 4 + 3); d[i * 4 + 3] = 255; } const t = new T.DataTexture(d, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; },
    escala: m => DEF[m]?.esc || 1,
    pega(m) {
      if (prontos[m]) return prontos[m];
      if (m === 'vidro') return prontos[m] = Luz.veste(new T.MeshStandardMaterial({ vertexColors: true, roughness: .06, metalness: .1, transparent: true, opacity: .24, depthWrite: false, envMap: env, envMapIntensity: 1.6 }));
      const d = DEF[m], [map, normalMap, roughnessMap] = texturas(d, an);
      return prontos[m] = Luz.veste(new T.MeshStandardMaterial({ vertexColors: true, map, roughnessMap, metalnessMap: d.metal ? roughnessMap : null, ...(simples ? RELEVO.includes(m) && { normalMap } : { normalMap, metalnessMap: roughnessMap, aoMap: roughnessMap, aoMapIntensity: 1.2 }), roughness: Math.min(1, d.rug / (1 - d.var * .5)), metalness: d.metal || 0, envMap: simples && !POLIDO.includes(m) ? null : env, envMapIntensity: d.metal ? 1.25 : .6 }), { liso: simples && !RELEVO.includes(m) ? 1 : 0, esp: ESPELHA[m], poca: m === 'concreto', vento: m === 'folha' ? .5 : 0 });
    },
    brilho(f) { for (const m of Object.values(prontos)) m.envMapIntensity = (m.metalness > .2 || m.transparent ? 1.25 : .6) * f; }
  };
})();
