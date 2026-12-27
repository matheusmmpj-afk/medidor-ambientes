// Vista em 3D: o piso e as paredes com a própria foto colada neles. Um dedo gira, dois ampliam.
import { h } from './base.js';

const VERTICE = 'attribute vec3 p;uniform mat4 v;varying vec3 q;void main(){q=p;gl_Position=v*vec4(p,1.);}';
const FRAGMENTO = `precision highp float;varying vec3 q;uniform mat4 m;uniform sampler2D t;uniform vec4 cor;uniform float usa;
void main(){vec4 a=m*vec4(q,1.);vec2 u=a.xy/a.z;
if(usa<.5){gl_FragColor=vec4(cor.rgb,1.);return;}
if(a.z<=0.||u.x<0.||u.y<0.||u.x>1.||u.y>1.)discard;
gl_FragColor=vec4(mix(texture2D(t,u).rgb,cor.rgb,cor.a),1.);}`;
const ESCURO = '#0c0e10';

/** Polígono simples -> triângulos (índices), cortando orelhas. */
export function triangular(ps) {
  const area = ps.reduce((s, a, i) => { const b = ps[(i + 1) % ps.length]; return s + a.x * b.y - b.x * a.y; }, 0);
  const l = ps.map((_, i) => i);
  if (area < 0) l.reverse();
  const lado = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const saida = [];
  let i = 0;
  let presa = 0;
  while (l.length > 3 && presa < l.length) {
    const n = l.length;
    const [a, b, c] = [l[(i + n - 1) % n], l[i % n], l[(i + 1) % n]];
    const [A, B, C] = [ps[a], ps[b], ps[c]];
    const orelha = lado(A, B, C) > 0 && !l.some((k) => k !== a && k !== b && k !== c && lado(A, B, ps[k]) >= 0 && lado(B, C, ps[k]) >= 0 && lado(C, A, ps[k]) >= 0);
    if (orelha) { saida.push(a, b, c); l.splice(i % n, 1); presa = 0; } else { i += 1; presa += 1; }
    i %= l.length;
  }
  if (l.length === 3) saida.push(...l);
  return saida;
}

/** `cena()`: de conjunto.js. `textos()`: [{ p: { x, y, z }, linhas }]. `aoTocar(grupo)`. `olhar`: posição guardada. */
export function relevo({ cena, textos, aoTocar, olhar }) {
  const tela = h('canvas', { 'aria-hidden': 'true' });
  const letras = h('canvas', { id: 'tela-3d', tabindex: '0', role: 'img', 'aria-label': 'O lugar em 3D. Arraste para girar; setas também giram' });
  const palco = h('div.palco.relevo', null, tela, letras);
  const gl = tela.getContext('webgl', { antialias: true });
  const g = letras.getContext('2d');
  const o = olhar;
  let prog = null;
  let loc = {};
  let texturas = [];
  let c = cena();
  let buffers = [];
  const dedos = new Map();
  let andou = 0;

  function preparar() {
    const sh = (tipo, fonte) => { const s = gl.createShader(tipo); gl.shaderSource(s, fonte); gl.compileShader(s); return s; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERTICE));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAGMENTO));
    gl.linkProgram(prog);
    loc = Object.fromEntries(['v', 'm', 't', 'cor', 'usa'].map((n) => [n, gl.getUniformLocation(prog, n)]));
    loc.p = gl.getAttribLocation(prog, 'p');
    texturas = c.fotos.map(({ imagem }) => {
      const k = Math.min(1, 2048 / Math.max(imagem.width, imagem.height));
      const m = h('canvas');
      m.width = Math.round(imagem.width * k); m.height = Math.round(imagem.height * k);
      m.getContext('2d').drawImage(imagem, 0, 0, m.width, m.height);
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, m);
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
      return t;
    });
    montar();
  }
  function montar() {
    if (!gl) return;
    buffers.forEach((b) => gl.deleteBuffer(b.b));
    buffers = c.faces.map((f) => {
      const dados = new Float32Array(triangular(f.plano).flatMap((i) => [f.pontos[i].x, f.pontos[i].y, f.pontos[i].z]));
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, dados, gl.STATIC_DRAW);
      return { b, n: dados.length / 3, f };
    });
  }
  const pisos = () => c.faces.filter((f) => f.foto === null).flatMap((f) => f.pontos);
  /** Câmera em volta do meio do piso. Devolve a matriz e a função que leva um ponto para a tela. */
  function ver(W, H) {
    const ps = pisos();
    const [xs, ys] = [ps.map((p) => p.x), ps.map((p) => p.y)];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const alvo = [(x0 + x1) / 2, (y0 + y1) / 2, 0];
    const raio = Math.hypot(x1 - x0, y1 - y0) / 2;
    const F = 1.6; // lente comprida: distorce pouco
    const longe = (raio * F * 1.25) / Math.min(1, W / H) / o.perto;
    const [cp, sp, cy, sy] = [Math.cos(o.alto), Math.sin(o.alto), Math.cos(o.volta), Math.sin(o.volta)];
    const olho = [alvo[0] + longe * cp * sy, alvo[1] - longe * cp * cy, alvo[2] + longe * sp];
    const dir = [cy, sy, 0];
    const fr = [-cp * sy, cp * cy, -sp];
    const ci = [dir[1] * fr[2] - dir[2] * fr[1], dir[2] * fr[0] - dir[0] * fr[2], dir[0] * fr[1] - dir[1] * fr[0]];
    const esc = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const k = Math.min(1, W / H) === 1 ? [(F * H) / W, F] : [F, (F * W) / H];
    const [n, z] = [longe * 0.05, longe * 4];
    const linhas = [[...dir.map((v) => v * k[0]), -esc(dir, olho) * k[0]], [...ci.map((v) => v * k[1]), -esc(ci, olho) * k[1]],
      [...fr.map((v) => (v * (z + n)) / (z - n)), (-esc(fr, olho) * (z + n)) / (z - n) - (2 * z * n) / (z - n)], [...fr, -esc(fr, olho)]];
    const naTela = (p) => {
      const [x, y, , w] = linhas.map((l) => l[0] * p.x + l[1] * p.y + l[2] * p.z + l[3]);
      return w > 0 ? { x: ((x / w + 1) / 2) * W, y: ((1 - y / w) / 2) * H } : null;
    };
    return { olho, naTela, matriz: new Float32Array([0, 1, 2, 3].flatMap((col) => linhas.map((l) => l[col]))) };
  }

  let olhando = null;
  function desenhar() {
    const [W, H] = [palco.clientWidth, palco.clientHeight];
    if (!W || !H || !c.faces.length) return;
    const r = Math.min(devicePixelRatio || 1, 2.5);
    for (const t of [tela, letras]) if (t.width !== Math.round(W * r) || t.height !== Math.round(H * r)) { t.width = Math.round(W * r); t.height = Math.round(H * r); }
    olhando = ver(W, H);
    if (gl && !gl.isContextLost()) {
      if (!prog) preparar();
      gl.viewport(0, 0, tela.width, tela.height);
      gl.clearColor(0.05, 0.055, 0.063, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(loc.v, false, olhando.matriz);
      gl.enableVertexAttribArray(loc.p);
      const lado = ({ a, b }, x, y) => Math.sign((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x));
      for (const { b, n, f } of buffers) {
        // Parede entre quem olha e o piso some, como numa casa de boneca.
        const de = f.parede && c.fotos[f.foto].de;
        if (de && lado(f.parede, de.x, de.y) !== lado(f.parede, olhando.olho[0], olhando.olho[1])) continue;
        // Os pisos vêm primeiro e estão no mesmo plano: vale a ordem do desenho, não a distância.
        if (f.parede) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, 0, 0);
        gl.uniform1f(loc.usa, f.foto === null ? 0 : 1);
        gl.uniform4f(loc.cor, ...(f.foto === null ? [0.45, 0.42, 0.35, 1] : f.g.conta ? [1, 0.8, 0.18, 0.12] : [0.1, 0.1, 0.1, f.g.tipo === 'piso' ? 0.35 : 0]));
        if (f.foto !== null) {
          const m = c.fotos[f.foto].matriz;
          gl.uniformMatrix4fv(loc.m, false, new Float32Array(m.flatMap((l) => [...l, 0])));
          gl.bindTexture(gl.TEXTURE_2D, texturas[f.foto]);
        }
        gl.drawArrays(gl.TRIANGLES, 0, n);
      }
    }
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    for (const f of c.faces) {
      if (f.foto !== null) continue;
      const ps = f.pontos.map(olhando.naTela);
      if (ps.includes(null)) continue;
      g.beginPath();
      ps.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.strokeStyle = ESCURO; g.lineWidth = 5; g.stroke();
      g.strokeStyle = f.g.conta ? '#ffcb2e' : '#ffffff'; g.lineWidth = 2; g.stroke();
    }
    const postos = [];
    g.font = '600 15px Barlow, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const { p, linhas } of textos()) {
      const q = olhando.naTela(p);
      if (!q) continue;
      const larg = Math.max(...linhas.map((s) => g.measureText(s).width)) + 12;
      const alt = linhas.length * 18 + 6;
      if (postos.some((t) => Math.abs(t.x - q.x) < (t.larg + larg) / 2 + 2 && Math.abs(t.y - q.y) < (t.alt + alt) / 2 + 2)) continue;
      postos.push({ ...q, larg, alt });
      g.fillStyle = ESCURO; g.fillRect(q.x - larg / 2, q.y - alt / 2, larg, alt);
      g.fillStyle = '#fff'; linhas.forEach((s, i) => g.fillText(s, q.x, q.y - alt / 2 + 13 + i * 18));
    }
  }
  const limitar = () => { o.alto = Math.max(0.2, Math.min(1.55, o.alto)); o.perto = Math.max(0.6, Math.min(6, o.perto)); };

  letras.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!dedos.size) andou = 0; dedos.set(e.pointerId, [e.clientX, e.clientY]); letras.setPointerCapture(e.pointerId); });
  letras.addEventListener('pointermove', (e) => {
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
    const r = letras.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const f = c.faces.find((q) => {
      if (q.foto !== null) return false;
      const ps = q.pontos.map(olhando.naTela);
      let d = false;
      ps.forEach((a, i) => { const b = ps[(i + 1) % ps.length]; if (a && b && (a.y > y) !== (b.y > y) && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) d = !d; });
      return d;
    });
    if (f) aoTocar(f.g);
  };
  letras.addEventListener('pointerup', (e) => soltar(e, true));
  letras.addEventListener('pointercancel', (e) => soltar(e, false));
  letras.addEventListener('contextmenu', (e) => e.preventDefault());
  letras.addEventListener('keydown', (e) => {
    const s = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (!s) return;
    e.preventDefault();
    o.volta += s[0]; o.alto += s[1];
    limitar(); desenhar();
  });
  tela.addEventListener('webglcontextlost', (e) => { e.preventDefault(); prog = null; });
  tela.addEventListener('webglcontextrestored', () => { buffers = []; desenhar(); });

  const observador = new ResizeObserver(() => desenhar());
  return {
    el: palco,
    /** Algo mudou nas contas: monta de novo. */
    refazer() { c = cena(); if (prog) montar(); desenhar(); },
    desenhar,
    iniciar() { observador.observe(palco); document.fonts?.ready.then(desenhar); },
    parar() { observador.disconnect(); gl?.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
