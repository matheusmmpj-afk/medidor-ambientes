// Peças usadas por todas as telas. Nada aqui interpreta HTML: texto entra sempre como texto.

export const $ = (seletor, raiz = document) => raiz.querySelector(seletor);
export const NBSP = '\u00a0';

const NS = 'http://www.w3.org/2000/svg';

function montar(el, props, filhos) {
  for (const [nome, valor] of Object.entries(props ?? {})) {
    if (valor == null || valor === false) continue;
    if (nome.startsWith('on')) el.addEventListener(nome.slice(2), valor);
    else if (nome === 'value') el.value = valor;
    else el.setAttribute(nome, valor === true ? '' : valor);
  }
  el.append(...filhos.flat(Infinity).filter((f) => f != null && f !== false));
  return el;
}

/** h('button.b.dois', { onclick }, 'Texto') */
export function h(marca, props, ...filhos) {
  const [tag, ...classes] = marca.split('.');
  const el = document.createElement(tag);
  if (classes.length) el.className = classes.join(' ');
  if (tag === 'button') el.type = 'button';
  return montar(el, props, filhos);
}

export function s(marca, props, ...filhos) {
  const [tag, ...classes] = marca.split('.');
  const el = document.createElementNS(NS, tag);
  if (classes.length) el.setAttribute('class', classes.join(' '));
  return montar(el, props, filhos);
}

export const ic = (nome) => s('svg.i', { 'aria-hidden': 'true', viewBox: '0 0 24 24' }, s('use', { href: `#i-${nome}` }));

/** Número em português. Troca -0 por 0. */
export const n = (v, casas = 2) => (v + 0).toLocaleString('pt-BR', {
  minimumFractionDigits: casas, maximumFractionDigits: casas,
});
/** Comprimento: 1 casa quando é estimativa, 2 quando a planta está calibrada. */
export const metros = (v, calibrado) => `${n(v, calibrado ? 2 : 1)}${NBSP}m`;
export const m2 = (v) => `${n(v, 1)}${NBSP}m²`;
/** Soma do que está escrito na tela: cada área já com 1 casa, para a conta à vista fechar. */
export const somar1 = (valores) => valores.reduce((s, v) => s + Number(v.toFixed(1)), 0);
export const cm = (v) => `${Math.round(v * 100)}${NBSP}cm`;
export const plural = (q, um, varios) => `${n(q, 0)} ${q === 1 ? um : varios}`;

/**
 * Lê o que a pessoa digitou: "3,5", "3.5", "1.234,5", "3,50 m". Devolve null quando não entende,
 * em vez de aproveitar um pedaço do texto.
 */
export function num(texto) {
  let t = String(texto ?? '').trim().replace(/\s*(m|%)$/i, '');
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replaceAll('.', '');
  if (!/^\d*[.,]?\d+$|^\d+[.,]$/.test(t)) return null;
  const v = Number(t.replace(',', '.'));
  return Number.isFinite(v) ? v : null;
}
export const digitado = (v, casas = 2) => (v == null ? '' : String(Math.round(v * 10 ** casas) / 10 ** casas).replace('.', ','));

// Preferências pequenas. Sempre com o prefixo do app: outro aplicativo usa a mesma origem.
const PREFIXO = 'medidor-';
export const prefs = {
  ler(chave, padrao = null) {
    try {
      const v = localStorage.getItem(PREFIXO + chave);
      return v == null ? padrao : JSON.parse(v);
    } catch { return padrao; }
  },
  gravar(chave, valor) {
    try { localStorage.setItem(PREFIXO + chave, JSON.stringify(valor)); return true; } catch { return false; }
  },
  apagar(chave) {
    try { localStorage.removeItem(PREFIXO + chave); } catch { /* sem armazenamento */ }
  },
};

export const vibrar = (ms) => { try { navigator.vibrate?.(ms); } catch { /* opcional */ } };

let relogio;
export function torrada(texto, acao) {
  const el = $('#torrada');
  clearTimeout(relogio);
  const sumir = () => el.replaceChildren();
  el.replaceChildren(h('div', null, h('span', null, texto),
    acao && h('button', { onclick: () => { sumir(); acao.fazer(); } }, acao.texto)));
  relogio = setTimeout(sumir, acao ? 12000 : 4500);
}

/** O aviso fica logo acima da fita ou dos botões do rodapé, em qualquer tela. */
export function assentarAviso() {
  vigia.disconnect();
  for (const e of $('.tela')?.children ?? []) vigia.observe(e);
}
const vigia = new ResizeObserver(() => {
  const rodape = $('.tela>:is(.tira,.painel-base,.ferr,.pe,.pe-inicio,.fita,.abas):not([hidden])');
  const alto = rodape ? innerHeight - rodape.getBoundingClientRect().top : 0;
  $('#torrada').style.setProperty('--acima', `${Math.min(innerHeight / 2, Math.max(0, alto))}px`);
});

/** Mensagem para a tela: as do núcleo já vêm prontas; as outras não ajudam a pessoa. */
export const recado = (erro) => (erro?.name === 'ErroDeMedida' ? erro.message : 'Algo não funcionou. Tente de novo.');
export const NOME_DA_AREA = { parede: 'Área da parede', canteiro: 'Área do canteiro' };
