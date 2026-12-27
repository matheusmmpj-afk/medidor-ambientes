// dados.js em Chromium de verdade. Rodar: node testes/dados.e2e.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const raiz = new URL('../nucleo/', import.meta.url);

const servidor = createServer(async (req, res) => {
  const nome = req.url.match(/^\/nucleo\/(\w+\.js)$/)?.[1];
  try {
    res.setHeader('content-type', nome ? 'text/javascript' : 'text/html; charset=utf-8');
    res.end(nome ? await readFile(new URL(nome, raiz)) : '<!doctype html><title>teste</title>');
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const url = `http://localhost:${servidor.address().port}/`;
const navegador = await chromium.launch();

const sala = (mais = {}) => ({
  projetoId: 'p1', nome: 'Sala', metodo: 'mira', peDireito: 2.6, calibrado: true,
  cantos: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }],
  aberturas: [{ tipo: 'porta', parede: 0, posicao: 1, largura: 0.8, altura: 2.1 }],
  trena: { parede: 0, medida: 4 }, fecho: 0.03, observacao: 'umidade',
  moveis: [{ nome: 'Mesa', x: 1, y: 1, largura: 1, profundidade: 0.6, rotacao: 0.2 }],
  ...mais,
});

let falhas = 0;
async function caso(nome, f) {
  const contexto = await navegador.newContext();
  try {
    const abrirPagina = async () => {
      const p = await contexto.newPage();
      await p.goto(url);
      // Chama uma função de dados.js; erro volta como { erro, tipo }.
      p.d = (funcao, ...args) => p.evaluate(async ([fn, a]) => {
        const m = await import('/nucleo/dados.js');
        try { return await m[fn](...a); } catch (e) { return { erro: e.message, tipo: e.name }; }
      }, [funcao, args]);
      return p;
    };
    await f(await abrirPagina(), abrirPagina);
    console.log('ok   ', nome);
  } catch (e) {
    falhas++;
    console.log('FALHA', nome, '\n', e.stack);
  } finally {
    await contexto.close();
  }
}
const recusou = (r, msg) => { assert.equal(r?.tipo, 'ErroDeMedida', JSON.stringify(r)); assert.match(r.erro, msg); };

await caso('salva, lê, atualiza e sobrevive a recarregar', async (p) => {
  await p.d('abrir');
  const projeto = await p.d('salvarProjeto', { nome: ' Casa ' });
  assert.equal(projeto.nome, 'Casa');
  const a = await p.d('salvarAmbiente', sala({ projetoId: projeto.id }));
  assert.ok(a.id && a.criadoEm && a.aberturas[0].id && a.moveis[0].id);
  await p.reload();
  assert.deepEqual(await p.d('obterAmbiente', a.id), a);
  assert.deepEqual(await p.d('listarAmbientes', projeto.id), [a]);
  await p.waitForTimeout(5);
  const b = await p.d('salvarAmbiente', { ...a, nome: 'Quarto', criadoEm: '2000-01-01T00:00:00Z' });
  assert.equal(b.criadoEm, a.criadoEm); // a data de criação não muda
  assert.ok(b.alteradoEm > a.alteradoEm);
  assert.equal((await p.d('listarAmbientes', projeto.id)).length, 1);
  await p.d('excluirAmbiente', a.id);
  assert.equal(await p.d('obterAmbiente', a.id), null);
  assert.equal((await p.d('listarProjetos')).length, 1);
});

await caso('projetos: alterado por último vem primeiro', async (p) => {
  for (const id of ['p1', 'p2', 'p1']) { await p.d('salvarProjeto', { id, nome: id }); await p.waitForTimeout(5); }
  assert.deepEqual((await p.d('listarProjetos')).map((x) => x.id), ['p1', 'p2']);
});

await caso('recusa inválido e ambiente sem projeto, sem gravar nada', async (p) => {
  recusou(await p.d('salvarAmbiente', sala()), /projeto deste ambiente/);
  await p.d('salvarProjeto', { id: 'p1', nome: 'Casa' });
  recusou(await p.d('salvarAmbiente', sala({ cantos: [] })), /3 cantos/);
  recusou(await p.d('salvarAmbiente', sala({ calibrado: false })), /calibrado/);
  recusou(await p.d('salvarProjeto', { nome: '' }), /nome/);
  recusou(await p.d('obterAmbiente', null), /inválido/);
  assert.deepEqual(await p.d('listarAmbientes', 'p1'), []);
});

await caso('excluir projeto leva os ambientes dele e só os dele', async (p) => {
  for (const id of ['p1', 'p2']) await p.d('salvarProjeto', { id, nome: id });
  for (const [id, projetoId] of [['a', 'p1'], ['b', 'p1'], ['c', 'p2']]) await p.d('salvarAmbiente', sala({ id, projetoId }));
  // Falha no meio da exclusão: nada pode sumir.
  const r = await p.evaluate(async () => {
    const m = await import('/nucleo/dados.js');
    const original = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function apagar(id) {
      if (id === 'b') throw new Error('falha simulada');
      return original.call(this, id);
    };
    try { await m.excluirProjeto('p1'); return null; } catch (e) { return e.name; } finally { IDBObjectStore.prototype.delete = original; }
  });
  assert.equal(r, 'ErroDeMedida');
  assert.equal((await p.d('listarAmbientes', 'p1')).length, 2);
  assert.equal((await p.d('listarProjetos')).length, 2);
  await p.d('excluirProjeto', 'p1');
  assert.deepEqual((await p.d('listarProjetos')).map((x) => x.id), ['p2']);
  assert.equal(await p.d('obterAmbiente', 'a'), null);
  assert.equal(await p.d('obterAmbiente', 'b'), null);
  assert.ok(await p.d('obterAmbiente', 'c'));
});

await caso('cópia: ida e volta igual, substitui o mesmo id e mantém o resto', async (p) => {
  await p.d('salvarProjeto', { id: 'p1', nome: 'Casa' });
  const a = await p.d('salvarAmbiente', sala({ id: 'a' }));
  const texto = await p.d('exportarCopia');
  assert.equal(typeof texto, 'string');
  await p.d('excluirProjeto', 'p1');
  assert.deepEqual(await p.d('importarCopia', texto), { projetos: 1, ambientes: 1, substituidos: 0 });
  assert.deepEqual(await p.d('obterAmbiente', 'a'), a); // inclusive datas, trena, fecho e móveis
  await p.d('salvarAmbiente', { ...a, nome: 'Outro' });
  await p.d('salvarProjeto', { id: 'p9', nome: 'Novo' });
  assert.deepEqual(await p.d('importarCopia', texto), { projetos: 1, ambientes: 1, substituidos: 2 });
  assert.equal((await p.d('obterAmbiente', 'a')).nome, 'Sala');
  assert.equal((await p.d('listarProjetos')).length, 2);
});

await caso('importação ruim ou interrompida não grava nada', async (p) => {
  const data = '2026-12-27T10:00:00.000Z';
  const pr = (id) => ({ id, nome: id, criadoEm: data, alteradoEm: data });
  const am = (id, mais) => ({
    ...sala({ aberturas: [], moveis: [] }), id, projetoId: 'x', criadoEm: data, alteradoEm: data, ...mais,
  });
  const copia = (...ambientes) => ({ formato: 'medidor-ambientes', versao: 1, projetos: [pr('x'), pr('y')], ambientes });
  recusou(await p.d('importarCopia', copia(am('a'), am('b', { cantos: [] }))), /ambiente 2/);
  recusou(await p.d('importarCopia', 'lixo'), /cópia válida/);
  assert.deepEqual(await p.d('listarProjetos'), []);
  // Cópia válida, mas o banco falha no último item.
  const erro = await p.evaluate(async (c) => {
    const m = await import('/nucleo/dados.js');
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function gravar(v) {
      if (v.id === 'b') throw new DOMException('cheio', 'QuotaExceededError');
      return original.call(this, v);
    };
    try { await m.importarCopia(c); return null; } catch (e) { return e.message; } finally { IDBObjectStore.prototype.put = original; }
  }, copia(am('a'), am('b')));
  assert.match(erro, /espaço/);
  assert.deepEqual(await p.d('listarProjetos'), []);
  assert.equal(await p.d('obterAmbiente', 'a'), null);
});

await caso('duas abas, conexão fechada por outra versão e banco mais novo', async (p, abrirPagina) => {
  await p.d('salvarProjeto', { id: 'p1', nome: 'Casa' });
  const q = await abrirPagina();
  assert.equal((await q.d('listarProjetos')).length, 1);
  // Outra versão apaga e refaz o banco: as abas soltam a conexão e abrem de novo depois.
  await q.evaluate(() => new Promise((ok, falha) => {
    const r = indexedDB.deleteDatabase('medidor-ambientes');
    r.onsuccess = ok; r.onerror = falha;
  }));
  assert.deepEqual(await p.d('listarProjetos'), []);
  await p.d('salvarProjeto', { id: 'p2', nome: 'Depois' });
  await q.evaluate(() => new Promise((ok, falha) => {
    const r = indexedDB.open('medidor-ambientes', 99);
    r.onsuccess = () => { r.result.close(); ok(); }; r.onerror = falha;
  }));
  recusou(await p.d('listarProjetos'), /versão mais nova/);
});

await navegador.close();
servidor.close();
console.log(falhas ? `${falhas} falha(s)` : 'tudo certo');
process.exit(falhas ? 1 : 0);
