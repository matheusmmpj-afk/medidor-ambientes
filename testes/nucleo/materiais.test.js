import assert from 'node:assert/strict';
import { test } from 'node:test';
import { piso, rodape, tinta } from '../../nucleo/materiais.js';
import { perto, recusa } from './ajuda.js';

test('piso: conta à mão', () => {
  const r = piso({ area: 20, perdaPct: 10, m2PorCaixa: 2.5 }); // 22 / 2,5 = 8,8
  perto(r.areaComPerda, 22);
  assert.equal(r.caixas, 9);
  perto(r.areaComprada, 22.5);
  perto(r.sobra, 0.5);
});

test('arredondamento não compra caixa a mais por erro de conta, nem a menos de verdade', () => {
  assert.equal(piso({ area: 10.000000001, perdaPct: 0, m2PorCaixa: 1 }).caixas, 10);
  assert.equal(piso({ area: 10.01, perdaPct: 0, m2PorCaixa: 1 }).caixas, 11);
  assert.equal(piso({ area: 100, perdaPct: 10, m2PorCaixa: 1.1 }).caixas, 100); // 110,00000000000001
  assert.equal(rodape({ comprimento: 0.1 + 0.2, perdaPct: 0, comprimentoBarra: 0.3 }).barras, 1);
  assert.equal(piso({ area: 1e-8, perdaPct: 0, m2PorCaixa: 1 }).caixas, 1);
  assert.equal(piso({ area: 0, m2PorCaixa: 2 }).caixas, 0);
});

test('tinta e rodapé: contas à mão', () => {
  const t = tinta({ area: 32.12, demaos: 2, rendimento: 10, litrosPorLata: 3.6 }); // 6,424 L / 3,6 = 1,78
  perto(t.areaTotal, 64.24);
  perto(t.litros, 6.424);
  assert.equal(t.latas, 2);
  perto(t.litrosComprados, 7.2);
  perto(t.sobra, 0.776);
  const r = rodape({ comprimento: 13.2, perdaPct: 10, comprimentoBarra: 2.4 }); // 14,52 / 2,4 = 6,05
  perto(r.comprimentoComPerda, 14.52);
  assert.equal(r.barras, 7);
  perto(r.comprimentoComprado, 16.8);
});

test('entradas inválidas', () => {
  recusa(() => piso({ area: null, m2PorCaixa: 2 }), /Área/); // por exemplo, área desconhecida
  recusa(() => piso({ area: -1, m2PorCaixa: 2 }), /Área/);
  recusa(() => piso({ area: 10, m2PorCaixa: 0 }), /caixa/);
  recusa(() => piso({ area: 10, m2PorCaixa: 2, perdaPct: -5 }), /Perda/);
  recusa(() => piso({ area: 10, m2PorCaixa: 2, perdaPct: 101 }), /Perda/);
  recusa(() => piso(), /Área/);
  recusa(() => tinta({ area: 10, demaos: 1.5, rendimento: 10, litrosPorLata: 1 }), /Demãos/);
  recusa(() => tinta({ area: 10, demaos: 0, rendimento: 10, litrosPorLata: 1 }), /Demãos/);
  recusa(() => tinta({ area: 10, rendimento: NaN, litrosPorLata: 1 }), /Rendimento/);
  recusa(() => rodape({ comprimento: 10, comprimentoBarra: -2 }), /barra/);
});
