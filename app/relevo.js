// Vista em 3D da área medida: piso em cor lisa, paredes em pé e a medida de cada lado.
// Um dedo gira, dois ampliam. Tudo é plano e as paredes da frente somem: basta pintar na ordem.
import { h } from './base.js';

const ESCURO = '#0c0e10';
const FUNDO = '#d9d2c4';
const PISOS = ['#8a8d92', '#6b625c', '#9c8f78', '#74808a'];

/** `cena()`: de conjunto.js. `textos()`: [{ em: [pontos onde pode ficar], linhas }]. `aoTocar(grupo)`. `olhar`: posição guardada. */
export function relevo({ cena, textos, aoTocar, olhar: o }) {
  const tela = h('canvas', { id: 'tela-3d', tabindex: '0', role: 'img', 'aria-label': 'A área medida em 3D. Arraste para girar; setas também giram' });
  const palco = h('div.palco.relevo', null, tela);
  const g = tela.getContext('2d');
  const dedos = new Map();
  let c = cena();
  let andou = 0;
  let olhando = null;

  /** Câmera em volta do meio do piso: { olho, naTela(ponto) }. */
  function ver(W, H) {
    const ps = c.pisos.flatMap((p) => p.pontos);
    const [xs, ys] = [ps.map((p) => p.x), ps.map((p) => p.y)];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const longe = (Math.hypot(x1 - x0, y1 - y0) * 1.9) / o.perto;
    const F = 1.5 * Math.min(W, H); // lente comprida: distorce pouco
    const [cp, sp, cy, sy] = [Math.cos(o.alto), Math.sin(o.alto), Math.cos(o.volta), Math.sin(o.volta)];
    const alvo = [(x0 + x1) / 2, (y0 + y1) / 2];
    return {
      olho: { x: alvo[0] + longe * cp * sy, y: alvo[1] - longe * cp * cy },
      naTela({ x, y, z = 0 }) {
        const [dx, dy] = [x - alvo[0], y - alvo[1]];
        const [lado, fundo] = [dx * cy + dy * sy, dy * cy - dx * sy];
        const d = Math.max(longe * 0.05, longe + fundo * cp - z * sp);
        return { x: W / 2 + (F * lado) / d, y: H / 2 - (F * (fundo * sp + z * cp)) / d };
      },
    };
  }
  function traco(ps) { g.beginPath(); ps.forEach((p) => g.lineTo(p.x, p.y)); g.closePath(); }

  function desenhar() {
    const [W, H] = [palco.clientWidth, palco.clientHeight];
    if (!W || !H || !c.pisos.length) return;
    const r = Math.min(devicePixelRatio || 1, 2.5);
    if (tela.width !== Math.round(W * r) || tela.height !== Math.round(H * r)) { tela.width = Math.round(W * r); tela.height = Math.round(H * r); }
    olhando = ver(W, H);
    const { olho, naTela } = olhando;
    g.setTransform(r, 0, 0, r, 0, 0);
    g.fillStyle = FUNDO; g.fillRect(0, 0, W, H);
    g.lineJoin = 'round';
    const pisos = c.pisos.map((p, i) => ({ ...p, tela: p.pontos.map(naTela), cor: p.g.tipo === 'canteiro' ? '#6f9a5b' : PISOS[i % PISOS.length] }));
    for (const p of pisos) { traco(p.tela); g.fillStyle = p.cor; g.fill(); }
    // Só as paredes do fundo, vistas de dentro; as da frente tapariam o piso.
    const longe = (p) => Math.hypot((p.a.x + p.b.x) / 2 - olho.x, (p.a.y + p.b.y) / 2 - olho.y);
    for (const p of [...c.paredes].sort((a, b) => longe(b) - longe(a))) {
      const lado = (q) => (p.b.x - p.a.x) * (q.y - p.a.y) - (p.b.y - p.a.y) * (q.x - p.a.x);
      if (lado(p.dentro) * lado(olho) <= 0) continue;
      traco([p.a, p.b, { ...p.b, z: p.alto }, { ...p.a, z: p.alto }].map(naTela));
      g.fillStyle = Math.abs(p.b.x - p.a.x) > Math.abs(p.b.y - p.a.y) ? '#b9c0c4' : '#a9b2b8'; g.fill();
      g.strokeStyle = '#7f8a91'; g.lineWidth = 1; g.stroke();
    }
    for (const p of [...pisos].sort((a, b) => a.g.conta - b.g.conta)) {
      traco(p.tela);
      g.strokeStyle = ESCURO; g.lineWidth = 6; g.stroke();
      g.strokeStyle = !p.g.conta ? '#ffffff' : p.g.tipo === 'canteiro' ? '#9be07a' : '#ffcb2e'; g.lineWidth = 2.5; g.stroke();
    }
    const postos = [];
    g.font = '600 15px Barlow, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const { em, linhas } of textos()) {
      const [larg, alt] = [Math.max(...linhas.map((s) => g.measureText(s).width)) + 12, linhas.length * 18 + 6];
      const caber = (v, meio, fim) => Math.max(meio + 2, Math.min(fim - meio - 2, v)); // não corta na beira da tela
      const q = em.map(naTela).map((p) => ({ x: caber(p.x, larg / 2, W), y: caber(p.y, alt / 2, H) })).find((p) => !postos.some((t) => Math.abs(t.x - p.x) < (t.larg + larg) / 2 + 2 && Math.abs(t.y - p.y) < (t.alt + alt) / 2 + 2));
      if (!q) continue;
      postos.push({ ...q, larg, alt });
      g.fillStyle = ESCURO; g.fillRect(q.x - larg / 2, q.y - alt / 2, larg, alt);
      g.fillStyle = '#fff'; linhas.forEach((s, i) => g.fillText(s, q.x, q.y - alt / 2 + 13 + i * 18));
    }
  }
  const limitar = () => { o.alto = Math.max(0.2, Math.min(1.55, o.alto)); o.perto = Math.max(0.6, Math.min(6, o.perto)); };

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
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const p = c.pisos.find((q) => {
      const ps = q.pontos.map(olhando.naTela);
      let d = false;
      ps.forEach((a, i) => { const b = ps[(i + 1) % ps.length]; if ((a.y > y) !== (b.y > y) && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) d = !d; });
      return d;
    });
    if (p) aoTocar(p.g);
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
  const observador = new ResizeObserver(desenhar);
  return {
    el: palco,
    /** Algo mudou nas contas: monta de novo. */
    refazer() { c = cena(); desenhar(); },
    desenhar,
    iniciar() { observador.observe(palco); document.fonts?.ready.then(desenhar); },
    parar() { observador.disconnect(); },
  };
}
