// Contas da medição em realidade aumentada. Coordenadas do WebXR: metros, x para a direita,
// y para cima, z para trás. Para levar os pontos à planta, use deAR (geometria.js).
import { exigirNumero, exigirPositivo } from './erros.js';
import { DESCIDA_MINIMA, unitario } from './mira.js';

/** Alcance padrão, em metros, medido no piso a partir da câmera. */
export const DISTANCIA_MAXIMA = 10;

/**
 * Onde o raio da câmera encontra o plano do piso, mesmo que haja um móvel na frente.
 * Devolve null quando o raio desce menos que `descidaMinima` (radianos), quando a câmera não está
 * acima do piso ou quando o ponto fica além de `distanciaMaxima`.
 */
export function raioNoPlano(origem, direcao, alturaDoPiso, opcoes = {}) {
  const { distanciaMaxima = DISTANCIA_MAXIMA, descidaMinima = DESCIDA_MINIMA } = opcoes;
  const o = {
    x: exigirNumero(origem?.x, 'Posição da câmera'),
    y: exigirNumero(origem?.y, 'Posição da câmera'),
    z: exigirNumero(origem?.z, 'Posição da câmera'),
  };
  const d = unitario(direcao);
  exigirNumero(alturaDoPiso, 'Altura do piso');
  exigirPositivo(distanciaMaxima, 'Distância máxima');
  exigirPositivo(descidaMinima, 'Descida mínima');
  const altura = o.y - alturaDoPiso;
  if (altura <= 0 || -d.y < Math.sin(descidaMinima)) return null;
  const raio = altura / -d.y;
  if (raio * Math.hypot(d.x, d.z) > distanciaMaxima) return null;
  return { x: o.x + d.x * raio, y: alturaDoPiso, z: o.z + d.z * raio };
}
