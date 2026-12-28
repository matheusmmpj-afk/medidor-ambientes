// Várias fotos de uma vez: lê uma por uma (a memória do celular não dá para duas) e encaixa cada uma
// nas que já estão juntas. Não mexe na tela: `t.avisar` a cada andamento, `t.refazer` quando a tela muda.
import { compor, IGUAL, inverter, levar } from '../nucleo/juntar.js';
import { agrupar, encaixadas, sabidas } from './conjunto.js';
import { encaixar, ler, novaFoto, parar } from './leitura.js';

export const MAX_FOTOS = 6;

const soltar = (f) => { f.T = null; f.t = f.lida; };
/** Uma foto só não tem com quem concordar: volta a valer o que ela mesma disse. */
function sozinha(t) {
  const [f, outra] = encaixadas(t);
  if (f && !outra) { f.t = f.lida; f.T = IGUAL; }
}

/** Interrompe a leitura e o encaixe em andamento. */
export function interromper(t) {
  t.turno = (t.turno ?? 0) + 1;
  t.fila = null;
  t.fotos.forEach(parar);
}

/** `bases`: [{ foto, focal35 }]. Entram na fila; `trabalhar` lê e encaixa. */
export function acrescentar(t, bases) {
  const novas = bases.slice(0, MAX_FOTOS - t.fotos.length).map(novaFoto);
  t.fotos.push(...novas);
  t.novas = novas;
  return novas;
}

/** Lê o que falta ler e encaixa o que está solto. `pronto()` só é chamado se ninguém interromper. */
export async function trabalhar(t, pronto) {
  interromper(t);
  const { turno } = t;
  const parou = () => t.turno !== turno;
  const faltam = t.fotos.filter((f) => f.estado === 'fila');
  for (const [i, f] of faltam.entries()) {
    t.fila = { etapa: 'ler', foto: f, vez: i, total: faltam.length };
    await null; // quem chamou pode estar no meio de montar a tela
    if (parou()) return;
    t.refazer?.();
    await new Promise((ok) => { ler(f, () => { if (parou()) return; if (f.estado === 'lendo') t.avisar?.(); else ok(); }); });
    if (parou()) return;
    // Sem as redes nenhuma outra vai dar certo: não insiste em cada uma.
    if (f.estado === 'rede') { for (const o of faltam.slice(i + 1)) o.estado = 'rede'; break; }
  }
  const soltas = t.fotos.filter((f) => f.estado === 'pronto' && !f.T);
  let grupo = encaixadas(t);
  if (!grupo.length && soltas.length) { grupo = [soltas.shift()]; grupo[0].T = IGUAL; }
  if (soltas.length) {
    t.fila = { etapa: 'juntar', foto: soltas[0] };
    t.refazer?.();
    if (!await crescer(grupo, soltas, parou)) return;
    // A primeira pode ser justamente a que não combina com nenhuma: tenta partir das outras.
    for (let i = 0; grupo.length === 1 && !sabidas(grupo[0]).length && i < soltas.length - 1; i++) {
      const resto = soltas.filter((_, j) => j > i);
      const outro = [soltas[i]];
      outro[0].T = IGUAL;
      if (!await crescer(outro, resto, parou)) return;
      if (outro.length > 1) { soltar(grupo[0]); grupo = outro; } else soltar(outro[0]);
    }
  }
  t.fila = null;
  agrupar(t);
  pronto();
}
/** Encaixa em `grupo` tudo o que der de `soltas`, uma foto podendo servir de ponte para outra. */
async function crescer(grupo, soltas, parou) {
  const tentados = new Map(grupo.map((f) => [f, new Set()])); // o mesmo par não é tentado de novo
  for (let achou = true; achou;) {
    achou = false;
    for (const nova of [...soltas]) for (const base of [...grupo]) {
      if (nova.T || tentados.get(base).has(nova)) continue;
      tentados.get(base).add(nova);
      const r = await new Promise((ok) => { encaixar(base, nova, null, grupo.length > 1, ok); });
      if (parou()) return false;
      if (!r) continue;
      prender(base, nova, r);
      grupo.push(nova);
      tentados.set(nova, new Set());
      soltas.splice(soltas.indexOf(nova), 1);
      achou = true;
    }
  }
  return true;
}
/** `r`: o encaixe da `nova` na `base`, de juntar.js. */
export function prender(base, nova, r) {
  base.t = r.a;
  nova.t = r.b;
  nova.T = compor(base.T, r.T);
}

/** Tira a foto. As outras continuam juntas, mesmo que ela fosse a do desenho comum. */
export function tirarFoto(t, f) {
  parar(f);
  t.fotos.splice(t.fotos.indexOf(f), 1);
  const ficam = encaixadas(t);
  if (f.T === IGUAL && ficam.length) {
    const V = inverter(ficam[0].T);
    for (const o of ficam) o.T = o === ficam[0] ? IGUAL : compor(V, o.T);
    for (const g of t.grupos) if (g.meio) g.meio = levar(V, g.meio); // para reconhecer o mesmo canteiro
  }
  sozinha(t);
  agrupar(t);
}
/** Desiste das fotos que acabaram de entrar. */
export function desistir(t) {
  interromper(t);
  t.fotos = t.fotos.filter((f) => !t.novas.includes(f));
  sozinha(t);
  if (t.fotos.length) agrupar(t);
}
