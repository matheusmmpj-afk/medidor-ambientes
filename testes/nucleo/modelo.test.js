import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerCopia, limparAmbiente, limparProjeto } from '../../nucleo/modelo.js';
import { L, recusa } from './ajuda.js';

const data = '2026-12-27T10:00:00.000Z';
const projeto = { id: 'p1', nome: 'Casa', criadoEm: data, alteradoEm: data };
const antigo = { // como era antes de observacao, moveis, trena e fecho
  id: 'a1', projetoId: 'p1', nome: 'Sala', criadoEm: data, alteradoEm: data, metodo: 'mira',
  cantos: L, peDireito: null, aberturas: [], calibrado: false,
};
const copia = (mais = {}) => ({ formato: 'medidor-ambientes', versao: 1, projetos: [projeto], ambientes: [antigo], ...mais });
const mesa = { id: 'm1', nome: 'Mesa', x: 1, y: 1, largura: 1, profundidade: 0.6, rotacao: 0 };
const com = (mais) => () => limparAmbiente({ ...antigo, ...mais }, data);

test('ambiente antigo continua válido e ganha os campos novos vazios', () => {
  assert.deepEqual(limparAmbiente(antigo), { ...antigo, tipo: 'comodo', observacao: '', moveis: [], trena: null, fecho: null, margem: null });
});

test('trena e fecho: valores, limites e coerência com calibrado', () => {
  const a = com({ calibrado: true, trena: { parede: 5, medida: 3.02, extra: 1 }, fecho: 0.04 })();
  assert.deepEqual(a.trena, { parede: 5, medida: 3.02 });
  assert.equal(a.fecho, 0.04);
  assert.equal(com({ fecho: 0 })().fecho, 0);
  assert.equal(com({ metodo: 'manual', calibrado: true })().trena, null); // calibrado sem trena vale
  recusa(com({ trena: { parede: 0, medida: 4 } }), /calibrado/);
  recusa(com({ trena: { parede: 0, medida: 4 }, calibrado: undefined }), /calibrado/);
  recusa(com({ calibrado: true, trena: { parede: 6, medida: 4 } }), /parede/);
  recusa(com({ calibrado: true, trena: { parede: 0, medida: 0 } }), /medida/);
  recusa(com({ calibrado: true, trena: 4 }), /parede/);
  for (const fecho of [-0.1, NaN, '0']) recusa(com({ fecho }), /fechamento/);
});

test('completa id e datas só ao salvar e descarta campo estranho', () => {
  const p = limparProjeto({ nome: '  Obra  ', extra: 1 }, data);
  assert.deepEqual(Object.keys(p), ['id', 'nome', 'criadoEm', 'alteradoEm']);
  assert.equal(p.nome, 'Obra');
  assert.match(p.id, /^[\w-]{36}$/);
  recusa(() => limparProjeto({ nome: 'Obra' }), /Identificador/);
  assert.ok(com({ moveis: [{ ...mesa, id: undefined }] })().moveis[0].id);
});

test('ambiente inválido é recusado', () => {
  recusa(com({ nome: ' ' }), /nome/);
  recusa(com({ nome: 'x'.repeat(121) }), /120/);
  recusa(com({ id: '"><img>' }), /Identificador/);
  recusa(com({ metodo: 'olho' }), /Método/);
  recusa(com({ cantos: L.slice(0, 2) }), /3 cantos/);
  recusa(com({ peDireito: -2 }), /Pé-direito/);
  recusa(com({ criadoEm: 'ontem' }), /Data/);
  recusa(com({ calibrado: 'sim' }), /calibrado/);
  recusa(com({ observacao: 3 }), /observação/);
  recusa(com({ observacao: 'x'.repeat(5001) }), /5000/);
  recusa(com({ moveis: [{ ...mesa, nome: '' }] }), /nome ao móvel/);
  recusa(com({ moveis: [mesa, mesa] }), /mesmo identificador/);
  recusa(() => limparAmbiente(null, data), /Projeto/);
});

test('cópia: aceita texto e objeto, e recusa por inteiro o que tiver problema', () => {
  assert.equal(lerCopia(JSON.stringify(copia())).ambientes.length, 1);
  assert.equal(lerCopia(copia()).projetos[0].nome, 'Casa');
  recusa(() => lerCopia('{'), /cópia válida/);
  for (const v of [null, '[]', '{}', copia({ formato: 'outro' }), copia({ projetos: {} })]) recusa(() => lerCopia(v), /não é uma cópia/);
  recusa(() => lerCopia(copia({ versao: 2 })), /mais nova/);
  recusa(() => lerCopia(copia({ versao: undefined })), /versão/);
  recusa(() => lerCopia(copia({ projetos: [] })), /sem o projeto/);
  recusa(() => lerCopia(copia({ ambientes: [antigo, antigo] })), /repetido/);
  recusa(() => lerCopia(copia({ ambientes: [antigo, { ...antigo, id: 'a2', cantos: [] }] })), /ambiente 2.*3 cantos/);
  recusa(() => lerCopia(copia({ ambientes: [{ ...antigo, trena: { parede: 0, medida: 4 } }] })), /ambiente 1.*calibrado/);
  recusa(() => lerCopia(copia({ ambientes: [null] })), /ambiente 1/);
});
