// O que está aberto agora e a gravação automática. As telas leem daqui; o banco é do núcleo.
import * as dados from '../nucleo/dados.js';
import { FORMATO_COPIA, VERSAO_COPIA } from '../nucleo/modelo.js';
import { $, h, prefs, recado } from './base.js';

export const estado = {
  projetos: [], // [{ projeto, ambientes }], alterado mais recentemente primeiro
  ambiente: null, // aberto na planta
};

export async function carregar() {
  await dados.abrir();
  const projetos = await dados.listarProjetos();
  estado.projetos = await Promise.all(projetos.map(async (projeto) => ({
    projeto, ambientes: await dados.listarAmbientes(projeto.id),
  })));
  const quando = (p) => p.ambientes.reduce((m, a) => (a.alteradoEm > m ? a.alteradoEm : m), p.projeto.alteradoEm);
  estado.projetos.sort((a, b) => (quando(a) < quando(b) ? 1 : -1));
  // Mudança que ainda não chegou ao banco vale mais que a versão gravada.
  for (const amb of pendentes.values()) {
    const dono = estado.projetos.find((p) => p.projeto.id === amb.projetoId);
    const i = dono?.ambientes.findIndex((a) => a.id === amb.id) ?? -1;
    if (i >= 0) dono.ambientes[i] = amb; else dono?.ambientes.push(amb);
  }
}

export const doProjeto = (id) => estado.projetos.find((p) => p.projeto.id === id);

/** Projeto que recebe o próximo ambiente. Cria o primeiro quando não há nenhum. */
export async function projetoDeDestino() {
  const escolhido = prefs.ler('projeto');
  const existe = (await dados.listarProjetos());
  const p = existe.find((x) => x.id === escolhido) ?? existe[0];
  return p ?? dados.salvarProjeto({ nome: 'Meu projeto' });
}

// ---------- gravação ----------
const pendentes = new Map(); // id -> ambiente ainda não gravado
let relogio;
let fila = Promise.resolve();

/** Agenda a gravação. Chame a cada mudança; a tela não espera. */
export function salvar(ambiente) {
  pendentes.set(ambiente.id, ambiente);
  clearTimeout(relogio);
  relogio = setTimeout(gravarAgora, 250);
}

export function gravarAgora() {
  clearTimeout(relogio);
  fila = fila.then(async () => {
    for (const [id, amb] of [...pendentes]) {
      const versao = JSON.stringify(amb);
      try {
        // Projeto criado enquanto o banco não respondia: precisa existir antes do ambiente.
        const dono = doProjeto(amb.projetoId);
        if (dono?.naoGravado) { await dados.salvarProjeto(dono.projeto); dono.naoGravado = false; }
        const gravado = await dados.salvarAmbiente(JSON.parse(versao));
        amb.alteradoEm = gravado.alteradoEm;
        if (pendentes.get(id) === amb && semData(amb) === semData(JSON.parse(versao))) pendentes.delete(id);
      } catch (erro) {
        avisarFalha(erro);
        return false;
      }
    }
    esconderFalha();
    pedirPermanencia();
    return true;
  });
  return fila;
}
const semData = (a) => JSON.stringify({ ...a, alteradoEm: null });
export const esquecer = (id) => pendentes.delete(id);

addEventListener('pagehide', () => { if (pendentes.size) gravarAgora(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && pendentes.size) gravarAgora();
});

let pediu = false;
/** Sem isto o navegador pode apagar os dados quando faltar espaço. */
function pedirPermanencia() {
  if (pediu) return;
  pediu = true;
  navigator.storage?.persist?.().catch(() => {});
}

export function avisarFalha(erro) {
  const el = $('#alerta');
  el.replaceChildren(
    h('p', null, h('b', null, 'Não consegui salvar.'), ` ${recado(erro)} A medição continua aberta nesta tela.`),
    h('div', null,
      h('button', { onclick: () => gravarAgora() }, 'Tentar de novo'),
      h('button', { onclick: () => document.dispatchEvent(new CustomEvent('baixar-copia')) }, 'Baixar cópia')),
  );
  el.hidden = false;
}
const esconderFalha = () => { $('#alerta').hidden = true; };

/** Cópia de segurança. Se o banco não responder, sai o que está na memória. */
export async function textoDaCopia() {
  let copia;
  try {
    copia = JSON.parse(await dados.exportarCopia());
  } catch {
    copia = {
      formato: FORMATO_COPIA,
      versao: VERSAO_COPIA,
      exportadoEm: new Date().toISOString(),
      projetos: estado.projetos.map((p) => p.projeto),
      ambientes: estado.projetos.flatMap((p) => p.ambientes),
    };
  }
  for (const amb of [...pendentes.values()]) {
    const i = copia.ambientes.findIndex((a) => a.id === amb.id);
    if (i >= 0) copia.ambientes[i] = amb; else copia.ambientes.push(amb);
  }
  return JSON.stringify(copia, null, 2);
}

export { dados };
