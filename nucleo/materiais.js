// Quantidade de material. Sempre arredonda para cima, porque não se compra meia caixa.
import { ErroDeMedida, exigirNaoNegativo, exigirPositivo } from './erros.js';

/** Unidades inteiras necessárias. Ignora sobra de conta: 10,000000001 caixas são 10. */
function unidades(quantidade, porUnidade) {
  const q = quantidade / porUnidade;
  if (!Number.isFinite(q)) throw new ErroDeMedida('Quantidade grande demais. Confira os valores.');
  if (quantidade === 0) return 0;
  return Math.max(1, Math.ceil(q - 1e-6));
}

function comPerda(valor, perdaPct) {
  exigirNaoNegativo(perdaPct, 'Perda (%)');
  if (perdaPct > 100) throw new ErroDeMedida('Perda (%): use um valor de 0 a 100.');
  return valor * (1 + perdaPct / 100);
}

const sobra = (comprado, usado) => Math.max(0, comprado - usado);

export function piso({ area, perdaPct = 10, m2PorCaixa } = {}) {
  exigirNaoNegativo(area, 'Área do piso');
  exigirPositivo(m2PorCaixa, 'Metros quadrados por caixa');
  const areaComPerda = comPerda(area, perdaPct);
  const caixas = unidades(areaComPerda, m2PorCaixa);
  const areaComprada = caixas * m2PorCaixa;
  return { areaComPerda, caixas, areaComprada, sobra: sobra(areaComprada, areaComPerda) };
}

/** `rendimento`: metros quadrados que um litro cobre em uma demão. */
export function tinta({ area, demaos = 2, rendimento, litrosPorLata } = {}) {
  exigirNaoNegativo(area, 'Área a pintar');
  if (!Number.isInteger(demaos) || demaos < 1) {
    throw new ErroDeMedida('Demãos: informe um número inteiro a partir de 1.');
  }
  exigirPositivo(rendimento, 'Rendimento da tinta');
  exigirPositivo(litrosPorLata, 'Litros por lata');
  const areaTotal = area * demaos;
  const litros = areaTotal / rendimento;
  const latas = unidades(litros, litrosPorLata);
  const litrosComprados = latas * litrosPorLata;
  return { areaTotal, litros, latas, litrosComprados, sobra: sobra(litrosComprados, litros) };
}

export function rodape({ comprimento, perdaPct = 10, comprimentoBarra } = {}) {
  exigirNaoNegativo(comprimento, 'Comprimento do rodapé');
  exigirPositivo(comprimentoBarra, 'Comprimento da barra');
  const comprimentoComPerda = comPerda(comprimento, perdaPct);
  const barras = unidades(comprimentoComPerda, comprimentoBarra);
  const comprimentoComprado = barras * comprimentoBarra;
  return { comprimentoComPerda, barras, comprimentoComprado, sobra: sobra(comprimentoComprado, comprimentoComPerda) };
}
