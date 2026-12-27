// Cabeçalho, abas e convite a calibrar.
import { digitado, h, ic, metros, n, num, NBSP, recado } from '../base.js';
import { abrirFolha, botaoFechar, campo, linhaDeErro } from '../folha.js';
import { calibrarPor } from '../edicao.js';
import { calibrarParede, paredes } from '../../nucleo/geometria.js';

export const botaoIcone = (icone, rotulo, fazer, props = {}) => h('button.ic', { 'aria-label': rotulo, onclick: fazer, ...props }, ic(icone));

export const topo = (titulo, voltar, ...extras) => h('header.topo', null,
  voltar != null && h('a.ic', { href: voltar, 'aria-label': 'Voltar' }, ic('v')),
  h('h1', { tabindex: '-1' }, titulo), extras);

export const abas = (id, atual, tipo) => h('nav.abas', { 'aria-label': 'Ambiente' },
  [['planta', tipo === 'parede' ? 'Frente' : 'Planta'], ['medidas', 'Medidas'], ['materiais', 'Materiais']].map(([k, t]) => h('a', {
    href: `#/a/${id}/${k}`,
    'aria-current': k === atual && 'page',
    // Trocar de aba não empilha histórico: o botão voltar do aparelho leva ao início.
    onclick: (e) => { e.preventDefault(); location.replace(`#/a/${id}/${k}`); },
  }, t)));

export function convite(amb, mudar) {
  if (amb.metodo === 'manual' && amb.calibrado && !amb.trena) return null;
  if (amb.calibrado) {
    return h('div.faixa', null, amb.trena && h('span.selo', null, `${n(amb.trena.medida)}${NBSP}m`),
      h('p', null, 'Calibrada pela trena. As outras paredes seguem a mesma escala.'));
  }
  return h('div.faixa', null, h('p', null, 'Estimativa. Meça uma parede com a trena antes de comprar material.'),
    h('button.b.dois', { onclick: () => folhaCalibrar(amb, maiorParede(amb), mudar) }, 'Calibrar'));
}

/** Parede mais longa: o erro da trena pesa menos nela. */
export const maiorParede = (amb) => paredes(amb.cantos).reduce((m, p) => (p.comprimento > m.comprimento ? p : m)).i;

export function folhaCalibrar(amb, i, mudar, opcoes = {}) {
  const atual = paredes(amb.cantos)[i].comprimento;
  let confirmado = null;
  abrirFolha((fechar) => {
    const valor = campo('Medida real (m)', amb.trena?.parede === i ? digitado(amb.trena.medida) : '', { placeholder: digitado(atual) });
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
        h('button.b', { type: 'submit' }, amb.tipo === 'parede' ? 'Calibrar' : 'Calibrar planta')),
      opcoes.extras?.(fechar, valor.entrada, erro),
      botaoFechar(fechar),
    ].flat().filter(Boolean);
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
      sugestoes.length > 0 && h('div.fichas', null, sugestoes.map((t) => h('button', { onclick: () => { nome.entrada.value = t; enviar(); } }, t))),
      h('form.pilha', { onsubmit: enviar, novalidate: true }, nome, erro, h('button.b', { type: 'submit' }, botao)),
      botaoFechar(fechar),
    ].filter(Boolean);
  });
}
