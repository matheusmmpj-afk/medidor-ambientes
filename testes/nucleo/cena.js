// Garagem calculada, no formato que as redes devolvem: máscaras e profundidade de tamanho conhecido.
// Portão no fundo, muro com janela à direita, calçada à esquerda e concreto no meio. Metros, z para cima.
export const FOTO = { largura: 1500, altura: 2000, foco: 750 };
const [INC, GIRO] = [0.75, 0.35];
const DE = [2.2, -0.6, 2.3];
const K = 256 / 2000;
const [w, h] = [192, 256];

export const naFoto = (x, y, z = 0) => {
  const [dx, dy, dz] = [x - DE[0], y - DE[1], z - DE[2]];
  const [b, f] = [-(dz * Math.cos(INC) + dy * Math.sin(INC)), dy * Math.cos(INC) - dz * Math.sin(INC)];
  const [c, s] = [Math.cos(GIRO), Math.sin(GIRO)];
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
