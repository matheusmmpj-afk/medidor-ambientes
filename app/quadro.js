// Foto na tela: ampliar, arrastar, marcar e mover pontos com lupa. Não sabe o que os pontos significam.
import { h } from './base.js';

const SEGURAR_MS = 200;
const ARRASTO = 8;
export const PEGAR = 28;
const LUPA = 132;
const ESCURO = '#0c0e10';

/**
 * `pontos()`: os que podem ser arrastados. `criar(p, raio)`: põe um ponto novo e o devolve, ou null.
 * `tocar(p, raio)`: no lugar de criar, avisa onde foi o toque; segurar não faz nada.
 * `tirar(p)`: desfaz um ponto recém-criado. `aoMudar(arrastando)`. `pintar(d)`: desenha sobre a foto.
 */
export function quadro(img, { pontos, criar, tirar, aoMudar, pintar, tocar = null }) {
  const tela = h('canvas', { id: 'tela-foto', tabindex: '0', role: 'application', 'aria-label': 'Foto. Toque para marcar; setas movem o último ponto' });
  const palco = h('div.palco', null, tela);
  const g = tela.getContext('2d');
  let v = null; // { k, x, y }: escala e canto da foto na tela
  let gesto = null; // { tipo: 'espera' | 'ponto' | 'andar' | 'pinca', ... }
  const dedos = new Map();

  const naTela = (p) => [p.x * v.k + v.x, p.y * v.k + v.y];
  const naFoto = (x, y) => ({ x: Math.max(0, Math.min(img.width, (x - v.x) / v.k)), y: Math.max(0, Math.min(img.height, (y - v.y) / v.k)) });
  const local = (e) => { const r = tela.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  /** Foto inteira na tela. Quem já ampliou continua olhando para o mesmo lugar. */
  function enquadrar() {
    const [W, H] = [palco.clientWidth, palco.clientHeight];
    const minimo = Math.min(W / img.width, H / img.height);
    if (v && v.k > v.minimo * 1.01) {
      v.x += (W - v.W) / 2;
      v.y += (H - v.H) / 2;
      Object.assign(v, { minimo, W, H });
      prender();
      return;
    }
    v = { k: minimo, minimo, W, H, x: (W - img.width * minimo) / 2, y: (H - img.height * minimo) / 2 };
  }
  /** Não deixa a foto fugir da tela. */
  function prender() {
    const [W, H] = [palco.clientWidth, palco.clientHeight];
    v.k = Math.max(v.minimo, Math.min(6, v.k));
    const eixo = (p, tam, area) => (tam <= area ? (area - tam) / 2 : Math.min(area * 0.3, Math.max(area * 0.7 - tam, p)));
    v.x = eixo(v.x, img.width * v.k, W);
    v.y = eixo(v.y, img.height * v.k, H);
  }

  // ---------- desenho ----------
  function risco(cor, larg) { g.strokeStyle = ESCURO; g.lineWidth = larg + 3; g.stroke(); g.strokeStyle = cor; g.lineWidth = larg; g.stroke(); }
  let ocupados = []; // placas já desenhadas: a que cairia em cima de outra fica de fora
  function placa(x0, y0, linhas, fundo) {
    g.font = '600 15px Barlow, sans-serif';
    const larg = Math.max(...linhas.map((s) => g.measureText(s).width)) + 12;
    const alt = linhas.length * 18 + 6;
    const x = Math.max(larg / 2 + 2, Math.min(palco.clientWidth - larg / 2 - 2, x0));
    const y = Math.max(alt / 2 + 2, Math.min(palco.clientHeight - alt / 2 - 2, y0));
    if (ocupados.some((o) => Math.abs(o.x - x) < (o.larg + larg) / 2 + 2 && Math.abs(o.y - y) < (o.alt + alt) / 2 + 2)) return false;
    ocupados.push({ x, y, larg, alt });
    g.fillStyle = fundo ?? ESCURO; g.fillRect(x - larg / 2, y - alt / 2, larg, alt);
    g.fillStyle = fundo ? ESCURO : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    linhas.forEach((s, i) => g.fillText(s, x, y - alt / 2 + 13 + i * 18));
    return true;
  }
  const d = {
    contorno(ps, cor, fecha, { fundo = null, larg = 2.5 } = {}) {
      if (ps.length < 2) return;
      g.beginPath();
      ps.forEach((p, i) => (i ? g.lineTo(...naTela(p)) : g.moveTo(...naTela(p))));
      if (fecha) g.closePath();
      if (fundo) { g.fillStyle = fundo; g.fill(); }
      risco(cor, larg);
    },
    alca(p, cor) {
      const [x, y] = naTela(p);
      g.beginPath(); g.arc(x, y, 9, 0, 7); risco(cor, 2.5);
      g.beginPath(); g.arc(x, y, 1.5, 0, 7); g.fillStyle = cor; g.fill();
    },
    /** Texto no meio de um lado. Lado curto demais na tela fica sem. */
    etiqueta(p, q, s, minimo = 24) {
      const [a, b] = [naTela(p), naTela(q)];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) >= minimo) placa((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, [s]);
    },
    /** Devolve false quando não coube: já havia outra placa ali. */
    texto: (p, linhas, fundo = null) => placa(...naTela(p), linhas, fundo),
  };
  /** Parte da foto ampliada em volta do ponto, longe do dedo. */
  function lupa(p, x) {
    const k = Math.max(v.k * 3, 0.6);
    const meio = LUPA / 2;
    g.save();
    g.beginPath(); g.arc(x + meio, 8 + meio, meio, 0, 7); g.fillStyle = ESCURO; g.fill(); g.clip();
    g.drawImage(img, x + meio - p.x * k, 8 + meio - p.y * k, img.width * k, img.height * k);
    g.beginPath(); g.moveTo(x, 8 + meio); g.lineTo(x + LUPA, 8 + meio); g.moveTo(x + meio, 8); g.lineTo(x + meio, 8 + LUPA); risco('#fff', 1);
    g.restore();
    g.beginPath(); g.arc(x + meio, 8 + meio, meio, 0, 7); risco('#fff', 2);
  }
  function desenhar() {
    const [W, H] = [palco.clientWidth, palco.clientHeight];
    if (!W) return;
    if (!v || v.W !== W || v.H !== H) enquadrar();
    const r = Math.min(devicePixelRatio || 1, 3);
    if (tela.width !== Math.round(W * r) || tela.height !== Math.round(H * r)) { tela.width = Math.round(W * r); tela.height = Math.round(H * r); }
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    g.drawImage(img, v.x, v.y, img.width * v.k, img.height * v.k);
    ocupados = [];
    pintar(d);
    if (gesto?.tipo === 'ponto') lupa(gesto.p, gesto.y < LUPA + 60 && gesto.x < W / 2 ? W - LUPA - 8 : 8);
  }

  // ---------- gestos ----------
  const novo = (x, y) => criar(naFoto(x, y), PEGAR / v.k);
  function pegar(p, x, y) { gesto = { tipo: 'ponto', p, x, y, dx: p.x - (x - v.x) / v.k, dy: p.y - (y - v.y) / v.k }; }
  tela.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const [x, y] = local(e);
    dedos.set(e.pointerId, [x, y]);
    tela.setPointerCapture(e.pointerId);
    clearTimeout(gesto?.relogio);
    if (dedos.size === 2) {
      if (gesto?.novo) { tirar(gesto.p); aoMudar(false); } // era uma pinça começando
      gesto = { tipo: 'pinca' };
      return;
    }
    if (dedos.size > 2) return;
    const perto = pontos().map((p) => { const q = naTela(p); return { p, d: Math.hypot(q[0] - x, q[1] - y) }; })
      .filter((o) => o.d < PEGAR).sort((a, b) => a.d - b.d)[0];
    if (perto) { pegar(perto.p, x, y); desenhar(); return; }
    gesto = { tipo: 'espera', x, y };
    if (tocar) return;
    gesto.relogio = setTimeout(() => {
      const p = novo(x, y);
      if (!p) return;
      pegar(p, x, y);
      gesto.novo = true;
      aoMudar(true);
    }, SEGURAR_MS);
  });
  tela.addEventListener('pointermove', (e) => {
    const antes = dedos.get(e.pointerId);
    if (!antes || !gesto) return;
    const [x, y] = local(e);
    if (gesto.tipo === 'pinca' && dedos.size === 2) {
      const [, outro] = [...dedos].find(([id]) => id !== e.pointerId);
      const f = Math.hypot(x - outro[0], y - outro[1]) / Math.max(1, Math.hypot(antes[0] - outro[0], antes[1] - outro[1]));
      const [mx, my] = [(antes[0] + outro[0]) / 2, (antes[1] + outro[1]) / 2];
      const [nx, ny] = [(x + outro[0]) / 2, (y + outro[1]) / 2];
      const k = Math.max(v.minimo, Math.min(6, v.k * f));
      v.x = nx - ((mx - v.x) / v.k) * k;
      v.y = ny - ((my - v.y) / v.k) * k;
      v.k = k;
      prender();
    } else if (gesto.tipo === 'espera') {
      if (Math.hypot(x - gesto.x, y - gesto.y) < ARRASTO) return;
      clearTimeout(gesto.relogio);
      gesto = { tipo: 'andar' };
    } else if (gesto.tipo === 'andar') {
      v.x += x - antes[0];
      v.y += y - antes[1];
      prender();
    } else if (gesto.tipo === 'ponto') {
      Object.assign(gesto, { x, y });
      Object.assign(gesto.p, naFoto(x + gesto.dx * v.k, y + gesto.dy * v.k));
      dedos.set(e.pointerId, [x, y]);
      aoMudar(true);
      return;
    }
    dedos.set(e.pointerId, [x, y]);
    desenhar();
  });
  const soltar = (e, cancelado) => {
    if (!dedos.delete(e.pointerId)) return;
    const f = gesto;
    clearTimeout(f?.relogio);
    if (dedos.size) { gesto = { tipo: 'pinca' }; return; }
    gesto = null;
    if (!cancelado && f?.tipo === 'espera') { if (tocar) { tocar(naFoto(f.x, f.y), PEGAR / v.k); return; } novo(f.x, f.y); }
    if (f?.tipo === 'espera' || f?.tipo === 'ponto') aoMudar(false); else desenhar();
  };
  tela.addEventListener('pointerup', (e) => soltar(e, false));
  tela.addEventListener('pointercancel', (e) => soltar(e, true));
  tela.addEventListener('contextmenu', (e) => e.preventDefault());
  tela.addEventListener('keydown', (e) => {
    const s = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const p = pontos().at(-1);
    if (!s || !p) return;
    e.preventDefault();
    p.x = Math.max(0, Math.min(img.width, p.x + s[0]));
    p.y = Math.max(0, Math.min(img.height, p.y + s[1]));
    aoMudar(false);
  });

  const observador = new ResizeObserver(() => desenhar());
  return {
    el: palco,
    desenhar,
    iniciar() { observador.observe(palco); document.fonts?.ready.then(desenhar); },
    parar() { observador.disconnect(); clearTimeout(gesto?.relogio); },
  };
}
