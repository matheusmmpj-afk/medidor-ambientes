import { extensao, resumo } from '../../nucleo/geometria.js';
import { NOME_DA_AREA, cm, digitado, h, m2, metros, n, num, recado } from '../base.js';
import { faixaDaArea } from '../faixa.js';
import { abrirFolha, botaoFechar, campo, linhaDeErro } from '../folha.js';
import { abas, convite, topo } from './comum.js';

export function folhaPeDireito({ amb, mudar }) {
  abrirFolha((fechar) => {
    const valor = campo('Pé-direito (m)', digitado(amb.peDireito), { placeholder: '2,60' });
    const erro = linhaDeErro();
    const ok = (e) => {
      e.preventDefault();
      const v = num(valor.entrada.value);
      if (!v) return erro.dizer('Digite a medida em metros. Ex.: 2,60', valor.entrada);
      if (v < 1.5 || v > 12) return erro.dizer('Confira a vírgula: o pé-direito costuma ter entre 2 e 6 m.', valor.entrada);
      try { mudar((a) => { a.peDireito = v; }); fechar(); } catch (falha) { erro.dizer(recado(falha), valor.entrada); }
      return undefined;
    };
    return [
      h('h2', null, 'Pé-direito'), h('p', null, 'É a altura do piso até o teto. Meça perto de uma parede.'),
      h('form.pilha', { onsubmit: ok, novalidate: true }, valor, erro, h('button.b', { type: 'submit' }, 'Salvar')),
      botaoFechar(fechar),
    ];
  });
}

const linha = (rotulo, valor, detalhe) => h('div', null, h('dt', null, rotulo, detalhe && h('small', null, detalhe)), h('dd', null, valor));

export function medidas(acoes) {
  const { amb } = acoes;
  const r = resumo(amb);
  const faixa = faixaDaArea(amb);
  const cal = amb.calibrado;
  const obs = h('textarea', {
    id: 'obs', rows: '3', maxlength: '5000', placeholder: 'Ex.: mancha de umidade abaixo da janela', value: amb.observacao ?? '',
    oninput: (e) => { amb.observacao = e.target.value; acoes.salvar(); },
  });
  const informar = (texto) => h('button.b.dois.menor', { onclick: () => folhaPeDireito(acoes), 'aria-label': `${texto} o pé-direito` }, texto);
  return h('section.tela', null,
    topo(amb.nome, '#/', acoes.exportar(), acoes.menu()),
    h('div.rola.pilha', null,
      h('div', null,
        h('p', null, NOME_DA_AREA[amb.tipo] ?? 'Área do piso'),
        h('p.grande', { id: 'area' }, n(r.area, 1), ' ', h('small', null, 'm²')),
        faixa
          ? h('p', { id: 'faixa' }, `Faixa provável: de ${m2(faixa.menor)} a ${m2(faixa.maior)}. É uma referência, não uma garantia.`)
          : h('p.apoio', null, cal ? 'Calculada com as medidas que você digitou.' : 'Você ajustou cantos à mão: confira com a trena.'),
        amb.fecho != null && h('p.apoio', null, `Ao fechar o cômodo, sobrou uma diferença de ${cm(amb.fecho)}.`)),
      convite(amb, acoes.mudar),
      amb.tipo === 'parede' ? h('dl.linhas', null,
        linha('Largura', metros(extensao(amb.cantos).largura, cal)),
        linha('Altura', metros(extensao(amb.cantos).altura, cal)),
        linha('Contorno', metros(r.perimetro, cal)))
      : amb.tipo === 'area' || amb.tipo === 'canteiro' ? h('dl.linhas', null, linha('Contorno', metros(r.perimetro, cal)))
      : h('dl.linhas', null,
        linha('Perímetro', metros(r.perimetro, cal)),
        amb.peDireito == null
          ? h('div', null, h('dt', null, 'Pé-direito', h('small', null, 'Sem ele não dá para calcular parede e tinta')), h('dd', null, informar('Informar')))
          : h('div', null, h('dt', null, 'Pé-direito'), h('dd.com-botao', null, metros(amb.peDireito, cal), informar('Mudar'))),
        r.areaParedeLiquida != null && linha('Parede para pintar', m2(r.areaParedeLiquida), r.areaAberturas ? `${m2(r.areaParedeBruta)} menos ${m2(r.areaAberturas)} de porta e janela` : 'sem descontar porta e janela'),
        linha('Rodapé', metros(r.rodape, cal), 'perímetro menos as portas'),
        r.volume != null && linha('Volume de ar', `${n(r.volume, 0)}\u00a0m³`)),
      h('label.campo', null, h('span', null, 'Observação'), obs)),
    abas(amb.id, 'medidas', amb.tipo));
}
