const Cena = (() => {
  const T = window.THREE, OX = -18, OZ = -14.5, ALT = 1.15;
  const calmo = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let ren, cena, cam, luz, ceu, sala, cv, aoTocar, aoMover, W = 1, H = 1, noite = true, sujo = 6;
  const alvo = new T.Vector3(), anim = [], gente = [], paredes = [], brilhos = [];
  let esc = 20, escMin = 8, giro = Math.PI / 4, ir = null, ocupadas = new Set();
  const ELEV = .64;
  const POR_COR = {}; Object.entries({
    madeira: '8a5a34 3b2719 3b2417 2a1a10 4c3220 241710 b08457 c79a63 a5794a a77a4c 4c2f1a 5a3520 5b3821 9b6b3f b07a46 4a3322 b8824a 7b5133 855939 5b4635 65503d 4c3524 b98a62 cfa57c',
    metal: '2b3033 c2cace 8b969b 5c666a c7cdd0 8f989c 6c767b c9ced1 7d868b aab2b6 2a2f31 59616e c9d0d6 e6eaec 999 22282b',
    ouro: 'e2b53e f0c24b dba92f eec04a c79a3c',
    pintado: 'f4b400 d99e00 ff6a3d 2e6da4 3f6fa8 ffc71f c8321f 22363c 2b444b 2b5fa8 c94f2f f3f4f2 dfe4e7 363d4b 48546a 2a3550 3a4246 d2435a ff6b57 8dd5c3 f5f0b4 dfe3e6 8a4a2c 3a3e40',
    concreto: 'd5d3ca c1bfb5 b7b5ac a5a39a 8f8d84 3b4346', reboco: '3a4247 2b3236', tijolo: 'c4623d',
    tecido: '2f6d52 2d3b40 37494f 54708c 42566b 3a3f42 2a2f33 1f7a4d', couro: '7a4425 6b3a20 a8452a a8321f', borracha: '16181a 26292b 1d2023 2a2a2a',
    marmore: '24352e 1c2b25', ceramica: 'cfccc2 dedbd1 e7e2d8 e9e4d8 f2efe6', terra: 'b98d5c a37a4c cba270 b35432', folha: '3f7a4c 2f6440 2c6650 24563f 4c8a58'
  }).forEach(([m, l]) => l.split(' ').forEach(h => { POR_COR['#' + h] = m; }));
  let atual = {}, dx = 0, dz = 0, dy = 0, forca = null;
  const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), V = new T.Vector3(), S = new T.Vector3(1, 1, 1), C = new T.Color();
  function mapeia(g, mat) {
    const p = g.attributes.position.array, n = g.attributes.normal.array, uv = new Float32Array(p.length / 3 * 2), k = 1 / Pbr.escala(mat), ou = Geo.rnd(), ov = Geo.rnd();
    g.computeBoundingBox(); const t = g.boundingBox.getSize(new T.Vector3()).toArray();
    for (let i = 0; i < p.length; i += 9) {
      const m = [0, 1, 2].map(j => Math.abs(n[i + j] + n[i + 3 + j] + n[i + 6 + j])), e = m[0] > m[1] && m[0] > m[2] ? 0 : m[1] > m[2] ? 1 : 2;
      let u = (e + 1) % 3, v = (e + 2) % 3; if (mat === 'tijolo' ? u === 1 : t[v] > t[u]) [u, v] = [v, u];
      for (let j = 0; j < 3; j++) { const o = i / 3 + j; uv[o * 2] = p[i + j * 3 + u] * k + ou; uv[o * 2 + 1] = p[i + j * 3 + v] * k + ov; }
    }
    return uv;
  }
  function poe(g, cor, x, y, z, rx = 0, ry = 0, rz = 0) {
    const i = cor.indexOf('#'), pre = cor.slice(0, i), hex = cor.slice(i), mat = pre === '*' ? 'l' : pre || forca || POR_COR[hex] || 'tinta';
    g = g.index ? g.toNonIndexed() : g;
    const uv = mat === 'l' ? new Float32Array(g.attributes.position.count * 2) : mapeia(g, mat);
    M.compose(V.set(x + dx, y + dy, z + dz), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S);
    g.applyMatrix4(M);
    C.set(hex).convertSRGBToLinear();
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; }
    (atual[mat] ||= []).push([g.attributes.position.array, g.attributes.normal.array, c, uv]);
  }
  const b = (x, y, z, w, h, d, c, ry, rx, rz) => poe(Geo.caixa(w, h, d), c, x, y + h / 2, z, rx, ry, rz);
  const bb = (x, y, z, w, h, d, c, r = .1, ry, rx, rz) => poe(Geo.caixa(w, h, d, r), c, x, y + h / 2, z, rx, ry, rz);
  const cil = (x, y, z, r1, r2, h, c, n = 14, rx, ry, rz) => poe(Geo.cilindro(r1, r2, h, n > 11 && !leve ? Math.max(n, 20) : n), c, x, y + h / 2, z, rx, ry, rz);
  const bola = (x, y, z, r, c, n = 14) => poe(new T.SphereGeometry(r, leve ? Math.min(n, 14) : Math.max(n, 12), Math.ceil((leve ? Math.min(n, 14) : Math.max(n, 12)) * .7)), c, x, y, z);
  const anel = (x, y, z, r, t, c, rx, ry) => poe(new T.TorusGeometry(r, t, leve ? 5 : 8, leve ? 28 : 40), c, x, y, z, rx, ry);
  const cone = (x, y, z, r, h, c, n = 18) => poe(new T.ConeGeometry(r, h, n), c, x, y + h / 2, z);
  let matL;
  function malha(lista, mat) {
    const tot = lista.reduce((s, p) => s + p[0].length, 0) / 3, g = new T.BufferGeometry();
    [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]].forEach(([nome, t], k) => {
      const a = new Float32Array(tot * t); let o = 0;
      for (const p of lista) { a.set(p[k], o); o += p[k].length; }
      g.setAttribute(nome, new T.BufferAttribute(a, t));
    });
    g.setAttribute('uv2', g.attributes.uv); return new T.Mesh(g, mat);
  }
  function grupo(fn, sombra = true) {
    const antes = atual, ax = dx, az = dz, ay = dy; atual = {}; dx = dz = dy = 0;
    fn();
    const g = new T.Group();
    for (const [k, lista] of Object.entries(atual)) { const m = malha(lista, k === 'l' ? matL : Pbr.pega(k)); m.castShadow = sombra && k !== 'l' && k !== 'vidro'; m.receiveShadow = k !== 'l' && k !== 'vidro'; if (k === 'vidro') m.renderOrder = 2; g.add(m); }
    atual = antes; dx = ax; dz = az; dy = ay;
    return g;
  }
  function solto(x, y, z, fn, sombra = false) { const g = grupo(fn, sombra); g.position.set(x + dx, y + dy, z + dz); cena.add(g); return g; }
  const moldes = {}; let leve = false;
  const molde = (k, fn, sombra = true) => { moldes[k] ||= { g: grupo(fn, sombra), m: [], c: [] }; return k; };
  function copia(k, x, y, z, { rx = 0, ry = 0, rz = 0, s = 1, sx = s, sy = s, sz = s, cor = '#ffffff', tom = 1 } = {}) {
    const q = moldes[k]; q.m.push(new T.Matrix4().compose(new T.Vector3(x + dx, y + dy, z + dz), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(sx, sy, sz))); q.c.push(new T.Color(cor).convertSRGBToLinear().multiplyScalar(tom));
  }
  function carimba() {
    for (const { g, m, c } of Object.values(moldes)) if (m.length) for (const o of g.children) {
      const i = new T.InstancedMesh(o.geometry, o.material, m.length); m.forEach((q, k) => { i.setMatrixAt(k, q); i.setColorAt(k, c[k]); }); i.castShadow = o.castShadow; i.receiveShadow = o.receiveShadow; 
      const caixa = new T.Box3(), um = new T.Box3(); o.geometry.computeBoundingBox(); m.forEach(q => caixa.union(um.copy(o.geometry.boundingBox).applyMatrix4(q))); o.geometry.boundingSphere = caixa.getBoundingSphere(new T.Sphere());
      cena.add(i);
    }
  }
  function espalha(x0, z0, x1, z1, passo, fn, falha = .25) { for (let x = x0; x < x1; x += passo) for (let z = z0; z < z1; z += passo) { const a = x + Geo.entre(0, passo), e = z + Geo.entre(0, passo); if (a < x1 && e < z1 && Geo.fbm(a * .5 + 40, e * .5 + 40) > falha + Geo.rnd() * .2) fn(a, e); } }
  function mesa(x, z, w = 1.7, d = .8, tampo = '#8a5a34', ry = 0) {
    const c = Math.cos(ry), s = Math.sin(ry), p = (a, e) => [x + a * c + e * s, z - a * s + e * c];
    b(x, .68, z, w, .08, d, tampo, ry);
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const q = p(i * (w / 2 - .08), j * (d / 2 - .08)); b(q[0], 0, q[1], .07, .68, .07, '#2b3033', ry); }
  }
  function tela(x, y, z, w, h, brilho, ry = 0) {
    b(x, y, z, .08, .16, .08, '#22282b'); b(x, y + .12, z, w, h, .05, '#1b2023', ry);
    b(x + Math.sin(ry) * .035, y + .15, z + Math.cos(ry) * .035, w - .08, h - .08, .02, '*' + brilho, ry);
  }
  function cadeira(x, z, ry = 0, c = '#2a2f33') {
    cil(x, 0, z, .05, .22, .4, '#1c2023', 8); b(x, .4, z, .5, .09, .5, c, ry);
    b(x - Math.sin(ry) * .24, .5, z - Math.cos(ry) * .24, .48, .6, .08, c, ry);
  }
  function planta(x, z, e = 1) {
    poe(Geo.torno([[0, 0], [.13 * e, 0], [.17 * e, .06 * e], [.23 * e, .26 * e], [.21 * e, .38 * e], [.24 * e, .42 * e], [.2 * e, .42 * e], [.18 * e, .34 * e], [0, .34 * e]], 22, true), '#e7e2d8', x, 0, z);
    cil(x, .33 * e, z, .18 * e, .18 * e, .03, 'terra#4a3524', 14);
    for (let i = 0; i < 16; i++) poe(Geo.folha((.6 + i % 4 * .14) * e, (.07 + i % 3 * .015) * e, .55 + i % 5 * .2), i % 3 ? '#3f7a4c' : '#2f6440', x, .34 * e, z, 0, i * 2.4, 0);
  }
  function pinheiro(x, y, z, e) {
    const v = Math.floor(Geo.rnd() * 3), k = molde('pinheiro' + v, () => {
      poe(Geo.torno([[.2, 0], [.13, .2], [.09, 1.6], [.02, 3]], 8, true), '#4c3524', 0, 0, 0);
      for (let i = 0; i < 7 + v; i++) poe(Geo.galhada(1.12 - i * (.145 - v * .013), .75, 13 - i), 'agulha' + (i % 2 ? '#2c6650' : '#24563f'), 0, .45 + i * (.37 - v * .03), 0, 0, i * 1.3 + v);
    });
    copia(k, x, y, z, { ry: Geo.rnd() * 6.28, s: e, sy: e * Geo.entre(.92, 1.15), tom: Geo.entre(.8, 1.25) });
  }
  function sofa(x, z, w, ry, c) { const s = Math.sin(ry), k = Math.cos(ry), q = (a, y, e, w, h, d) => bb(x + a * k + e * s, y, z - a * s + e * k, w, h, d, c, .09, ry); q(0, .1, 0, w, .32, .85); q(0, .32, -.36, w, .5, .2); for (const i of [-1, 1]) q(i * (w / 2 - .1), .3, 0, .2, .32, .85); for (const i of [-1, 1]) q(i * (w / 4 - .05), .4, .06, w / 2 - .24, .14, .62); }
  const tapete = (x, z, w, d, c) => b(x, .012, z, w, .02, d, c);
  function xadrez(w, d, p, c1, c2) { for (let i = 0; i < w / p; i++) for (let j = 0; j < d / p; j++) { const a = Math.min(p, w - i * p), e = Math.min(p, d - j * p); b(i * p + a / 2, 0, j * p + e / 2, a - .03, .012, e - .03, (i + j) % 2 ? c1 : c2); } }
  function pessoa(o) {
    const p = o.pele || '#c98d63', r = o.roupa, k = o.calca || '#2b3440', g = new T.Group(), astro = o.cabeca === 'astro';
    const e = astro ? 1.18 : 1; forca = 'gente';
    const corpo = grupo(() => {
      cil(0, .62, 0, .21 * e, .19 * e, .52, r, 12); cil(0, .56, 0, .19 * e, .19 * e, .1, k, 12);
      if (o.gravata) { b(0, .72, .2, .07, .36, .03, o.gravata); b(0, 1.06, .16, .2, .08, .1, '#f3f1ea'); }
      if (o.colete) { cil(0, .64, 0, .225, .21, .42, o.colete, 12); b(0, .76, .02, .47, .05, .4, '*#f6f2c4'); }
      if (o.jaleco) b(0, .5, -.02, .4, .4, .34, r);
      if (astro) {
        b(0, .66, -.28, .36, .5, .2, '#d5dadd'); b(0, .88, .23, .2, .13, .05, '#33404a'); b(-.04, .92, .26, .06, .05, .02, '*#ff8a3c');
        bola(0, 1.36, 0, .3, '#f4f5f3', 18); poe(new T.SphereGeometry(.25, 16, 10), 'ouro#d9861c', 0, 1.36, .09); anel(0, 1.12, 0, .2, .04, '#ff8a3c', Math.PI / 2);
        return;
      }
      cil(0, 1.12, 0, .07, .08, .1, p, 8); bola(0, 1.34, 0, .2, p, 16);
      b(-.07, 1.34, .185, .035, .05, .02, '#1a1a1a'); b(.07, 1.34, .185, .035, .05, .02, '#1a1a1a');
      const h = o.cabelo || '#2c1c14';
      if (o.barba) poe(new T.SphereGeometry(.175, 12, 8, 0, Math.PI * 2, Math.PI * .5, Math.PI * .5), h, 0, 1.3, .045);
      if (o.cabeca === 'capacete') { poe(new T.SphereGeometry(.23, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), o.chapeu, 0, 1.4, 0); cil(0, 1.385, .04, .27, .27, .03, o.chapeu, 16); b(0, 1.5, 0, .06, .14, .36, o.chapeu); }
      else if (o.cabeca === 'bone') { poe(new T.SphereGeometry(.215, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), o.chapeu, 0, 1.38, 0); b(0, 1.38, .24, .26, .03, .2, o.chapeu); }
      else { poe(new T.SphereGeometry(.215, 14, 8, 0, Math.PI * 2, 0, Math.PI * .5), h, 0, 1.37, -.02); b(0, 1.24, -.13, .3, .2, .12, h); }
      if (o.cabeca === 'fone') { anel(0, 1.36, 0, .24, .03, '#1d2023'); b(-.23, 1.26, 0, .07, .15, .13, '#ff6b57'); b(.23, 1.26, 0, .07, .15, .13, '#ff6b57'); }
      if (o.oculos) { b(0, 1.34, .195, .26, .07, .03, '#15181a'); }
    }, false);
    const membro = (x, y, h, l, c, m) => { const q = grupo(() => { cil(0, -h, 0, l, l * .85, h, c, 8); m && bola(0, -h, 0, l * 1.1, m, 8); }, false); q.position.set(x, y, 0); return q; };
    const mao = astro ? '#ff8a3c' : p, bE = membro(-.26 * e, 1.08, .42, .07 * e, r, mao), bD = membro(.26 * e, 1.08, .42, .07 * e, r, mao);
    const pE = membro(-.1, .6, .56, .085 * e, k, '#1c1d1f'), pD = membro(.1, .6, .56, .085 * e, k, '#1c1d1f');
    forca = null;
    const chao = new T.Mesh(new T.CircleGeometry(.32, 16), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: .22, depthWrite: false }));
    chao.rotation.x = -Math.PI / 2; chao.position.y = .03;
    g.add(corpo, bE, bD, pE, pD, chao);
    g.position.set(o.x + dx, dy, o.z + dz); g.rotation.y = o.ry || 0;
    cena.add(g);
    if (o.modo === 'digita') { pE.rotation.x = pD.rotation.x = -1.45; bE.rotation.x = bD.rotation.x = -1.15; g.position.y = dy - .12; chao.position.y = .14; }
    if (o.braco) bD.rotation.x = o.braco;
    gente.push({ g, corpo, bE, bD, pE, pD, o, sala, fase: gente.length * 1.7, i: 0, espera: gente.length % 4, base: g.position.y, rota: (o.rota || []).map(q => [q[0] + dx, q[1] + dz]) });
  }
  const P2 = Math.PI / 2;
  const DECOR = {
    solaris(w, d) {
      b(w / 2, 0, d / 2, w, .012, d, '#1d2740');
      for (let i = 1; i < 6; i++) b(i * w / 6, .012, d / 2, .035, .01, d - .3, '*#2f5f8f');
      b(6, 0, .16, 10.6, 3.1, .12, '#c9d0d6'); b(6, .75, .24, 10, 2, .06, '*#070b1c');
      molde('estrela', () => poe(new T.PlaneGeometry(1, 1), '*#ffffff', 0, 0, .25), false); for (let i = 0; i < (leve ? 220 : 420); i++) copia('estrela', Geo.entre(1.2, 10.8), Geo.entre(.85, 2.62), .27, { s: .012 + Math.pow(Geo.rnd(), 5) * .06, cor: ['#ffffff', '#cfe0ff', '#ffcf8f'][i % 7 ? i % 2 : 2], tom: Geo.entre(.25, 1) });
      poe(new T.SphereGeometry(.62, 22, 14), '*#c8643a', 9.2, 1.9, .16); poe(new T.TorusGeometry(.95, .05, 6, 40), '*#f0c08a', 9.2, 1.9, .3, 1.25, .3);
      for (const x of [1, 4.35, 7.7, 11]) b(x, .7, .3, .14, 2.1, .1, '#e6eaec');
      cil(6.4, 0, 5.5, 1.5, 1.7, .22, '#dfe4e7', 32); cil(6.4, .22, 5.5, 1.2, 1.3, .12, '*#ff9a3c', 32); cil(6.4, .34, 5.5, 1.05, 1.15, .1, '#2a3550', 32);
      const sol = solto(6.4, 2, 5.5, () => { bola(0, 0, 0, .78, '*#ffb347', 28); });
      const halo = new T.Sprite(new T.SpriteMaterial({ map: mancha(), color: 0xff8a2a, transparent: true, opacity: .85, depthWrite: false, blending: T.AdditiveBlending })); halo.scale.set(4.4, 4.4, 1); sol.add(halo);
      const n = 900, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const a = i * 2.399, r = 1.15 + Math.pow((i % 97) / 97, .8) * .85; pos.set([Math.cos(a) * r, Math.sin(i * 12.9) * .035, Math.sin(a) * r], i * 3); }
      if (!leve) sol.add(new T.PointLight(0xff9a3c, 2.2, 9, 2));
      const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pos, 3));
      const pts = new T.Points(pg, new T.PointsMaterial({ color: 0xff9d45, size: 1.5, sizeAttenuation: false, transparent: true, opacity: .8, toneMapped: false })), eixo = new T.Group(); eixo.rotation.set(.35, 0, .22); eixo.add(pts); sol.add(eixo);
      anim.push(t => { pts.rotation.y = t * .25; const p = 1 + Math.sin(t * 1.6) * .025; sol.children[0].scale.setScalar(p); halo.material.opacity = .7 + Math.sin(t * 1.6) * .12; });
      cil(1.9, 0, 2.6, 1, 1.15, .18, '#48546a', 20); cil(1.9, .18, 2.6, .85, .85, .03, '*#ff9a3c', 20);
      poe(Geo.torno([[.3, .62], [.42, .75], [.53, 1.3], [.55, 1.9], [.47, 2.6], [.4, 2.9]], 30, true), '#f3f4f2', 1.9, 0, 2.6); poe(Geo.torno([[.4, 2.9], [.29, 3.35], [.12, 3.75], [0, 3.9]], 30, true), '#ff6a3d', 1.9, 0, 2.6);
      poe(Geo.torno([[.4, .26], [.3, .45], [.24, .62]], 24, true), '#8b969b', 1.9, 0, 2.6); poe(new T.TorusGeometry(.19, .04, 8, 24), '#c2cace', 1.9, 2.25, 3.08);
      anel(1.9, 1.45, 2.6, .535, .035, '#ff6a3d', Math.PI / 2); poe(new T.SphereGeometry(.17, 16, 10), '*#8fd8ff', 1.9, 2.25, 3.0);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .5; b(1.9 + Math.cos(a) * .62, .2, 2.6 + Math.sin(a) * .62, .5, .95, .07, '#ff6a3d', -a); }
      for (const [x, z, r] of [[10.7, 3.2, 0], [10.7, 7.6, 0]]) { b(x, 0, z, 2.3, .72, .8, '#dfe4e7', r); b(x, .72, z - .1, 2.3, .06, .9, '#2a3550', r); tela(x - .62, .78, z - .2, .85, .56, '#ffa14a'); tela(x + .4, .78, z - .2, .95, .56, '#56c7ff'); for (let i = 0; i < 5; i++) b(x - .8 + i * .2, .78, z + .22, .09, .03, .09, i % 2 ? '*#ff6a3d' : '*#7ff0c0'); }
      cadeira(10.7, 4.25, Math.PI, '#e8ecee'); pessoa({ x: 10.7, z: 4.2, ry: Math.PI, modo: 'digita', roupa: '#eef1f0', calca: '#e2e6e6', cabeca: 'astro' });
      cadeira(10.7, 8.65, Math.PI, '#e8ecee'); pessoa({ x: 10.7, z: 8.6, ry: Math.PI, modo: 'digita', roupa: '#f7f7f4', jaleco: 1, calca: '#4b5666', oculos: 1, cabelo: '#6b6258', pele: '#e3b38d' });
      pessoa({ x: 4, z: 8.4, modo: 'anda', roupa: '#eef1f0', calca: '#e2e6e6', cabeca: 'astro', rota: [[3.9, 8.5], [8.4, 8.5], [8.6, 3.2], [4, 3]] });
      for (let i = 0; i < 3; i++) { const a = i * 2.09; b(1.9 + Math.cos(a) * .25, 0, 7.6 + Math.sin(a) * .25, .06, 1.15, .06, '#59616e', 0, Math.sin(a) * .35, -Math.cos(a) * .35); }
      solto(1.9, 1.5, 7.6, () => { cil(0, -.85, 0, .24, .17, 1.7, '#f3f4f2', 16); cil(0, .78, 0, .27, .27, .16, '#ff6a3d', 16); cil(0, .945, 0, .2, .2, .01, '*#8fd8ff', 16); cil(0, -1.05, 0, .08, .08, .22, '#2b3033', 10); }, true).rotation.set(-.8, 0, -.45);
    },
    obras(w, d) {
      b(8.45, 0, 5, 16.8, .03, 9.9, '#b98d5c'); poe(Geo.terreno(16.7, 9.7, .3), '#b98d5c', 8.45, .031, 5); b(5, .03, 4.8, 8.6, .05, 8, '#b7b5ac');
      for (const k of [0, 1, 2]) molde('pedra' + k, () => poe(Geo.pedra(.1 + k * .011), 'terra#ffffff', 0, 0, 0), k > 0); espalha(9.6, .4, 16.6, 9.6, leve ? .7 : .36, (x, z) => copia('pedra' + (Geo.rnd() * 3 | 0), x, .06, z, { ry: Geo.rnd() * 6.28, s: .22 + Math.pow(Geo.rnd(), 4) * 1.5, cor: Geo.rnd() < .5 ? '#8d7a63' : '#a08e76' }), .3);
      poe(new T.ConeGeometry(.95, .75, 22, 4), 'terra#cdb083', 15.6, .37, 9 - .6); poe(Geo.terreno(2.4, 1.8, .9, .15), 'terra#8d8b84', 13, .02, 9);
      for (let a = 0; a < 4; a++) {
        const y = .06 + a * 1.12, ww = 5.4, dd = 4.4;
        b(4.2, y, 3, ww, .13, dd, '#d5d3ca');
        if (a < 3) for (const i of [0, 1, 2, 3]) for (const j of [0, 1, 2]) b(4.2 - ww / 2 + .25 + i * (ww - .5) / 3, y + .13, 3 - dd / 2 + .25 + j * (dd - .5) / 2, .22, 1, .22, '#c1bfb5');
        else for (const i of [0, 1, 2, 3]) for (const j of [0, 1, 2]) for (const q of [-.06, .06]) for (const w of [-.06, .06]) copia(molde('vergalhao', () => cil(0, 0, 0, .013, .013, .55, 'metal#8a4a2c', 6)), 4.2 - ww / 2 + .25 + i * (ww - .5) / 3 + q, y + .13, 3 - dd / 2 + .25 + j * (dd - .5) / 2 + w, { rz: Geo.entre(-.06, .06), sy: Geo.entre(.8, 1.2) });
        if (a < 2) { b(4.2, y + .13, 3 - dd / 2 + .16, ww - .6, .98, .12, '#c4623d'); b(4.2 - ww / 2 + .16, y + .13, 3, .12, .98, dd - .6, '#c4623d'); }
        if (a === 0) { b(5.6, y + .13, 5.04, 1.9, .98, .12, '#c4623d'); }
        if (a === 1) for (let i = 0; i < 3; i++) b(2.6 + i * .5, y + .13, 5.04, .48, .3 + i * .22, .12, '#c4623d');
      }
      for (const x of [7.15, 7.75]) for (const z of [1.1, 3, 4.9]) b(x, .06, z, .05, 4.1, .05, '#3f6fa8');
      for (let a = 1; a < 4; a++) b(7.45, a * 1.12, 3, .62, .05, 3.9, '#b8824a');
      b(9.3, 0, 2.2, 1.5, .35, 1.5, '#a5a39a');
      for (const i of [-.28, .28]) for (const j of [-.28, .28]) b(9.3 + i, .35, 2.2 + j, .08, 6.2, .08, '#f4b400');
      for (let i = 0; i < 10; i++) { b(9.3, .75 + i * .6, 2.48, .74, .05, .05, '#f4b400', 0, 0, i % 2 ? .65 : -.65); b(9.58, .75 + i * .6, 2.2, .05, .05, .74, '#f4b400', 0, i % 2 ? .65 : -.65, 0); }
      const lanca = solto(9.3, 6.5, 2.2, () => {
        b(0, 0, 0, .9, .5, .9, '#2b3033'); b(.1, .1, .42, .5, .3, .1, '*#bfe6ff');
        b(-2.7, .5, .16, 6.4, .07, .07, '#f4b400'); b(-2.7, .5, -.16, 6.4, .07, .07, '#f4b400'); b(-2.6, .92, 0, 5.8, .06, .06, '#f4b400');
        for (let i = 0; i < 13; i++) b(-.4 - i * .42, .7, 0, .5, .045, .045, '#f4b400', 0, 0, i % 2 ? .95 : -.95);
        b(1.4, .5, 0, 2.2, .08, .4, '#f4b400'); b(2.1, .05, 0, .7, .6, .55, '#8f8d84'); b(0, .5, 0, .12, 1.2, .12, '#f4b400');
        b(-3.8, -2.2, 0, .025, 2.7, .025, '#222'); b(-3.8, -2.55, 0, .9, .35, .5, '#c4623d');
      });
      anim.push(t => { lanca.rotation.y = -.35 + Math.sin(t * .12) * .75; });
      dx += 1.2; dz += .3;
      for (const z of [6.75, 7.85]) { b(13.6, 0, z, 1.9, .42, .36, '#26292b'); cil(12.75, 0, z, .21, .21, .001, '#26292b'); }
      b(13.6, .45, 7.3, 1.7, .55, 1.25, '#f4b400'); b(14.1, 1, 7.3, .65, .4, 1.15, '#d99e00'); b(13.2, 1, 7.6, .8, .85, .6, '#2b3033'); b(13.2, 1.15, 7.62, .84, .5, .5, '*#a9d6ea');
      b(12.35, .95, 7, 1.7, .2, .22, '#f4b400', 0, 0, -.7); b(11.35, .85, 7, 1.3, .17, .18, '#f4b400', 0, 0, .95); b(10.98, .12, 7, .5, .45, .6, '#3a3e40', 0, 0, .3);
      dx -= 1.2; dz -= .3;
      b(14.2, .1, 1.7, 4, 1.7, 1.9, '#2e6da4'); b(14.2, 1.8, 1.7, 4.15, .1, 2.05, '#e8e6df'); b(13.2, .1, 2.68, .75, 1.35, .05, '#e8e6df'); b(14.9, .75, 2.68, 1.4, .65, .05, '*#ffe2a3');
      mesa(12, 4.7, 1.9, 1, '#c79a63'); b(12, .77, 4.7, 1.4, .02, .75, '#3d6fa6', .1); b(11.9, .795, 4.62, .7, .01, .04, '#e9f1f7', .1); b(12.1, .795, 4.85, .04, .01, .3, '#e9f1f7', .1); cil(12.8, .8, 4.6, .05, .05, .8, '#f1efe8', 8, 1.57, .3);
      pessoa({ x: 12.3, z: 5.65, ry: Math.PI, modo: 'para', roupa: '#dfe3e6', calca: '#33415c', cabeca: 'capacete', chapeu: '#ffffff', gravata: '#2e6da4', braco: -.9, pele: '#e0aa82' });
      pessoa({ x: 3, z: 7.4, modo: 'anda', roupa: '#3b4650', colete: '#ff6a1f', calca: '#2e4a70', cabeca: 'capacete', chapeu: '#f4b400', barba: 1, rota: [[2.2, 7.5], [8.6, 7.6], [9.4, 5], [8.9, 8.7]] });
      pessoa({ x: 6.2, z: 6.3, ry: 2.8, modo: 'para', bate: 1, roupa: '#46525c', colete: '#ff6a1f', calca: '#2e4a70', cabeca: 'capacete', chapeu: '#ff6a1f', pele: '#8a5a3c' });
      for (const [x, z] of [[1, 8.9], [2.2, 9.1], [9.5, 9.3], [15.8, 4.6], [16.4, 6.4]]) { b(x, .01, z, .42, .05, .42, '#2a2a2a'); cone(x, .05, z, .17, .6, '#ff5a1f'); cil(x, .27, z, .1, .125, .11, '#fff', 12); }
      molde('tijolo', () => b(0, 0, 0, .2, .085, .1, 'terra#ffffff')); const ti = (x, y, z, r = 0) => copia('tijolo', x, y, z, { ry: r + Geo.entre(-.05, .05), cor: ['#c4623d', '#b35432', '#cf7048'][Geo.rnd() * 3 | 0], tom: Geo.entre(.8, 1.15) }); for (let k = 0; k < 6; k++) for (let i = 0; i < 6; i++) for (let j = 0; j < 8; j++) if (k < 5 || i + j < 7) ti(4.28 + i * .215, .11 + k * .088, 7.82 + j * .108); for (let i = 0; i < 16; i++) ti(Geo.entre(3.4, 6.4), .08, Geo.entre(7.5, 8.75), Geo.rnd() * 3);
      b(4.82, .05, 8.2, 1.3, .06, .95, '#a5794a');
      for (let i = 0; i < 5; i++) cil(8 + (i % 3) * .18, .06 + (i > 2 ? .15 : 0), 9.2, .08, .08, 2, '#8a4a2c', 8, 0, 0, 1.57);
      const E0 = 17; b(20, 0, 5, 6, .04, 10, '#42566b'); b(E0, 0, 2.6, .12, 1.15, 5.2, 'reboco#3a4247'); b(E0, 0, 8.4, .12, 1.15, 3.2, 'reboco#3a4247'); b(E0, 1.15, 2.6, .05, .75, 5.2, 'vidro#a9d6ea'); b(E0, 1.9, 2.6, .1, .06, 5.2, '#2b3033'); for (const z of [.05, 2.6, 5.2]) b(E0, 1.1, z, .1, .85, .06, '#2b3033'); tapete(20.1, 4.2, 5, 3.6, '#54708c');
      for (const x of [18.15, 20, 21.85]) { b(x, .04, .5, 1.75, 2.3, .55, '#dfe3e6'); for (let a = 0; a < 3; a++) { b(x, .16 + a * .74, .62, 1.6, .62, .36, '#8f989c'); for (let i = 0; i < 7; i++) if ((i + a + x * 10 | 0) % 6) for (let q = 0; q < 3; q++) copia(molde('livro', () => { b(0, 0, 0, .06, .5, .26, 'couro#ffffff'); b(0, .36, .131, .045, .05, .004, '#fbf6e2'); }), x - .73 + i * .22 + q * .069, .18 + a * .74, .74, { sy: Geo.entre(.82, 1.04), rz: q === 2 && i % 3 === 0 ? -.07 : 0, cor: ['#5b9bd5', '#1f3864', '#e0a03a', '#b8452b', '#2f6d52'][Geo.rnd() * 5 | 0], tom: Geo.entre(.8, 1.2) }); } }
      for (const [x, o] of [[18.6, { roupa: '#f0eee6', gravata: '#1f3864', cabelo: '#2c1c14' }], [21.4, { roupa: '#8fb6dc', gravata: '#c94f2f', pele: '#7d4f35', cabelo: '#111111', barba: 1 }]]) {
        mesa(x, 3.6, 2, .9, '#a77a4c'); tela(x - .3, .76, 3.4, .85, .52, '#8fc4ff'); for (let i = 0; i < 9; i++) b(x + .6, .77 + i * .045, 3.65, .42, .035, .55, i % 3 ? '#fbfaf5' : '#e4e1d6', i * .07 - .2);
        cadeira(x, 4.65, Math.PI); pessoa({ x, z: 4.6, ry: Math.PI, modo: 'digita', ...o });
      }
      const car = solto(20, 0, 7.6, () => { bb(0, .5, 0, .85, .22, .6, '#ff6a3d', .05); poe(Geo.torno([[.24, .72], [.1, .82], [.09, 1], [.19, 1.16], [.2, 1.28], [.12, 1.4], [0, 1.43]], 22, true), '#5b3821', 0, 0, 0); });
      b(20, .04, 7.6, 1.5, .38, 1.05, '#dfe3e6'); b(20, .42, 7.6, 1.15, .02, .8, '#fbfaf5'); b(20, .445, 7.6, .7, .005, .4, '#e58b80');
      anim.push(t => { const f = t * .6 % 1; car.position.y = f < .12 ? .45 * (1 - f / .12) - .04 : Math.min(.45, (f - .12) * 1.4) - .04; });
      planta(22.4, 9.2, 1.1); planta(17.7, 9.2);
    },
    finvisto(w, d) {
      xadrez(w, d, 1, '#24352e', '#1c2b25'); tapete(5.4, 4.4, 5, 2.6, '#2f6d52');
      b(.35, 0, 3.6, .5, 3.1, 3.4, '#5c666a'); poe(new T.CylinderGeometry(1.25, 1.25, .32, 36), '#c2cace', .7, 1.55, 3.6, 0, 0, Math.PI / 2); poe(new T.CylinderGeometry(1, 1, .1, 36), '#8b969b', .9, 1.55, 3.6, 0, 0, Math.PI / 2);
      for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; poe(new T.CylinderGeometry(.075, .075, .08, 8), '#e2b53e', .9, 1.55 + Math.cos(a) * 1.1, 3.6 + Math.sin(a) * 1.1, 0, 0, Math.PI / 2); }
      const roda = solto(1.05, 1.55, 3.6, () => { poe(new T.TorusGeometry(.5, .055, 8, 28), '#e2b53e', 0, 0, 0, 0, Math.PI / 2); for (let i = 0; i < 3; i++) poe(new T.BoxGeometry(.06, 1, .06), '#e2b53e', 0, 0, 0, i * 1.047, 0, 0); });
      anim.push(t => { roda.rotation.x = Math.sin(t * .3) * 1.6; });
      for (let k = 0; k < 3; k++) for (let i = 0; i < 4 - k; i++) for (let j = 0; j < 2; j++) for (let q = 0; q < 2; q++) copia(molde('lingote', () => poe(Geo.lingote(.4, .17, .22), 'ouro#f0c24b', 0, .085, 0)), 1.35 + i * .44 + k * .22, .02 + k * .175, 5.8 + j * .5 + q * .245, { ry: Geo.entre(-.05, .05), tom: Geo.entre(.88, 1.08) });
      const mo = molde('moeda', () => poe(Geo.torno([[0, 0], [.125, 0], [.13, .005], [.13, .023], [.125, .028], [.105, .028], [.1, .022], [0, .022]], 18), 'ouro#eec04a', 0, 0, 0)); for (let i = 0; i < 9; i++) for (let k = 0; k < 5 + i * 7 % 13; k++) copia(mo, 3.45 + (i % 3) * .3 + Geo.entre(-.008, .008), .02 + k * .029, 5.8 + (i / 3 | 0) * .3 + Geo.entre(-.008, .008)); for (let i = 0; i < 26; i++) copia(mo, 3.8 + Geo.entre(-.9, .9), .015, 6.2 + Geo.entre(-.7, .7), { ry: i });
      b(6.3, .5, .2, 6.6, 2.3, .12, '#141b18'); b(6.3, .58, .27, 6.4, 2.14, .02, '*#0c1f18');
      let y = 1.1; for (let i = 0; i < 18; i++) { const v = Math.sin(i * 1.9) * .22 + .055, sobe = v > 0; b(3.5 + i * .33, Math.min(y, y + v), .29, .17, Math.abs(v) + .04, .03, sobe ? '*#8df5b8' : '*#ff7a66'); b(3.585 + i * .33 - .085, Math.min(y, y + v) - .1, .285, .025, Math.abs(v) + .24, .02, sobe ? '*#8df5b8' : '*#ff7a66'); y += v; }
      mesa(6.1, 3.2, 4.2, .95, '#4a3322'); [-1.45, -.5, .5, 1.45].forEach((k, i) => tela(6.1 + k, .76, 3, .86, .55, i % 2 ? '#8df5b8' : '#4fd6a0'));
      for (const [x, o] of [[5, { roupa: '#26303d', gravata: '#2fbf7f', cabelo: '#17120f', barba: 1 }], [7.2, { roupa: '#59616e', gravata: '#c7a23a', pele: '#7d4f35', cabelo: '#0f0d0c', oculos: 1 }]]) { cadeira(x, 4.25, Math.PI); pessoa({ x, z: 4.2, ry: Math.PI, modo: 'digita', ...o }); }
      pessoa({ x: 3, z: 5, modo: 'anda', roupa: '#1f4a3a', gravata: '#e2b53e', calca: '#1b2422', cabelo: '#8a8a86', pele: '#e6b998', rota: [[3, 5.1], [9.4, 5.6], [9.6, 2.4], [9, 5.7]] });
      planta(10.3, .8, 1.2); planta(10.3, 8.3, 1.1); planta(.7, 8.3);
      sofa(6, 8.3, 2.6, Math.PI, '#6b3a20'); sofa(8.9, 7.3, 1.2, -Math.PI / 2, '#6b3a20'); poe(Geo.torno([[0, 0], [.4, 0], [.1, .08], [.08, .36], [.6, .4], [.62, .46], [0, .46]], 32), 'marmore#d9d6cc', 6.6, .02, 7.1); poe(Geo.torno([[0, 0], [.1, .02], [.17, .1], [.12, .2], [.16, .24]], 18, true), '#e2b53e', 6.6, .48, 7.1);
    },
    comando(w, d) {
      b(w / 2, 0, d / 2, w, .012, d, 'ceramica#39434a'); for (let i = 1; i < 7; i++) b(i * 2, .008, d / 2, .025, .01, d, '#22282b'); for (let i = 1; i < 5; i++) b(w / 2, .008, i * 1.8, w, .01, .025, '#22282b');
      const ax = dx, az = dz; dx += w / 2; dz += d / 2; const P = Math.PI, em = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
      poe(Geo.torno([[0, 0], [3.62, 0], [3.62, .09], [3.42, .1], [3.4, .2], [0, .2]], 72), 'metal#48535a', 0, 0, 0); anel(0, .12, 0, 3.52, .03, '*#ff8a45', P / 2);
      for (let i = 0; i < 24; i++) poe(Geo.setor(1.42, 3.3, i * P / 12 + .012, (i + 1) * P / 12 - .012, .03, 0), i % 2 ? '#7b5133' : '#855939', 0, .195, 0);
      dy = .22;
      poe(Geo.torno([[0, 0], [.8, 0], [.72, .1], [.5, .3], [.55, .5], [1.15, .66], [1.2, .72], [1.2, .8], [1.05, .82], [0, .82]], 56), 'metal#59656d', 0, 0, 0); anel(0, .82, 0, 1.12, .025, '*#ff8a45', P / 2); cil(0, .82, 0, 1.02, 1.02, .01, '*#13262e', 48); poe(Geo.engrenagem(1.36, 36, .05, 1.24), 'metal#8f989c', 0, .02, 0, -P / 2);
      const holo = solto(0, 1.3, 0, () => { for (const s of SALAS) { const x = (s.x + s.w / 2 - 18) * .05, z = (s.z + s.d / 2 - 14.5) * .05, W = s.w * .05 - .05, D = s.d * .05 - .05, H = s.id === 'comando' ? .42 : .2; for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b(x + i * W / 2, 0, z + j * D / 2, .018, H, .018, '*' + s.cor); for (const y of [0, H]) for (const i of [-1, 1]) { b(x, y, z + i * D / 2, W, .018, .018, '*' + s.cor); b(x + i * W / 2, y, z, .018, .018, D, '*' + s.cor); } b(x, .01, z, W, H, D, 'vidro' + s.cor); } });
      const feixe = new T.Mesh(new T.CylinderGeometry(1.05, .7, .5, 40, 1, true), new T.MeshBasicMaterial({ color: 0xff8a45, transparent: true, opacity: .1, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })); feixe.position.set(dx, dy + 1.08, dz); cena.add(feixe);
      if (!leve) { const lz = new T.PointLight(0xff9a5c, 1.6, 8, 2); lz.position.set(dx, 2.4, dz); cena.add(lz); }
      anim.push(t => { holo.position.y = 1.52 + Math.sin(t * 1.3) * .04; holo.rotation.y = Math.sin(t * .25) * .5; feixe.material.opacity = .09 + Math.sin(t * 2.1) * .03; });
      for (let i = 0; i < 5; i++) { const a = -P / 2 + (i - 2) * .29, [x, z] = em(a, 3.22), r = -a - P / 2, s = Math.sin(r), k = Math.cos(r); b(x, .1, z, .06, .8, .06, '#2b3033'); b(x, .85, z, .92, 1.25, .08, '#22282b', r); b(x + s * .045, .9, z + k * .045, .84, 1.15, .02, '*#0d1f28', r); for (let j = 0; j < 6; j++) { const u = -.32 + j * .128, h = .12 + ((i * 5 + j * 3) % 7) * .1; b(x + s * .06 + u * k, .98, z + k * .06 - u * s, .08, h, .015, j % 3 ? '*#ff8a5c' : '*#7fc7d9', r); } }
      const bancada = (a0, a1, r0, r1) => { poe(Geo.setor(r0, r1, a0, a1, .09), '#4c3220', 0, .68, 0); poe(Geo.setor(r0 + .08, r0 + .16, a0 + .05, a1 - .05, .66, .01), 'metal#3c464c', 0, .02, 0); poe(Geo.setor(r1 - .03, r1 + .02, a0, a1, .03, 0), '*#ff8a45', 0, .7, 0); };
      bancada(P * .27, P * .73, 1.55, 2.1); tela(-.5, .77, -1.75, .7, .42, '#ff8a5c', P); tela(.45, .77, -1.75, .7, .42, '#7fc7d9', P); cil(1.05, .77, -1.45, .07, .06, .16, '#f2efe6', 10);
      cadeira(0, -2.6, 0, '#6b3a20'); pessoa({ x: 0, z: -2.55, modo: 'digita', roupa: '#1d2326', calca: '#27303a', cabelo: '#1f1510', barba: 1, pele: '#d9a57d' });
      for (const q of [-1, 1]) { const m = q > 0 ? 0 : P; bancada(m - .62, m + .62, 2.45, 3); for (const k of [-.36, 0, .36]) { const [x, z] = em(m + k, 2.82); tela(x, .77, z, .85, .5, k ? '#ff8a5c' : '#7fc7d9', -(m + k) - P / 2); } cadeira(q * 1.9, 0, q * P / 2, '#6b3a20'); poe(Geo.setor(3.3, 3.35, m - .75, m + .75, .85, 0), 'vidro#a9d6ea', 0, 0, 0); poe(Geo.setor(3.28, 3.37, m - .75, m + .75, .04, 0), '#c2cace', 0, .85, 0); }
      pessoa({ x: 1.95, z: 0, ry: P / 2, modo: 'digita', roupa: '#33606b', cabelo: '#17120f', pele: '#8a5a3c', oculos: 1 });
      pessoa({ x: -1.95, z: 0, ry: -P / 2, modo: 'digita', roupa: '#e9e6dc', gravata: '#ff6a3d', calca: '#3a4048', cabelo: '#55483d' });
      dy = 0; dx = ax; dz = az;
      pessoa({ x: 2.6, z: 7, modo: 'anda', roupa: '#26303d', gravata: '#c79a3c', cabelo: '#8a8a86', pele: '#e6b998', rota: [[2.6, 2.6], [2.6, 6.8], [7, 8.45], [11.4, 6.8], [11.4, 2.6], [11.4, 6.8], [7, 8.45], [2.6, 6.8]] });
      for (const [x, z] of [[.6, .6], [13.4, .6], [.6, 8.4], [13.4, 8.4]]) planta(x, z, 1.25);
    },
    neural(w, d) {
      b(w / 2, 0, d / 2, w, .012, d, '#1c2a5e'); for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) if ((i * 5 + j * 3) % 4 === 0) cil(.8 + i * 1.2, .012, .7 + j * 1.15, .13, .13, .01, j % 2 ? '#ff6b57' : '#8dd5c3', 4);
      ['#ff6b57', '#8dd5c3', '#f5f0b4'].forEach((c, i) => { const x = 1.1 + i * 1.15; b(x, 0, .65, .9, 1, .85, c); b(x, 1, .5, .9, 1.05, .55, c); b(x, 1.12, .79, .72, .55, .04, '*' + ['#58e0ff', '#ff9ad0', '#9dff8a'][i]); b(x, 1.85, .8, .82, .18, .06, '*#fff3c4'); b(x, .95, 1.05, .86, .08, .35, '#14193a'); bola(x - .2, 1.12, 1.05, .055, '#ff3b30', 8); });
      cil(8.9, 0, 2, 1.15, 1.3, .3, '#f5f0b4', 28); cil(8.9, .3, 2, 1, 1, .04, '*#ff6b57', 28);
      const bicho = solto(8.9, 1.75, 2, () => {
        poe(new T.ConeGeometry(.62, .42, 8, 1), '#ff6b57', 0, 1.02, -.06); cil(0, 1.25, 0, .03, .03, .25, '#fcf7e8', 6);
        bola(0, .38, 0, .52, '#5a48b8', 20); for (const q of [-1, 1]) { bola(q * .2, .46, .42, .15, '*#fcf7e8', 12); bola(q * .2, .46, .55, .065, '#111', 8); poe(new T.ConeGeometry(.5, 1, 3), '#ff6b57', q * .85, .35, -.05, 0, 0, q * -1.25); b(q * .1, .18, .47, .05, .1, .04, '#fff'); }
        b(0, .26, .47, .26, .03, .04, '#1c1540'); b(0, -.7, 0, .06, .65, .06, '#fcf7e8'); poe(new T.TorusGeometry(.13, .035, 6, 14, Math.PI), '#fcf7e8', .13, -.7, 0, Math.PI, 0, 0);
      }, true);
      anim.push(t => { bicho.position.y = 1.75 + Math.sin(t * 1.8) * .12; bicho.rotation.y = .78 + Math.sin(t * .7) * .4; });
      for (const [x, c, o] of [[3, '#ff6b57', { roupa: '#ff6b57', cabeca: 'fone', cabelo: '#241a14', barba: 1 }], [6, '#8dd5c3', { roupa: '#2e8f86', cabeca: 'fone', pele: '#8a5a3c', cabelo: '#0f0c0b' }]]) {
        mesa(x, 4, 2.3, .9, '#e9e5d4'); tela(x - .35, .76, 3.8, 1.3, .62, c); tela(x + .75, .76, 3.85, .55, .8, '#ffe07a'); b(x + .95, .0, 4.35, .3, .6, .5, '#15182c'); b(x + .95, .05, 4.61, .2, .5, .02, '*' + c);
        cadeira(x, 5.05, Math.PI, c); pessoa({ x, z: 5, ry: Math.PI, modo: 'digita', ...o });
      }
      pessoa({ x: 8, z: 5, modo: 'anda', roupa: '#f5f0b4', calca: '#1b2140', cabelo: '#a8452a', pele: '#efc4a2', rota: [[8.2, 5.4], [10, 5.2], [9.9, 3.8], [7.4, 3.6]] });
      b(4, 0, 7.6, 5.2, .5, 1.7, '#2a3550'); [['folha#5aa06a', '#f5f0b4'], ['terra#7a62c9', '#ff6b57'], ['terra#2f7fa8', '#8dd5c3']].forEach(([c, t], i) => { const x = 2.35 + i * 1.65; b(x, .5, 7.6, 1.55, .06, 1.5, t); poe(Geo.terreno(1.45, 1.4, 1.1, .09), c, x, .57, 7.6); for (let k = 0; k < 4; k++) poe(new T.OctahedronGeometry(.07 + k % 2 * .05), '*' + t, x - .45 + k * .3, .92 + k % 2 * .12, 7.35 + k % 3 * .22); });
      bb(9.9, 0, 7.9, 1.1, .34, 1, 'tecido#ff6b57', .14); poe(new T.SphereGeometry(.45, 20, 14), 'tecido#8dd5c3', 8.5, .3, 8);
    },
    medidor(w, d) {
      xadrez(w, d, .8, 'ceramica#98978f', 'ceramica#a6a49b');
      b(.2, .9, 2.6, .1, 1.7, 3.8, '#9b6b3f'); b(.6, .0, 2.6, .85, .8, 3.8, '#3a4246'); b(.62, .8, 2.6, .95, .1, 3.9, '#b07a46');
      for (let i = 0; i < 6; i++) { b(.29, 1.25 + (i % 2) * .55, 1.1 + i * .58, .05, .5, .07, i % 3 ? '#c94f2f' : '#ffc71f'); b(.29, 1.7 + (i % 2) * .55, 1.1 + i * .58, .06, .1, .24, '#8f989c'); }
      b(.65, .9, 1.4, .4, .3, .4, '#c94f2f');
      poe(new T.CylinderGeometry(.72, .72, .5, 26), '#ffc71f', 5.9, .74, 1.3, Math.PI / 2); poe(new T.CylinderGeometry(.42, .42, .54, 24), '#15181a', 5.9, .74, 1.3, Math.PI / 2); b(5.5, .02, 1.3, .8, .5, .5, '#ffc71f');
      b(3.6, .03, 1.3, 3.2, .03, .3, '#ffdf6b'); for (let i = 0; i < 16; i++) b(2.1 + i * .2, .06, i % 5 ? 1.2 : 1.25, .025, .01, i % 5 ? .1 : .2, '#15181a');
      for (let i = 0; i < 3; i++) { const a = i * 2.09 + .4; b(4.4 + Math.cos(a) * .24, 0, 4.4 + Math.sin(a) * .24, .05, 1.1, .05, '#2a2f31', 0, Math.sin(a) * .38, -Math.cos(a) * .38); }
      b(4.4, 1.05, 4.4, .3, .32, .3, '#ffc71f'); b(4.4, 1.15, 4.57, .12, .12, .03, '*#ff2b2b');
      const feixe = solto(0, 0, 0, () => { b(4.4, 1.2, 2.2, .025, .025, 4.2, '*#ff3b30'); b(7.4, 1.2, 4.4, 9.4, .025, .025, '*#ff3b30'); }); anim.push(t => { feixe.visible = Math.sin(t * 2.2) > -.75; });
      b(10.2, 0, 2.6, 4, 1.7, .12, 'reboco#cfcabd'); b(9.2, .02, 2.67, 2, 1.66, .02, 'tinta#2e8f86'); b(12.2, 0, 4.5, .12, 1.7, 3.9, 'reboco#cfcabd'); b(10.2, .012, 4.5, 3.9, .02, 3.8, 'concreto#a5a39a');
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (i + j < 7) b(8.6 + i * .63, .03, 2.98 + j * .63, .6, .035, .6, (i + j) % 2 ? '#cfa57c' : '#b98a62');
      b(10.2, 1.85, 2.6, 3.9, .03, .03, '*#ffc71f'); for (const x of [8.25, 12.15]) b(x, 1.76, 2.6, .03, .2, .03, '*#ffc71f'); b(12.2, 1.85, 4.5, .03, .03, 3.7, '*#ffc71f'); for (const z of [2.65, 6.35]) b(12.2, 1.76, z, .03, .2, .03, '*#ffc71f');
      for (const q of [-.22, .22]) { b(11.2 + q, 0, 3.25, .05, 1.7, .05, '#c2cace', 0, -.12); b(11.2 + q, 0, 3.75, .05, 1.7, .05, '#c2cace', 0, .12); } for (let i = 1; i < 5; i++) b(11.2, i * .33, 3.2 + i * .04, .44, .04, .09, '#c2cace');
      poe(Geo.engrenagem(.5, 14, .1, .2), '#8f989c', .32, 2.1, 5.4, 0, P2); poe(Geo.engrenagem(.32, 9, .1, .12), '#ffc71f', .32, 1.62, 6, 0, P2);
      [['#2e8f86', 0], ['#c94f2f', .5], ['#f2efe6', 1]].forEach(([c, i]) => { cil(6.4 + i, 0, 6.3, .2, .2, .42, '#c7cdd0', 14); cil(6.4 + i, .42, 6.3, .19, .19, .02, c, 14); });
      for (let i = 0; i < 6; i++) b(1.1, i * .07, 6, .8, .06, .8, i % 2 ? '#b98a62' : '#cfa57c', i * .05);
      pessoa({ x: 1.6, z: 2.6, ry: -Math.PI / 2, modo: 'para', bate: 1, roupa: '#c94f2f', calca: '#2e4a70', cabelo: '#4a2c1a', barba: 1 });
      pessoa({ x: 5, z: 5.6, modo: 'anda', roupa: '#3a4246', colete: '#ffc71f', cabeca: 'bone', chapeu: '#ffc71f', pele: '#a86d48', rota: [[2.6, 5.4], [5.8, 5.4], [6.6, 3.4], [3, 3.6]] });
    },
    correio(w, d) {
      b(w / 2, 0, d / 2, w, .012, d, 'ceramica#a9a497'); for (let i = 0; i < 12; i++) for (const x of [.18, w - .18]) b(x, .012, .3 + i * .58, .22, .01, .3, i % 2 ? '#d2435a' : '#2b5fa8', .4);
      for (const x0 of [.35, 6.1]) { b(x0 + 1.78, 0, .4, 3.6, 2.3, .5, '#8a5a34'); for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const x = x0 + .33 + i * .58; b(x, .2 + j * .52, .62, .48, .42, .1, '#4c2f1a'); for (let q = 0; q < (i * 3 + j) % 4 * 3 + 1; q++) copia(molde('carta', () => { b(0, 0, 0, .36, .018, .2, 'tinta#ffffff'); b(.11, .003, .1, .05, .012, .004, '#d2435a'); }), x + Geo.entre(-.03, .03), .215 + j * .52 + q * .024, .66, { ry: Geo.entre(-.08, .08), cor: ['#f7f4ea', '#e6eef8', '#efe2c4'][Geo.rnd() * 3 | 0] }); } }
      b(4.6, .48, 3.3, 6.2, .1, .85, 'borracha#2c3134'); for (let i = 0; i < 21; i++) cil(1.6 + i * .3, .53, 3.3, .05, .05, .8, '#8f989c', 10, P2, 0, 0); for (const x of [1.8, 4.6, 7.4]) for (const z of [2.98, 3.62]) b(x, 0, z, .08, .5, .08, '#6c767b'); for (const z of [2.86, 3.74]) b(4.6, .48, z, 6.2, .22, .05, '#d2435a');
      const cartas = [0, 1, 2, 3, 4, 5, 6].map(i => solto(0, .66, 3.3, () => { b(0, 0, 0, .5, .03, .34, i % 2 ? '#fdfbf4' : '#e6eef8'); b(.16, .031, -.09, .09, .005, .1, '#d2435a'); b(-.05, .031, .05, .2, .005, .02, '#7c8896'); }));
      const X0 = 1.6 + dx; anim.push(t => cartas.forEach((q, i) => { const f = (t * .065 + i / 7) % 1; q.position.x = X0 + f * 6.6; q.position.y = f > .94 ? .66 - (f - .94) * 8 : .66; }));
      poe(Geo.torno([[0, .03], [.32, .03], [.34, 0], [.44, .5], [.47, .52], [.44, .54], [.4, .5], [.3, .08], [0, .08]], 26), '#3a4246', 8.3, 0, 3.3);
      b(1, 0, 5.7, .8, 1.1, .7, '#2b5fa8'); poe(new T.CylinderGeometry(.35, .35, .8, 24, 1, false, 0, Math.PI), '#2b5fa8', 1, 1.1, 5.7, 0, P2, P2); b(1, .85, 6.06, .5, .08, .02, '#0f1c33');
      [[8.6, 0, 5.7, 1, .7], [8.4, .7, 5.7, .7, .5], [9.2, 0, 4.9, .6, .5], [7.6, 0, 6.1, .7, .45]].forEach(([x, y, z, l, h], i) => { b(x, y, z, l, h, l * .8, 'reboco#b98d5c', i * .12); b(x, y + h, z, .1, .01, l * .8, '#e8dcc0', i * .12); });
      pessoa({ x: 3.4, z: 4.6, ry: Math.PI, modo: 'para', bate: 1, roupa: '#2b5fa8', calca: '#1f2f4a', cabeca: 'bone', chapeu: '#2b5fa8', pele: '#e0aa82', barba: 1, cabelo: '#7a4a28' });
      pessoa({ x: 5, z: 5.6, modo: 'anda', roupa: '#d2435a', calca: '#2b3440', pele: '#8a5a3c', cabelo: '#111111', rota: [[2.4, 5.9], [6.6, 5.9], [6.4, 4.7], [3.6, 5.6]] });
    },
    descanso(w, d) {
      for (let i = 0; i < 12; i++) b(i * .667 + .33, 0, d / 2, .64, .012, d, i % 2 ? '#5b4635' : '#65503d'); b(10.5, 0, d / 2, 5, .014, d, 'borracha#2f3437');
      b(11.6, .35, 2, .5, .14, 1.5, '#a8321f'); for (const z of [1.45, 2.55]) b(11.6, 0, z, .4, .35, .08, '#2b3033'); for (const q of [-.45, .45]) b(11.6 + q, 0, 1.3, .07, 1.2, .07, '#2b3033'); cil(11.6, 1.1, 1.3, .025, .025, 1.9, '#c2cace', 10, 0, 0, P2); for (const q of [-.8, .8]) for (const e of [0, .09]) poe(Geo.cilindro(.27 - e, .27 - e, .08, 24), '#16181a', 11.6 + q + Math.sign(q) * e, 1.125, 1.3, 0, 0, P2);
      sofa(11.7, 5.9, 2, Math.PI, '#7a4425'); b(11.7, 0, 3.6, 1.8, .4, .4, '#3b2719'); tela(11.7, .4, 3.6, 1.5, .8, '#58e0ff');
      dx += 1.7;
      for (const i of [-1, 1]) for (const j of [-1, 1]) b(3 + i * 1.1, 0, 4.5 + j * .5, .16, .6, .16, '#3b2417');
      b(3, .55, 4.5, 2.7, .22, 1.5, '#5a3520'); b(3, .775, 4.5, 2.35, .02, 1.15, '#1f7a4d');
      [['#fff', -.7, 0], ['#e2b53e', .5, 0], ['#c23b2e', .65, .09], ['#2b5fa8', .65, -.09], ['#15181a', .8, 0], ['#ff6a1f', .8, .18], ['#7a3f98', .8, -.18]].forEach(([c, i, j]) => bola(3 + i, .84, 4.5 + j, .055, c, 10));
      cil(3, 2.3, 4.5, .03, .03, .001, '#222');
      b(2.4, 0, 1.6, 3.6, 1, .55, '#3b2417'); b(2.4, 1, 1.6, 3.8, .07, .7, '#b08457'); b(2.4, 0, .35, 3.8, 2.1, .3, '#2a2f31');
      for (let i = 0; i < 12; i++) for (const y of [.94, 1.49]) for (const q of [0, 1]) copia(molde('garrafa', () => { poe(Geo.torno([[0, 0], [.055, 0], [.06, .02], [.06, .2], [.025, .28], [.022, .35], [.028, .36], [0, .36]], 14, true), 'ceramica#ffffff', 0, 0, 0); cil(0, .07, 0, .062, .062, .09, '#f1e8d0', 14); }), .72 + i * .29 + q * .14, y, q ? .5 : .6, { ry: i, sy: Geo.entre(.85, 1.1), cor: ['#7a3b1c', '#3f7a4c', '#d9a24a', '#a9d6ea'][Geo.rnd() * 4 | 0] });
      b(2.4, .9, .55, 3.7, .04, .3, '#b08457'); b(2.4, 1.45, .55, 3.7, .04, .3, '#b08457'); b(1.2, 1.07, 1.6, .5, .5, .4, '#c9ced1'); b(1.2, 1.2, 1.81, .2, .1, .02, '*#ff8a3c');
      for (const x of [2, 2.9, 3.8]) { cil(x, 0, 2.4, .04, .2, .62, '#8f989c', 10); cil(x, .62, 2.4, .2, .2, .1, '#a8452a', 14); }
      const R = 1.57; for (const z of [2.05, 3.65]) { anel(6.6, .4, z, .34, .1, '#16181a', 0, R); poe(new T.CylinderGeometry(.24, .24, .08, 16), '#c2cace', 6.6, .4, z, 0, 0, R); }
      b(6.6, .4, 2.85, .34, .42, .75, '#7d868b'); poe(Geo.torno([[0, -.36], [.13, -.33], [.2, -.1], [.22, .12], [.15, .32], [0, .37]], 20, true), '#c8321f', 6.6, .95, 2.65, P2); poe(Geo.tubo([[6.78, .35, 2.6], [6.86, .3, 2.9], [6.86, .32, 3.4], [6.86, .42, 3.95]], .055), '#c2cace', 0, 0, 0); b(6.6, .82, 3.3, .34, .14, .75, '#1c1d1f', 0, -.08); b(6.6, .45, 2.2, .1, .75, .08, '#aab2b6', 0, -.35); b(6.6, 1.17, 2.34, .85, .05, .06, '#2a2f31'); bola(6.6, .98, 2.08, .14, '*#fff0c2', 12);
      tapete(6.6, 2.85, 1.6, 2.7, '#3a3f42');
      b(7.5, 0, 6.3, .12, 2.6, .12, '#2a2f31'); b(7.05, 2.5, 6.3, 1, .1, .1, '#2a2f31'); const saco = solto(6.65, 2.5, 6.3, () => { b(0, -.5, 0, .03, .5, .03, '#999'); cil(0, -1.7, 0, .24, .24, 1.2, '#a8321f', 16); cil(0, -1.2, 0, .245, .245, .1, '#f2efe6', 16); });
      anim.push(t => { saco.rotation.x = Math.sin(t * 2.4) * .1; });
      pessoa({ x: 1.3, z: 4.5, ry: 1.57, modo: 'para', bate: 1, roupa: '#33606b', cabelo: '#3b2417', pele: '#d9a57d' });
      pessoa({ x: 6, z: 6.2, ry: 1.57, modo: 'para', soca: 1, roupa: '#e9e6dc', calca: '#1c1d1f', pele: '#8a5a3c', cabelo: '#111' });
      dx -= 1.7;
    }
  };

  let texMancha;
  function mancha() {
    if (texMancha) return texMancha;
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return texMancha = new T.CanvasTexture(c);
  }
  function parede(eixo, pos, de, ate, portas) {
    let a = de; const t = (i, f) => { if (f - i < .05) return; const m = (i + f) / 2, l = f - i; eixo === 'x' ? (b(m, 0, pos, l, ALT, .16, '#3a4247'), b(m, ALT, pos, l, .05, .1, '*#ff8a45')) : (b(pos, 0, m, .16, ALT, l, '#3a4247'), b(pos, ALT, m, .1, .05, l, '*#ff8a45')); };
    for (const p of portas) { t(a, p); a = p + 1.5; } t(a, ate);
  }
  const CABOS = { solaris: [[12.05, 8.6], [12.05, 12.3], [15.2, 12.3]], obras: [[23.95, 8.6], [23.95, 12.3], [20.8, 12.3]], finvisto: [[9.6, 14.5], [14.3, 14.5]], neural: [[26.4, 14.5], [21.7, 14.5]], medidor: [[12.05, 20.2], [12.05, 16.7], [15.2, 16.7]], correio: [[18, 20.2], [18, 18.2]], descanso: [[23.95, 20.2], [23.95, 16.7], [20.8, 16.7]] };
  function cabos() {
    for (const [id, p] of Object.entries(CABOS)) {
      const cor = '*' + SALAS.find(s => s.id === id).cor, tam = p.slice(1).map((q, i) => Math.abs(q[0] - p[i][0]) + Math.abs(q[1] - p[i][1])), tot = tam.reduce((a, e) => a + e, 0);
      dx = OX; dz = OZ; cena.add(grupo(() => { dx = OX; dz = OZ; p.slice(1).forEach((q, i) => { const o = p[i]; b((o[0] + q[0]) / 2, .024, (o[1] + q[1]) / 2, Math.abs(q[0] - o[0]) + .09, .014, Math.abs(q[1] - o[1]) + .09, cor); }); cil(p[0][0], .024, p[0][1], .2, .2, .018, cor, 20); }, false));
      const pulso = solto(0, .07, 0, () => bola(0, 0, 0, .13, '*#ffffff', 12)); dx = OX; dz = OZ;
      const f0 = tot * .37; anim.push(t => { let k = (t * (ocupadas.has(id) ? 5 : 1.4) + f0) % tot, i = 0; while (i < tam.length - 1 && k > tam[i]) k -= tam[i++]; const f = Math.min(1, k / tam[i]), a = p[i], z = p[i + 1]; pulso.position.set(a[0] + (z[0] - a[0]) * f + OX, .07, a[1] + (z[1] - a[1]) * f + OZ); });
    }
  }
  function monta() {
    dx = OX; dz = OZ;
    const base = grupo(() => {
      dx = OX; dz = OZ;
      b(18, -.5, 13, 37, .5, 27, 'concreto#30383c'); b(18, -.64, 14.5, 42, .14, 34, '#3b4346'); b(18, -.02, 13, 36.3, .02, 26.3, '#2b3236');
      b(18, -.2, 26.52, 37, .06, .03, '*#ff8a45'); b(36.52, -.2, 13, .03, .06, 27, '*#ff8a45');
      [[-1.8, 3, 1.2], [-1.7, 9, 1], [-1.9, 14.5, 1.3], [-1.7, 20, 1.05], [-1.8, 26, 1.2], [3, -1.6, 1.2], [9, -1.5, 1], [15, -1.7, 1.3], [22, -1.5, 1.1], [29, -1.7, 1.2], [35, -1.5, 1], [38, 16, 1.1], [38.1, 23, 1], [38, 29.5, 1.2], [2, 30.3, 1.2], [9, 30.4, 1], [24, 30.4, 1.05]].forEach(([x, z, e]) => pinheiro(x, -.5, z, e));
      parede('x', 10, 0, 36, [11.3, 23.2]); parede('x', 19, 0, 36, [11.3, 17.25, 23.2]);
      parede('z', 13, 0, 10, []); parede('z', 11, 10, 19, [13.75]); parede('z', 25, 10, 19, [13.75]); parede('z', 13, 19, 26, []); parede('z', 23, 19, 26, []);
      const GRAMA = [[-3, -2.5, 39, -.55], [-3, -.55, -.55, 26.6], [36.55, -.55, 39, 26.6], [-3, 26.6, 15.9, 28.7], [18.5, 26.6, 27, 28.7], [-3, 29.7, 15.9, 31.5], [18.5, 29.7, 27, 31.5]];
      for (const k of [0, 1, 2]) molde('tufo' + k, () => poe(Geo.tufo(leve ? 5 : 8), 'folha#ffffff', 0, 0, 0), false);
      for (const [x0, z0, x1, z1] of GRAMA) {
        b((x0 + x1) / 2, -.52, (z0 + z1) / 2, x1 - x0, .06, z1 - z0, 'terra#33452f');
        espalha(x0 + .08, z0 + .08, x1 - .08, z1 - .08, leve ? .4 : .185, (x, z) => copia('tufo' + (Geo.rnd() * 3 | 0), x, -.46, z, { ry: Geo.rnd() * 6.28, s: Geo.entre(.7, 1.45), cor: ['#2f6440', '#3a7046', '#4a7a42'][Geo.rnd() * 3 | 0], tom: Geo.entre(.55, .95) }), .12);
        espalha(x0 + .1, z0 + .1, x1 - .1, z1 - .1, 1.1, (x, z) => copia(molde('flor', () => { cil(0, 0, 0, .008, .01, .24, '#3f7a4c', 5); for (let i = 0; i < 5; i++) poe(new T.SphereGeometry(.026, 6, 4), 'gente#ffffff', Math.cos(i * 1.257) * .035, .25, Math.sin(i * 1.257) * .035); }, false), x, -.46, z, { s: Geo.entre(.8, 1.3), cor: ['#ffb36b', '#f4f0e2', '#ff8f7a'][Geo.rnd() * 3 | 0] }), .42);
      }
      for (const k of [0, 1, 2]) molde('moita' + k, () => poe(Geo.moita(.5 + k * .01), 'agulha#ffffff', 0, 0, 0));
      const mt = (x, z, e) => copia('moita' + (Geo.rnd() * 3 | 0), x, -.3, z, { ry: Geo.rnd() * 6.28, s: e, sy: e * Geo.entre(.85, 1.1), cor: ['#3f7a4c', '#4c8a58', '#2f6440'][Geo.rnd() * 3 | 0] });
      for (let i = 0; i < 11; i++) if (i !== 8) { const x = 1.2 + i * 1.95; mt(x, 27.6, 1 + i % 3 * .14); mt(x + .85, 27.8, .68); }
      for (let i = 0; i < 6; i++) mt(37.6, 1.5 + i * 2, 1);
      for (let i = 0; i < 5; i++) b(17.2, -.49, 27 + i * .75, 1.7, .05, .6, '#c1bfb5');
      const X = 30, Z = 28.2; b(X, -.2, Z, 3.6, .5, 1.45, '#22363c'); b(X - .1, .3, Z, 1.4, .62, 1.35, '#22363c'); b(X - .1, .38, Z, 1.44, .42, 1.2, '*#9cc6d4'); b(X + 1.15, .3, Z, 1.3, .2, .08, '#22363c', 0); b(X + 1.2, .3, Z - .66, 1.3, .2, .1, '#2b444b'); b(X + 1.2, .3, Z + .66, 1.3, .2, .1, '#2b444b'); b(X - 1.82, -.02, Z, .04, .16, 1.1, '*#ffe9b0');
      for (const i of [-1.1, 1.1]) for (const j of [-.7, .7]) { poe(new T.CylinderGeometry(.34, .34, .22, 16), '#16181a', X + i, -.2, Z + j, Math.PI / 2); poe(new T.CylinderGeometry(.18, .18, .24, 12), '#c2cace', X + i, -.2, Z + j, Math.PI / 2); }
    });
    cena.add(base);
    cabos();
    [[18, -.08, 36.4, .2, 0, -1], [18, 26.08, 36.4, .2, 0, 1], [-.08, 13, .2, 26.4, -1, 0], [36.08, 13, .2, 26.4, 1, 0]].forEach(([x, z, w, d, nx, nz]) => {
      const g = grupo(() => { b(0, 0, 0, w, 1, d, '#2b3236'); b(0, 1, 0, w + .02, .02, d + .02, '*#ff8a45'); }); g.position.set(x + OX, -.02, z + OZ); g.userData = { nx, nz }; g.scale.y = 3; cena.add(g); paredes.push(g);
    });
    for (const s of SALAS) {
      sala = s.id; dx = s.x + OX; dz = s.z + OZ;
      const ax = dx, az = dz;
      const g = grupo(() => {
        dx = ax; dz = az; DECOR[s.id](s.w, s.d);
        for (const [x, z, w, d] of [[s.w / 2, .15, s.w - .3, .06], [s.w / 2, s.d - .15, s.w - .3, .06], [.15, s.d / 2, .06, s.d - .3], [s.w - .15, s.d / 2, .06, s.d - .3]]) b(x, .02, z, w, .03, d, '*' + s.cor);
      }); cena.add(g);
      const m = new T.Mesh(new T.PlaneGeometry(s.w * 1.25, s.d * 1.35), new T.MeshBasicMaterial({ map: mancha(), color: s.cor, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
      m.rotation.x = -Math.PI / 2; m.position.set(ax + s.w / 2, .045, az + s.d / 2); cena.add(m); brilhos.push({ m, id: s.id });
    }
    carimba();
  }
  const dir = () => new T.Vector3(Math.sin(giro) * Math.cos(ELEV), Math.sin(ELEV), Math.cos(giro) * Math.cos(ELEV));
  function cabe() {
    const s = Math.abs(Math.sin(giro)), c = Math.abs(Math.cos(giro)), larg = (W < 600 ? 38.5 : 39) * c + (W < 600 ? 29 : 31) * s, alt = (39 * s + 31 * c) * Math.sin(ELEV) + 6;
    return Math.min(W / larg, H / alt);
  }
  function aplica() {
    alvo.x = Math.max(-19, Math.min(19, alvo.x)); alvo.z = Math.max(-15, Math.min(15, alvo.z));
    cam.left = -W / 2 / esc; cam.right = W / 2 / esc; cam.top = H / 2 / esc; cam.bottom = -H / 2 / esc; cam.updateProjectionMatrix();
    cam.position.copy(alvo).addScaledVector(dir(), 60); cam.lookAt(alvo); cam.updateMatrixWorld();
    for (const p of paredes) { const fundo = p.userData.nx * Math.sin(giro) + p.userData.nz * Math.cos(giro) < 0; const y = fundo ? 3 : .35; if (Math.abs(p.scale.y - y) > .01) { p.scale.y = y; ren.shadowMap.needsUpdate = true; } }
    sujo = 3; rotulo = true; gesto = performance.now() + 250;
  }
  function vai(o) {
    const d = { x: o.x ?? alvo.x, z: o.z ?? alvo.z, esc: o.esc ?? esc, giro: o.giro ?? giro };
    if (calmo) { alvo.set(d.x, 0, d.z); esc = d.esc; giro = d.giro; ir = null; aplica(); return; }
    ir = { t: 0, de: { x: alvo.x, z: alvo.z, esc, giro }, para: d };
  }
  const geral = () => { giroAlvo = giro; const e = cabe(); escMin = e * .8; vai({ x: 0, z: 0, esc: e }); foco = null; Luz.foco(null); };
  let foco = null, giroAlvo = Math.PI / 4;
  function foca(id) {
    const s = SALAS.find(k => k.id === id); if (!s) return geral(); foco = id; Luz.foco(s.cor);
    const l = (s.w + s.d) * .707 + 2.5, a = (s.w + s.d) * .707 * Math.sin(ELEV) + 4.5;
    vai({ x: s.x + s.w / 2 + OX, z: s.z + s.d / 2 + OZ, esc: Math.min(W / l, H / a, 90) });
  }
  function chao(px, py) {
    const r = new T.Raycaster(); r.setFromCamera({ x: px / W * 2 - 1, y: -(py / H * 2 - 1) }, cam);
    return r.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
  }
  function zoom(f, px = W / 2, py = H / 2) {
    ir = null; const a = chao(px, py); esc = Math.max(escMin, Math.min(110, esc * f)); aplica(); const d = chao(px, py);
    if (a && d) { alvo.x += a.x - d.x; alvo.z += a.z - d.z; aplica(); }
  }
  function gestos() {
    const p = new Map(); let mexeu = 0, dist = 0;
    const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener('pointerdown', e => { p.set(e.pointerId, pos(e)); if (p.size === 1) mexeu = 0; else mexeu = 99; cv.setPointerCapture(e.pointerId); dist = 0; });
    cv.addEventListener('pointermove', e => {
      const a = p.get(e.pointerId); if (!a) return; const n = pos(e);
      if (p.size === 1) {
        mexeu += Math.hypot(n.x - a.x, n.y - a.y);
        if (mexeu > 6) { ir = null; const u = chao(a.x, a.y), v = chao(n.x, n.y); if (u && v) { alvo.x += u.x - v.x; alvo.z += u.z - v.z; aplica(); } cv.classList.add('pega'); }
      }
      p.set(e.pointerId, n);
      if (p.size === 2) { const [q, w] = [...p.values()], d = Math.hypot(q.x - w.x, q.y - w.y); if (dist) zoom(d / dist, (q.x + w.x) / 2, (q.y + w.y) / 2); dist = d; }
    });
    const fim = e => { const a = p.get(e.pointerId); p.delete(e.pointerId); cv.classList.remove('pega'); dist = 0; if (e.type === 'pointerup' && a && mexeu < 7) { const c = chao(a.x, a.y), x = c.x - OX, z = c.z - OZ, s = SALAS.find(k => x >= k.x && x < k.x + k.w && z >= k.z && z < k.z + k.d); if (s) aoTocar(s.id); } };
    cv.addEventListener('pointerup', fim); cv.addEventListener('pointercancel', fim);
    cv.addEventListener('wheel', e => { e.preventDefault(); const q = pos(e); zoom(Math.exp(-e.deltaY * .0014), q.x, q.y); }, { passive: false });
  }
  let ult = 0, relogio = 0, gesto = 0, rotulo = true;
  function passo(agora) {
    requestAnimationFrame(passo);
    if (document.hidden) return; const dt = Math.min(.1, (agora - ult) / 1000); if (dt < (ir || agora < gesto ? .014 : .03)) return; if (ult && agora - ult < 1000) alivia(agora - ult); ult = agora;
    if (ir) {
      ir.t = Math.min(1, ir.t + dt / .75); const k = 1 - Math.pow(1 - ir.t, 3), m = c => ir.de[c] + (ir.para[c] - ir.de[c]) * k;
      alvo.set(m('x'), 0, m('z')); esc = m('esc'); giro = m('giro'); if (ir.t === 1) ir = null; aplica();
    }
    if (calmo) { if (sujo-- > 0) { Luz.desenha(); aoMover(); } return; }
    relogio += dt; for (const f of anim) f(relogio);
    for (const p of gente) {
      const { o } = p, t = relogio + p.fase, on = ocupadas.has(p.sala), v = on ? 2.2 : 1;
      if (o.modo === 'digita') { p.bE.rotation.x = -1.15 + Math.sin(t * 9 * v) * .09; p.bD.rotation.x = -1.15 + Math.cos(t * 8 * v) * .09; p.corpo.rotation.z = Math.sin(t * .8) * .03; }
      else if (o.modo === 'para') {
        p.corpo.rotation.y = Math.sin(t * .6) * .15;
        if (o.bate) { p.bD.rotation.x = -1 + Math.sin(t * 3 * v) * .35; p.bE.rotation.x = -.8; }
        if (o.soca) { p.bD.rotation.x = -1.5 + Math.max(0, Math.sin(t * 5)) * .9; p.bE.rotation.x = -1.5 + Math.max(0, -Math.sin(t * 5)) * .9; }
      } else {
        const a = p.rota[p.i];
        if (p.espera > 0) { p.espera -= dt * v; for (const q of [p.bE, p.bD, p.pE, p.pD]) q.rotation.x *= .8; }
        else {
          const x = a[0] - p.g.position.x, z = a[1] - p.g.position.z, d = Math.hypot(x, z);
          if (d < .06) { p.i = (p.i + 1) % p.rota.length; p.espera = 1.5 + (p.fase % 3); }
          else { const s = Math.min(d, dt * .95 * v); p.g.position.x += x / d * s; p.g.position.z += z / d * s; let g = Math.atan2(x, z) - p.g.rotation.y; g = Math.atan2(Math.sin(g), Math.cos(g)); p.g.rotation.y += g * .22; const w = Math.sin(t * 7 * v) * .55; p.pE.rotation.x = w; p.pD.rotation.x = -w; p.bE.rotation.x = -w * .8; p.bD.rotation.x = w * .8; }
        }
      }
      p.g.position.y = p.base + (on ? Math.abs(Math.sin(t * 5)) * .09 : 0);
    }
    Luz.desenha(relogio); if (rotulo) { rotulo = false; aoMover(); }
  }
  function luzes() {
    ceu.intensity = (noite ? .34 : .6) * (leve ? 1.9 : 1); ceu.color.set(noite ? '#a9c0dc' : '#ffffff'); ceu.groundColor.set(noite ? '#3a332e' : '#b9a78f');
    luz.intensity = noite ? .72 : 1.5; luz.color.set(noite ? '#ffd9b0' : '#fff0d6'); ren.toneMappingExposure = noite ? 1.05 : 1.12; Pbr.brilho(noite ? .75 : 1.1); Luz.noite(noite);
    for (const k of brilhos) k.m.material.opacity = (noite ? .2 : 0) + (ocupadas.has(k.id) ? .35 : 0); sujo = 3;
  }
  let lentos = 0, medidos = 0;
  const lembra = v => { try { if (v === undefined) { const [n, q] = (leve && localStorage.getItem('escritorio-nivel') || '').split(' '); return q && Date.now() - q < 7 * 864e5 ? +n : undefined; } if (leve) localStorage.setItem('escritorio-nivel', v + ' ' + Date.now()); } catch (x) { /* sem armazenamento, só não lembra */ } };
  function alivia(ms) {
    if (++medidos < 12) return; lentos += ms > (leve ? 45 : 55) ? 1 : 0;
    if (medidos >= (leve ? 36 : 52)) { if (lentos > (leve ? 11 : 24) && Luz.nivel() > 0) { Luz.nivel(Luz.nivel() - 1); lembra(Luz.nivel()); ajusta(); sujo = 3; } medidos = lentos = 0; }
  }
  function ajusta() { ren.setPixelRatio(Math.min(devicePixelRatio || 1, Luz.nitidez(), Math.sqrt(3.6e6 / (W * H)))); ren.setSize(W, H, false); Luz.tamanho(W, H); }
  return {
    inicia(o) {
      cv = o.canvas; aoTocar = o.aoTocar; aoMover = o.aoMover;
      ren = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); ren.outputEncoding = T.sRGBEncoding; ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap; ren.shadowMap.autoUpdate = false;
      cena = new T.Scene(); cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 140);
      leve = Math.min(screen.width, screen.height) < 700 || matchMedia('(hover:none) and (pointer:coarse)').matches || (navigator.hardwareConcurrency || 8) < 4; Geo.simplifica(leve);
      if (leve) {
        ren.shadowMap.type = T.BasicShadowMap; const K = T.ShaderChunk, c = 'shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );'; K.shadowmap_pars_fragment = K.shadowmap_pars_fragment.replace(c, 'vec2 pS = .6 / shadowMapSize; shadow = .25 * (texture2DCompare(shadowMap, shadowCoord.xy + pS, shadowCoord.z) + texture2DCompare(shadowMap, shadowCoord.xy - pS, shadowCoord.z) + texture2DCompare(shadowMap, shadowCoord.xy + vec2(pS.x, -pS.y), shadowCoord.z) + texture2DCompare(shadowMap, shadowCoord.xy + vec2(-pS.x, pS.y), shadowCoord.z));');
      } Pbr.inicia(ren, leve); matL = Luz.veste(new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), { hdr: 1 });
      ceu = new T.HemisphereLight(0xffffff, 0xb9a78f, .8); luz = new T.DirectionalLight(0xffffff, .8); luz.position.set(9, 26, 15); luz.castShadow = true; luz.shadow.mapSize.set(leve ? 1024 : 2048, leve ? 1024 : 2048); luz.shadow.bias = -.0006; luz.shadow.normalBias = .03;
      Object.assign(luz.shadow.camera, { left: -26, right: 26, top: 23, bottom: -23, near: 1, far: 75 }); cena.add(ceu, luz);
      monta();
      const centro = s => ({ x: s.x + s.w / 2 + OX, z: s.z + s.d / 2 + OZ, rx: s.w * .5, rz: s.d * .52, cor: s.cor, f: s.id === 'comando' ? 1.5 : 1 }), cones = SALAS.map(centro), ob = cones[SALAS.findIndex(s => s.id === 'obras')];
      ob.x = 8.4 + 13 + OX; ob.rx = 8.4; cones.push({ x: 33 + OX, z: 5 + OZ, rx: 3.2, rz: 5, cor: '#8fb6dc', f: 1 });
      Luz.inicia({ ren, cena, cam, sol: luz, nuvem: Pbr.nuvem(), leve, teto: lembra(), movel: gente.map(p => p.g), cones, bolas: [{ x: 6.4 + OX, y: 2, z: 5.5 + OZ, r: 3.2, cor: '#ff9a3c', f: .05 }, { x: 0, y: 1.6, z: 0, r: 2, cor: '#ff8a45', f: .035 }] });
      luzes(); gestos(); ren.shadowMap.needsUpdate = true; this.mede(true);
      if (o.foco) foca(o.foco); requestAnimationFrame(passo);
    },
    mede(primeira) {
      const r = cv.parentElement.getBoundingClientRect(); if (!r.width || !r.height) return; W = r.width; H = r.height; ajusta();
      escMin = cabe() * .8; if (primeira) { esc = cabe(); aplica(); } else if (foco) foca(foco); else geral();
      Luz.desenha();
    },
    nivel(k) { if (k !== undefined) { Luz.nivel(k); ajusta(); sujo = 3; } return Luz.nivel(); },
    foca, geral, zoom: f => zoom(f), gira() { giroAlvo += Math.PI / 2; vai({ giro: giroAlvo }); },
    noite(v) { noite = v; luzes(); }, ocupa(s) { ocupadas = s; luzes(); },
    ponto(s) { const v = new T.Vector3(s.x + s.w / 2 + OX, 2.3, s.z + s.d / 2 + OZ).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; }
  };
})();
