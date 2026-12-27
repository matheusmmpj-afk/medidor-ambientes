// Erro único do núcleo. A mensagem já vem em português e pode ir direto para a tela.
export class ErroDeMedida extends Error {
  constructor(mensagem, opcoes) {
    super(mensagem, opcoes);
    this.name = 'ErroDeMedida';
  }
}

const numero = (v) => typeof v === 'number' && Number.isFinite(v);

export function exigirPositivo(valor, nome) {
  if (!numero(valor) || valor <= 0) {
    throw new ErroDeMedida(`${nome}: informe um número maior que zero.`);
  }
  return valor;
}

export function exigirNaoNegativo(valor, nome) {
  if (!numero(valor) || valor < 0) {
    throw new ErroDeMedida(`${nome}: informe um número igual ou maior que zero.`);
  }
  return valor;
}

export function exigirNumero(valor, nome) {
  if (!numero(valor)) throw new ErroDeMedida(`${nome}: valor ausente ou inválido.`);
  return valor;
}
