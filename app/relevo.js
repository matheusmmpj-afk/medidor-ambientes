// Vista em 3D da área medida: uma maquete com o piso na cor do material, as paredes do fundo em pé e a
// medida de cada lado. Um dedo gira, dois ampliam, dois toques voltam ao começo. As paredes da frente
// somem: basta pintar na ordem.
import { h, m2, n } from './base.js';
import { letrasProntas } from './quadro.js';

const TINTA = '#15181a';
const GROSSO = 0.14; // m: laje e parede. É só desenho, não medida
const FORA = 0.38; // m: a cota deitada no chão, do lado de fora
const DENTRO = -0.34; // m: com parede ou outro piso atrás, a cota passa para dentro
const CURTO = -0.62; // m: lado com menos de 1 m
const TOQUE_DUPLO_MS = 320;
export const OLHAR = { alto: 1.02, volta: -0.36, perto: 1 };

const area2 = (ps) => ps.reduce((s, a, i) => { const b = ps[(i + 1) % ps.length]; return s + a.x * b.y - b.x * a.y; }, 0);
/** Centro de massa do contorno. */
export function centro(ps) {
  let [x, y] = [0, 0];
  const s = area2(ps);
  ps.forEach((a, i) => { const b = ps[(i + 1) % ps.length]; const c = a.x * b.y - b.x * a.y; x += (a.x + b.x) * c; y += (a.y + b.y) * c; });
  return s ? { x: x / (3 * s), y: y / (3 * s) } : { ...ps[0] };
}
export function dentro(p, ps) {
  let d = false;
  ps.forEach((a, i) => { const b = ps[(i + 1) % ps.length]; if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y)) d = !d; });
  return d;
}
/** No meio; se já houver algo ali, um pouco para o lado de algum canto. */
export function lugares(ps, passos = [0.3, 0.5]) {
  const c = centro(ps);
  return [c, ...passos.flatMap((s) => ps.map((p) => ({ x: c.x + (p.x - c.x) * s, y: c.y + (p.y - c.y) * s }))).filter((p) => dentro(p, ps))];
}
/** Cor de cada área, na ordem em que aparecem: a mesma na lista, no 3D e no início. */
export function materiais(tipos) {
  let i = -1;
  return tipos.map((t) => (t === 'canteiro' ? '--m-canteiro' : t === 'parede' ? '--m-parede' : `--m-piso-${((i += 1) % 4) + 1}`));
}

/**
 * `cena()`: { pisos: [{ g, pontos }], paredes }, de conjunto.js. `area(g)`: m² ou null; sem nenhuma, não há
 * medida para escrever. `mostra(camada, grupo)`: o que está à vista. `aoTocar(grupo)`. `olhar`: posição guardada. `folga()`: { topo, base, lados } livres
 * em volta do desenho. `parado`: só ilustração. `depois(d)`: desenha por cima.
 */
export function relevo({ cena, area = () => null, mostra = () => true, aoTocar = () => {}, olhar: o, folga = () => ({}), parado = false, rotulo, longe: distancia = 1.9, depois = null }) {
  const tela = h('canvas', { id: parado ? null : 'tela-3d', tabindex: parado ? null : '0', role: 'img', 'aria-label': rotulo ?? 'A área medida em 3D. Arraste para girar; setas também giram' });
  const palco = h('div.palco.relevo', null, tela);
  const g = tela.getContext('2d');
  const dedos = new Map();
  let c = cena();
  let andou = 0;
  let toque = null; // último toque sem arrastar, para o toque duplo
  let olhando = null;
  let quadro = null; // { W, H, F, x, y }: enquadramento. Não muda ao girar, senão o desenho respira
  let cores = {};

  /** Câmera em volta do meio do piso: { olho, cru(ponto) }, com `cru` ainda sem escala. */
  function camera() {
    const ps = c.pisos.flatMap((p) => p.pontos);
    const [xs, ys] = [ps.map((p) => p.x), ps.map((p) => p.y)];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const longe = Math.hypot(x1 - x0, y1 - y0) * distancia; // de longe a lente distorce pouco
    const [cp, sp, cy, sy] = [Math.cos(o.alto), Math.sin(o.alto), Math.cos(o.volta), Math.sin(o.volta)];
    const alvo = [(x0 + x1) / 2, (y0 + y1) / 2];
    return {
      olho: { x: alvo[0] + longe * cp * sy, y: alvo[1] - longe * cp * cy },
      cru({ x, y, z = 0 }) {
        const [dx, dy] = [x - alvo[0], y - alvo[1]];
        const [lado, fundo] = [dx * cy + dy * sy, dy * cy - dx * sy];
        const d = Math.max(longe * 0.05, longe + fundo * cp - z * sp);
        return { x: lado / d, y: -(fundo * sp + z * cp) / d };
      },
    };
  }
  /** Só as paredes do fundo, vistas de dentro; as da frente tapariam o piso. */
  const doFundo = (olho) => (mostra('paredes') ? c.paredes : []).filter((p) => {
    const lado = (q) => (p.b.x - p.a.x) * (q.y - p.a.y) - (p.b.y - p.a.y) * (q.x - p.a.x);
    return lado(p.dentro) * lado(olho) > 0;
  });
  function enquadrar(W, H, { olho, cru }) {
    const { topo = 40, base = 40, lados = 40 } = folga();
    const ps = [...c.pisos.flatMap((p) => p.pontos), ...doFundo(olho).flatMap((p) => [{ ...p.a, z: p.alto }, { ...p.b, z: p.alto }])].map(cru);
    const [xs, ys] = [ps.map((p) => p.x), ps.map((p) => p.y)];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const util = Math.max(60, H - topo - base);
    quadro = { W, H, F: Math.min((W - 2 * lados) / (x1 - x0), util / (y1 - y0)), x: (x0 + x1) / 2, y: (y0 + y1) / 2, meio: topo + util / 2 };
  }
  function lerCores() {
    const e = getComputedStyle(palco);
    cores = Object.fromEntries(['--maquete', '--maquete-sombra', '--m-canteiro', '--m-piso-1', '--m-piso-2', '--m-piso-3', '--m-piso-4'].map((k) => [k, e.getPropertyValue(k).trim()]));
  }

  // ---------- desenho ----------
  function forma(ps, cor, borda = null, larg = 1, tracejado = []) {
    g.beginPath(); ps.forEach((p) => g.lineTo(p.x, p.y)); g.closePath();
    if (cor) { g.fillStyle = cor; g.fill(); }
    if (borda) { g.strokeStyle = borda; g.lineWidth = larg; g.setLineDash(tracejado); g.stroke(); g.setLineDash([]); }
  }
  function parede(p, naTela) {
    const [dx, dy] = [p.b.x - p.a.x, p.b.y - p.a.y];
    const l = Math.hypot(dx, dy) || 1;
    const lado = (p.dentro.x - (p.a.x + p.b.x) / 2) * -dy + (p.dentro.y - (p.a.y + p.b.y) / 2) * dx > 0 ? -1 : 1;
    const atras = (q) => ({ x: q.x - (dy / l) * GROSSO * lado, y: q.y + (dx / l) * GROSSO * lado });
    const em = (...qs) => qs.map(([q, z]) => naTela({ x: q.x, y: q.y, z }));
    const [a, b, z] = [p.a, p.b, p.alto];
    for (const q of [a, b]) forma(em([q, 0], [atras(q), 0], [atras(q), z], [q, z]), '#b3b8b6');
    forma(em([a, 0], [b, 0], [b, z], [a, z]), Math.abs(dx) > Math.abs(dy) ? '#e4e6e4' : '#d2d6d4', '#8b9391');
    forma(em([a, z], [b, z], [atras(b), z], [atras(a), z]), '#f7f8f7', '#8b9391');
  }
  const medir = (letra, s) => { g.font = letra; return g.measureText(s).width; };
  const escrever = (letra, s, x, y) => { g.font = letra; g.fillText(s, x, y); };

  function rotulos(pisos, paredes, naTela, W, H) {
    const postos = [];
    const cabe = (p, larg, alt) => {
      if (p.x - larg / 2 < 4 || p.x + larg / 2 > W - 4 || p.y - alt / 2 < 4 || p.y + alt / 2 > H - 4) return false;
      if (postos.some((t) => Math.abs(t.x - p.x) < (t.larg + larg) / 2 + 2 && Math.abs(t.y - p.y) < (t.alt + alt) / 2 + 2)) return false;
      return postos.push({ ...p, larg, alt });
    };
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const placas = []; // por cima das cotas
    const maior = Math.max(...pisos.map((p) => p.m2));
    // Da menor área para a maior: assim o canteiro nunca fica sem nome.
    for (const p of [...pisos].sort((a, b) => a.m2 - b.m2)) {
      const [t1, t2] = p.m2 === maior ? [16, 34] : [13, 22];
      const [l1, l2] = [`500 ${t1}px Barlow, sans-serif`, `600 ${t2}px "Barlow Condensed", sans-serif`];
      const valor = area(p.g);
      const tamanho = valor == null ? '' : m2(valor);
      const larg = Math.max(medir(l1, p.g.nome), medir(l2, tamanho)) + 6;
      const alt = tamanho ? t1 + t2 + 4 : t1 + 8;
      const texto = (q) => () => {
        g.fillStyle = TINTA;
        escrever(l1, p.g.nome, q.x, tamanho ? q.y - alt / 2 + t1 : q.y + t1 * 0.35);
        if (tamanho) escrever(l2, tamanho, q.x, q.y + alt / 2 - 3);
      };
      const noPiso = lugares(p.tela, [0.2, 0.35, 0.5]).find((q) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([u, v]) => dentro({ x: q.x + (u * larg) / 2, y: q.y + (v * alt) / 2 }, p.tela)) && cabe(q, larg, alt));
      if (noPiso) { placas.push(texto(noPiso)); continue; }
      const q = lugares(p.tela, [0.25, 0.45, 0.6]).find((o2) => cabe(o2, larg + 8, alt + 4));
      if (!q) continue;
      placas.push(() => {
        const [x, y, w, a] = [q.x - larg / 2 - 4, q.y - alt / 2 - 2, larg + 8, alt + 4];
        g.fillStyle = p.cor; g.fillRect(x, y, w, a);
        g.strokeStyle = TINTA; g.lineWidth = 1.5; g.strokeRect(x, y, w, a);
        texto(q)();
      });
    }
    if (mostra('medidas') && pisos.some((p) => area(p.g) != null)) lados(pisos, paredes).forEach((e) => cota(e, cabe, naTela));
    placas.forEach((f) => f());
  }
  /** Lados a escrever: os de fora antes; o que dois pisos dividem, uma vez só. */
  function lados(pisos, paredes) {
    const vistos = [];
    return pisos.flatMap((p) => {
      const giro = area2(p.pontos) > 0 ? 1 : -1;
      return p.pontos.map((a, i) => {
        const b = p.pontos[(i + 1) % p.pontos.length];
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6;
        const normal = { x: ((b.y - a.y) / l) * giro, y: (-(b.x - a.x) / l) * giro };
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const em = (d) => ({ x: m.x + normal.x * d, y: m.y + normal.y * d });
        return { a, b, l, m, normal, cor: p.cor, conta: p.g.conta, dividido: pisos.some((q) => dentro(em(0.2), q.pontos)), tapado: pisos.some((q) => dentro(em(FORA), q.pontos)) || paredes.some((q) => encostada(q, m, em(FORA))) };
      });
    }).filter((e) => {
      if (e.l < 0.2 || vistos.some((v) => Math.abs(v.l - e.l) < 0.05 && Math.hypot(v.m.x - e.m.x, v.m.y - e.m.y) < 0.1)) return false;
      return vistos.push(e);
    }).sort((a, b) => b.conta - a.conta || a.dividido - b.dividido || b.l - a.l);
  }
  /** A cota cairia em cima desta parede. */
  function encostada(p, m, fora) {
    const [dx, dy] = [p.b.x - p.a.x, p.b.y - p.a.y];
    const l = Math.hypot(dx, dy) || 1;
    return Math.abs((dx * (fora.y - p.a.y) - dy * (fora.x - p.a.x)) / l) < 0.6 && Math.abs((dx * (m.x - p.a.x) + dy * (m.y - p.a.y)) / l / l - 0.5) < 0.6;
  }
  function cota(e, cabe, naTela) {
    const curto = e.l < 1;
    const d = curto ? CURTO : e.tapado ? DENTRO : FORA;
    const em = (q, s = 0) => ({ x: q.x + e.normal.x * (d + s), y: q.y + e.normal.y * (d + s) });
    const [A, B] = [em(e.a), em(e.b)];
    const letra = '600 17px "Barlow Condensed", sans-serif';
    const texto = `${n(e.l)} m`;
    const larg = medir(letra, texto) + 8;
    const p = [0.5, 0.36, 0.64, 0.24, 0.76, 0.14, 0.86].map((s) => naTela({ x: A.x + (B.x - A.x) * s, y: A.y + (B.y - A.y) * s })).find((q) => cabe(q, larg, 20));
    if (!p) return; // sem lugar: aparece ao girar ou ampliar
    const [pa, pb] = [naTela(A), naTela(B)];
    if (!curto && !e.tapado && Math.hypot(pa.x - pb.x, pa.y - pb.y) > larg + 22) {
      g.beginPath();
      for (const [u, v] of [[pa, pb], ...[e.a, e.b].map((q) => [naTela(em(q, 0.13)), naTela(em(q, -0.13))])]) { g.moveTo(u.x, u.y); g.lineTo(v.x, v.y); }
      g.strokeStyle = TINTA; g.lineWidth = 1.25; g.stroke();
    }
    g.fillStyle = curto || e.tapado ? e.cor : cores['--maquete']; g.fillRect(p.x - larg / 2, p.y - 10, larg, 20);
    g.fillStyle = TINTA; escrever(letra, texto, p.x, p.y + 6);
  }

  function desenhar() {
    const [W, H] = [palco.clientWidth, palco.clientHeight];
    if (!W || !H || !c.pisos.length) return;
    const r = Math.min(devicePixelRatio || 1, 2.5);
    if (tela.width !== Math.round(W * r) || tela.height !== Math.round(H * r)) { tela.width = Math.round(W * r); tela.height = Math.round(H * r); }
    const { olho, cru } = camera();
    if (!quadro || quadro.W !== W || quadro.H !== H) enquadrar(W, H, { olho, cru });
    const F = quadro.F * o.perto;
    const naTela = (p) => { const q = cru(p); return { x: W / 2 + (q.x - quadro.x) * F, y: quadro.meio + (q.y - quadro.y) * F }; };
    olhando = { naTela };
    g.setTransform(r, 0, 0, r, 0, 0);
    g.fillStyle = cores['--maquete']; g.fillRect(0, 0, W, H);
    g.lineJoin = 'round';
    const tons = materiais(c.pisos.map((p) => p.g.tipo));
    const pisos = c.pisos.map((p, i) => ({ ...p, tela: p.pontos.map(naTela), cor: cores[tons[i]], m2: Math.abs(area2(p.pontos)) })).filter((p) => mostra(null, p.g));
    const baixo = (p) => naTela({ ...p, z: -GROSSO });
    for (const p of pisos) forma(p.pontos.map(baixo), cores['--maquete-sombra']);
    for (const p of pisos) {
      p.pontos.forEach((a, i) => { const b = p.pontos[(i + 1) % p.pontos.length]; forma([naTela(a), naTela(b), baixo(b), baixo(a)], '#8d8577'); });
    }
    for (const p of [...pisos].sort((a, b) => a.g.conta - b.g.conta)) {
      if (!p.g.conta) { forma(p.tela, cores['--maquete']); g.globalAlpha = 0.35; }
      forma(p.tela, p.cor);
      g.globalAlpha = 1;
      forma(p.tela, null, TINTA, 2.25, p.g.conta ? [] : [6, 4]);
    }
    const paredes = doFundo(olho);
    const longe = (p) => Math.hypot((p.a.x + p.b.x) / 2 - olho.x, (p.a.y + p.b.y) / 2 - olho.y);
    for (const p of [...paredes].sort((a, b) => longe(b) - longe(a))) parede(p, naTela);
    if (depois) depois({ g, naTela, W, H }); else rotulos(pisos, paredes, naTela, W, H);
  }
  const limitar = () => { o.alto = Math.max(0.2, Math.min(1.55, o.alto)); o.perto = Math.max(0.5, Math.min(6, o.perto)); };

  // ---------- gestos ----------
  if (!parado) {
    tela.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!dedos.size) andou = 0; dedos.set(e.pointerId, [e.clientX, e.clientY]); tela.setPointerCapture(e.pointerId); });
    tela.addEventListener('pointermove', (e) => {
      const antes = dedos.get(e.pointerId);
      if (!antes) return;
      const [dx, dy] = [e.clientX - antes[0], e.clientY - antes[1]];
      andou += Math.hypot(dx, dy);
      if (dedos.size === 2) {
        const [, p] = [...dedos].find(([id]) => id !== e.pointerId);
        o.perto *= Math.hypot(e.clientX - p[0], e.clientY - p[1]) / Math.max(1, Math.hypot(antes[0] - p[0], antes[1] - p[1]));
        andou += 99;
      } else if (dedos.size === 1) { o.volta -= dx * 0.008; o.alto += dy * 0.006; }
      dedos.set(e.pointerId, [e.clientX, e.clientY]);
      limitar();
      desenhar();
    });
    const soltar = (e, vale) => {
      if (!dedos.delete(e.pointerId) || dedos.size || !vale || andou > 8 || !olhando) return;
      const r = tela.getBoundingClientRect();
      const q = { x: e.clientX - r.left, y: e.clientY - r.top };
      const duplo = toque && Math.hypot(toque.x - q.x, toque.y - q.y) < 30;
      if (toque) { clearTimeout(toque.espera); toque = null; }
      if (duplo) { Object.assign(o, OLHAR); quadro = null; desenhar(); return; }
      const p = c.pisos.find((v) => mostra(null, v.g) && dentro(q, v.pontos.map(olhando.naTela)));
      // Espera um instante: pode ser o primeiro de dois toques.
      toque = { ...q, espera: setTimeout(() => { toque = null; if (p && palco.isConnected) aoTocar(p.g); }, TOQUE_DUPLO_MS) };
    };
    tela.addEventListener('pointerup', (e) => soltar(e, true));
    tela.addEventListener('pointercancel', (e) => soltar(e, false));
    tela.addEventListener('contextmenu', (e) => e.preventDefault());
    tela.addEventListener('keydown', (e) => {
      const s = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
      if (!s) return;
      e.preventDefault();
      o.volta += s[0]; o.alto += s[1];
      limitar(); desenhar();
    });
  }
  const observador = new ResizeObserver(desenhar);
  const tema = matchMedia('(prefers-color-scheme:dark)');
  const pintar = () => { lerCores(); desenhar(); }; // o canvas não acompanha os tokens sozinho
  const trocouTema = new MutationObserver(pintar);
  return {
    el: palco,
    /** Algo mudou nas contas: monta de novo. */
    refazer() { c = cena(); quadro = null; desenhar(); },
    desenhar,
    iniciar() {
      lerCores();
      observador.observe(palco);
      tema.addEventListener('change', pintar);
      trocouTema.observe(document.documentElement, { attributeFilter: ['data-tema'] });
      letrasProntas(desenhar);
    },
    parar() { observador.disconnect(); trocouTema.disconnect(); tema.removeEventListener('change', pintar); clearTimeout(toque?.espera); },
  };
}
