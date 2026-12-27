// Foto na tela: ampliar, arrastar, marcar e mover pontos com lupa. Não sabe o que os pontos significam.
import { h } from './base.js';

const SEGURAR_MS = 200;
const ARRASTO = 8;
export const PEGAR = 28;
const LUPA = 132;
const ESCURO = '#0c0e10';
const CASCA = 'rgb(12 14 16 / .75)'; // em volta de toda linha: aparece no claro e no escuro
const TINTA = '#15181a';
const APROXIMAR_MS = 240;
/** As mesmas cores em toda tela com foto. */
export const COR = { sei: '#8fb4ff', conta: '#ffc71f', canteiro: '#a5e583', outra: '#ffffff', ruim: '#ff8a7a' };

/** O canvas não espera a fonte sozinho: chama de novo quando ela chegar. */
export const letrasProntas = (fazer) => Promise.all(['500 13px Barlow', '600 16px "Barlow Condensed"'].map((f) => document.fonts?.load(f))).then(fazer, () => {});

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
  let mira = null; // { alvo: [a, b], ate(), de, antes, inicio }: foto aproximada de uma medida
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

  /** Enquadramento em que a linha `alvo` fica no meio da parte visível, sem deixar faixa vazia se der. */
  function perto([a, b], ate) {
    const [W, H] = [palco.clientWidth, Math.max(80, Math.min(palco.clientHeight, ate()))];
    const [w, alto] = [Math.abs(a.x - b.x), Math.abs(a.y - b.y)];
    const k = Math.max(v.minimo, Math.min(1.5, (W * 0.7) / Math.max(w, 1), (H * 0.76) / Math.max(alto, 1)));
    const eixo = (meio, tam, area) => (tam * k <= area ? (area - tam * k) / 2 : Math.max(area - tam * k, Math.min(0, area / 2 - meio * k)));
    return { k, x: eixo((a.x + b.x) / 2, img.width, W), y: eixo((a.y + b.y) / 2, img.height, H) };
  }
  function passoDaMira() {
    const s = Math.min(1, (performance.now() - mira.inicio) / (matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : APROXIMAR_MS));
    const suave = 1 - (1 - s) ** 3;
    const fim = perto(mira.alvo, mira.ate);
    for (const c of ['k', 'x', 'y']) v[c] = mira.de[c] + (fim[c] - mira.de[c]) * suave;
    if (s < 1) requestAnimationFrame(() => { if (mira) desenhar(); });
  }

  // ---------- desenho ----------
  function risco(cor, larg, tracejado = []) {
    g.lineJoin = 'round';
    g.strokeStyle = CASCA; g.lineWidth = larg + 2; g.setLineDash([]); g.stroke();
    g.strokeStyle = cor; g.lineWidth = larg; g.setLineDash(tracejado); g.stroke(); g.setLineDash([]);
  }
  let ocupados = []; // placas já desenhadas: a que cairia em cima de outra fica de fora
  /** Uma linha: medida. Duas: nome da área e o tamanho dela. */
  function placa(x0, y0, linhas, fundo) {
    const nome = linhas.length > 1;
    const letras = nome ? ['500 13px Barlow, sans-serif', '600 22px "Barlow Condensed", sans-serif'] : [`600 ${fundo ? 17 : 16}px "Barlow Condensed", sans-serif`];
    const larg = Math.max(...linhas.map((s, i) => { g.font = letras[i]; return g.measureText(s).width; })) + (fundo ? 14 : 10);
    const alt = nome ? 44 : fundo ? 26 : 21;
    const x = Math.max(larg / 2 + 3, Math.min(palco.clientWidth - larg / 2 - 3, x0));
    const y = Math.max(alt / 2 + 3, Math.min(palco.clientHeight - alt / 2 - 3, y0));
    if (ocupados.some((o) => Math.abs(o.x - x) < (o.larg + larg) / 2 + 3 && Math.abs(o.y - y) < (o.alt + alt) / 2 + 3)) return false;
    ocupados.push({ x, y, larg, alt });
    g.fillStyle = fundo ?? 'rgb(12 14 16 / .82)'; g.fillRect(x - larg / 2, y - alt / 2, larg, alt);
    g.fillStyle = fundo ? TINTA : '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    linhas.forEach((s, i) => { g.font = letras[i]; g.fillText(s, x, y + (nome ? [-6, 15][i] : 6)); });
    return true;
  }
  const d = {
    contorno(ps, cor, fecha, { fundo = null, larg = 2.5, tracejado = [] } = {}) {
      if (ps.length < 2) return;
      g.beginPath();
      ps.forEach((p, i) => (i ? g.lineTo(...naTela(p)) : g.moveTo(...naTela(p))));
      if (fecha) g.closePath();
      if (fundo) { g.fillStyle = fundo; g.fill(); }
      risco(cor, larg, tracejado);
    },
    /** Linha que só orienta: branca, fina, sem contorno escuro. */
    leve(ps, fecha, { alfa = 1, larg = 1, tracejado = [] } = {}) {
      g.beginPath();
      ps.forEach((p, i) => (i ? g.lineTo(...naTela(p)) : g.moveTo(...naTela(p))));
      if (fecha) g.closePath();
      g.strokeStyle = `rgb(255 255 255 / ${alfa})`; g.lineWidth = larg; g.setLineDash(tracejado); g.stroke(); g.setLineDash([]);
    },
    /** Medida: linha com um tique atravessado em cada ponta, como numa cota. */
    medida(p, q, cor, larg = 3, tique = 5) {
      const [a, b] = [naTela(p), naTela(q)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, ny] = [(-(b[1] - a[1]) / l) * tique, ((b[0] - a[0]) / l) * tique];
      g.beginPath();
      g.moveTo(...a); g.lineTo(...b);
      for (const [x, y] of [a, b]) { g.moveTo(x - nx, y - ny); g.lineTo(x + nx, y + ny); }
      risco(cor, larg);
    },
    /** A pessoa aproximou a foto. */
    ampliada: () => v.k > v.minimo * 1.3,
    alca(p, cor) {
      const [x, y] = naTela(p);
      g.beginPath(); g.arc(x, y, 9, 0, 7); risco(cor, 2.5);
      g.beginPath(); g.arc(x, y, 1.5, 0, 7); g.fillStyle = cor; g.fill();
    },
    /** Texto no meio de um lado. Lado curto demais na tela fica sem. */
    etiqueta(p, q, s, minimo = 24, fundo = null) {
      const [a, b] = [naTela(p), naTela(q)];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) >= minimo) placa((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, [s], fundo);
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
    if (mira) passoDaMira();
    const r = Math.min(devicePixelRatio || 1, 3);
    if (tela.width !== Math.round(W * r) || tela.height !== Math.round(H * r)) { tela.width = Math.round(W * r); tela.height = Math.round(H * r); }
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    g.drawImage(img, v.x, v.y, img.width * v.k, img.height * v.k);
    ocupados = [];
    if (mira) {
      g.fillStyle = 'rgb(12 14 16 / .28)'; g.fillRect(0, 0, W, H);
      d.medida(...mira.alvo, COR.sei, 5, 9);
      return;
    }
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
    /** Aproxima a foto da linha `alvo`; `ate()`: até que altura do palco dá para ver. `null` volta a como estava. */
    mirar(alvo, ate) {
      if (!alvo === !mira) return;
      const topo = palco.getBoundingClientRect().top;
      if (alvo) desenhar();
      palco.parentElement.classList.toggle('mirando', Boolean(alvo)); // só a foto fica atrás da folha
      if (alvo) {
        const de = { ...v, y: v.y + topo - palco.getBoundingClientRect().top };
        mira = { alvo, ate, antes: { ...v }, de, inicio: performance.now() };
      } else { v = mira.antes; mira = null; }
      desenhar();
    },
    iniciar() { observador.observe(palco); letrasProntas(desenhar); },
    parar() { observador.disconnect(); clearTimeout(gesto?.relogio); },
  };
}
