// Um ambiente aberto: histórico para desfazer, gravação e as três abas.
import { h, ic, prefs, recado, torrada } from '../base.js';
import { conferir, copiar, semLugar } from '../edicao.js';
import { carregar, dados, esquecer, estado, gravarAgora, salvar } from '../estado.js';
import { folhaExportar } from '../arquivos.js';
import { abrirFolha, confirmar } from '../folha.js';
import { botaoIcone, folhaNome } from './comum.js';
import { planta } from './planta.js';
import { medidas } from './medidas.js';
import { materiais } from './materiais.js';

const historicos = new Map(); // id -> versões anteriores, só enquanto o app está aberto
const LIMITE = 60;
let solto = null; // id do ambiente destrancado: um de cada vez, e só até sair dele

export function telaAmbiente(id, aba) {
  const amb = estado.projetos.flatMap((p) => p.ambientes).find((a) => a.id === id);
  if (!amb) return null;
  amb.moveis ??= [];
  amb.aberturas ??= [];
  amb.trena ??= null;
  estado.ambiente = amb;
  prefs.gravar('projeto', amb.projetoId);
  if (solto !== id) solto = null;
  const historico = historicos.get(id) ?? [];
  historicos.set(id, historico);
  let tela;

  const aplicar = (novo) => {
    for (const k of Object.keys(amb)) delete amb[k];
    Object.assign(amb, novo);
    salvar(amb);
  };

  /**
   * Muda a planta por uma cópia: se o núcleo recusar, nada acontece e o erro sobe para quem chamou.
   * Uma chamada é um passo de desfazer. Se porta ou janela deixar de caber, a pessoa decide.
   */
  const mudar = (fazer, aviso = null) => {
    const novo = copiar(amb);
    fazer(novo);
    const fora = semLugar(novo);
    const valer = () => {
      conferir(novo);
      const perdeu = amb.trena && !novo.trena;
      historico.push(JSON.stringify(amb));
      if (historico.length > LIMITE) historico.shift();
      aplicar(novo);
      refazer();
      const recados = [perdeu && 'A parede medida com a trena mudou: a planta voltou a ser estimativa.', aviso].filter(Boolean);
      if (recados.length) torrada(recados.join(' '));
    };
    if (!fora.length) { valer(); return; }
    novo.aberturas = novo.aberturas.filter((ab) => !fora.includes(ab));
    conferir(novo); // o resto da mudança precisa valer antes de perguntar
    const quais = fora.map((ab) => `${ab.tipo} da parede ${ab.parede + 1}`).join(', ');
    // Fora do clique atual: a folha que pediu a mudança fecha antes de esta abrir.
    queueMicrotask(() => abrirFolha((fechar) => [
      h('h2', null, fora.length === 1 ? 'Uma abertura não cabe mais' : 'Há aberturas que não cabem mais'),
      h('p', null, `Com esta mudança não sobra lugar para: ${quais}. O app não muda sozinho o tamanho que você digitou.`),
      h('button.b', { onclick: () => { fechar(); valer(); } }, fora.length === 1 ? 'Tirar a abertura e mudar' : 'Tirar as aberturas e mudar'),
      h('button.b.txt', { onclick: () => { fechar(); refazer(); } }, 'Deixar como estava'),
    ], { aoFechar: () => refazer() }));
  };

  const desfazer = () => {
    const antes = historico.pop();
    if (!antes) { torrada('Nada para desfazer.'); return; }
    const { nome, observacao } = amb; // desfazer é da planta: não mexe no que foi escrito
    aplicar({ ...JSON.parse(antes), nome, observacao });
    refazer();
  };

  const renomear = () => folhaNome({
    titulo: 'Que ambiente é este?',
    valor: amb.nome,
    sugestoes: {
      parede: ['Parede do quarto', 'Parede da cozinha', 'Parede da sala', 'Vão do armário'], area: ['Garagem', 'Varanda', 'Quintal', 'Calçada'],
    }[amb.tipo] ?? ['Sala', 'Quarto', 'Cozinha', 'Banheiro', 'Corredor', 'Varanda'],
    salvar: (nome) => { amb.nome = nome; salvar(amb); refazer(); },
  });
  const excluir = () => confirmar({
    titulo: `Excluir ${amb.nome}?`,
    texto: 'A planta, as medidas e a observação serão apagadas deste aparelho. Não dá para desfazer.',
    sim: 'Excluir ambiente',
    fazer: async () => {
      try {
        await gravarAgora();
        await dados.excluirAmbiente(amb.id);
        esquecer(amb.id);
        historicos.delete(amb.id);
        await carregar();
        location.replace('#/');
      } catch (erro) { torrada(recado(erro)); }
    },
  });
  const menu = () => abrirFolha((fechar) => [
    h('h2', null, amb.nome),
    h('div', null,
      h('button.op', { onclick: renomear }, ic('editar'), h('b', null, 'Renomear')),
      h('button.op', { onclick: excluir }, ic('lixo'), h('b', null, 'Excluir ambiente'))),
  ], { sair: 'Fechar' });

  const trancar = (sim) => {
    solto = sim ? null : id;
    refazer();
    torrada(sim ? 'Trancado.' : 'Destrancado. Ele tranca sozinho quando você sair.');
  };
  const acoes = {
    amb, mudar, desfazer, trancar,
    trancado: () => solto !== id,
    cadeado: () => (solto === id ? botaoIcone('aberto', 'Trancar', () => trancar(true)) : botaoIcone('cadeado', 'Destrancar para ajustar', () => trancar(false))),
    temHistorico: () => historico.length > 0,
    salvar: () => salvar(amb),
    exportar: () => botaoIcone('exp', 'Exportar', () => folhaExportar(amb)),
    menu: () => botaoIcone('menu', 'Mais opções do ambiente', menu),
  };
  const montar = { planta, medidas, materiais }[aba] ?? planta;
  const casca = h('div.casca');
  const refazer = () => {
    if (tela?.atualizar) { tela.atualizar(); return; }
    const rolagem = casca.querySelector('.rola')?.scrollTop ?? 0;
    tela = montar(acoes);
    casca.replaceChildren(tela);
    const rola = casca.querySelector('.rola');
    if (rola) rola.scrollTop = rolagem;
    if (casca.isConnected) tela.aoMostrar?.();
  };
  refazer();
  casca.aoMostrar = () => {
    tela.aoMostrar?.();
    if (prefs.ler('batizar') === amb.id) { prefs.apagar('batizar'); renomear(); }
  };
  casca.aoSair = () => {
    if (!location.hash.startsWith(`#/a/${id}/`)) solto = null; // trocar de aba não é sair
    tela.aoSair?.();
    gravarAgora();
  };
  return casca;
}
