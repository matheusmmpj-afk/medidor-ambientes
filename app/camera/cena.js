// O que se desenha por cima da câmera, descrito em pixels. A mira pinta num canvas 2D; a realidade
// aumentada, em WebGL. Todo traço claro leva contorno escuro para aparecer em qualquer piso.

const PERTO = 0.08; // m: mais perto que isso, fora do campo
const MARCA = '#ffcb2e';
const BRANCO = '#ffffff';
export const CONTORNO = '#0c0e10';

/** Corta o trecho que passa por trás da câmera. Pontos em [direita, cima, frente]. */
function aparar(a, b) {
  if (a[2] <= PERTO && b[2] <= PERTO) return null;
  const cortar = (de, para) => {
    const t = (PERTO - de[2]) / (para[2] - de[2]);
    return de.map((v, i) => v + (para[i] - v) * t);
  };
  return [a[2] > PERTO ? a : cortar(a, b), b[2] > PERTO ? b : cortar(b, a)];
}

/**
 * camera(p) leva um ponto {x, y, z} da planta (z para cima) a [direita, cima, frente] em metros;
 * tela(v) leva isso a [x, y] em px. Devolve { tracos, placa }.
 */
export function montarCena(m, { camera, tela, W, H, centro = null }) {
  const tracos = [];
  let placa = null;
  const l = m.leitura;
  if (m.perdido || m.fase === 'procura' || !l) return { tracos, placa };

  const linha = (a, b, cor, larg, tracejada = false) => {
    const t = aparar(camera(a), camera(b));
    if (t) tracos.push({ pontos: t.map(tela), cor, larg, tracejada });
  };
  const visivel = (p) => { const v = camera(p); return v[2] > PERTO ? tela(v) : null; };
  const disco = (c, raio, cor, texto) => tracos.push({ disco: c, raio, cor, texto });

  const { cantos } = m;
  const guia = l.ponto;
  const arrastando = Boolean(m.dedo?.pego);
  // Na conferência o canto 1 some: com a marca em cima, a pessoa tocaria na marca e não no canto.
  const volta = m.fase === 'volta';
  m.telaCantos = cantos.map(visivel);
  cantos.forEach((p, i) => { if (i && !(volta && i === 1)) linha(cantos[i - 1], p, MARCA, 4); });
  if (m.fase === 'teto') linha(cantos.at(-1), cantos[0], MARCA, 4);

  if ((m.fase === 'cantos' || m.fase === 'volta') && cantos.length && guia && !arrastando) {
    const a = cantos.at(-1);
    linha(a, guia, BRANCO, 3, true);
    const vistos = [];
    for (let i = 0; i <= 40; i++) {
      const p = visivel({ x: a.x + ((guia.x - a.x) * i) / 40, y: a.y + ((guia.y - a.y) * i) / 40 });
      if (p && p[0] > 0 && p[0] < W && p[1] > 96 && p[1] < H - (m.ar ? 150 : 240)) vistos.push(p);
    }
    const meio = vistos[vistos.length >> 1];
    if (vistos.length > 4 && Math.hypot(meio[0] - W / 2, meio[1] - H / 2) > 50) placa = { texto: m.leu.firstChild.textContent, x: meio[0], y: meio[1] };
  }
  if (m.fase === 'esc' || m.fase === 'retoma') {
    const A = m.aux;
    if (m.fase === 'esc') {
      for (const i of [0, 2]) {
        const fim = A[i + 1] ?? (A.length === i + 1 ? guia : null);
        if (A[i] && fim) linha(A[i], fim, BRANCO, 3, !A[i + 1]);
      }
    }
    for (const p of A) { const c = visivel(p); if (c) tracos.push({ quadrado: c, raio: 8, cor: BRANCO }); }
  }
  if (m.fase === 'teto' && l.altura > 0 && !l.virado) {
    const p = cantos[0];
    linha({ ...p, z: 0 }, { ...p, z: l.altura }, BRANCO, 3);
    if (m.parede) {
      linha({ ...cantos[1], z: 0 }, { ...cantos[1], z: l.altura }, BRANCO, 3);
      linha({ ...p, z: l.altura }, { ...cantos[1], z: l.altura }, BRANCO, 3, true);
    }
    const c = visivel({ ...p, z: l.altura * 0.75 });
    if (c) placa = { texto: m.leu.firstChild.textContent, x: c[0] + 60, y: c[1] };
  }
  cantos.forEach((p, i) => {
    const c = m.telaCantos[i];
    if (c && !(volta && i === 0) && !(arrastando && i === m.dedo.perto)) disco(c, 14, MARCA, String(i + 1));
  });

  // Retículo: anel deitado no piso na AR; cruz no centro na mira e no teto.
  if (m.ar && m.fase !== 'teto') {
    if (guia) {
      const anel = [];
      for (let i = 0; i <= 36; i++) {
        const t = (i / 36) * 2 * Math.PI;
        const c = visivel({ x: guia.x + Math.sin(t) * 0.13, y: guia.y + Math.cos(t) * 0.13 });
        if (c) anel.push(c);
      }
      if (anel.length > 2) tracos.push({ pontos: anel, cor: l.firme ? MARCA : BRANCO, larg: 3.5 });
      const c = visivel(guia);
      if (c) disco(c, 4, BRANCO);
    }
  } else {
    const [X, Y] = centro ?? [W / 2, H / 2];
    const cor = l.firme ? MARCA : BRANCO;
    for (const [a, b] of [[[0, -34], [0, -9]], [[0, 34], [0, 9]], [[-34, 0], [-9, 0]], [[34, 0], [9, 0]]]) {
      tracos.push({ pontos: [[X + a[0], Y + a[1]], [X + b[0], Y + b[1]]], cor, larg: 3 });
    }
    disco([X, Y], 2.5, cor);
  }
  return { tracos, placa };
}

/** Placa com a medida: texto em HTML, sempre legível. */
export function porPlaca(el, placa, W) {
  el.hidden = !placa;
  if (!placa) return;
  if (el.textContent !== placa.texto) el.textContent = placa.texto;
  const x = Math.max(48, Math.min(W - 48, placa.x));
  el.style.transform = `translate(${x.toFixed(1)}px,${placa.y.toFixed(1)}px) translate(-50%,-50%)`;
}

export function pintar2D(g, tracos) {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const t of tracos) {
    if (t.pontos) {
      for (const [cor, larg, tracejado] of [[CONTORNO, t.larg + 4, false], [t.cor, t.larg, t.tracejada]]) {
        g.strokeStyle = cor;
        g.lineWidth = larg;
        g.setLineDash(tracejado ? [8, 7] : []);
        g.beginPath();
        t.pontos.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
        g.stroke();
      }
      g.setLineDash([]);
      continue;
    }
    g.fillStyle = t.cor;
    g.strokeStyle = CONTORNO;
    g.lineWidth = 3;
    g.beginPath();
    if (t.quadrado) g.rect(t.quadrado[0] - t.raio, t.quadrado[1] - t.raio, t.raio * 2, t.raio * 2);
    else g.arc(...t.disco, t.raio, 0, 7);
    g.stroke();
    g.fill();
    if (t.texto) {
      g.fillStyle = '#17170f';
      g.font = '600 17px Barlow, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t.texto, t.disco[0], t.disco[1] + 1);
    }
  }
}
