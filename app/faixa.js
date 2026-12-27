// Faixa provável das medidas. Não é garantia: serve para a pessoa não ler 14,2 m² como certeza.
// Toda área sai do núcleo, calculada com a planta um pouco menor e um pouco maior.
import { area, escalar, perimetro } from '../nucleo/geometria.js';

/** Erro típico por parede, em metros. PESQUISA.md, seção 4: hipótese, ainda sem teste com trena. */
const POR_PAREDE = { ar: 0.1, mira: 0.25 };
/** Calibrar acerta a escala, mas não o canto marcado fora do lugar. */
const SOBRA_CALIBRADA = 0.5;

/** Fração de erro no comprimento, ou null quando as medidas foram digitadas. */
export function erroRelativo(amb) {
  // Na foto a margem sai da própria conta: tamanho da referência, distância e ângulo.
  const base = amb.metodo === 'foto' ? amb.margem ?? 0.1 : POR_PAREDE[amb.metodo];
  if (!base) return null;
  const lado = perimetro(amb.cantos) / amb.cantos.length;
  const erro = Math.max(base * (amb.calibrado ? SOBRA_CALIBRADA : 1), amb.fecho ?? 0);
  return Math.min(0.5, erro / lado);
}

/** { menor, maior, erro } em m², ou null. */
export function faixaDaArea(amb) {
  const erro = erroRelativo(amb);
  if (erro == null) return null;
  return { menor: area(escalar(amb.cantos, 1 - erro)), maior: area(escalar(amb.cantos, 1 + erro)), erro };
}
