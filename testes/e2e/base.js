// Servidor local num subcaminho (como no endereço final), navegador e contagem de falhas.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname } from 'node:path';

export const { chromium } = createRequire(import.meta.url)('playwright');
const raiz = new URL('../../', import.meta.url);
export const CAMINHO = '/medidor-ambientes/';
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};

/** `trocas` (caminho -> texto) simula a publicação de uma versão nova. */
export async function servir() {
  const trocas = new Map();
  const pedidos = [];
  const servidor = createServer(async (req, res) => {
    const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    pedidos.push(caminho);
    const arquivo = caminho === CAMINHO ? 'index.html' : caminho.slice(CAMINHO.length);
    try {
      if (!caminho.startsWith(CAMINHO) || arquivo.includes('..')) throw new Error('fora');
      const corpo = trocas.get(arquivo) ?? await readFile(new URL(arquivo, raiz));
      res.setHeader('content-type', TIPOS[extname(arquivo)] ?? 'application/octet-stream');
      res.setHeader('cache-control', 'max-age=600'); // como o GitHub Pages
      res.end(corpo);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => { servidor.listen(0, '127.0.0.1', ok); });
  return {
    url: `http://localhost:${servidor.address().port}${CAMINHO}`, trocas, pedidos,
    fechar: () => { servidor.closeAllConnections(); return new Promise((ok) => { servidor.close(ok); }); },
  };
}

export const CELULAR = {
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
};

/** Página que junta erros de script, de CSP e pedidos para fora. */
export async function abrir(navegador, url, opcoes = {}, antes = null) {
  const contexto = await navegador.newContext({ ...CELULAR, acceptDownloads: true, ...opcoes });
  const p = await contexto.newPage();
  p.setDefaultTimeout(8000);
  p.erros = [];
  p.on('pageerror', (e) => p.erros.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') p.erros.push(m.text()); });
  p.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(new URL(url).origin)) p.erros.push(`fora: ${r.url()}`); });
  if (antes) await antes(p, contexto);
  await p.goto(url);
  await p.waitForSelector('#app h1');
  return p;
}

let falhas = 0;
let total = 0;
export async function caso(nome, f) {
  if (process.env.SO && !nome.includes(process.env.SO)) return; // SO='AR: mesa' roda só esses casos
  total += 1;
  const t = Date.now();
  try {
    await f();
    console.log(`ok     ${nome} (${Date.now() - t} ms)`);
  } catch (erro) {
    falhas += 1;
    console.log(`FALHA  ${nome}\n${erro.stack ?? erro}`);
  }
}
export function fim() {
  console.log(`${total - falhas} de ${total} casos passaram`);
  process.exitCode = falhas ? 1 : 0;
}

/** Cria um cômodo pela tela de digitação e fecha a folha do nome. */
export async function criarManual(p, { largura, comprimento, alto, recorte, nome = 'Sala' }) {
  await p.evaluate(() => { location.hash = '#/manual'; });
  await p.waitForSelector('text=O que você vai medir?');
  if (recorte) await p.locator('.formas label', { hasText: 'Em L' }).click();
  await p.getByLabel('Largura (m)', { exact: true }).fill(largura);
  await p.getByLabel('Comprimento (m)', { exact: true }).fill(comprimento);
  if (recorte) {
    await p.getByLabel('Largura do recorte').fill(recorte[0]);
    await p.getByLabel('Comprimento do recorte').fill(recorte[1]);
  }
  if (alto) await p.getByLabel('Pé-direito').fill(alto);
  await p.getByRole('button', { name: 'Criar planta' }).click();
  await p.waitForSelector('#folha[open]');
  await p.getByLabel('Nome').fill(nome);
  await p.getByRole('button', { name: 'Salvar' }).click();
  await p.waitForSelector('#folha:not([open])', { state: 'attached' });
}

/** O ambiente abre trancado: para mexer no desenho é preciso destrancar. */
export const destrancar = (p) => p.locator('.topo').getByRole('button', { name: 'Destrancar para ajustar' }).click();

/** Tudo que está gravado no banco, lido pelo próprio núcleo. */
export const banco = (p) => p.evaluate(async () => JSON.parse(await (await import(`${location.pathname}nucleo/dados.js`)).exportarCopia()));
export const abaDe = async (p, nome) => { await p.locator('.abas a', { hasText: nome }).click(); await p.waitForSelector(`.abas [aria-current]:has-text("${nome}")`); };
export const espera = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
