import { resumo } from '../../nucleo/geometria.js';
import { piso, rodape, tinta } from '../../nucleo/materiais.js';
import { digitado, h, m2, metros, n, num, plural, prefs, recado } from '../base.js';
import { faixaDaArea } from '../faixa.js';
import { abas, convite, topo } from './comum.js';
import { folhaPeDireito } from './medidas.js';

const PADRAO = { perda: 10, caixa: 2.4, demaos: 2, rendimento: 10, lata: 3.6, perdaRodape: 10, barra: 2.4 };
/** Valores da loja: valem para todos os ambientes e ficam guardados. */
export const parametros = () => ({ ...PADRAO, ...prefs.ler('materiais', {}) });

export function materiais(acoes) {
  const { amb } = acoes;
  const r = resumo(amb);
  const p = parametros();
  const faixa = faixaDaArea(amb);

  function bloco(id, titulo, campos, conta) {
    const q = h('p.q', { id: `q-${id}` });
    const d = h('p.apoio', { id: `d-${id}`, 'aria-live': 'polite' });
    const calcular = () => {
      try {
        const { comprar, detalhe } = conta();
        q.textContent = comprar;
        d.textContent = detalhe;
        d.classList.remove('erro');
      } catch (erro) {
        q.textContent = '';
        d.textContent = recado(erro);
        d.classList.add('erro');
      }
    };
    calcular();
    return h('section.mat', null,
      h('div.topo2', null, h('h2', null, titulo), q), d,
      h(`div.par.c${campos.length}`, null, campos.map(([chave, rotulo]) => h('label.campo', null, h('span.apoio', null, rotulo),
        h('input', {
          inputmode: 'decimal', autocomplete: 'off', 'data-k': chave, value: digitado(p[chave]),
          oninput: (e) => {
            const v = num(e.target.value);
            e.target.setAttribute('aria-invalid', String(v == null));
            p[chave] = v ?? NaN; // o núcleo recusa e explica; nunca usa o valor antigo calado
            calcular();
            if (v != null) prefs.gravar('materiais', { ...prefs.ler('materiais', {}), [chave]: v });
          },
        })))));
  }

  return h('section.tela', null,
    topo(amb.nome, '#/', acoes.exportar(), acoes.menu()),
    h('div.rola.pilha', null, !amb.calibrado && convite(amb, acoes.mudar),
      amb.tipo === 'canteiro' ? h('section.mat', null, h('h2', null, 'Canteiro'), h('p.apoio', null, `${m2(r.area)} de canteiro. Não entra na conta de piso.`)) : bloco('piso', amb.tipo === 'parede' ? 'Revestimento' : 'Piso', [['perda', 'Perda (%)'], ['caixa', 'm² por caixa']], () => {
        const conta = (a) => piso({ area: a, perdaPct: p.perda, m2PorCaixa: p.caixa });
        const x = conta(r.area);
        let detalhe = `${m2(x.areaComPerda)} com a perda incluída`;
        if (faixa) {
          const [menos, mais] = [conta(faixa.menor).caixas, conta(faixa.maior).caixas];
          if (menos !== mais) detalhe += `. Na faixa provável, de ${n(menos, 0)} a ${n(mais, 0)}`;
        }
        return { comprar: plural(x.caixas, 'caixa', 'caixas'), detalhe };
      }),
      amb.tipo === 'area' || amb.tipo === 'canteiro' ? null : r.areaParedeLiquida == null
        ? h('section.mat', null, h('h2', null, 'Tinta'), h('p.apoio', null, 'Informe o pé-direito para calcular a área das paredes.'),
          h('button.b.dois.menor', { onclick: () => folhaPeDireito(acoes) }, 'Informar o pé-direito'))
        : bloco('tinta', 'Tinta', [['demaos', 'Demãos'], ['rendimento', 'm² por litro'], ['lata', 'Litros por lata']], () => {
          const x = tinta({ area: r.areaParedeLiquida, demaos: p.demaos, rendimento: p.rendimento, litrosPorLata: p.lata });
          return { comprar: plural(x.latas, 'lata', 'latas'), detalhe: `${n(x.litros, 1)} litros para ${m2(r.areaParedeLiquida)} de parede` };
        }),
      r.rodape != null && bloco('rodape', 'Rodapé', [['perdaRodape', 'Perda (%)'], ['barra', 'Metros por barra']], () => {
        const x = rodape({ comprimento: r.rodape, perdaPct: p.perdaRodape, comprimentoBarra: p.barra });
        return { comprar: plural(x.barras, 'barra', 'barras'), detalhe: `${metros(x.comprimentoComPerda, false)} com a perda, já sem o vão da porta` };
      })),
    abas(amb.id, 'materiais', amb.tipo));
}
