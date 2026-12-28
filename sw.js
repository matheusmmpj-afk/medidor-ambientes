// Offline e atualização. Cada cache guarda o app inteiro, de uma versão só: módulos novos nunca se
// misturam com antigos. A cada abertura os arquivos são conferidos na rede; se algum mudou, um cache
// novo é montado por completo e vale na próxima abertura. Não há número de versão para esquecer.
const PREFIXO = 'medidor-'; // outro aplicativo divide a origem: só mexemos nos nossos
const PRONTO = 'pronto'; // marca de que o cache terminou de ser montado
const ARQUIVOS = [
  './', 'manifest.webmanifest',
  'app/tokens.css', 'app/app.css', 'app/tema.js', 'app/main.js', 'app/base.js', 'app/folha.js', 'app/estado.js',
  'app/faixa.js', 'app/arquivos.js', 'app/edicao.js', 'app/cotas.js',
  'app/telas/comum.js', 'app/telas/inicio.js', 'app/telas/medir.js', 'app/telas/ambiente.js', 'app/telas/planta.js',
  'app/telas/medidas.js', 'app/telas/materiais.js', 'app/telas/foto.js', 'app/telas/piso.js', 'app/telas/auto.js', 'app/quadro.js', 'app/leitura.js', 'app/fila.js', 'app/conjunto.js', 'app/relevo.js', 'app/exemplo.js',
  'app/ia/leitor.js', 'app/ia/redes.js', 'ia/ort.js',
  'app/camera/medicao.js', 'app/camera/cena.js', 'app/camera/gl.js', 'app/camera/ar.js', 'app/camera/mira.js',
  'app/fontes/barlow-400.woff2', 'app/fontes/barlow-500.woff2', 'app/fontes/barlow-600.woff2',
  'app/fontes/barlow-condensed-600.woff2', 'app/fontes/LICENCA-OFL.txt',
  'app/icones/icone.svg', 'app/icones/icone-192.png', 'app/icones/icone-512.png',
  'nucleo/erros.js', 'nucleo/escondido.js', 'nucleo/geometria.js', 'nucleo/mira.js', 'nucleo/ar.js', 'nucleo/moveis.js', 'nucleo/modelo.js',
  'nucleo/materiais.js', 'nucleo/dados.js', 'nucleo/exportar.js', 'nucleo/foto.js', 'nucleo/vista.js',
  'nucleo/contorno.js', 'nucleo/cenario.js', 'nucleo/juntar.js', 'nucleo/endireitar.js',
]; // as redes de ia/ são grandes: app/ia/leitor.js baixa e guarda só para quem usa a foto
// Com a página isolada o navegador deixa o reconhecimento de fotos usar vários núcleos do processador.
const ISOLAR = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' };
const endereco = (a) => new URL(a, self.registration.scope).href;
const donos = new Map(); // página aberta -> cache que ela usa

async function cachesProntos() {
  const nomes = (await caches.keys()).filter((n) => n.startsWith(`${PREFIXO}app-`)).sort((a, b) => Number(b.split('-').pop()) - Number(a.split('-').pop()));
  const prontos = [];
  for (const n of nomes) if (await (await caches.open(n)).match(endereco(PRONTO))) prontos.push(n);
  return prontos;
}

async function baixarTudo() {
  return Promise.all(ARQUIVOS.map(async (a) => {
    const r = await fetch(endereco(a), { cache: 'no-cache', credentials: 'same-origin' });
    if (!r.ok || r.redirected) throw new Error(`${a}: ${r.status}`);
    // Sem isto o navegador reaproveita da memória, por 10 minutos, o arquivo da versão anterior e
    // nem pergunta a este service worker.
    const cabecalhos = new Headers({ 'content-type': r.headers.get('content-type') ?? '', 'cache-control': 'no-cache', ...ISOLAR });
    return [endereco(a), new Response(await r.arrayBuffer(), { headers: cabecalhos })];
  }));
}

async function guardar(respostas) {
  const nome = `${PREFIXO}app-${Date.now()}`;
  const cache = await caches.open(nome);
  try {
    await Promise.all(respostas.map(([u, r]) => cache.put(u, r)));
    await cache.put(endereco(PRONTO), new Response('ok')); // por último: sem ela o cache não é usado
  } catch (erro) {
    await caches.delete(nome);
    throw erro;
  }
  return nome;
}

async function mudou(cache, respostas) {
  for (const [u, r] of respostas) {
    const velho = await cache.match(u);
    if (!velho) return true;
    const [a, b] = await Promise.all([velho.arrayBuffer(), r.clone().arrayBuffer()]);
    if (a.byteLength !== b.byteLength) return true;
    const [x, y] = [new Uint8Array(a), new Uint8Array(b)];
    if (x.some((v, i) => v !== y[i])) return true;
  }
  return false;
}

let conferindo = null;
function conferir() {
  conferindo ??= (async () => {
    const [atual] = await cachesProntos();
    const respostas = await baixarTudo();
    if (atual && !(await mudou(await caches.open(atual), respostas))) return;
    await guardar(respostas);
    if (!atual) return;
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage('medidor-versao-nova');
  })().catch(() => { /* sem rede ou publicação pela metade: segue com o que tem */ }).finally(() => { conferindo = null; });
  return conferindo;
}

/** Apaga caches antigos do Medidor que nenhuma página aberta está usando. */
async function limpar() {
  const abertas = new Set((await self.clients.matchAll({ type: 'all', includeUncontrolled: true })).map((c) => c.id));
  for (const id of donos.keys()) if (!abertas.has(id)) donos.delete(id);
  const [atual] = await cachesProntos();
  if (!atual) return;
  const emUso = new Set([atual, ...donos.values()]);
  for (const n of await caches.keys()) {
    const montado = Number(n.split('-').pop());
    if (n.startsWith(`${PREFIXO}app-`) && !emUso.has(n) && montado < Number(atual.split('-').pop())) await caches.delete(n);
  }
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => guardar(await baixarTudo()))());
});
self.addEventListener('activate', (e) => e.waitUntil((async () => { await self.clients.claim(); await limpar(); })()));

self.addEventListener('fetch', (e) => {
  const { request: r } = e;
  if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return;
  if (r.mode === 'navigate') {
    const url = new URL(r.url);
    const raiz = endereco('./');
    const ehApp = url.origin + url.pathname === raiz || url.origin + url.pathname === `${raiz}index.html`;
    if (!ehApp) return; // ex.: o arquivo da licença
    e.respondWith((async () => {
      const [nome] = await cachesProntos();
      if (!nome) return fetch(r);
      if (e.resultingClientId) donos.set(e.resultingClientId, nome);
      return (await (await caches.open(nome)).match(raiz)) ?? fetch(r);
    })());
    e.waitUntil(conferir().then(limpar));
    return;
  }
  e.respondWith((async () => {
    const nome = donos.get(e.clientId) ?? (await cachesProntos())[0];
    if (nome && r.destination === 'worker' && e.resultingClientId) donos.set(e.resultingClientId, nome); // mesma versão da página
    const guardado = nome && await (await caches.open(nome)).match(r.url, { ignoreSearch: true });
    return guardado || fetch(r);
  })());
});
