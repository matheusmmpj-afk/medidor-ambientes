// Entrada: rotas por #, ciclo de vida das telas e service worker.
import { $, assentarAviso, h, torrada } from './base.js';
import { carregar, gravarAgora } from './estado.js';
import { fecharFolha } from './folha.js';
import { inicio } from './telas/inicio.js';
import { cameraAberta, conferirAR, estadoDe, interrompida, largarCamera, manual, preparo } from './telas/medir.js';
import { foto } from './telas/foto.js';
import { telaAmbiente } from './telas/ambiente.js';

const app = $('#app');
let atual = null;
let ultima = null;

function montar(rota) {
  const [a, b, c] = rota.split('/');
  switch (a) {
    case '': return inicio();
    case 'medir': return preparo();
    case 'camera': return h('section.tela'); // a câmera cobre a tela; isto só fica atrás
    case 'manual': return manual();
    case 'foto': return foto();
    case 'interrompida': return interrompida();
    case 'aviso': return estadoDe(b);
    case 'a': return telaAmbiente(b, c);
    default: return null;
  }
}

async function mostrar() {
  const rota = location.hash.replace(/^#\/?/, '');
  if (rota === 'camera' && !cameraAberta()) { location.replace('#/medir'); return; } // recarregou a página
  if (rota !== 'camera' && rota !== 'medir' && cameraAberta()) await largarCamera();
  fecharFolha();
  if (rota === 'medir') await conferirAR();
  const tela = montar(rota);
  if (!tela) { location.replace('#/'); return; }
  atual?.aoSair?.();
  atual = tela;
  app.replaceChildren(tela);
  tela.aoMostrar?.();
  assentarAviso();
  if (rota !== ultima) $('h1', app)?.focus({ preventScroll: true });
  ultima = rota;
}

function erroDeLeitura() {
  app.replaceChildren(h('section.tela', null, h('header.topo', null, h('h1', { tabindex: '-1' }, 'Medidor de Ambientes')),
    h('div.estado', null, h('h2.titulo', null, 'Não consegui abrir os dados salvos'),
      h('p', null, 'O navegador pode estar em modo anônimo ou sem espaço. Seus dados não foram apagados.')),
    h('div.pe', null, h('button.b', { onclick: iniciar }, 'Tentar de novo'))));
}

let ouvindo = false;
async function iniciar() {
  const espera = setTimeout(() => app.replaceChildren(h('p.abrindo', { role: 'status' }, 'Abrindo seus ambientes')), 300);
  try {
    await carregar();
  } catch {
    erroDeLeitura();
    return;
  } finally { clearTimeout(espera); }
  await mostrar();
  if (!ouvindo) { ouvindo = true; addEventListener('hashchange', () => mostrar()); }
}

let redimensionar;
addEventListener('resize', () => { clearTimeout(redimensionar); redimensionar = setTimeout(() => atual?.aoMostrar?.(), 150); });

iniciar();

// ---------- offline e atualização ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => { /* sem ele o app só não abre offline */ });
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data !== 'medidor-versao-nova' || cameraAberta()) return;
    torrada('Há uma versão nova do app.', { texto: 'Atualizar', fazer: async () => { await gravarAgora(); location.reload(); } });
  });
}
