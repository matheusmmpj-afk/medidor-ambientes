// Contas da medição em realidade aumentada. Coordenadas do WebXR: metros, x para a direita,
// y para cima, z para trás. Para levar os pontos à planta, use deAR (geometria.js).
import { exigirNumero, exigirPositivo } from './erros.js';
import { DESCIDA_MINIMA, unitario } from './mira.js';

/** Alcance padrão, em metros, medido no piso a partir da câmera. */
export const DISTANCIA_MAXIMA = 10;

/**
 * Altura, a partir do piso, do ponto mirado numa parede em pé que passa pelos pontos a e b do piso
 * ({ x, z }). Devolve { altura, fora }: `fora` é quanto, em metros, o ponto passa das pontas da
 * parede. null quando o raio é paralelo à parede ou ela está atrás da câmera.
 */
export function alturaNaParede(origem, direcao, a, b, alturaDoPiso) {
  const d = unitario(direcao);
  const [ex, ez] = [exigirNumero(b?.x, 'Parede') - exigirNumero(a?.x, 'Parede'), exigirNumero(b?.z, 'Parede') - exigirNumero(a?.z, 'Parede')];
  const comprimento = exigirPositivo(Math.hypot(ex, ez), 'Comprimento da parede');
  const [nx, nz] = [-ez / comprimento, ex / comprimento];
  const encontro = d.x * nx + d.z * nz;
  if (Math.abs(encontro) < 0.05) return null; // quase de lado: qualquer tremor vira metros
  const t = ((a.x - origem.x) * nx + (a.z - origem.z) * nz) / encontro;
  if (t <= 0) return null;
  const ao = ((origem.x + d.x * t - a.x) * ex + (origem.z + d.z * t - a.z) * ez) / comprimento;
  return { altura: origem.y + d.y * t - exigirNumero(alturaDoPiso, 'Altura do piso'), fora: Math.max(0, -ao, ao - comprimento) };
}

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
