// Confere e limpa Projeto, Ambiente e cópia de segurança antes de gravar. Só passam os campos
// do contrato; qualquer outro é descartado. Não usa o banco, então roda também no Node.
import { ErroDeMedida, exigirNaoNegativo, exigirPositivo } from './erros.js';
import { area, validarAberturas, validarCantos } from './geometria.js';
import { validarMoveis } from './moveis.js';

export const FORMATO_COPIA = 'medidor-ambientes';
export const VERSAO_COPIA = 1;
const METODOS = ['mira', 'ar', 'manual', 'foto'];
const TIPOS = ['comodo', 'area', 'parede', 'canteiro'];
const OBSERVACAO_MAXIMA = 5000;

export function novoId() {
  if (globalThis.crypto.randomUUID) return crypto.randomUUID();
  // randomUUID só existe em https; isto cobre teste por http na rede local.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** O formato restrito impede que um id vindo de cópia adulterada carregue HTML. */
export function validarId(id, nome = 'Identificador') {
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) throw new ErroDeMedida(`${nome} inválido.`);
  return id;
}

function validarNome(nome, dono) {
  const limpo = typeof nome === 'string' ? nome.trim() : '';
  if (!limpo) throw new ErroDeMedida(`Dê um nome ao ${dono}.`);
  if (limpo.length > 120) throw new ErroDeMedida(`O nome do ${dono} pode ter até 120 letras.`);
  return limpo;
}

function validarObservacao(texto) {
  if (texto == null) return '';
  if (typeof texto !== 'string') throw new ErroDeMedida('A observação precisa ser um texto.');
  if (texto.length > OBSERVACAO_MAXIMA) {
    throw new ErroDeMedida(`A observação pode ter até ${OBSERVACAO_MAXIMA} letras.`);
  }
  return texto;
}

/** Parede medida com a trena. Só existe em ambiente calibrado; o contrário é permitido. */
function validarTrena(trena, calibrado, cantos) {
  if (trena == null) return null;
  if (!Number.isInteger(trena.parede) || !cantos[trena.parede]) {
    throw new ErroDeMedida('Trena: a parede indicada não existe.');
  }
  const medida = exigirPositivo(trena.medida, 'Trena, medida da parede');
  if (!calibrado) throw new ErroDeMedida('Há medida de trena, mas o ambiente não está marcado como calibrado.');
  return { parede: trena.parede, medida };
}

function validarData(data, padrao) {
  if (data == null && padrao) return padrao;
  const ms = typeof data === 'string' ? Date.parse(data) : NaN;
  if (Number.isNaN(ms)) throw new ErroDeMedida('Data inválida.');
  return new Date(ms).toISOString();
}

/** Confere (ou cria, quando `agora` existe) os ids de uma lista e recusa repetidos. */
function comIds(lista, agora, nome) {
  const nova = lista.map((item) => ({
    ...item,
    id: item.id == null && agora ? novoId() : validarId(item.id, `Identificador de ${nome}`),
  }));
  if (new Set(nova.map((item) => item.id)).size !== nova.length) {
    throw new ErroDeMedida(`Há mais de um item de ${nome} com o mesmo identificador.`);
  }
  return nova;
}

/** Com `agora`, completa id e datas que faltam. Sem `agora` (cópia), tudo é obrigatório. */
export function limparProjeto(p, agora) {
  return {
    id: p?.id == null && agora ? novoId() : validarId(p?.id, 'Identificador do projeto'),
    nome: validarNome(p?.nome, 'projeto'),
    criadoEm: validarData(p.criadoEm, agora),
    alteradoEm: validarData(p.alteradoEm, agora),
  };
}

export function limparAmbiente(a, agora) {
  const id = a?.id == null && agora ? novoId() : validarId(a?.id, 'Identificador do ambiente');
  const projetoId = validarId(a?.projetoId, 'Projeto do ambiente');
  const nome = validarNome(a.nome, 'ambiente');
  if (!METODOS.includes(a.metodo)) throw new ErroDeMedida('Método de medição desconhecido.');
  const tipo = a.tipo ?? 'comodo'; // ambiente gravado antes de existirem os tipos
  if (!TIPOS.includes(tipo)) throw new ErroDeMedida('Tipo de ambiente desconhecido.');
  const cantos = validarCantos(a.cantos);
  area(cantos); // recusa paredes cruzadas
  const peDireito = a.peDireito == null ? null : exigirPositivo(a.peDireito, 'Pé-direito');
  if (a.calibrado != null && typeof a.calibrado !== 'boolean') {
    throw new ErroDeMedida('O campo "calibrado" precisa ser verdadeiro ou falso.');
  }
  return {
    id,
    projetoId,
    nome,
    criadoEm: validarData(a.criadoEm, agora),
    alteradoEm: validarData(a.alteradoEm, agora),
    metodo: a.metodo,
    tipo,
    cantos,
    peDireito,
    aberturas: comIds(validarAberturas(a.aberturas, cantos, peDireito), agora, 'abertura'),
    calibrado: a.calibrado ?? false,
    observacao: validarObservacao(a.observacao),
    moveis: comIds(validarMoveis(a.moveis), agora, 'móvel')
      .map((m) => ({ ...m, nome: validarNome(m.nome, 'móvel') })),
    trena: validarTrena(a.trena, a.calibrado === true, cantos),
    fecho: a.fecho == null ? null : exigirNaoNegativo(a.fecho, 'Erro de fechamento'),
    margem: a.margem == null ? null : exigirNaoNegativo(a.margem, 'Margem da foto'),
  };
}

/** Lê e confere a cópia inteira. Devolve { projetos, ambientes } ou gera erro, sem meio-termo. */
export function lerCopia(json) {
  let copia = json;
  if (typeof json === 'string') {
    try {
      copia = JSON.parse(json.replace(/^\uFEFF/, ''));
    } catch (cause) {
      throw new ErroDeMedida('O arquivo não é uma cópia válida.', { cause });
    }
  }
  if (copia?.formato !== FORMATO_COPIA || !Array.isArray(copia.projetos) || !Array.isArray(copia.ambientes)) {
    throw new ErroDeMedida('O arquivo não é uma cópia do Medidor de Ambientes.');
  }
  if (!Number.isInteger(copia.versao) || copia.versao < 1) {
    throw new ErroDeMedida('A versão da cópia é inválida.');
  }
  if (copia.versao > VERSAO_COPIA) {
    throw new ErroDeMedida('A cópia foi feita por uma versão mais nova do aplicativo. Atualize e tente de novo.');
  }
  const conferir = (lista, limpar, tipo) => {
    const vistos = new Set();
    return Array.from(lista, (item, i) => {
      let limpo;
      try {
        limpo = limpar(item);
      } catch (cause) {
        if (!(cause instanceof ErroDeMedida)) throw cause;
        throw new ErroDeMedida(`Cópia recusada, ${tipo} ${i + 1}: ${cause.message}`, { cause });
      }
      if (vistos.has(limpo.id)) throw new ErroDeMedida(`Cópia recusada: ${tipo} ${i + 1} está repetido.`);
      vistos.add(limpo.id);
      return limpo;
    });
  };
  const projetos = conferir(copia.projetos, (p) => limparProjeto(p), 'projeto');
  const ambientes = conferir(copia.ambientes, (a) => limparAmbiente(a), 'ambiente');
  const ids = new Set(projetos.map((p) => p.id));
  if (ambientes.some((a) => !ids.has(a.projetoId))) {
    throw new ErroDeMedida('Cópia recusada: há ambiente sem o projeto correspondente.');
  }
  return { projetos, ambientes };
}
