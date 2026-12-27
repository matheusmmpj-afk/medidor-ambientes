// Mudanças na planta, sempre sobre uma cópia que o núcleo confere antes de valer.
import { area, calibrarParede, paredes, validarAberturas } from '../nucleo/geometria.js';

export const copiar = (v) => JSON.parse(JSON.stringify(v));
const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Gera ErroDeMedida se a planta não puder ficar assim. */
export function conferir(amb) {
  area(amb.cantos);
  validarAberturas(amb.aberturas, amb.cantos, amb.peDireito);
}

/** Aberturas que não têm mais lugar: maiores que a parede, altas demais ou em cima de outra. */
export function semLugar(amb) {
  const boas = [];
  return amb.aberturas.filter((ab) => {
    try {
      validarAberturas([...boas, ab], amb.cantos, amb.peDireito);
      boas.push(ab);
      return false;
    } catch { return true; }
  });
}

/** Porta e janela têm tamanho real: quando a parede encurta, elas deslizam, não encolhem. */
function assentarAberturas(amb) {
  const ps = paredes(amb.cantos);
  for (const ab of amb.aberturas) {
    ab.posicao = Math.max(0, Math.min(ab.posicao, ps[ab.parede].comprimento - ab.largura));
  }
}

export function calibrarPor(amb, i, medida) {
  const fator = medida / paredes(amb.cantos)[i].comprimento;
  amb.cantos = calibrarParede(amb.cantos, i, medida);
  for (const ab of amb.aberturas) ab.posicao *= fator;
  for (const m of amb.moveis) { m.x *= fator; m.y *= fator; } // muda o lugar, não o tamanho
  amb.trena = { parede: i, medida };
  amb.calibrado = true;
  assentarAberturas(amb);
}

/** A etiqueta da trena só vale enquanto a parede dela não muda. */
function conferirTrena(amb) {
  if (!amb.trena) {
    if (amb.metodo === 'manual') amb.calibrado = false; // deixou de ser o que a pessoa digitou
    return;
  }
  if (Math.abs(paredes(amb.cantos)[amb.trena.parede].comprimento - amb.trena.medida) > 0.01) {
    amb.trena = null;
    amb.calibrado = false;
  }
}

export function moverCanto(amb, i, ponto) {
  amb.cantos[i] = { x: ponto.x, y: ponto.y };
  assentarAberturas(amb);
  conferirTrena(amb);
}

/** Muda só o comprimento de uma parede: os dois cantos do fim dela andam juntos na mesma direção. */
export function mudarParede(amb, i, medida) {
  const { a, b, comprimento } = paredes(amb.cantos)[i];
  const total = amb.cantos.length;
  const passo = (medida - comprimento) / comprimento;
  const dx = (b.x - a.x) * passo;
  const dy = (b.y - a.y) * passo;
  for (const k of total > 3 ? [i + 1, i + 2] : [i + 1]) {
    const c = amb.cantos[k % total];
    amb.cantos[k % total] = { x: c.x + dx, y: c.y + dy };
  }
  assentarAberturas(amb);
  if (amb.metodo === 'manual' && amb.calibrado && !amb.trena) return; // tudo digitado: segue assim
  if (amb.trena && amb.trena.parede !== i) conferirTrena(amb);
  if (!amb.trena || amb.trena.parede === i) amb.trena = { parede: i, medida };
  amb.calibrado = true;
}

/** Novo canto no meio da parede i. Devolve o índice dele. */
export function dividirParede(amb, i) {
  const { a, b, comprimento } = paredes(amb.cantos)[i];
  amb.cantos.splice(i + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  for (const ab of amb.aberturas) {
    if (ab.parede > i) ab.parede += 1;
    else if (ab.parede === i && ab.posicao + ab.largura / 2 > comprimento / 2) {
      ab.parede += 1;
      ab.posicao = Math.max(0, ab.posicao - comprimento / 2);
    }
  }
  if (amb.trena?.parede > i) amb.trena.parede += 1;
  else if (amb.trena?.parede === i) amb.trena = { parede: i, medida: comprimento / 2 };
  assentarAberturas(amb);
  return i + 1;
}

/** Tira o canto i: as duas paredes dele viram uma. O que estava nelas é refeito ou sai. */
export function tirarCanto(amb, i) {
  const total = amb.cantos.length;
  const antes = (i + total - 1) % total;
  amb.cantos.splice(i, 1);
  amb.aberturas = amb.aberturas.filter((ab) => ab.parede !== i && ab.parede !== antes);
  for (const ab of amb.aberturas) if (ab.parede > i) ab.parede -= 1;
  if (amb.trena) {
    if (amb.trena.parede === i || amb.trena.parede === antes) { amb.trena = null; amb.calibrado = false; }
    else if (amb.trena.parede > i) amb.trena.parede -= 1;
  }
}

/** Troca os cantos (endireitar). A trena só continua se a parede dela não mudou. */
export function trocarCantos(amb, cantos) {
  amb.cantos = cantos;
  assentarAberturas(amb);
  conferirTrena(amb);
}

/**
 * Gira a planta para a primeira parede ficar deitada. A câmera marca em qualquer direção; girar
 * não muda nenhuma medida.
 */
export function deitar(cantos) {
  const { angulo } = paredes(cantos)[0];
  const c = Math.cos(-angulo);
  const sen = Math.sin(-angulo);
  const o = cantos[0];
  return cantos.map((p) => ({ x: (p.x - o.x) * c - (p.y - o.y) * sen, y: (p.x - o.x) * sen + (p.y - o.y) * c }));
}

/**
 * Leva cantos guardados para uma medição nova, a partir dos cantos 1 e 2 marcados de novo.
 * `diferenca` é quanto a parede 1 mudou de tamanho entre as duas vezes, em metros.
 */
export function reencaixar(cantos, novo1, novo2) {
  const [v1, v2] = cantos;
  const giro = Math.atan2(novo2.y - novo1.y, novo2.x - novo1.x) - Math.atan2(v2.y - v1.y, v2.x - v1.x);
  const c = Math.cos(giro);
  const sen = Math.sin(giro);
  return {
    cantos: cantos.map((p) => ({
      ...p,
      x: novo1.x + (p.x - v1.x) * c - (p.y - v1.y) * sen,
      y: novo1.y + (p.x - v1.x) * sen + (p.y - v1.y) * c,
    })),
    diferenca: Math.abs(distancia(novo1, novo2) - distancia(v1, v2)),
  };
}
