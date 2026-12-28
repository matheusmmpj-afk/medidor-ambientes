import { extensao, paredes, resumo } from '../../nucleo/geometria.js';
import { NOME_DA_AREA, cm, digitado, h, m2, metros, n, num, recado, s, torrada } from '../base.js';
import { faixaDaArea } from '../faixa.js';
import { abrirFolha, campoDeMedida, linhaDeErro } from '../folha.js';
import { abas, botaoConferir, maiorParede, topo } from './comum.js';
import { folhaLado } from './planta.js';

export function folhaPeDireito({ amb, mudar }) {
  abrirFolha((fechar) => {
    const valor = campoDeMedida('Pé-direito (m)', digitado(amb.peDireito), { placeholder: '2,60' });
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
    ];
  });
}

const linha = (rotulo, valor, detalhe) => h('div', null, h('dt', null, rotulo, detalhe && h('small', null, detalhe)), h('dd', null, valor));

/** A faixa provável desenhada numa régua, com a área calculada marcada. */
function regua(valor, { menor, maior }) {
  const vao = Math.max(maior - menor, 0.1) * 1.9;
  const passo = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find((p) => vao / p <= 4.5) ?? 1000;
  const a = Math.max(0, Math.floor((valor - vao / 2) / passo) * passo);
  const b = Math.ceil((valor + vao / 2) / passo) * passo;
  const x = (v) => 12 + ((v - a) / (b - a)) * 334;
  const marcas = Array.from({ length: Math.round((b - a) / passo) * 4 + 1 }, (_, i) => ({ v: a + (i * passo) / 4, cheia: i % 4 === 0 }));
  return s('svg', { viewBox: '0 0 358 54', 'aria-hidden': 'true' },
    s('rect.banda', { x: x(menor), y: 0, width: x(maior) - x(menor), height: 26 }),
    s('path.regua', { d: `${marcas.map((m) => `M${x(m.v)} 26v${m.cheia ? -11 : -6}`).join('')}M${x(a)} 26H${x(b)}` }),
    s('path.aqui', { d: `M${x(valor)} -4V26` }),
    marcas.filter((m) => m.cheia).map((m) => s('text', { x: x(m.v), y: 46 }, n(m.v, passo < 1 ? 1 : 0))));
}

export function medidas(acoes) {
  const { amb } = acoes;
  const r = resumo(amb);
  const faixa = faixaDaArea(amb);
  const cal = amb.calibrado;
  const comodo = !amb.tipo || amb.tipo === 'comodo';
  const obs = h('textarea', {
    id: 'obs', rows: '2', maxlength: '5000', placeholder: 'Ex.: mancha de umidade abaixo da janela', value: amb.observacao ?? '',
    oninput: (e) => { amb.observacao = e.target.value; acoes.salvar(); },
  });
  const informar = (texto) => h('button.b.dois.menor', { onclick: () => folhaPeDireito(acoes), 'aria-label': `${texto} o pé-direito` }, texto);
  const trancado = acoes.trancado();
  const lado = (i) => folhaLado(amb, acoes.mudar, i, trancado);
  const corrigir = (i) => (trancado ? torrada('Está trancado. Toque no cadeado para ajustar.') : lado(i));
  const nota = (texto) => h('p.apoio', null, texto);
  return h('section.tela', null,
    topo(amb.nome, '#/', acoes.cadeado(), acoes.exportar(), acoes.menu()),
    h('div.rola.pilha', null,
      h('div.fita', null,
        h('div.conta', null, h('p.margem', null, NOME_DA_AREA[amb.tipo] ?? 'Área do piso'), h('p.valor', { id: 'area' }, n(r.area, 1), h('small', null, ' m²')),
          amb.trena && h('p.margem', null, `Escala conferida: ${metros(amb.trena.medida, true)} na trena`)),
        !cal && botaoConferir(() => lado(maiorParede(amb)))),
      h('div.provavel', null,
        faixa ? [h('p', { id: 'faixa' }, h('b', null, `Faixa provável: de ${m2(faixa.menor)} a ${m2(faixa.maior)}`)), regua(r.area, faixa),
          nota(cal ? 'É uma referência, não uma garantia.' : 'É uma referência, não uma garantia. Meça um lado com a trena antes de comprar material.')]
          : nota(cal ? 'Calculada com as medidas que você digitou.' : 'Você ajustou cantos à mão: confira com a trena.'),
        amb.fecho != null && nota(`Ao fechar o cômodo, sobrou uma diferença de ${cm(amb.fecho)}.`)),
      h('div', null,
        h('div.titulo-lista', null, h('h2', null, comodo ? 'Paredes' : 'Lados'), h('span.apoio', null, trancado ? 'trancado' : 'toque para corrigir')),
        h('div.lados', null, paredes(amb.cantos).map((p) => h('button', { onclick: () => corrigir(p.i) },
          h('small', null, `${comodo ? 'Parede' : 'Lado'} ${p.i + 1}`), ' ', h('b', null, metros(amb.trena?.parede === p.i ? amb.trena.medida : p.comprimento, cal)))))),
      amb.tipo === 'parede' ? h('dl.linhas', null,
        linha('Largura', metros(extensao(amb.cantos).largura, cal)),
        linha('Altura', metros(extensao(amb.cantos).altura, cal)),
        linha('Contorno', metros(r.perimetro, cal)))
      : !comodo ? h('dl.linhas', null, linha('Contorno', metros(r.perimetro, cal)))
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
