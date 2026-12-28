// Trabalhador que lê a foto: baixa as redes na primeira vez, guarda no aparelho e roda tudo aqui.
// Recebe os pixels e devolve o que dá para medir. A foto não sai do celular.
import { classificar, lerFoto, proporMedidas } from '../../nucleo/cenario.js';
import { vegetacao } from '../../nucleo/escondido.js';
import { juntar } from '../../nucleo/juntar.js';
import { contornar, profundidade } from './redes.js';

const CACHE = 'medidor-ia-1'; // trocar o número quando algum arquivo de ia/ mudar
const PASTA = new URL('../../ia/', import.meta.url);
/** Tamanho em bytes: mostra o andamento e recusa arquivo pela metade. */
const ARQUIVOS = { 'ort.wasm': 14848852, 'profundidade.onnx': 28379961, 'sam-ver.onnx': 14286361, 'sam-marcar.onnx': 8465434 };
const total = Object.values(ARQUIVOS).reduce((s, v) => s + v, 0);
const dizer = (etapa, parte) => postMessage({ etapa, parte });

async function buscarTudo() {
  const cache = await caches.open(CACHE).catch(() => null); // sem espaço: funciona, mas baixa de novo depois
  let baixado = 0;
  const saida = {};
  for (const [nome, tamanho] of Object.entries(ARQUIVOS)) {
    const url = new URL(nome, PASTA).href;
    const guardado = await cache?.match(url);
    if (guardado) {
      saida[nome] = new Uint8Array(await guardado.arrayBuffer());
      if (saida[nome].length === tamanho) { baixado += tamanho; continue; }
    }
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${nome}: ${r.status}`);
    const dados = new Uint8Array(tamanho);
    let lido = 0;
    const leitor = r.body.getReader();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      if (lido + value.length > tamanho) throw new Error(`${nome}: tamanho`);
      dados.set(value, lido);
      lido += value.length;
      dizer('baixar', (baixado + lido) / total);
    }
    if (lido !== tamanho) throw new Error(`${nome}: tamanho`);
    saida[nome] = dados;
    baixado += tamanho;
    await cache?.put(url, new Response(dados)).catch(() => {});
  }
  for (const n of await caches.keys().catch(() => [])) if (n.startsWith('medidor-ia-') && n !== CACHE) await caches.delete(n);
  return saida;
}

onmessage = async ({ data }) => {
  if (data.juntar) {
    try { postMessage({ junta: juntar(...data.juntar) }); } catch (erro) { postMessage({ erro: 'leitura', detalhe: String(erro) }); }
    return;
  }
  const { grande, largura, altura, quadrada, focal35 } = data;
  let redes;
  try { redes = await buscarTudo(); } catch { postMessage({ erro: 'rede' }); return; }
  try {
    dizer('ler', 0);
    const ort = await import('../../ia/ort.js');
    ort.env.logLevel = 'error';
    ort.env.wasm.wasmBinary = redes['ort.wasm'];
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    const abrir = (nome) => ort.InferenceSession.create(redes[nome], { executionProviders: ['wasm'] });
    const funda = await abrir('profundidade.onnx');
    const prof = await profundidade(ort, funda, quadrada);
    await funda.release();
    dizer('ler', 0.25);
    const [ver, marcar] = [await abrir('sam-ver.onnx'), await abrir('sam-marcar.onnx')];
    const { w, h, mascaras } = await contornar(ort, { ver, marcar }, { rgba: grande, largura, altura }, (p) => dizer('ler', 0.25 + 0.75 * p));
    const k = Math.max(largura, altura) / Math.max(w, h);
    const plantas = vegetacao(grande);
    const verde = Uint8Array.from({ length: w * h }, (_, i) => plantas[Math.floor((Math.floor(i / w) + 0.5) * k) * largura + Math.floor(((i % w) + 0.5) * k)]);
    const lida = lerFoto({ w, h, mascaras, prof, focal35, verde });
    postMessage({ pronto: lida.solucoes.length ? proporMedidas(classificar(lida)) : null, w: largura / k, h: altura / k });
  } catch (erro) { postMessage({ erro: 'leitura', detalhe: String(erro) }); }
};
