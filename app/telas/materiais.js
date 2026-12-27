import { resumo } from '../../nucleo/geometria.js';
import { piso, rodape, tinta } from '../../nucleo/materiais.js';
import { digitado, h, m2, metros, n, num, plural, prefs, recado } from '../base.js';
import { faixaDaArea } from '../faixa.js';
import { abas, botaoConferir, folhaConferir, maiorParede, topo } from './comum.js';
import { folhaPeDireito } from './medidas.js';

const PADRAO = { perda: 10, caixa: 2.4, demaos: 2, rendimento: 10, lata: 3.6, perdaRodape: 10, barra: 2.4 };
/** Valores da loja: valem para todos os ambientes e ficam guardados. */
export const parametros = () => ({ ...PADRAO, ...prefs.ler('materiais', {}) });

export function materiais(acoes) {
  const { amb } = acoes;
  const r = resumo(amb);
  const p = parametros();
  const faixa = faixaDaArea(amb);
  const lado = !amb.tipo || amb.tipo === 'comodo' ? 'uma parede' : 'um lado';

  /**
   * Uma conta: linhas com o que entra e, na fita, o que comprar. Cada linha é [rótulo, texto fixo],
   * [rótulo, (r) => texto que muda com o resultado] ou [rótulo, chave de `p`, unidade], que a pessoa ajusta.
   */
  function bloco(id, titulo, linhas, conta) {
    const q = h('p.valor', { id: `q-${id}` });
    const d = h('p.margem', { id: `d-${id}`, 'aria-live': 'polite' });
    const fita = h('div.fita.baixa', null, h('div.conta', null, q, d));
    const mudam = [];
    const calcular = () => {
      let texto = null;
      try {
        const x = conta();
        const [numero, ...unidade] = x.comprar.split(' ');
        q.replaceChildren(numero, h('small', null, ` ${unidade.join(' ')}`));
        d.textContent = x.detalhe;
        texto = (f) => f(x);
      } catch (erro) {
        q.replaceChildren();
        d.textContent = recado(erro);
      }
      for (const [dd, f] of mudam) dd.textContent = texto?.(f) ?? '';
      d.classList.toggle('erro', !texto);
      fita.classList.toggle('enrolada', !texto);
    };
    const linha = ([rotulo, valor, unidade]) => {
      if (unidade) {
        return h('div', null, h('dt', null, rotulo), h('dd.ajuste', null, h('input', {
          'aria-label': `${rotulo} (${unidade})`, inputmode: 'decimal', autocomplete: 'off', 'data-k': valor, value: digitado(p[valor]),
          oninput: (e) => {
            const v = num(e.target.value);
            e.target.setAttribute('aria-invalid', String(v == null));
            p[valor] = v ?? NaN; // o núcleo recusa e explica; nunca usa o valor antigo calado
            calcular();
            if (v != null) prefs.gravar('materiais', { ...prefs.ler('materiais', {}), [valor]: v });
          },
        }), h('span', { 'aria-hidden': 'true' }, unidade)));
      }
      const dd = h('dd', null, typeof valor === 'string' ? valor : '');
      if (typeof valor !== 'string') mudam.push([dd, valor]);
      return h(typeof valor === 'string' ? 'div' : 'div.tot', null, h('dt', null, rotulo), dd);
    };
    const el = h('section.mat', null, h('h2', null, titulo), h('dl.linhas', null, linhas.map(linha)), fita);
    calcular();
    return el;
  }

  const contas = [];
  if (amb.tipo === 'canteiro') {
    contas.push(h('section.mat.sem-conta', null, h('h2', null, 'Canteiro não entra na conta de piso'),
      h('dl.linhas', null, h('div', null, h('dt', null, 'Área do canteiro'), h('dd', null, m2(r.area)))),
      h('button.b.dois', { onclick: () => location.replace(`#/a/${amb.id}/medidas`) }, 'Ver medidas')));
  } else {
    contas.push(bloco('piso', amb.tipo === 'parede' ? 'Revestimento' : 'Piso', [
      ['Área medida', m2(r.area)], ['Perda nos cortes', 'perda', '%'], ['Com a perda', (x) => m2(x.areaComPerda)], ['Cada caixa cobre', 'caixa', 'm²']], () => {
      const conta = (a) => piso({ area: a, perdaPct: p.perda, m2PorCaixa: p.caixa });
      const x = conta(r.area);
      const [menos, mais] = faixa ? [conta(faixa.menor).caixas, conta(faixa.maior).caixas] : [0, 0];
      return { ...x, comprar: plural(x.caixas, 'caixa', 'caixas'), detalhe: menos !== mais ? `Na faixa provável, de ${n(menos, 0)} a ${n(mais, 0)}` : 'com a perda incluída' };
    }));
    if (amb.tipo !== 'area') {
      contas.push(r.areaParedeLiquida == null
        ? h('section.mat.sem-conta', null, h('h2', null, 'Tinta'), h('p.apoio', null, 'Informe o pé-direito para calcular a área das paredes.'),
          h('button.b.dois', { onclick: () => folhaPeDireito(acoes) }, 'Informar o pé-direito'))
        : bloco('tinta', 'Tinta', [['Parede para pintar', m2(r.areaParedeLiquida)], ['Demãos', 'demaos', 'vezes'], ['Um litro cobre', 'rendimento', 'm²'], ['Cada lata tem', 'lata', 'litros']], () => {
          const x = tinta({ area: r.areaParedeLiquida, demaos: p.demaos, rendimento: p.rendimento, litrosPorLata: p.lata });
          return { comprar: plural(x.latas, 'lata', 'latas'), detalhe: `${n(x.litros, 1)} litros no total` };
        }));
    }
    if (r.rodape != null) {
      contas.push(bloco('rodape', 'Rodapé', [['Sem o vão das portas', metros(r.rodape, amb.calibrado)], ['Perda nos cortes', 'perdaRodape', '%'], ['Com a perda', (x) => metros(x.comprimentoComPerda, false)], ['Cada barra tem', 'barra', 'm']], () => {
        const x = rodape({ comprimento: r.rodape, perdaPct: p.perdaRodape, comprimentoBarra: p.barra });
        return { ...x, comprar: plural(x.barras, 'barra', 'barras'), detalhe: 'com a perda incluída' };
      }));
    }
  }

  return h('section.tela', null,
    topo(amb.nome, '#/', acoes.exportar(), acoes.menu()),
    h('div.rola.pilha', null,
      !amb.calibrado && amb.tipo !== 'canteiro' && h('div.faixa', null, h('p', null, `Estimativa. Meça ${lado} com a trena antes de comprar.`),
        botaoConferir(() => folhaConferir(amb, maiorParede(amb), acoes.mudar), '.dois.menor')),
      contas,
      amb.tipo !== 'canteiro' && h('p.apoio', null, 'Perdas e tamanhos ficam guardados para os outros ambientes.')),
    abas(amb.id, 'materiais', amb.tipo));
}
