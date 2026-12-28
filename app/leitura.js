// Leitura das fotos: conversa com o trabalhador e passa o resultado para pixels da foto.
import { h } from './base.js';

const MAX_VAOS = 12;
export const novaFoto = (base) => ({ ...base, estado: 'fila', etapa: 'baixar', parte: 0, T: null, regioes: [], vaos: [] });

function pixels(img, largura, altura) {
  const c = h('canvas');
  c.width = largura; c.height = altura;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, largura, altura);
  return g.getImageData(0, 0, largura, altura).data;
}
const abrirLeitor = () => new Worker(new URL('./ia/leitor.js', import.meta.url), { type: 'module' });
export function parar(f) { f?.leitor?.terminate(); if (f) f.leitor = null; }

/** Reconhece a foto. `avisar()` a cada andamento; no fim, f.estado: 'pronto' | 'rede' | 'falhou' | 'nada'. */
export function ler(f, avisar) {
  const { foto: img } = f;
  const k = 1024 / Math.max(img.width, img.height);
  const [largura, altura] = [Math.round(img.width * k), Math.round(img.height * k)];
  Object.assign(f, { estado: 'lendo', etapa: 'baixar', parte: 0, leitor: abrirLeitor() });
  const fim = (estado) => { parar(f); f.estado = estado; avisar(); };
  f.leitor.onerror = () => fim('falhou');
  f.leitor.onmessage = ({ data }) => {
    if (data.etapa) { Object.assign(f, data); avisar(); return; }
    if (data.erro) { fim(data.erro === 'rede' ? 'rede' : 'falhou'); return; }
    if (!data.pronto?.vaos.length) { fim('nada'); return; }
    receber(f, data);
    fim('pronto');
  };
  const [grande, quadrada] = [pixels(img, largura, altura), pixels(img, 518, 518)];
  const luz = new Uint8Array(largura * altura); // para encaixar uma foto na outra
  for (let i = 0; i < luz.length; i++) luz[i] = grande[i * 4] * 0.3 + grande[i * 4 + 1] * 0.6 + grande[i * 4 + 2] * 0.1;
  // Vegetação: bem mais verde que o resto. Serve para achar canteiros.
  const verde = new Uint8Array(largura * altura);
  for (let i = 0; i < verde.length; i++) { const [r, g, b] = [grande[i * 4], grande[i * 4 + 1], grande[i * 4 + 2]]; verde[i] = 2 * g - r - b > 0.07 * (r + g + b + 30) ? 1 : 0; }
  Object.assign(f, { luz, verde, k, largura, altura });
  f.leitor.postMessage({ grande, largura, altura, quadrada, focal35: f.focal35 }, [grande.buffer, quadrada.buffer]);
}

/** Procura como a foto `b` cai sobre a `a`. `pontos`: pares que a pessoa mostrou, ou null. `firme`: `a` já está presa a outras. */
export function encaixar(a, b, pontos, firme, pronto) {
  const de = (f) => ({
    luz: f.luz, largura: f.largura, altura: f.altura, linhas: f.linhas, lente: f.focal35 ?? null, t: f === a && firme ? a.t : f.lida, firme: f === a && firme,
    pisos: f.regioes.filter((r) => r.tipo === 'piso').map((r) => r.pontos.map((p) => ({ x: p.x * f.k, y: p.y * f.k }))),
  });
  b.leitor = abrirLeitor();
  const fim = (r) => { parar(b); pronto(r); };
  b.leitor.onerror = () => fim(null);
  b.leitor.onmessage = ({ data }) => fim(data.junta ?? null);
  b.leitor.postMessage({ juntar: [de(a), de(b), pontos?.map(([p, q]) => ({ a: { x: p.x * a.k, y: p.y * a.k }, b: { x: q.x * b.k, y: q.y * b.k } })) ?? null] });
}

/** Passa o que foi lido para pixels da foto e escolhe onde fica cada rótulo. */
function receber(f, { pronto, w, h: alto }) {
  const [kx, ky] = [f.foto.width / w, f.foto.height / alto];
  const p = (q) => ({ x: Math.max(0, Math.min(f.foto.width, q.x * kx)), y: Math.max(0, Math.min(f.foto.height, q.y * ky)) });
  const base = (b) => b && { a: p(b.a), b: p(b.b) };
  const [inc, giro, foco] = pronto.orientacao;
  f.lida = [inc, giro, pronto.rumo, foco];
  f.t = f.lida;
  f.linhas = pronto.linhas;
  f.regioes = pronto.regioes.map((r) => ({
    tipo: r.tipo, pontos: r.pontos.map(p), base: base(r.base),
    cortada: r.pontos.some((q) => q.x < 1.5 || q.y < 1.5 || q.x > w - 1.5 || q.y > alto - 1.5),
  }));
  f.vaos = pronto.vaos.slice(0, MAX_VAOS).map((v) => ({ tipo: v.tipo, regiao: f.regioes[v.regiao], a: p(v.a), b: p(v.b), base: base(v.base), valor: null }));
  // Pedaço de parede em que não dá para medir nada só atrapalha.
  f.regioes = f.regioes.filter((r) => r.tipo === 'piso' || f.vaos.some((v) => v.regiao === r));
  const ocupados = [];
  for (const v of f.vaos) {
    const nota = (s) => { const q = em(v, s); return Math.min(...ocupados.map((o) => Math.hypot(o.x - q.x, o.y - q.y)), f.foto.width / 6) - Math.abs(s - 0.5) * 10; };
    v.onde = [0.5, 0.35, 0.65, 0.2, 0.8].sort((a, b) => nota(b) - nota(a))[0];
    ocupados.push(em(v, v.onde));
  }
}
export const em = (v, s) => ({ x: v.a.x + (v.b.x - v.a.x) * s, y: v.a.y + (v.b.y - v.a.y) * s });
