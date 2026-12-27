// WebGL mínimo: recebe os traços da cena, em px, e pinta triângulos de cor lisa.
import { CONTORNO } from './cena.js';

const VERTICE = 'attribute vec2 p;attribute vec3 c;varying vec3 v;void main(){v=c;gl_Position=vec4(p,0.,1.);}';
const FRAGMENTO = 'precision mediump float;varying vec3 v;void main(){gl_FragColor=vec4(v,1.);}';
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// Números de 7 segmentos seriam feios; o número do canto vai em traços simples, numa caixa 6 x 10.
const ALGARISMO = {
  0: [[0, 0, 6, 0, 6, 10, 0, 10, 0, 0]], 1: [[1, 2, 3, 0, 3, 10]], 2: [[0, 1, 1, 0, 5, 0, 6, 1, 6, 4, 0, 10, 6, 10]],
  3: [[0, 0, 6, 0, 3, 4, 6, 6, 6, 9, 5, 10, 0, 10]], 4: [[5, 10, 5, 0, 0, 7, 6, 7]], 5: [[6, 0, 0, 0, 0, 4, 5, 4, 6, 5, 6, 9, 5, 10, 0, 10]],
  6: [[5, 0, 1, 3, 0, 6, 0, 9, 1, 10, 5, 10, 6, 9, 6, 6, 5, 5, 1, 5]], 7: [[0, 0, 6, 0, 2, 10]],
  8: [[1, 0, 5, 0, 6, 1, 6, 4, 0, 6, 0, 9, 1, 10, 5, 10, 6, 9, 6, 6, 0, 4, 0, 1, 1, 0]], 9: [[6, 5, 1, 5, 0, 4, 0, 1, 1, 0, 5, 0, 6, 1, 6, 4, 5, 7, 1, 10]],
};

export function criarPintor(gl) {
  const compilar = (tipo, fonte) => {
    const sh = gl.createShader(tipo);
    gl.shaderSource(sh, fonte);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compilar(gl.VERTEX_SHADER, VERTICE));
  gl.attachShader(prog, compilar(gl.FRAGMENT_SHADER, FRAGMENTO));
  gl.linkProgram(prog);
  const buf = gl.createBuffer();
  const locP = gl.getAttribLocation(prog, 'p');
  const locC = gl.getAttribLocation(prog, 'c');

  return (tracos, W, H) => {
    const dados = [];
    const tri = (cor, ...ps) => ps.forEach(([x, y]) => dados.push((x / W) * 2 - 1, 1 - (y / H) * 2, ...cor));
    const segmento = (a, b, larg, cor) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.01) return;
      const [nx, ny] = [((b[1] - a[1]) / L) * (larg / 2), (-(b[0] - a[0]) / L) * (larg / 2)];
      const q = [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]];
      tri(cor, q[0], q[1], q[2]);
      tri(cor, q[0], q[2], q[3]);
    };
    const circulo = (c, r, cor) => {
      const N = r > 6 ? 24 : 10;
      for (let i = 0; i < N; i++) {
        const [t, u] = [(i / N) * 2 * Math.PI, ((i + 1) / N) * 2 * Math.PI];
        tri(cor, c, [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r], [c[0] + Math.cos(u) * r, c[1] + Math.sin(u) * r]);
      }
    };
    const caminho = (ps, larg, cor) => {
      for (let i = 1; i < ps.length; i++) segmento(ps[i - 1], ps[i], larg, cor);
      if (larg > 2) ps.forEach((p) => circulo(p, larg / 2, cor));
    };
    const escuro = rgb(CONTORNO);
    for (const t of tracos) {
      const cor = rgb(t.cor);
      if (t.pontos) {
        caminho(t.pontos, t.larg + 4, escuro);
        if (!t.tracejada) { caminho(t.pontos, t.larg, cor); continue; }
        const [a, b] = t.pontos;
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // Perto do corte o traço pode ter milhares de px fora da tela: limita a quantidade.
        const passo = Math.max(15, L / 300);
        for (let d = 0; d < L; d += passo) {
          const em = (x) => [a[0] + ((b[0] - a[0]) * x) / L, a[1] + ((b[1] - a[1]) * x) / L];
          segmento(em(d), em(Math.min(L, d + passo * 0.6)), t.larg, cor);
        }
      } else if (t.quadrado) {
        const [x, y] = t.quadrado;
        segmento([x - t.raio - 2, y], [x + t.raio + 2, y], t.raio * 2 + 4, escuro);
        segmento([x - t.raio, y], [x + t.raio, y], t.raio * 2, cor);
      } else {
        circulo(t.disco, t.raio + 2, escuro);
        circulo(t.disco, t.raio, cor);
        if (t.texto) {
          const letras = [...t.texto];
          letras.forEach((ch, i) => {
            const x0 = t.disco[0] - (letras.length * 6 + (letras.length - 1) * 3) / 2 + i * 9;
            for (const c of ALGARISMO[ch] ?? []) {
              const ps = [];
              for (let j = 0; j < c.length; j += 2) ps.push([x0 + c[j], t.disco[1] - 5 + c[j + 1]]);
              caminho(ps, 2.2, [0.09, 0.09, 0.06]);
            }
          });
        }
      }
    }
    if (!dados.length) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dados), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(locP);
    gl.vertexAttribPointer(locP, 2, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(locC);
    gl.vertexAttribPointer(locC, 3, gl.FLOAT, false, 20, 8);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, dados.length / 5);
  };
}
