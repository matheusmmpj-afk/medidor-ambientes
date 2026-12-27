// Cabeçalho, abas, conteúdo da fita e conferência com a trena.
import { digitado, h, ic, metros, num, recado } from '../base.js';
import { abrirFolha, campo, campoDeMedida, linhaDeErro } from '../folha.js';
import { calibrarPor } from '../edicao.js';
import { doProjeto } from '../estado.js';
import { materiais } from '../relevo.js';
import { calibrarParede, paredes } from '../../nucleo/geometria.js';

export const botaoIcone = (icone, rotulo, fazer, props = {}) => h('button.ic', { 'aria-label': rotulo, onclick: fazer, ...props }, ic(icone));

export const topo = (titulo, voltar, ...extras) => h('header.topo', null,
  voltar != null && h('a.ic', { href: voltar, 'aria-label': 'Voltar' }, ic('v')),
  h('h1', { tabindex: '-1' }, titulo), extras);

/** Uma linha de uma folha de opções. */
export const opcao = (icone, titulo, texto, fazer) => h('button.op', { onclick: fazer }, ic(icone),
  h('span', null, h('b', null, titulo), texto && h('span.apoio', null, texto)));

/** O que vai dentro de `.fita`: o número grande e, embaixo, o que ele é e quanto pode errar. */
export const valorDaFita = (valor, unidade, margem) => h('div.conta', null,
  h('p.valor', null, valor, h('small', null, ` ${unidade}`)), margem && h('p.margem', null, margem));

export const abas = (id, atual, tipo) => h('nav.abas', { 'aria-label': 'Ambiente' },
  [['planta', tipo === 'parede' ? 'Frente' : 'Planta', 'planta'], ['medidas', 'Medidas', 'lista'], ['materiais', 'Materiais', 'caixa']].map(([k, t, icone]) => h('a', {
    href: `#/a/${id}/${k}`,
    'aria-current': k === atual && 'page',
    // Trocar de aba não empilha histórico: o botão voltar do aparelho leva ao início.
    onclick: (e) => { e.preventDefault(); location.replace(`#/a/${id}/${k}`); },
  }, ic(icone), t)));

/** Token da cor do material deste ambiente: a mesma no início e na planta. */
export function corDoAmbiente(amb) {
  const lista = doProjeto(amb.projetoId)?.ambientes ?? [amb];
  return materiais(lista.map((a) => a.tipo))[Math.max(0, lista.findIndex((a) => a.id === amb.id))];
}

/** Nome completo onde o espaço só deixa escrever "Conferir". */
export const botaoConferir = (fazer, classe = '') => h(`button.b${classe}`, { 'aria-label': 'Conferir com a trena', onclick: fazer }, 'Conferir');

/** Parede mais longa: o erro da trena pesa menos nela. */
export const maiorParede = (amb) => paredes(amb.cantos).reduce((m, p) => (p.comprimento > m.comprimento ? p : m)).i;

export function folhaConferir(amb, i, mudar, opcoes = {}) {
  const atual = paredes(amb.cantos)[i].comprimento;
  let confirmado = null;
  abrirFolha((fechar) => {
    const valor = campoDeMedida('Medida real (m)', amb.trena?.parede === i ? digitado(amb.trena.medida) : '', { placeholder: digitado(atual) });
    const erro = linhaDeErro();
    const ok = (e) => {
      e?.preventDefault();
      const v = num(valor.entrada.value);
      if (!v) return erro.dizer('Digite a medida em metros. Ex.: 4,10', valor.entrada);
      const fator = v / atual;
      if ((fator < 0.7 || fator > 1.3) && confirmado !== v) {
        confirmado = v;
        return erro.dizer(`Bem diferente da planta (${metros(atual, amb.calibrado)}). Confira a parede e a vírgula. Se estiver certo, toque de novo.`, valor.entrada);
      }
      try {
        calibrarParede(amb.cantos, i, v); // o núcleo recusa antes de mexer em qualquer coisa
        const aviso = amb.trena && amb.trena.parede !== i && Math.abs(fator - 1) > 0.03;
        const recados = [
          aviso && 'As duas medidas não combinam. Algum canto pode estar fora do lugar.',
          // A altura foi medida à parte: escalar junto seria inventar um número.
          amb.peDireito != null && amb.metodo !== 'manual' && Math.abs(fator - 1) > 0.005
            && `O pé-direito continua ${metros(amb.peDireito, true)}. Confira com a trena em Medidas.`,
        ].filter(Boolean).join(' ');
        mudar((a) => calibrarPor(a, i, v), recados || null);
        fechar();
      } catch (falha) { erro.dizer(recado(falha), valor.entrada); }
      return undefined;
    };
    return [
      h('h2', null, `${amb.tipo === 'comodo' || !amb.tipo ? 'Parede' : 'Lado'} ${i + 1}: quanto deu na trena?`),
      h('p', null, `${amb.tipo === 'parede' ? 'Meça de ponta a ponta. No desenho deu' : 'Meça de canto a canto, rente ao piso. Na planta deu'} ${metros(atual, amb.calibrado)}.`),
      h('form.pilha', { onsubmit: ok, novalidate: true }, valor, erro,
        h('p.apoio', null, amb.tipo === 'parede' ? 'Largura e altura mudam na mesma proporção. Depois dá para corrigir um lado só.' : 'A planta toda é ampliada ou reduzida na mesma proporção. O formato não muda.'),
        h('button.b', { type: 'submit' }, amb.tipo === 'parede' ? 'Conferir a parede toda' : 'Conferir a planta toda')),
      opcoes.extras?.(fechar, valor.entrada, erro),
    ];
  });
}

/** Folha de um campo só: nome do ambiente, do projeto. */
export function folhaNome({ titulo, valor, sugestoes = [], salvar, botao = 'Salvar' }) {
  abrirFolha((fechar) => {
    const nome = campo('Nome', valor, { inputmode: 'text', maxlength: '60', autocapitalize: 'sentences' });
    const erro = linhaDeErro();
    const enviar = async (e) => {
      e?.preventDefault();
      const v = nome.entrada.value.trim();
      if (!v) return erro.dizer('Digite um nome.', nome.entrada);
      try { await salvar(v); fechar(); } catch (falha) { erro.dizer(recado(falha), nome.entrada); }
      return undefined;
    };
    return [
      h('h2', null, titulo),
      h('form.pilha', { onsubmit: enviar, novalidate: true }, nome,
        sugestoes.length > 0 && h('div.fichas', null, sugestoes.map((t) => h('button', { onclick: () => { nome.entrada.value = t; enviar(); } }, t))),
        erro, h('button.b', { type: 'submit' }, botao)),
    ];
  });
}
