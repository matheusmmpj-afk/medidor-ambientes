// Medir numa foto: um retângulo conhecido (folha, porta, ou a parede com um lado medido) dá a escala e
// desfaz a perspectiva de tudo que está no MESMO plano que ele. Pontos da foto em pixels, com y para baixo.
import { ErroDeMedida, exigirNumero, exigirPositivo } from './erros.js';
import { area, areaComSinal } from './geometria.js';

const lado = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const cruz = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** Põe os 4 cantos, tocados em qualquer ordem, em: alto-esquerda, alto-direita, baixo-direita, baixo-esquerda. */
export function ordenarReferencia(pontos) {
  if (!Array.isArray(pontos) || pontos.length !== 4) throw new ErroDeMedida('Marque os 4 cantos da referência.');
  pontos.forEach((p) => { exigirNumero(p?.x, 'Ponto da foto'); exigirNumero(p?.y, 'Ponto da foto'); });
  const c = { x: pontos.reduce((s, p) => s + p.x, 0) / 4, y: pontos.reduce((s, p) => s + p.y, 0) / 4 };
  const volta = [...pontos].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
  const i = volta.reduce((m, p, k) => (p.x + p.y < volta[m].x + volta[m].y ? k : m), 0);
  const q = [0, 1, 2, 3].map((k) => ({ x: volta[(i + k) % 4].x, y: volta[(i + k) % 4].y }));
  const maior = Math.max(...q.map((p, k) => lado(p, q[(k + 1) % 4])));
  if (q.some((p, k) => cruz(p, q[(k + 1) % 4], q[(k + 2) % 4]) <= maior * maior * 0.002)) {
    throw new ErroDeMedida('Os 4 pontos não formam um retângulo visto em perspectiva. Confira os cantos da referência.');
  }
  return q;
}

/** Resolve A·x = b por eliminação com pivô. */
function resolver(A, b) {
  const m = A.map((l, i) => [...l, b[i]]);
  const n = m.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i;
    if (Math.abs(m[p][c]) < 1e-12) throw new ErroDeMedida('Não deu para usar esta referência. Marque os cantos de novo.');
    [m[c], m[p]] = [m[p], m[c]];
    for (let i = 0; i < n; i++) {
      if (i === c) continue;
      const f = m[i][c] / m[c][c];
      for (let j = c; j <= n; j++) m[i][j] -= f * m[c][j];
    }
  }
  return m.map((l, i) => l[n] / l[i]);
}

/** Função que leva um ponto da foto ao plano, em metros (y para cima), ou null além do horizonte. */
function transformar(q, largura, altura) {
  // Centro e tamanho 1: sem isto os pixels ao quadrado estragam a conta.
  const c = { x: q.reduce((s, p) => s + p.x, 0) / 4, y: q.reduce((s, p) => s + p.y, 0) / 4 };
  const e = Math.max(...q.map((p) => lado(p, c)));
  const n = (p) => [(p.x - c.x) / e, (p.y - c.y) / e];
  const destino = [[0, altura], [largura, altura], [largura, 0], [0, 0]];
  const A = [];
  const b = [];
  q.forEach((p, i) => {
    const [x, y] = n(p);
    const [X, Y] = destino[i];
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y], [0, 0, 0, x, y, 1, -Y * x, -Y * y]);
    b.push(X, Y);
  });
  const h = resolver(A, b);
  return (p) => {
    const [x, y] = n(p);
    const w = h[6] * x + h[7] * y + 1; // 1 no meio da referência, 0 no horizonte
    if (w < 0.03) return null;
    return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
  };
}

/**
 * Largura ÷ altura real de um retângulo, só pela perspectiva dos 4 cantos (já ordenados).
 * `imagem`: { largura, altura, focal35 }, em pixels; focal35 é a lente gravada na foto, ou null.
 * Supõe a foto inteira, sem corte: o eixo da lente passa pelo meio dela.
 */
function proporcao(q, imagem, focal) {
  const e = Math.max(imagem.largura, imagem.altura);
  const n = (p) => [(p.x - imagem.largura / 2) / e, (p.y - imagem.altura / 2) / e];
  const destino = [[0, 1], [1, 1], [1, 0], [0, 0]];
  const A = [];
  const b = [];
  q.forEach((p, i) => { // do quadrado de lado 1 para a foto
    const [x, y] = n(p);
    const [X, Y] = destino[i];
    A.push([X, Y, 1, 0, 0, 0, -x * X, -x * Y], [0, 0, 0, X, Y, 1, -y * X, -y * Y]);
    b.push(x, y);
  });
  const h = resolver(A, b);
  const [u, v] = [[h[0], h[3], h[6]], [h[1], h[4], h[7]]];
  const tamanho = (c, f) => Math.hypot(c[0], c[1], f * c[2]);
  if (focal) return { razao: tamanho(u, focal) / tamanho(v, focal) };
  // Lados perpendiculares na parede: u · v = 0 depois de desfazer a lente. Só vale se os dois fogem.
  const f = Math.sqrt(-(u[0] * v[0] + u[1] * v[1]) / (u[2] * v[2]));
  const fuga = (c) => Math.abs(f * c[2]) / tamanho(c, f);
  return { focal: f > 0.3 && f < 3 && fuga(u) > 0.15 && fuga(v) > 0.15 ? f : null };
}
/** Lente "equivalente a 35 mm" em relação ao lado maior da foto. */
const daLente = (mm) => mm / 34.6;

/**
 * Régua para uma foto. `cantos`: 4 pontos da referência em qualquer ordem; `largura` e `altura` dela
 * em metros (largura = lado de cima na foto). Uma das duas pode ser null: a que falta sai da
 * perspectiva, e aí `imagem` é obrigatória. `imprecisao`: erro típico de cada marca, em pixels.
 */
export function criarRegua(cantos, largura, altura, imprecisao = 2, imagem = null) {
  if (largura == null && altura == null) throw new ErroDeMedida('Informe pelo menos uma medida.');
  if (largura != null) exigirPositivo(largura, 'Largura da referência');
  if (altura != null) exigirPositivo(altura, 'Altura da referência');
  exigirPositivo(imprecisao, 'Imprecisão das marcas');
  const q = ordenarReferencia(cantos);
  const falta = largura == null || altura == null;
  let focal = null;
  let outra = null; // segunda lente possível: a diferença entre as duas entra na margem
  if (falta) {
    exigirPositivo(imagem?.largura, 'Largura da foto');
    exigirPositivo(imagem?.altura, 'Altura da foto');
    if (imagem.focal35) { focal = daLente(imagem.focal35); outra = focal * 1.06; } else {
      focal = proporcao(q, imagem).focal;
      outra = focal ? focal * 1.2 : daLente(14);
      focal ??= daLente(25);
    }
  }
  const medidas = (r, f) => {
    if (!falta) return [largura, altura];
    const { razao } = proporcao(r, imagem, f);
    return largura == null ? [altura * razao, altura] : [largura, largura / razao];
  };
  const lados = medidas(q, focal);
  const ponto = transformar(q, ...lados);
  // As mesmas contas com cada canto da referência um pouco fora do lugar mostram quanto o erro cresce.
  const mexidas = q.flatMap((p, i) => ['x', 'y'].map((eixo) => {
    const outro = q.map((r) => ({ ...r }));
    outro[i][eixo] += imprecisao;
    return transformar(outro, ...medidas(outro, focal));
  }));
  if (falta) mexidas.push(transformar(q, ...medidas(q, outra)));
  return {
    referencia: q,
    largura: lados[0],
    altura: lados[1],
    ponto,
    /** { valor, erro } em metros, ou null se um dos pontos está além do horizonte do plano. */
    distancia(a, b) {
      const medir = (f, p, r) => { const [u, v] = [f(p), f(r)]; return u && v ? lado(u, v) : null; };
      const valor = medir(ponto, a, b);
      if (valor === null) return null;
      const d = imprecisao;
      const outros = [
        ...mexidas.map((f) => medir(f, a, b)),
        medir(ponto, { x: a.x + d, y: a.y }, b), medir(ponto, { x: a.x, y: a.y + d }, b),
        medir(ponto, a, { x: b.x + d, y: b.y }), medir(ponto, a, { x: b.x, y: b.y + d }),
      ];
      if (outros.includes(null)) return { valor, erro: valor };
      return { valor, erro: Math.sqrt(outros.reduce((s, o) => s + (o - valor) ** 2, 0)) };
    },
  };
}

/**
 * Contorno marcado na foto -> { cantos, margem }. Cantos em metros, no sentido anti-horário, com o
 * lado de baixo deitado em y = 0; margem é o erro típico do lado mais incerto.
 */
export function contornoDaFoto(regua, pontos) {
  const plano = pontos.map((p) => regua.ponto(p));
  if (plano.includes(null)) throw new ErroDeMedida('Um dos pontos está longe demais para esta referência.');
  area(plano); // confere quantidade de cantos e cruzamento
  const volta = areaComSinal(plano) > 0 ? plano : [...plano].reverse();
  const n = volta.length;
  // Lado de baixo: entre os que não são quase em pé, o de meio mais baixo.
  const lados = volta.map((a, i) => ({ i, a, b: volta[(i + 1) % n] }));
  const deitados = lados.filter(({ a, b }) => b.x - a.x > Math.abs(b.y - a.y));
  const { a, b, i } = (deitados.length ? deitados : lados).reduce((m, l) => (l.a.y + l.b.y < m.a.y + m.b.y ? l : m));
  const g = Math.atan2(b.y - a.y, b.x - a.x);
  const [c, s] = [Math.cos(g), Math.sin(g)];
  const cantos = volta.map((_, k) => {
    const p = volta[(i + k) % n];
    const [dx, dy] = [p.x - a.x, p.y - a.y];
    return { x: dx * c + dy * s, y: k < 2 ? 0 : -dx * s + dy * c };
  });
  const margem = Math.max(...pontos.map((p, k) => regua.distancia(p, pontos[(k + 1) % n]).erro));
  return { cantos, margem };
}

/** Lente equivalente a 35 mm gravada num JPEG (EXIF), em mm, ou null. */
export function lerFocal35(buffer) {
  try {
    const d = new DataView(buffer);
    if (d.getUint16(0) !== 0xffd8) return null;
    for (let i = 2; d.getUint8(i) === 0xff && d.getUint8(i + 1) !== 0xda; i += 2 + d.getUint16(i + 2)) {
      if (d.getUint8(i + 1) !== 0xe1 || d.getUint32(i + 4) !== 0x45786966) continue; // "Exif"
      const t = i + 10;
      const le = d.getUint16(t) === 0x4949;
      const achar = (ifd, etiqueta) => {
        for (let k = 0; k < d.getUint16(ifd, le); k++) {
          const e = ifd + 2 + k * 12;
          if (d.getUint16(e, le) === etiqueta) return e + 8;
        }
        return null;
      };
      const exif = achar(t + d.getUint32(t + 4, le), 0x8769);
      const f = exif && achar(t + d.getUint32(exif, le), 0xa405);
      const mm = f ? d.getUint16(f, le) : 0;
      return mm >= 8 && mm <= 400 ? mm : null;
    }
  } catch { /* arquivo cortado ou fora do padrão: segue sem a lente */ }
  return null;
}
