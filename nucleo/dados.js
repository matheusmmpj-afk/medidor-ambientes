// Dados guardados só no aparelho, em IndexedDB. Toda gravação é uma transação: ou vale inteira,
// ou não vale. As funções só terminam depois que o banco confirma.
import { ErroDeMedida } from './erros.js';
import { FORMATO_COPIA, VERSAO_COPIA, lerCopia, limparAmbiente, limparProjeto, validarId } from './modelo.js';

const NOME = 'medidor-ambientes';
const VERSAO = 1;

let conexao = null;

/** Migrações em ordem. Para mudar o banco, aumente VERSAO e acrescente um `if` no fim. */
function migrar(db, de) {
  if (de < 1) {
    db.createObjectStore('projetos', { keyPath: 'id' });
    db.createObjectStore('ambientes', { keyPath: 'id' }).createIndex('projetoId', 'projetoId');
  }
}

function conectar() {
  conexao ??= new Promise((ok, falha) => {
    const pedido = indexedDB.open(NOME, VERSAO);
    pedido.onupgradeneeded = (e) => migrar(pedido.result, e.oldVersion);
    pedido.onsuccess = () => {
      const db = pedido.result;
      db.onversionchange = () => { db.close(); conexao = null; }; // outra aba atualizou o aplicativo
      db.onclose = () => { conexao = null; };
      ok(db);
    };
    // onblocked não é falha: o pedido segue sozinho quando a outra aba soltar o banco.
    pedido.onerror = () => falha(pedido.error);
  }).catch((erro) => {
    conexao = null;
    throw traduzir(erro);
  });
  return conexao;
}

function traduzir(erro) {
  if (erro instanceof ErroDeMedida) return erro;
  const mensagens = {
    QuotaExceededError: 'Não há espaço livre no aparelho para guardar os dados.',
    VersionError: 'Os dados são de uma versão mais nova do aplicativo. Feche e abra de novo para atualizar.',
  };
  return new ErroDeMedida(mensagens[erro?.name] ?? 'Não foi possível acessar os dados deste aparelho.', { cause: erro });
}

const esperar = (pedido) => new Promise((ok, falha) => {
  pedido.onsuccess = () => ok(pedido.result);
  pedido.onerror = () => falha(pedido.error);
});

async function iniciar(modo) {
  const lojas = ['projetos', 'ambientes'];
  try {
    return (await conectar()).transaction(lojas, modo);
  } catch (erro) {
    if (erro?.name !== 'InvalidStateError') throw erro;
    conexao = null; // o navegador derrubou a conexão: abre outra e tenta uma vez
    return (await conectar()).transaction(lojas, modo);
  }
}

async function transacao(modo, tarefa) {
  let tx;
  try {
    tx = await iniciar(modo);
    const fim = new Promise((ok, falha) => {
      tx.oncomplete = ok;
      tx.onabort = () => falha(tx.error);
    });
    fim.catch(() => {}); // o erro da tarefa, quando existe, explica melhor
    const resultado = await tarefa(tx.objectStore('projetos'), tx.objectStore('ambientes'));
    await fim;
    return resultado;
  } catch (erro) {
    try { tx?.abort(); } catch { /* já tinha terminado */ }
    throw traduzir(erro);
  }
}

const comparar = (a, b) => (a < b ? -1 : Number(a > b));

export async function abrir() {
  await conectar();
}

/** Alterados mais recentemente primeiro. */
export async function listarProjetos() {
  const lista = await transacao('readonly', (projetos) => esperar(projetos.getAll()));
  return lista.sort((a, b) => comparar(b.alteradoEm, a.alteradoEm));
}

/** Cria ou atualiza. Completa id e datas, e devolve o projeto como foi gravado. */
export async function salvarProjeto(p) {
  const agora = new Date().toISOString();
  const novo = { ...limparProjeto(p, agora), alteradoEm: agora };
  return transacao('readwrite', async (projetos) => {
    const antigo = await esperar(projetos.get(novo.id));
    if (antigo) novo.criadoEm = antigo.criadoEm;
    await esperar(projetos.put(novo));
    return novo;
  });
}

/** Exclui o projeto e todos os seus ambientes na mesma transação. */
export async function excluirProjeto(id) {
  validarId(id);
  await transacao('readwrite', async (projetos, ambientes) => {
    const ids = await esperar(ambientes.index('projetoId').getAllKeys(id));
    await Promise.all([projetos.delete(id), ...ids.map((i) => ambientes.delete(i))].map(esperar));
  });
}

/** Na ordem em que foram criados. */
export async function listarAmbientes(projetoId) {
  validarId(projetoId);
  const lista = await transacao('readonly', (_, ambientes) => esperar(ambientes.index('projetoId').getAll(projetoId)));
  return lista.sort((a, b) => comparar(a.criadoEm, b.criadoEm));
}

/** Devolve null quando não existe. */
export async function obterAmbiente(id) {
  validarId(id);
  return (await transacao('readonly', (_, ambientes) => esperar(ambientes.get(id)))) ?? null;
}

/** Cria ou atualiza. O projeto precisa existir. Devolve o ambiente como foi gravado. */
export async function salvarAmbiente(a) {
  const agora = new Date().toISOString();
  const novo = { ...limparAmbiente(a, agora), alteradoEm: agora };
  return transacao('readwrite', async (projetos, ambientes) => {
    const [projeto, antigo] = await Promise.all([
      esperar(projetos.getKey(novo.projetoId)),
      esperar(ambientes.get(novo.id)),
    ]);
    if (projeto === undefined) throw new ErroDeMedida('O projeto deste ambiente não existe mais.');
    if (antigo) novo.criadoEm = antigo.criadoEm;
    await esperar(ambientes.put(novo));
    return novo;
  });
}

export async function excluirAmbiente(id) {
  validarId(id);
  await transacao('readwrite', (_, ambientes) => esperar(ambientes.delete(id)));
}

/** Texto JSON com tudo, pronto para salvar em arquivo. */
export async function exportarCopia() {
  const [projetos, ambientes] = await transacao('readonly', (p, a) => Promise.all([
    esperar(p.getAll()), esperar(a.getAll()),
  ]));
  return JSON.stringify({
    formato: FORMATO_COPIA,
    versao: VERSAO_COPIA,
    exportadoEm: new Date().toISOString(),
    projetos,
    ambientes,
  }, null, 2);
}

/**
 * Junta a cópia aos dados atuais: o que tem o mesmo id é substituído pela versão da cópia, e o
 * resto fica como está. Confere o arquivo inteiro antes e grava em uma única transação.
 * Devolve { projetos, ambientes, substituidos } com as quantidades.
 */
export async function importarCopia(json) {
  const copia = lerCopia(json);
  return transacao('readwrite', async (projetos, ambientes) => {
    let substituidos = 0;
    const gravar = async (loja, item) => {
      if (await esperar(loja.getKey(item.id)) !== undefined) substituidos++;
      await esperar(loja.put(item));
    };
    await Promise.all([
      ...copia.projetos.map((p) => gravar(projetos, p)),
      ...copia.ambientes.map((a) => gravar(ambientes, a)),
    ]);
    return { projetos: copia.projetos.length, ambientes: copia.ambientes.length, substituidos };
  });
}
