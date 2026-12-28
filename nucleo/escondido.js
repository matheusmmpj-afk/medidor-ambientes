// O piso atrás dos objetos. Um botijão, uma caixa ou uma cadeira tapam o canto, mas a parede aparece
// por cima deles: ela desce no prumo, e o piso vai até o pé dela. Tudo em alturas de câmera.

const FATIAS = 720; // meio grau cada
const ALTO = 0.35; // o que sobe reto pelo menos isto é parede
const FUNDO = 1.1; // mais que isto escondido já seria chute
const MINIMO = 0.012; // pedaço menor não muda a conta
const RASANTE = 5e-4; // área por ponto da grade: visto mais de lado que isto, um erro de um ponto já é muito piso

/** Planta em cada ponto de uma foto RGBA: bem mais verde que o resto. */
export function vegetacao(rgba) {
  const verde = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < verde.length; i++) { const [r, g, b] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]; verde[i] = 2 * g - r - b > 0.07 * (r + g + b + 30) ? 1 : 0; }
  return verde;
}

const meio = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];

/**
 * Distância da parede numa fatia, ou null. `ps` vem do chão para o alto, com `r` (distância na planta) e `z` (altura).
 * Vence a distância em que a fatia mais sobe: uma vassoura encostada ou um cabo no meio não mudam isso.
 */
function parede(ps) {
  const sobe = ps.map((p, i) => (i ? Math.max(0, Math.min(0.1, p.z - ps[i - 1].z)) : 0));
  let melhor = { alto: ALTO };
  for (let k = 0; k < ps.length; k += 3) {
    const folga = 0.03 + 0.03 * ps[k].r;
    let alto = 0;
    for (let i = 0; i < ps.length; i++) if (Math.abs(ps[i].r - ps[k].r) < folga) alto += sobe[i];
    if (alto > melhor.alto) melhor = { alto, r: ps[k].r, folga };
  }
  if (!melhor.r) return null;
  const nela = ps.filter((p) => Math.abs(p.r - melhor.r) < melhor.folga);
  return meio(nela.slice(0, Math.ceil(nela.length / 2)).map((p) => p.r)); // a metade de baixo entorta menos
}

/**
 * `ponto(i)`: { x, y, z } do que se vê no ponto i da grade w x h; `chao(i)`: { x, y } de onde o raio dele chega
 * ao piso, ou null. `pisos`: máscaras (> 0 é dentro). `verde`: planta, na mesma grade, ou null.
 * Devolve, para cada piso, a máscara do que está escondido, ou null.
 */
export function esconder({ w, h, ponto, chao, pisos, verde = null }) {
  const n = w * h;
  const dono = new Int8Array(n).fill(-1);
  pisos.forEach((m, k) => { for (let i = 0; i < n; i++) if (m[i] > 0 && dono[i] < 0) dono[i] = k; });
  const fatias = Array.from({ length: FATIAS }, () => []);
  for (let i = 0; i < n; i++) {
    const p = ponto(i);
    if (!p) continue;
    const c = chao(i);
    // A altura do olhar ordena a fatia; acima do horizonte o raio não chega ao piso.
    const r = Math.hypot(p.x, p.y);
    const f = Math.floor(((Math.atan2(p.x, p.y) / Math.PI + 1) / 2) * FATIAS) % FATIAS;
    fatias[f].push({ i, r, z: p.z, sobe: (p.z - 1) / r, ate: c ? Math.hypot(c.x, c.y) : Infinity, k: dono[i] });
  }
  const fim = fatias.map((ps) => {
    ps.sort((a, b) => a.sobe - b.sobe);
    const primeiro = ps.findIndex((p) => p.k >= 0);
    if (primeiro < 0) return null;
    const q = parede(ps.slice(primeiro).filter((p) => p.k < 0));
    return q && { r: q, primeiro };
  });
  // Um vidro ou um vão numa fatia só não muda o lugar da parede.
  const liso = fim.map((q, f) => {
    if (!q) return null;
    const perto = [-3, -2, -1, 0, 1, 2, 3].map((d) => fim[(f + d + FATIAS) % FATIAS]).filter(Boolean).map((v) => v.r);
    return perto.length < 4 ? null : meio(perto);
  });
  const marca = new Int8Array(n).fill(-1);
  fatias.forEach((ps, f) => {
    if (!liso[f]) return;
    const daqui = [];
    let ultimo = null;
    let tapa = false;
    for (const p of ps.slice(fim[f].primeiro)) {
      if (p.k >= 0) { ultimo = p; continue; }
      if (p.ate > liso[f] - 0.02) break;
      // Objeto sobe logo onde o piso acaba; soleira, rampa e o chão do cômodo ao lado não.
      if (p.z > 0.08 + 0.02 * p.r && p.r < Math.min(liso[f] - 0.05, ultimo.r + 0.1 + 0.03 * p.r)) tapa = true;
      daqui.push([p.i, ultimo.k]);
    }
    const largo = ultimo && liso[f] - ultimo.ate;
    if (tapa && largo < FUNDO) for (const [i, k] of daqui) marca[i] = k;
  });
  return pisos.map((_, k) => limpar(marca, k, w, h, chao, verde));
}

/** Fica só com os pedaços que contam: grandes o bastante e que não são planta (canteiro é outra coisa). */
function limpar(marca, k, w, h, chao, verde) {
  // Fecha os fiapos entre uma fatia e outra.
  const cheio = (x, y) => x >= 0 && y >= 0 && x < w && y < h && marca[y * w + x] === k;
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let q = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (cheio(x + a, y + b)) q += 1;
    if (q >= 5) m[y * w + x] = 1;
  }
  const visto = new Uint8Array(w * h);
  const saida = new Uint8Array(w * h);
  let algum = false;
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || visto[s]) continue;
    const pilha = [s];
    const pedaco = [];
    visto[s] = 1;
    while (pilha.length) {
      const i = pilha.pop();
      pedaco.push(i);
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < m.length && m[j] && !visto[j]) { visto[j] = 1; pilha.push(j); }
    }
    let [area, plantas] = [0, 0];
    for (const i of pedaco) {
      const [a, b, c] = [chao(i), i % w < w - 1 && chao(i + 1), i + w < m.length && chao(i + w)];
      if (a && b && c) area += Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
      plantas += verde?.[i] ?? 0;
    }
    if (area < MINIMO || area > RASANTE * pedaco.length || plantas > 0.3 * pedaco.length) continue;
    algum = true;
    for (const i of pedaco) saida[i] = 1;
  }
  return algum ? saida : null;
}
