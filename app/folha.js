// Folha inferior. Fora da câmera usa <dialog> modal. Dentro da realidade aumentada só aparece o que
// está na raiz do dom-overlay, então a folha é montada lá e o resto do painel fica inerte.
import { $, h } from './base.js';

let atual = null;

export function fecharFolha() {
  atual?.fechar();
}
export const folhaAberta = () => Boolean(atual);

/** `montar(fechar)` devolve os filhos da folha. O primeiro deve ser um h2. */
export function abrirFolha(montar, { raiz = null, aoFechar } = {}) {
  fecharFolha();
  const antes = document.activeElement;
  let dialogo;
  let veu;
  let fechado = false;
  const fechar = () => {
    if (fechado) return;
    fechado = true;
    atual = null;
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
  const filhos = montar(fechar);
  filhos[0].id = 'ftit';
  if (raiz) {
    dialogo = h('div.folha.pilha', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ftit', tabindex: '-1' }, filhos);
    veu = h('div.veu', { onkeydown: (e) => { if (e.key === 'Escape') fechar(); } }, dialogo);
    veu.addEventListener('beforexrselect', (e) => e.preventDefault());
    for (const f of raiz.children) f.inert = true;
    raiz.append(veu);
    dialogo.focus();
  } else {
    dialogo = $('#folha');
    dialogo.className = 'folha pilha';
    dialogo.replaceChildren(...filhos.filter(Boolean));
    // O aviso de fechamento da folha anterior chega depois que esta já abriu: só vale se estiver fechada.
    dialogo.onclose = () => { if (!dialogo.open) fechar(); };
    dialogo.onclick = (e) => { if (e.target === dialogo && e.clientY < dialogo.getBoundingClientRect().top) fechar(); };
    dialogo.showModal();
  }
  return { fechar, el: dialogo };
}

export const botaoFechar = (fechar, texto = 'Cancelar') => h('button.b.txt', { onclick: fechar }, texto);

/** Campo com rótulo visível. `el.entrada` dá acesso ao input. */
export function campo(rotulo, valor, props = {}) {
  const entrada = h('input', { inputmode: 'decimal', autocomplete: 'off', value: valor ?? '', ...props });
  const el = h('label.campo', null, h('span', null, rotulo), entrada);
  el.entrada = entrada;
  return el;
}

export function linhaDeErro() {
  const el = h('p.erro', { role: 'alert' });
  el.dizer = (texto, entrada) => {
    el.textContent = texto;
    entrada?.setAttribute('aria-invalid', 'true');
    entrada?.focus();
  };
  return el;
}

export function confirmar({ titulo, texto, sim, fazer }) {
  abrirFolha((fechar) => [
    h('h2', null, titulo), h('p', null, texto),
    h('button.b.perigo', { onclick: () => { fechar(); fazer(); } }, sim),
    botaoFechar(fechar),
  ]);
}
