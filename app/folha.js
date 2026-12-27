// Folha inferior. Fora da câmera usa <dialog> modal. Dentro da realidade aumentada só aparece o que
// está na raiz do dom-overlay, então a folha é montada lá e o resto do painel fica inerte.
import { $, h, ic } from './base.js';

let atual = null;

/**
 * Folha aberta ao soltar o dedo: o navegador ainda manda o clique daquele toque, e ele cai na folha nova.
 * Sem isto ela fecha na hora (parece toque fora) ou aperta o botão que nasceu embaixo do dedo.
 */
const RESTO_MS = 500;
function semCliqueHerdado(el) {
  const aberta = performance.now();
  let tocou = false;
  const ao = new AbortController();
  const ouvir = (tipo, fazer) => el.addEventListener(tipo, fazer, { capture: true, signal: ao.signal });
  ouvir('pointerdown', () => { tocou = true; });
  ouvir('click', (e) => {
    if (tocou || !e.detail || performance.now() - aberta > RESTO_MS) return; // detail 0: teclado ou leitor de tela
    e.preventDefault();
    e.stopImmediatePropagation();
  });
  return () => ao.abort();
}

export function fecharFolha() {
  atual?.fechar();
}
export const folhaAberta = () => Boolean(atual);

/**
 * `montar(fechar)` devolve os filhos da folha. O primeiro é o h2, ou uma lista com ele e o que vai na
 * mesma linha. O X do topo é a saída: `sair` diz o que ele faz. `classe`: aparência especial.
 */
export function abrirFolha(montar, { raiz = null, aoFechar, sair = 'Cancelar', classe = '' } = {}) {
  fecharFolha();
  const antes = document.activeElement;
  let dialogo;
  let veu;
  let fechado = false;
  let parar;
  const fechar = () => {
    if (fechado) return;
    fechado = true;
    atual = null;
    parar?.();
    if (raiz) {
      for (const f of raiz.children) f.inert = false;
      veu.remove();
    } else {
      dialogo.onclose = null;
      dialogo.close();
      dialogo.replaceChildren();
    }
    if (antes?.isConnected) antes.focus({ preventScroll: true });
    aoFechar?.();
  };
  atual = { fechar };
  const [topo, ...resto] = montar(fechar);
  const cab = h('div.cab', null, topo, h('button.ic', { 'aria-label': sair, onclick: fechar }, ic('x')));
  $('h2', cab).id = 'ftit';
  const filhos = [cab, ...resto.flat().filter(Boolean)];
  if (raiz) {
    dialogo = h('div.folha.pilha', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ftit', tabindex: '-1' }, filhos);
    veu = h('div.veu', { onkeydown: (e) => { if (e.key === 'Escape') fechar(); } }, dialogo);
    veu.addEventListener('beforexrselect', (e) => e.preventDefault());
    for (const f of raiz.children) f.inert = true;
    raiz.append(veu);
    parar = semCliqueHerdado(veu);
    dialogo.focus();
  } else {
    dialogo = $('#folha');
    dialogo.className = `folha pilha ${classe}`;
    dialogo.replaceChildren(...filhos);
    // O aviso de fechamento da folha anterior chega depois que esta já abriu: só vale se estiver fechada.
    dialogo.onclose = () => { if (!dialogo.open) fechar(); };
    dialogo.onclick = (e) => { if (e.target === dialogo && e.clientY < dialogo.getBoundingClientRect().top) fechar(); };
    dialogo.showModal();
    parar = semCliqueHerdado(dialogo);
  }
  return { fechar, el: dialogo };
}

/** Campo com rótulo visível. `el.entrada` dá acesso ao input. */
export function campo(rotulo, valor, props = {}) {
  const entrada = h('input', { inputmode: 'decimal', autocomplete: 'off', value: valor ?? '', ...props });
  const el = h('label.campo', null, h('span', null, rotulo), entrada);
  el.entrada = entrada;
  return el;
}

/** Campo de comprimento: o número grande, com o metro fixo ao lado. */
export function campoDeMedida(rotulo, valor, props = {}) {
  const el = campo(rotulo, valor, props);
  el.classList.add('medida');
  el.append(h('span.cx-medida', null, el.entrada, h('span.un', { 'aria-hidden': 'true' }, 'm')));
  return el;
}

export function linhaDeErro() {
  const el = h('p.erro', { role: 'alert' });
  el.dizer = (texto, entrada) => {
    el.textContent = texto;
    entrada?.setAttribute('aria-invalid', 'true');
    entrada?.focus();
    el.scrollIntoView({ block: 'nearest' }); // em tela baixa o recado ficaria embaixo do botão
  };
  return el;
}

export function confirmar({ titulo, texto, sim, fazer }) {
  abrirFolha((fechar) => [
    h('h2', null, titulo), h('p', null, texto),
    h('button.b.perigo', { onclick: () => { fechar(); fazer(); } }, sim),
  ]);
}
