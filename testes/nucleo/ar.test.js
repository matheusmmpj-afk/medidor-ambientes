import assert from 'node:assert/strict';
import { test } from 'node:test';
import { raioNoPlano } from '../../nucleo/ar.js';
import { perto, recusa } from './ajuda.js';

const olho = { x: 1, y: 1.5, z: 2 };

test('raioNoPlano: 45° para a frente e reto para baixo', () => {
  const p = raioNoPlano(olho, { x: 0, y: -1, z: -1 }, 0);
  perto(p.x, 1); perto(p.y, 0); perto(p.z, 0.5);
  const q = raioNoPlano(olho, { x: 3, y: -1, z: 0 }, -0.5); // piso 2 m abaixo: anda 6 m em x
  perto(q.x, 7); perto(q.y, -0.5); perto(q.z, 2);
  assert.deepEqual(raioNoPlano(olho, { x: 0, y: -1, z: 0 }, 0), { x: 1, y: 0, z: 2 });
});

test('raioNoPlano: null sem piso confiável, com limites configuráveis', () => {
  assert.equal(raioNoPlano(olho, { x: 0, y: 1, z: -1 }, 0), null);
  assert.equal(raioNoPlano(olho, { x: 0, y: 0, z: -1 }, 0), null);
  const raso = { x: 0, y: -0.1, z: -1 }; // desce 5,7° e chega a 15 m
  assert.equal(raioNoPlano(olho, raso, 0), null);
  assert.equal(raioNoPlano(olho, { x: 0, y: -1, z: 0 }, 2), null); // câmera abaixo do piso
  assert.equal(raioNoPlano(olho, raso, 0, { descidaMinima: 0.05 }), null);
  perto(raioNoPlano(olho, raso, 0, { descidaMinima: 0.05, distanciaMaxima: 16 }).z, -13);
  assert.equal(raioNoPlano(olho, { x: 0, y: -1, z: -1 }, 0, { distanciaMaxima: 1 }), null);
});

test('raioNoPlano: entradas inválidas', () => {
  recusa(() => raioNoPlano(null, { x: 0, y: -1, z: 0 }, 0), /câmera/);
  recusa(() => raioNoPlano(olho, { x: 0, y: 0, z: 0 }, 0), /Direção/);
  recusa(() => raioNoPlano(olho, { x: 0, y: -1, z: 0 }, NaN), /piso/);
  recusa(() => raioNoPlano(olho, { x: 0, y: -1, z: 0 }, 0, { distanciaMaxima: 0 }), /máxima/);
});
