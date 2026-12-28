// Garagem calculada, no formato que as redes devolvem: máscaras e profundidade de tamanho conhecido.
// Portão no fundo, muro com janela à direita, calçada à esquerda e concreto no meio. Metros, z para cima.
export const FOTO = { largura: 1500, altura: 2000, foco: 750 };
/** Três posições: da frente; do fundo olhando de volta, mais baixa; e da frente, do outro canto, mais alta. */
export const CAMERAS = [{ inc: 0.75, giro: 0.35, de: [2.2, -0.6, 2.3], rumo: 0 }, { inc: 0.8, giro: -0.12, de: [2.6, 4.9, 1.7], rumo: Math.PI }, { inc: 0.85, giro: 0.1, de: [3.2, -0.3, 2], rumo: 0 }];
const K = 256 / 2000;
const [w, h] = [192, 256];

export const naFoto = (x, y, z = 0, k = 0) => {
  const { inc, giro, de, rumo } = CAMERAS[k];
  const [ex, ey] = [x - de[0], y - de[1]];
  const [dx, dy, dz] = [ex * Math.cos(rumo) + ey * Math.sin(rumo), ey * Math.cos(rumo) - ex * Math.sin(rumo), z - de[2]];
  const [b, f] = [-(dz * Math.cos(inc) + dy * Math.sin(inc)), dy * Math.cos(inc) - dz * Math.sin(inc)];
  const [c, s] = [Math.cos(giro), Math.sin(giro)];
  return { x: FOTO.largura / 2 + (FOTO.foco * (dx * c - b * s)) / f, y: FOTO.altura / 2 + (FOTO.foco * (dx * s + b * c)) / f };
};
const chao = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => naFoto(x, y));
export const COISAS = {
  concreto: chao(1.5, 1, 4.5, 5),
  calcada: chao(0.4, 1, 1.5, 5),
  portao: [naFoto(1.7, 5), naFoto(4.2, 5), naFoto(4.2, 5, 2), naFoto(1.7, 5, 2)],
  muro: [naFoto(4.5, 1.2), naFoto(4.5, 5), naFoto(4.5, 5, 2.2), naFoto(4.5, 1.2, 2.2)],
  janela: [naFoto(4.5, 3, 0.9), naFoto(4.5, 4.5, 0.9), naFoto(4.5, 4.5, 1.7), naFoto(4.5, 3, 1.7)],
};

/** Distância até o contorno, em pixels da malha: positiva dentro. */
function mascara(poligono) {
  const ps = poligono.map((p) => ({ x: p.x * K, y: p.y * K }));
  const logits = new Float32Array(w * h);
  let pixels = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const [x, y] = [i + 0.5, j + 0.5];
    let [perto, dentro] = [Infinity, false];
    ps.forEach((a, k) => {
      const b = ps[(k + 1) % ps.length];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const s = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
      perto = Math.min(perto, Math.hypot(x - a.x - dx * s, y - a.y - dy * s));
      if ((a.y > y) !== (b.y > y) && x < a.x + (dx * (y - a.y)) / dy) dentro = !dentro;
    });
    logits[j * w + i] = dentro ? perto * 2 : -perto * 2;
    if (dentro) pixels += 1;
  }
  return { logits, pixels, nota: 1 };
}
/** Inverso da distância até o que houver primeiro: piso, fundo ou um dos lados. Escala e soma quaisquer. */
function profundidades() {
  const lado = 518;
  const dados = new Float32Array(lado * lado);
  const { inc: INC, giro: GIRO, de: DE } = CAMERAS[0];
  const [c, s] = [Math.cos(GIRO), Math.sin(GIRO)];
  for (let j = 0; j < lado; j++) for (let i = 0; i < lado; i++) {
    const [u, v] = [(((i + 0.5) / lado - 0.5) * FOTO.largura) / FOTO.foco, (((j + 0.5) / lado - 0.5) * FOTO.altura) / FOTO.foco];
    const [x, b] = [u * c + v * s, -u * s + v * c];
    const raio = [x, Math.cos(INC) - b * Math.sin(INC), -Math.sin(INC) - b * Math.cos(INC)];
    const ts = [[0, 4.5], [0, 0.4], [1, 5], [2, 0]].map(([e, p]) => (p - DE[e]) / raio[e]).filter((t) => t > 0);
    dados[j * lado + i] = 3 / Math.min(...ts) - 0.2;
  }
  return { lado, dados };
}
export const fabricar = () => ({ w, h, mascaras: Object.values(COISAS).map(mascara), prof: profundidades() });

/** Cinza de 1024 px da foto `k`, com o piso manchado. `liso`: sem mancha nenhuma. */
export function pintar(k, liso = false) {
  const lado = 1024 / FOTO.altura;
  const [largura, altura] = [768, 1024];
  const luz = new Uint8Array(largura * altura).fill(200);
  const { inc, giro, de, rumo } = CAMERAS[k];
  const [c, s] = [Math.cos(giro), Math.sin(giro)];
  // Manchas em posições fixas do piso, sem repetição.
  const manchas = Array.from({ length: 90 }, (_, i) => ({ x: (i * 0.7548777) % 1 * 5, y: (i * 0.5698403) % 1 * 5.4, r: 0.05 + ((i * 7) % 11) * 0.02, t: i % 3 ? -50 : 45 }));
  for (let j = 0; j < altura; j++) for (let i = 0; i < largura; i++) {
    const [u, v] = [((i + 0.5) / lado - FOTO.largura / 2) / FOTO.foco, ((j + 0.5) / lado - FOTO.altura / 2) / FOTO.foco];
    const [x, b] = [u * c + v * s, -u * s + v * c];
    const [ry, rz] = [Math.cos(inc) - b * Math.sin(inc), -Math.sin(inc) - b * Math.cos(inc)];
    if (rz > -0.02) continue;
    const t = -de[2] / rz;
    const [X, Y] = [de[0] + t * (x * Math.cos(rumo) - ry * Math.sin(rumo)), de[1] + t * (x * Math.sin(rumo) + ry * Math.cos(rumo))];
    let tom = X > 1.5 ? 150 : 110;
    if (!liso) for (const m of manchas) if ((X - m.x) ** 2 + (Y - m.y) ** 2 < m.r ** 2) tom += m.t;
    luz[j * largura + i] = tom + (k ? 12 : 0); // cada foto com a sua exposição
  }
  return { luz, largura, altura };
}
