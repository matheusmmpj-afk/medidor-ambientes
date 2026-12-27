// Antes e depois da câmera: escolha do método, preparo, digitação, estados de erro e gravação.
import { area, paredeDeFrente, retangulo } from '../../nucleo/geometria.js';
import { novoId } from '../../nucleo/modelo.js';
import { $, h, ic, n, NBSP, num, plural, prefs, recado, s } from '../base.js';
import { abrirAR, arDisponivel } from '../camera/ar.js';
import { abrirMira } from '../camera/mira.js';
import { avisarFalha, carregar, dados, estado, projetoDeDestino, salvar } from '../estado.js';
import { deitar } from '../edicao.js';
import { abrirFolha, botaoFechar, campo, linhaDeErro } from '../folha.js';
import { topo } from './comum.js';

const LOJA = 'https://play.google.com/store/apps/details?id=com.google.ar.core';
let metodo = null; // 'ar' | 'mira', escolhido para a próxima medição
let temAR = false;
let tipo = 'comodo'; // o que medir
const TIPOS = [['comodo', 'Cômodo'], ['area', 'Área de piso'], ['parede', 'Parede']];
const EXPLICA = {
  comodo: 'Sala, quarto, cozinha: piso, paredes e pé-direito.',
  area: 'Garagem, varanda, quintal: só o piso, mesmo sem parede em volta.',
  parede: 'Largura e altura, para armário, painel ou revestimento.',
};
/** Escolha do que medir. `mudou` redesenha o que depende dela. */
function escolhaDeTipo(mudou) {
  const explica = h('p.apoio', null, EXPLICA[tipo]);
  return h('div', null, h('fieldset.formas.tres', null, h('legend', null, 'O que você vai medir?'),
    TIPOS.map(([v, t]) => h('label', null, h('input', { type: 'radio', name: 'tipo', value: v, checked: v === tipo, onchange: () => { tipo = v; explica.textContent = EXPLICA[v]; mudou(); } }), h('span', null, t)))), explica);
}
let camera = null; // { fechar } enquanto a câmera está aberta
let abrindo = false;

export async function conferirAR() {
  temAR = await arDisponivel();
  return temAR;
}
/** Volta para a escolha automática: AR quando o aparelho oferece, senão a mira. */
export const metodoPreferido = () => { metodo = null; tipo = 'comodo'; };
const celular = () => matchMedia('(any-pointer:coarse)').matches || navigator.userAgentData?.mobile === true;
const ir = (rota) => location.replace(`#/${rota}`);

/** A pessoa saiu pela navegação do navegador: para tudo e guarda o que marcou. */
export async function largarCamera() {
  const c = camera;
  camera = null;
  await c?.fechar();
}
export const cameraAberta = () => Boolean(camera) || abrindo;

// ---------- preparo ----------
export function preparo() {
  if (!temAR && !celular()) return estadoDe('computador');
  const usar = metodo ?? (temAR ? 'ar' : 'mira');
  if (usar === 'ar' && !temAR) return estadoDe('semar');
  const rascunho = prefs.ler('rascunho');
  const continuar = prefs.ler('continuar') === true && rascunho?.cantos?.length >= 2 ? rascunho : null;
  if (continuar) tipo = continuar.tipo ?? 'comodo';
  const ar = usar === 'ar';
  const passos = h('span');
  const explicar = () => {
    passos.textContent = tipo === 'parede' ? 'Toque nas duas pontas da parede, no piso, e depois no alto dela. Segure o dedo para ajustar.'
      : tipo === 'area' ? 'Ande em volta e toque na tela em cima de cada ponta da área, em ordem. Segure o dedo para ajustar.'
        : 'Ande pelo cômodo e toque na tela em cima de cada canto do piso, em ordem. Segure o dedo para ajustar.';
  };
  explicar();
  const altura = { v: Math.min(1.9, Math.max(0.8, continuar?.altura ?? prefs.ler('altura', 1.4))) };
  const erro = linhaDeErro();
  const abrir = h('button.b', { id: 'abrir', onclick: () => abrirCamera(ar ? 'ar' : 'mira', altura.v, continuar, abrir) }, 'Abrir a câmera');
  const saida = h('output', { 'aria-labelledby': 'ha' }, `${n(altura.v)}${NBSP}m`);
  const cota = s('text.t', { x: 162, y: 158 }, `${n(altura.v)} m`);
  const passo = (d) => () => {
    altura.v = Math.round(Math.min(1.9, Math.max(0.8, altura.v + d)) * 100) / 100;
    saida.textContent = `${n(altura.v)}${NBSP}m`;
    cota.textContent = `${n(altura.v)} m`;
    prefs.gravar('altura', altura.v);
  };
  const item = (icone, t) => h('li', null, ic(icone), h('span', null, t));
  return h('section.tela.preparo', null, topo(ar ? 'Medir com a câmera' : 'Medir pela mira', '#/'),
    h('div.rola.pilha', null,
      continuar && h('p.faixa.solta', null, `Você vai marcar de novo os cantos 1 e 2, e o app recoloca os ${continuar.cantos.length}.`),
      !continuar && escolhaDeTipo(explicar),
      ar ? figuraAR() : figuraMira(cota),
      ar ? h('ul.lista', null,
        item('cubo', 'Acenda a luz e chegue perto de cada canto. Piso liso ou escuro demora mais a ser reconhecido.'),
        h('li', null, ic('alvo'), passos))
        : [h('div', null, h('h2', { id: 'ha' }, 'Altura do celular até o piso'),
          h('p.apoio', null, 'Não é a sua altura. Se der, confira com a trena: 5 cm de erro aqui mudam tudo em cerca de 4%.'),
          h('div.passo', null,
            h('button.ic', { 'aria-label': 'Diminuir 5 centímetros', onclick: passo(-0.05) }, ic('menos')), saida,
            h('button.ic', { 'aria-label': 'Aumentar 5 centímetros', onclick: passo(0.05) }, ic('mais')))),
        h('ul.lista', null,
          item('alvo', 'Fique onde veja todos os cantos. Gire o corpo mantendo o celular sobre o mesmo ponto do piso, sem esticar o braço.'),
          item('trena', 'Até 3 m funciona melhor. Cômodo maior pede realidade aumentada ou trena.'))],
      erro),
    h('div.pe.col', null,
      h('p.apoio.privado', null, ic('cam'), h('span', null, ar
        ? 'O Chrome vai pedir a câmera e o mapa do ambiente. Nenhuma imagem é gravada ou enviada.'
        : 'O navegador vai pedir a câmera e o sensor de movimento. Nenhuma imagem é gravada ou enviada.')),
      abrir, h('button.b.txt', { onclick: folhaMetodo }, 'Medir de outro jeito')));
}

const redesenhar = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

function folhaMetodo() {
  const op = (icone, t, d, fazer) => h('button.op', { onclick: fazer }, ic(icone), h('span', null, h('b', null, t), h('span.apoio', null, d)));
  const usar = (m, fechar) => () => { metodo = m; fechar(); redesenhar(); };
  abrirFolha((fechar) => [
    h('h2', null, 'Como você quer medir?'),
    h('div', null,
      op('cubo', 'Realidade aumentada', 'Ande pelo cômodo e marque cada canto de perto.', usar('ar', fechar)),
      op('alvo', 'Mira', 'Fique parado e aponte para os cantos. Para quando a realidade aumentada não acha o piso.', usar('mira', fechar)),
      op('planta', 'Foto', 'Tire uma foto e toque nos cantos. Basta saber uma medida.', () => { fechar(); location.hash = '#/foto'; }),
      op('trena', 'Digitar', 'Você já tem as medidas da trena.', () => { fechar(); location.hash = '#/manual'; })),
    botaoFechar(fechar),
  ]);
}

async function abrirCamera(modo, altura, rascunho, botao) {
  if (abrindo || camera) return;
  abrindo = true;
  botao.disabled = true;
  botao.textContent = 'Abrindo a câmera';
  prefs.apagar('continuar');
  const raiz = $('#camera');
  const retomar = rascunho?.cantos ?? null;
  const fim = (rota) => { camera = null; ir(rota); };
  const comum = {
    raiz, altura, retomar, tipo,
    aoConcluir: (r) => { camera = null; guardarMedicao(r); },
    aoSair: ({ apagar }) => { if (apagar) prefs.apagar('rascunho'); fim(''); },
  };
  try {
    camera = modo === 'ar'
      ? await abrirAR({
        ...comum,
        aoUsarMira: () => { metodo = 'mira'; fim('medir'); },
        aoInterromper: () => fim(prefs.ler('rascunho')?.cantos?.length ? 'interrompida' : 'medir'),
      })
      : await abrirMira({ ...comum, aoFalhar: (tela) => fim(`aviso/${tela}`) });
    if (!retomar) prefs.apagar('rascunho');
    // Se a pessoa saiu enquanto a permissão aparecia, a câmera não pode ficar ligada.
    if (location.hash !== '#/medir') { abrindo = false; await largarCamera(); return; }
    ir('camera');
  } catch (erro) {
    if (erro.tela) ir(`aviso/${erro.tela}`);
  } finally {
    abrindo = false;
    if (botao.isConnected) { botao.disabled = false; botao.textContent = 'Abrir a câmera'; }
  }
}

// ---------- gravação ----------
/** Grava o ambiente novo e abre a planta. Se o banco falhar, a planta abre do mesmo jeito, com aviso. */
export async function guardarMedicao({ metodo: como, tipo: qual = 'comodo', cantos, peDireito, fecho = null, calibrado = false, margem = null, nome = null, id = null, seguir = true }) {
  const agora = new Date().toISOString();
  const novo = {
    id: novoId(), projetoId: null, nome: 'Ambiente', criadoEm: agora, alteradoEm: agora, metodo: como, tipo: qual, cantos, peDireito,
    aberturas: [], calibrado, trena: null, fecho, margem, observacao: '', moveis: [],
  };
  // Área da foto medida de novo: atualiza a mesma, com o nome, os móveis e as anotações que ela tinha.
  const antiga = id && estado.projetos.flatMap((p) => p.ambientes).find((a) => a.id === id);
  if (antiga) {
    Object.assign(novo, { ...antiga, nome: nome ?? antiga.nome, cantos, margem, alteradoEm: agora, calibrado: false, trena: null });
    salvar(Object.assign(antiga, novo));
    if (seguir) ir(`a/${novo.id}/planta`);
    return novo.id;
  }
  const nomear = (lista) => {
    const usados = new Set(lista.map((a) => a.nome));
    if (nome && !usados.has(nome)) { novo.nome = nome; return; }
    const base = nome ?? (qual === 'parede' ? 'Parede' : qual === 'area' ? 'Área' : qual === 'canteiro' ? 'Canteiro' : 'Ambiente');
    let i = lista.length + 1;
    while (usados.has(`${base} ${i}`)) i += 1;
    novo.nome = `${base} ${i}`;
  };
  try {
    const projeto = await projetoDeDestino();
    novo.projetoId = projeto.id;
    nomear(await dados.listarAmbientes(projeto.id));
    await dados.salvarAmbiente(novo);
    await carregar();
    navigator.storage?.persist?.().catch(() => {});
    prefs.apagar('rascunho');
  } catch (erro) {
    if (!estado.projetos.length) {
      const p = { id: novoId(), nome: 'Meu projeto', criadoEm: agora, alteradoEm: agora };
      estado.projetos.push({ projeto: p, ambientes: [], naoGravado: true });
    }
    const dono = estado.projetos.find((p) => p.projeto.id === novo.projetoId) ?? estado.projetos[0];
    novo.projetoId = dono.projeto.id;
    nomear(dono.ambientes);
    dono.ambientes.push(novo);
    salvar(novo);
    avisarFalha(erro);
  }
  if (!nome) prefs.gravar('batizar', novo.id);
  if (seguir) ir(`a/${novo.id}/planta`);
  return novo.id;
}

// ---------- digitar ----------
export function manual() {
  let forma = 'reto';
  const largura = campo('Largura (m)', '', { placeholder: '3,50' });
  const comprimento = campo('Comprimento (m)', '', { placeholder: '4,20' });
  const rl = campo('Largura do recorte (m)', '', { placeholder: '1,50' });
  const rc = campo('Comprimento do recorte (m)', '', { placeholder: '1,60' });
  const alto = campo('Pé-direito (m), opcional', '', { placeholder: '2,60' });
  const erro = linhaDeErro();
  const recorte = h('div.par.c2', { hidden: true }, rl, rc);
  const segunda = $('span', comprimento) ?? comprimento.firstChild;
  const rodape = h('p.apoio', null, 'Outros formatos você ajusta depois na planta: toque numa parede para pôr um canto e arraste.');
  const figura = h('div.forma');
  const desenhar = () => {
    const frente = tipo === 'parede';
    if (frente) forma = 'reto';
    comprimento.entrada.placeholder = frente ? '2,60' : '4,20';
    segunda.textContent = frente ? 'Altura (m)' : 'Comprimento (m)';
    formatos.hidden = frente;
    rodape.hidden = frente;
    alto.hidden = tipo !== 'comodo';
    recorte.hidden = forma !== 'ele';
    figura.replaceChildren(s('svg', { viewBox: '0 0 200 120', role: 'img', 'aria-label': frente ? 'Parede vista de frente' : forma === 'ele' ? 'Planta em L: o recorte fica no canto de cima, à direita' : 'Planta retangular' },
      s('path.muro', { d: forma === 'ele' ? 'M40 10H110V50H160V110H40Z' : 'M40 10H160V110H40Z' }),
      forma === 'ele' && s('path.recorte', { d: 'M110 10H160V50' }),
      forma === 'ele' && s('text', { x: 135, y: 32 }, 'recorte')));
  };
  const opcao = (v, t) => h('label', null, h('input', { type: 'radio', name: 'forma', value: v, checked: v === forma, onchange: () => { forma = v; desenhar(); } }), h('span', null, t));
  const formatos = h('fieldset.formas', null, h('legend', null, 'Formato'), opcao('reto', 'Retângulo'), opcao('ele', 'Em L'));
  desenhar();

  const medida = (c, nome, limite = 50) => {
    const v = num(c.entrada.value);
    c.entrada.removeAttribute('aria-invalid');
    if (!v) { erro.dizer(`Digite ${nome} em metros. Ex.: ${c.entrada.placeholder}`, c.entrada); return null; }
    if (v > limite) { erro.dizer(`${c.entrada.value} m é grande demais. Confira a vírgula.`, c.entrada); return null; }
    return v;
  };
  const criar = async (e) => {
    e.preventDefault();
    erro.textContent = '';
    const w = medida(largura, 'a largura'); if (!w) return;
    const c = medida(comprimento, tipo === 'parede' ? 'a altura' : 'o comprimento'); if (!c) return;
    let peDireito = null;
    if (tipo === 'comodo' && alto.entrada.value.trim()) { peDireito = medida(alto, 'o pé-direito', 12); if (!peDireito) return; }
    let cantos;
    try {
      cantos = tipo === 'parede' ? paredeDeFrente(w, c) : retangulo(w, c);
      if (forma === 'ele') {
        const a = medida(rl, 'a largura do recorte'); if (!a) return;
        const b = medida(rc, 'o comprimento do recorte'); if (!b) return;
        if (a >= w || b >= c) { erro.dizer('O recorte precisa ser menor que o cômodo.', a >= w ? rl.entrada : rc.entrada); return; }
        cantos.splice(2, 1, { x: w, y: c - b }, { x: w - a, y: c - b }, { x: w - a, y: c });
      }
      area(cantos);
    } catch (falha) { erro.dizer(recado(falha)); return; }
    const botao = $('.pe .b', e.target);
    botao.disabled = true;
    await guardarMedicao({ metodo: 'manual', tipo, cantos, peDireito, calibrado: true });
  };
  return h('form.tela', { onsubmit: criar, novalidate: true }, topo('Digitar medidas', '#/'),
    h('div.rola.pilha', null,
      escolhaDeTipo(desenhar), formatos,
      figura,
      h('div.par.c2', null, largura, comprimento), recorte, alto, erro,
      rodape),
    h('div.pe', null, h('button.b', { type: 'submit' }, 'Criar planta')));
}

// ---------- interrompida ----------
export function interrompida() {
  const r = prefs.ler('rascunho');
  if (!r?.cantos?.length) return null;
  const q = r.cantos.length;
  let fecha = false;
  try { fecha = area(r.cantos) > 0; } catch { /* menos de 3 cantos ou paredes cruzadas */ }
  return h('section.tela', null, topo('Medir ambiente', '#/'),
    h('div.estado', null, icone('cam'), h('h2.titulo', null, 'A medição foi interrompida'),
      h('p', null, `${plural(q, 'canto está guardado', 'cantos estão guardados')}. `,
        q >= 2 ? 'Para continuar, você marca de novo os cantos 1 e 2 e o app recoloca os outros.' : 'Com um canto só não dá para continuar: comece de novo.')),
    h('div.pe.col', null,
      q >= 2 && h('button.b', { onclick: () => { metodo = r.metodo; prefs.gravar('continuar', true); location.hash = '#/medir'; } }, 'Continuar de onde parei'),
      fecha && h('button.b.dois', { onclick: () => guardarMedicao({ metodo: r.metodo, tipo: r.tipo, cantos: deitar(r.cantos), peDireito: null }) }, 'Usar os cantos marcados'),
      h(q >= 2 ? 'button.b.txt' : 'button.b', { onclick: () => { prefs.apagar('rascunho'); prefs.apagar('continuar'); metodo = r.metodo; tipo = r.tipo ?? 'comodo'; location.hash = '#/medir'; } }, 'Recomeçar')));
}

// ---------- estados ----------
const icone = (nome) => { const i = ic(nome); i.setAttribute('class', 'i grande-icone'); return i; };
const mira = { texto: 'Medir pela mira', fazer: () => { metodo = 'mira'; location.hash = '#/medir'; redesenhar(); } };
const digitar = { texto: 'Digitar as medidas', fazer: () => { location.hash = '#/manual'; } };
const denovo = { texto: 'Tentar de novo', fazer: () => { location.hash = '#/medir'; } };
const ESTADOS = {
  negada: ['cam', 'A câmera está bloqueada', 'Toque no ícone ao lado do endereço do site, abra Permissões e libere a câmera. Depois volte aqui.', denovo, digitar],
  ocupada: ['cam', 'A câmera não respondeu', 'Outro aplicativo pode estar usando a câmera. Feche-o e tente de novo.', denovo, digitar],
  semcamera: ['cam', 'Não achei uma câmera', 'Este aparelho não tem câmera disponível para o navegador.', digitar],
  arfalhou: ['cubo', 'A realidade aumentada não abriu', 'Pode faltar o app gratuito Google Play Services para RA, ou ele precisa de atualização. Se a loja não mostrar o app, meça pela mira.', mira, 'loja', digitar],
  semcamada: ['cubo', 'A realidade aumentada abriu sem os botões', 'Este navegador não mostra os botões por cima da câmera. Atualize o Chrome ou meça pela mira.', mira, digitar],
  semar: ['cubo', 'Este aparelho não abre realidade aumentada', 'Sem problema: dá para medir pela mira. Você informa a altura do celular e aponta para os cantos sem sair do lugar.', mira, digitar],
  sensornegado: ['alvo', 'O sensor de movimento está bloqueado', 'A mira usa a inclinação do celular. Toque no ícone ao lado do endereço do site, abra Permissões e libere os sensores de movimento.', denovo, digitar],
  semsensor: ['alvo', 'Sem sensor de direção', 'A mira depende dele, e este aparelho não enviou leitura. Use uma trena e digite as medidas.', digitar, denovo],
  computador: ['cam', 'Para usar a câmera, abra no celular', 'No computador você digita as medidas, ajusta a planta e calcula o material.', digitar],
};

export function estadoDe(nome) {
  if (!Object.hasOwn(ESTADOS, nome)) return null;
  const [i, titulo, texto, ...botoes] = ESTADOS[nome];
  const el = h('section.tela', { 'data-estado': nome }, topo('Medir ambiente', '#/'),
    h('div.estado', null, icone(i), h('h2.titulo', null, titulo), h('p', null, texto)),
    h('div.pe.col', null, botoes.map((b, k) => (b === 'loja'
      ? h('a.b.dois', { href: LOJA, target: '_blank', rel: 'noopener' }, 'Ver na Play Store')
      : h(k ? 'button.b.txt' : 'button.b', { onclick: b.fazer }, b.texto)))));
  return el;
}

// ---------- figuras ----------
function figuraMira(cota) {
  return s('svg.fig', { viewBox: '0 0 358 220', role: 'img', 'aria-label': 'Pessoa parada, celular na altura do peito, apontando para o canto do piso' },
    s('path.f-tinta-l5', { d: 'M20 196H338V16' }),
    s('g.f-tinta', null, s('circle', { cx: 96, cy: 50, r: 15 }), s('path', { d: 'M80 74h32l4 52-8 4 4 66H98l-3-56-3 56H78l2-66z' })),
    s('path.f-braco', { d: 'M108 84l22 8' }), s('rect.f-acao', { x: 129, y: 78, width: 7, height: 24, rx: 2, transform: 'rotate(14 132 90)' }),
    s('path.f-raio', { d: 'M140 92L334 192' }), s('circle.f-acao', { cx: 335, cy: 193, r: 7 }),
    s('path.f-tinta-l1', { d: 'M150 100V190M143 100h14M143 190h14' }), s('rect.f-fundo', { x: 158, y: 140, width: 62, height: 26 }), cota);
}
function figuraAR() {
  return s('svg.fig', { viewBox: '0 0 358 220', role: 'img', 'aria-label': 'Cômodo visto em perspectiva, com cantos marcados no piso e a medida da parede' },
    s('path.f-s2', { d: 'M20 30L118 60V136L20 206z' }), s('path.f-s1', { d: 'M118 60H276V136H118z' }), s('path.f-s2', { d: 'M276 60L340 40V182L276 136z' }),
    s('path.f-suave', { d: 'M20 206L118 136H276L340 182V216H20z' }),
    s('path.f-acao-l4', { d: 'M118 136H276' }), s('path.f-acao-l4', { d: 'M118 136L62 176' }), s('path.f-acao-l4.f-trac', { d: 'M276 136L316 165' }),
    s('g.f-acao', null, [[62, 176], [118, 136], [276, 136]].map(([cx, cy]) => s('circle', { cx, cy, r: 7 }))),
    s('ellipse.f-anel', { cx: 318, cy: 166, rx: 18, ry: 9 }), s('rect.f-tinta', { x: 164, y: 146, width: 66, height: 28, rx: 2 }),
    s('text.f-placa', { x: 197, y: 165 }, '3,2 m'));
}
