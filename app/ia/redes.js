// Roda as duas redes sobre a foto: SAM móvel (contorno de cada coisa) e Depth Anything (profundidade).
// Não conhece tela nem medidas. `ort` é o onnxruntime-web; `sessoes` já vêm abertas.
const LADO = 1024; // lado maior da foto para o SAM
const GRADE = 256; // lado maior das máscaras que ele devolve
const PROF = 518;

const f32 = (ort, dados, forma) => new ort.Tensor('float32', dados, forma);

/** `rgba`: foto com lado maior de 1024. Devolve as máscaras em logits, na grade de 256. */
export async function contornar(ort, { ver, marcar }, { rgba, largura, altura }, aoAndar = () => {}) {
  const rgb = new Float32Array(largura * altura * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) { rgb[j++] = rgba[i]; rgb[j++] = rgba[i + 1]; rgb[j++] = rgba[i + 2]; }
  const { image_embeddings: visto } = await ver.run({ input_image: f32(ort, rgb, [altura, largura, 3]) });
  aoAndar(0.4);
  const [w, h] = [Math.round((largura * GRADE) / LADO), Math.round((altura * GRADE) / LADO)];
  const vazio = f32(ort, new Float32Array(GRADE * GRADE), [1, 1, GRADE, GRADE]);
  const zero = f32(ort, new Float32Array(1), [1]);
  const rotulos = f32(ort, new Float32Array([1, -1]), [1, 2]);
  const coberto = new Uint8Array(w * h);
  const achadas = [];
  // Do grosso para o fino. A malha do meio pergunta mesmo onde já há máscara: acha a janela dentro da
  // parede. A fina só olha o que ainda está sem dono.
  const pontos = [];
  for (const [passo, inicio, sempre] of [[128, 64, true], [128, 128, true], [64, 32, false]]) {
    for (let y = inicio; y < altura; y += passo) for (let x = inicio; x < largura; x += passo) pontos.push([x, y, sempre]);
  }
  let feitos = 0;
  for (const [x, y, sempre] of pontos) {
    feitos += 1;
    if (!sempre && coberto[Math.floor((y * GRADE) / LADO) * w + Math.floor((x * GRADE) / LADO)]) continue;
    const r = await marcar.run({
      image_embeddings: visto, point_coords: f32(ort, new Float32Array([x, y, 0, 0]), [1, 2, 2]), point_labels: rotulos, mask_input: vazio, has_mask_input: zero,
    });
    aoAndar(0.4 + (0.6 * feitos) / pontos.length);
    const nota = r.iou_predictions.data[0];
    const cheia = r.low_res_masks.data;
    const m = new Float32Array(w * h);
    let [dentro, firme, folga] = [0, 0, 0];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const v = cheia[j * GRADE + i];
      m[j * w + i] = v;
      if (v > 0) dentro += 1;
      if (v > 1) firme += 1;
      if (v > -1) folga += 1;
    }
    if (nota < 0.86 || firme / folga < 0.86 || dentro < w * h * 0.004) continue;
    for (let i = 0; i < m.length; i++) if (m[i] > 1) coberto[i] = 1;
    achadas.push({ logits: m, nota: nota * (firme / folga), pixels: dentro });
  }
  return { w, h, mascaras: semRepetir(achadas) };
}

function semRepetir(lista) {
  const ficam = [];
  for (const m of lista.sort((a, b) => b.nota - a.nota)) {
    const igual = ficam.some((q) => {
      let [e, ou] = [0, 0];
      for (let i = 0; i < m.logits.length; i++) { const [a, b] = [m.logits[i] > 0, q.logits[i] > 0]; if (a && b) e += 1; if (a || b) ou += 1; }
      return e / ou > 0.75;
    });
    if (!igual) ficam.push(m);
  }
  return ficam;
}

/** `rgba`: foto espremida em 518 x 518. Devolve o inverso da distância (a menos de escala e soma). */
export async function profundidade(ort, sessao, rgba) {
  const n = PROF * PROF;
  const x = new Float32Array(3 * n);
  const [media, desvio] = [[0.485, 0.456, 0.406], [0.229, 0.224, 0.225]];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (rgba[i * 4 + c] / 255 - media[c]) / desvio[c];
  const r = await sessao.run({ [sessao.inputNames[0]]: f32(ort, x, [1, 3, PROF, PROF]) });
  return { lado: PROF, dados: Float32Array.from(r[sessao.outputNames[0]].data) };
}
