// Medir numa foto: escolher, marcar a referência, marcar o contorno. A foto fica só na memória.
import { contornoDaFoto, criarRegua, lerFocal35 } from '../../nucleo/foto.js';
import { cm, digitado, h, ic, n, NBSP, num, prefs, recado, torrada } from '../base.js';
import { campo, confirmar, linhaDeErro } from '../folha.js';
import { botaoIcone, topo } from './comum.js';
import { guardarMedicao } from './medir.js';

const LADO_MAXIMO = 4096; // px: acima disso o canvas falha em alguns aparelhos
const SEGURAR_MS = 200;
const ARRASTO = 8;
const PEGAR = 28;
const LUPA = 132;
const COR = { ref: '#6ea8ff', obj: '#ffcb2e' };
const REFERENCIAS = {
  lado: { nome: 'Só um lado', l: null, a: null },
  a4: { nome: 'Folha A4', l: 0.297, a: 0.21 },
  porta: { nome: 'Porta', l: 0.8, a: 2.1 },
  outro: { nome: 'Outro objeto', l: null, a: null },
};
let trabalho = null; // { foto, tipo, ref, l, a }: sobrevive à troca de tela, não ao fechar o app

// ---------- escolher ----------
export function foto() {
  if (trabalho?.foto) return marcar(trabalho);
  let tipo = trabalho?.tipo ?? 'parede';
  let ref = 'lado';
  const grupo = (nome, titulo, itens, atual, mudar, classe = '') => h(`fieldset.formas${classe}`, null, h('legend', null, titulo),
    itens.map(([v, t]) => h('label', null, h('input', { type: 'radio', name: nome, value: v, checked: v === atual, onchange: () => mudar(v) }), h('span', null, t))));
  const largura = campo('Largura dela (m)', '', { placeholder: '0,80' });
  const altura = campo('Altura dela (m)', '', { placeholder: '2,10' });
  const medidas = h('div.par.c2', null, altura, largura);
  const nomear = (c, t) => { c.firstChild.textContent = t; };
  let anterior = null;
  const dica = h('p.apoio');
  const erro = linhaDeErro();
  const pintar = () => {
    const r = REFERENCIAS[ref];
    medidas.hidden = ref === 'a4';
    if (ref !== anterior) { largura.entrada.value = r.l ? digitado(r.l) : ''; altura.entrada.value = r.a ? digitado(r.a) : ''; anterior = ref; }
    const lado = ref === 'lado';
    nomear(altura, lado ? (tipo === 'parede' ? 'Altura, pé-direito (m)' : 'Comprimento (m)') : 'Altura dela (m)');
    nomear(largura, lado ? 'Largura (m)' : 'Largura dela (m)');
    altura.entrada.placeholder = lado ? 'se souber' : '2,10';
    largura.entrada.placeholder = lado ? 'se souber' : '0,80';
    dica.textContent = lado
      ? `Preencha só a que você sabe. O app calcula a outra. ${tipo === 'parede' ? 'A parede' : 'O piso'} precisa ser um retângulo, com os 4 cantos visíveis na foto.`
      : ref === 'a4'
      ? `Cole a folha ${tipo === 'parede' ? 'na parede' : 'no piso'}, bem lisa, no meio do que vai medir. Para uma parede inteira, uma porta erra bem menos.`
      : ref === 'porta' ? 'A porta precisa estar na mesma parede. Meça a folha dela com a trena e corrija os números.'
        : `Janela, quadro, piso cerâmico: qualquer retângulo ${tipo === 'parede' ? 'na mesma parede' : 'no mesmo piso'}. Quanto maior, melhor.`;
  };
  const lerRef = () => {
    const [l, a] = ref === 'a4' ? [REFERENCIAS.a4.l, REFERENCIAS.a4.a] : [num(largura.entrada.value), num(altura.entrada.value)];
    if (ref === 'lado') {
      const [tl, ta] = [largura.entrada.value.trim(), altura.entrada.value.trim()];
      if ((!l && !a) || (tl && !l) || (ta && !a)) { erro.dizer('Digite pelo menos uma medida em metros. Ex.: 2,60', ta && !a || !tl ? altura.entrada : largura.entrada); return null; }
    } else if (!l || !a) { erro.dizer('Digite largura e altura da referência em metros. Ex.: 0,80', l ? altura.entrada : largura.entrada); return null; }
    if (l > 20 || a > 20) { erro.dizer('Confira a vírgula: a medida está grande demais.', l > 20 ? largura.entrada : altura.entrada); return null; }
    return { l: l || null, a: a || null };
  };
  const pegar = (camera) => () => {
    erro.textContent = '';
    const m = lerRef();
    if (!m) return;
    const entrada = h('input', { type: 'file', accept: 'image/*', capture: camera && 'environment' });
    entrada.onchange = async () => {
      if (!entrada.files[0]) return;
      try {
        trabalho = { foto: await abrirFoto(entrada.files[0]), focal35: lerFocal35(await entrada.files[0].slice(0, 262144).arrayBuffer()), tipo, ref, ...m, pontosRef: [], pontos: [], passo: 'ref' };
        redesenhar();
      } catch { erro.dizer('Não consegui abrir esta foto. Tente outra, em JPG ou PNG.'); }
    };
    entrada.click();
  };
  pintar();
  return h('section.tela', null, topo('Medir por foto', '#/'),
    h('div.rola.pilha', null,
      grupo('tipo', 'O que você vai medir?', [['parede', 'Parede'], ['area', 'Piso']], tipo, (v) => { tipo = v; pintar(); }),
      grupo('ref', 'O que você já sabe o tamanho?', Object.entries(REFERENCIAS).map(([k, r]) => [k, r.nome]), ref, (v) => { ref = v; pintar(); }),
      medidas, dica, erro,
      h('ul.lista', null,
        h('li', null, ic('cam'), h('span', null, 'Pode usar a câmera em 0,5x. Mostre todos os cantos e use a foto inteira, sem cortar.')),
        h('li', null, ic('aten'), h('span', null, 'Mede uma superfície por vez: a parede ou o piso. O que está na frente dela sai errado.')))),
    h('div.pe.col', null,
      h('button.b', { onclick: pegar(true) }, ic('cam'), 'Tirar foto'),
      h('button.b.txt', { onclick: pegar(false) }, 'Escolher da galeria')));
}

const redesenhar = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

async function abrirFoto(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = h('img', { src: url }); // o navegador já aplica a rotação gravada na foto
    await img.decode();
    const k = Math.min(1, LADO_MAXIMO / Math.max(img.naturalWidth, img.naturalHeight));
    const tela = h('canvas');
    tela.width = Math.round(img.naturalWidth * k);
    tela.height = Math.round(img.naturalHeight * k);
    tela.getContext('2d').drawImage(img, 0, 0, tela.width, tela.height);
    return tela;
  } finally { URL.revokeObjectURL(url); }
}

// ---------- marcar ----------
function marcar(t) {
  const { foto: img } = t;
  const lado = t.ref === 'lado'; // a referência já é o que se quer medir
  const imagem = { largura: img.width, altura: img.height, focal35: t.focal35 };
  const imprecisao = Math.max(1, Math.max(img.width, img.height) / 2000);
  const tela = h('canvas', { id: 'tela-foto', tabindex: '0', role: 'application', 'aria-label': 'Foto. Toque para marcar; setas movem o último ponto' });
  const palco = h('div.palco', null, tela);
  const titulo = h('b');
  const texto = h('span');
  const leitura = h('p.leitura', { role: 'status' });
  const desf = botaoIcone('desf', 'Desfazer ponto', () => { atuais().pop(); mudou(); });
  const girar = h('button.b.dois', { onclick: () => { [t.l, t.a] = [t.a, t.l]; t.virou = true; mudou(); } }, 'Trocar os lados');
  const seguir = h('button.b', { onclick: avancar });
  const voltar = h('button.b.dois', { onclick: () => { t.passo = 'ref'; mudou(); } }, 'Referência');
  const g = tela.getContext('2d');
  let v = null; // { k, x, y }: escala e canto da foto na tela
  let regua = null;
  let gesto = null; // { tipo: 'espera' | 'ponto' | 'andar', ... }
  const dedos = new Map();

  const atuais = () => (t.passo === 'ref' ? t.pontosRef : t.pontos);
  const naTela = (p) => [p.x * v.k + v.x, p.y * v.k + v.y];
  const naFoto = (x, y) => ({ x: Math.max(0, Math.min(img.width, (x - v.x) / v.k)), y: Math.max(0, Math.min(img.height, (y - v.y) / v.k)) });
  const local = (e) => { const r = tela.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  function enquadrar() {
    const [W, H] = [palco.clientWidth, palco.clientHeight];
    const k = Math.min(W / img.width, H / img.height);
    v = { k, minimo: k, x: (W - img.width * k) / 2, y: (H - img.height * k) / 2 };
  }
  /** Não deixa a foto fugir da tela. */
  function prender() {
    const [W, H] = [palco.clientWidth, palco.clientHeight];
    v.k = Math.max(v.minimo, Math.min(6, v.k));
    const eixo = (p, tam, area) => (tam <= area ? (area - tam) / 2 : Math.min(area * 0.3, Math.max(area * 0.7 - tam, p)));
    v.x = eixo(v.x, img.width * v.k, W);
    v.y = eixo(v.y, img.height * v.k, H);
  }

  function calcular() {
    regua = null;
    if (t.pontosRef.length !== 4) return '';
    try {
      if (t.ref === 'a4' && !t.virou) { // palpite pela aparência; a pessoa confere pelos números na foto
        const { referencia: [a, b, c, d] } = criarRegua(t.pontosRef, t.l, t.a, imprecisao);
        const larga = Math.hypot(a.x - b.x, a.y - b.y) + Math.hypot(c.x - d.x, c.y - d.y);
        const alta = Math.hypot(b.x - c.x, b.y - c.y) + Math.hypot(d.x - a.x, d.y - a.y);
        if ((larga > alta) !== (t.l > t.a)) [t.l, t.a] = [t.a, t.l];
      }
      regua = criarRegua(t.pontosRef, t.l, t.a, imprecisao, imagem);
      return '';
    } catch (erro) { return recado(erro); }
  }

  function mudou() {
    const problema = calcular();
    const ref = t.passo === 'ref';
    const q = atuais().length;
    const nome = lado ? (t.tipo === 'parede' ? 'parede' : 'área') : t.ref === 'a4' ? 'folha' : 'referência';
    titulo.textContent = ref ? (q < 4 ? `Canto ${q + 1} de 4 da ${nome}` : problema ? 'Confira os cantos' : lado ? 'Pronto, confira os cantos' : 'Os lados estão certos?')
      : q ? `Ponto ${q + 1}` : t.tipo === 'parede' ? 'Agora a parede' : 'Agora o piso';
    texto.textContent = ref ? (q < 4 ? 'Toque no canto. Segure para ajustar com a lupa e use dois dedos para ampliar.' : problema || (lado ? 'Arraste um canto para acertar. Dois dedos ampliam a foto.' : 'Compare os números na foto. Arraste um canto para acertar.'))
      : q < 3 ? 'Toque nos cantos, em ordem. Dois pontos já dão uma medida.' : 'Toque no próximo canto ou em Concluir.';
    girar.hidden = !ref || q < 4 || Boolean(problema);
    voltar.hidden = ref;
    seguir.textContent = ref && !lado ? 'Usar esta referência' : 'Concluir';
    seguir.setAttribute('aria-disabled', String(ref ? !regua : q < 3));
    desf.setAttribute('aria-disabled', String(!q));
    leitura.textContent = '';
    if (lado && regua) {
      const [a, b, c] = regua.referencia;
      const frase = (nomeDoLado, p, r) => { const d = regua.distancia(p, r); return `${nomeDoLado}: ${n(d.valor)}${NBSP}m. Pode errar uns ${cm(Math.max(0.01, d.erro))}`; };
      leitura.textContent = t.l && t.a ? '' : t.l ? frase(t.tipo === 'parede' ? 'Altura' : 'Comprimento', b, c) : frase('Largura', a, b);
    }
    if (!ref && q > 1 && regua) {
      const d = regua.distancia(t.pontos[q - 2], t.pontos[q - 1]);
      leitura.textContent = d ? `Último lado: ${n(d.valor)}${NBSP}m. Pode errar uns ${cm(Math.max(0.01, d.erro))}` : 'Longe demais da referência para medir.';
    }
    desenhar();
  }

  function desenhar() {
    if (!palco.clientWidth) return;
    if (!v) enquadrar();
    const [W, H] = [palco.clientWidth, palco.clientHeight];
    const r = Math.min(devicePixelRatio || 1, 3);
    if (tela.width !== Math.round(W * r) || tela.height !== Math.round(H * r)) { tela.width = Math.round(W * r); tela.height = Math.round(H * r); }
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    g.drawImage(img, v.x, v.y, img.width * v.k, img.height * v.k);
    const ordem = regua?.referencia ?? t.pontosRef;
    contorno(ordem, COR.ref, ordem.length === 4);
    if (t.passo === 'ref' && regua) {
      ordem.forEach((p, i) => etiqueta(p, ordem[(i + 1) % 4], lado ? `${n(i % 2 ? regua.altura : regua.largura)} m` : `${n((i % 2 ? t.a : t.l) * 100, 1)} cm`));
    }
    if (t.passo === 'obj') {
      contorno(t.pontos, COR.obj, t.pontos.length > 2);
      t.pontos.forEach((p, i) => {
        if (i === t.pontos.length - 1 && t.pontos.length < 3) return;
        const q = t.pontos[(i + 1) % t.pontos.length];
        const d = regua?.distancia(p, q);
        if (d) etiqueta(p, q, `${n(d.valor)} m`);
      });
    }
    atuais().forEach((p) => alca(p, t.passo === 'ref' ? COR.ref : COR.obj));
    if (gesto?.tipo === 'ponto') lupa(gesto.p, gesto.y < LUPA + 60 && gesto.x < W / 2 ? W - LUPA - 8 : 8);
  }
  function risco(cor, larg) { g.strokeStyle = '#0c0e10'; g.lineWidth = larg + 3; g.stroke(); g.strokeStyle = cor; g.lineWidth = larg; g.stroke(); }
  function contorno(ps, cor, fecha) {
    if (ps.length < 2) return;
    g.beginPath();
    ps.forEach((p, i) => (i ? g.lineTo(...naTela(p)) : g.moveTo(...naTela(p))));
    if (fecha) g.closePath();
    risco(cor, 2.5);
  }
  function alca(p, cor) {
    const [x, y] = naTela(p);
    g.beginPath(); g.arc(x, y, 9, 0, 7); risco(cor, 2.5);
    g.beginPath(); g.arc(x, y, 1.5, 0, 7); g.fillStyle = cor; g.fill();
  }
  function etiqueta(p, q, s) {
    const [a, b] = [naTela(p), naTela(q)];
    g.font = '600 15px Barlow, sans-serif';
    const larg = g.measureText(s).width + 12;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 24) return;
    const x = Math.max(larg / 2 + 2, Math.min(palco.clientWidth - larg / 2 - 2, (a[0] + b[0]) / 2));
    const y = Math.max(14, Math.min(palco.clientHeight - 14, (a[1] + b[1]) / 2));
    g.fillStyle = '#0c0e10'; g.fillRect(x - larg / 2, y - 12, larg, 24);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y + 1);
  }
  /** Parte da foto ampliada em volta do ponto, longe do dedo. */
  function lupa(p, x) {
    const k = Math.max(v.k * 3, 0.6);
    const meio = LUPA / 2;
    g.save();
    g.beginPath(); g.arc(x + meio, 8 + meio, meio, 0, 7); g.fillStyle = '#0c0e10'; g.fill(); g.clip();
    g.drawImage(img, x + meio - p.x * k, 8 + meio - p.y * k, img.width * k, img.height * k);
    g.beginPath(); g.moveTo(x, 8 + meio); g.lineTo(x + LUPA, 8 + meio); g.moveTo(x + meio, 8); g.lineTo(x + meio, 8 + LUPA); risco('#fff', 1);
    g.restore();
    g.beginPath(); g.arc(x + meio, 8 + meio, meio, 0, 7); risco('#fff', 2);
  }

  // ---------- gestos ----------
  const cheio = () => t.passo === 'ref' && t.pontosRef.length === 4;
  function criar(x, y) {
    if (cheio()) return null;
    const p = naFoto(x, y);
    atuais().push(p);
    return p;
  }
  function pegar(p, x, y) { gesto = { tipo: 'ponto', p, x, y, dx: p.x - (x - v.x) / v.k, dy: p.y - (y - v.y) / v.k }; }
  tela.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const [x, y] = local(e);
    dedos.set(e.pointerId, [x, y]);
    tela.setPointerCapture(e.pointerId);
    clearTimeout(gesto?.relogio);
    if (dedos.size === 2) {
      if (gesto?.novo) { atuais().splice(atuais().indexOf(gesto.p), 1); mudou(); } // era uma pinça começando
      gesto = { tipo: 'pinca' };
      return;
    }
    if (dedos.size > 2) return;
    const perto = atuais().map((p) => { const q = naTela(p); return { p, d: Math.hypot(q[0] - x, q[1] - y) }; })
      .filter((o) => o.d < PEGAR).sort((a, b) => a.d - b.d)[0];
    if (perto) { pegar(perto.p, x, y); desenhar(); return; }
    gesto = { tipo: 'espera', x, y };
    gesto.relogio = setTimeout(() => {
      const p = criar(x, y);
      if (!p) return;
      pegar(p, x, y);
      gesto.novo = true;
      mudou();
    }, SEGURAR_MS);
  });
  tela.addEventListener('pointermove', (e) => {
    const antes = dedos.get(e.pointerId);
    if (!antes || !gesto) return;
    const [x, y] = local(e);
    if (gesto.tipo === 'pinca' && dedos.size === 2) {
      const [, outro] = [...dedos].find(([id]) => id !== e.pointerId);
      const f = Math.hypot(x - outro[0], y - outro[1]) / Math.max(1, Math.hypot(antes[0] - outro[0], antes[1] - outro[1]));
      const [mx, my] = [(antes[0] + outro[0]) / 2, (antes[1] + outro[1]) / 2];
      const [nx, ny] = [(x + outro[0]) / 2, (y + outro[1]) / 2];
      const k = Math.max(v.minimo, Math.min(6, v.k * f));
      v.x = nx - ((mx - v.x) / v.k) * k;
      v.y = ny - ((my - v.y) / v.k) * k;
      v.k = k;
      prender();
    } else if (gesto.tipo === 'espera') {
      if (Math.hypot(x - gesto.x, y - gesto.y) < ARRASTO) return;
      clearTimeout(gesto.relogio);
      gesto = { tipo: 'andar' };
    } else if (gesto.tipo === 'andar') {
      v.x += x - antes[0];
      v.y += y - antes[1];
      prender();
    } else if (gesto.tipo === 'ponto') {
      Object.assign(gesto, { x, y });
      Object.assign(gesto.p, naFoto(x + gesto.dx * v.k, y + gesto.dy * v.k));
      dedos.set(e.pointerId, [x, y]);
      mudou();
      return;
    }
    dedos.set(e.pointerId, [x, y]);
    desenhar();
  });
  const soltar = (e, cancelado) => {
    if (!dedos.delete(e.pointerId)) return;
    const f = gesto;
    clearTimeout(f?.relogio);
    if (dedos.size) { gesto = { tipo: 'pinca' }; return; }
    gesto = null;
    if (!cancelado && f?.tipo === 'espera') criar(f.x, f.y);
    mudou();
  };
  tela.addEventListener('pointerup', (e) => soltar(e, false));
  tela.addEventListener('pointercancel', (e) => soltar(e, true));
  tela.addEventListener('contextmenu', (e) => e.preventDefault());
  tela.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const p = atuais().at(-1);
    if (!d || !p) return;
    e.preventDefault();
    p.x = Math.max(0, Math.min(img.width, p.x + d[0]));
    p.y = Math.max(0, Math.min(img.height, p.y + d[1]));
    mudou();
  });

  async function avancar() {
    if (seguir.getAttribute('aria-disabled') === 'true' || seguir.disabled) return;
    if (t.passo === 'ref' && !lado) { t.passo = 'obj'; mudou(); return; }
    let r;
    try { r = contornoDaFoto(regua, lado ? regua.referencia : t.pontos); } catch (erro) { torrada(recado(erro)); return; }
    seguir.disabled = true;
    trabalho = null;
    await guardarMedicao({ metodo: 'foto', tipo: t.tipo, cantos: r.cantos, peDireito: null, margem: Math.max(0.01, r.margem) });
  }
  const sair = () => {
    const largar = () => { trabalho = null; redesenhar(); };
    if (!t.pontosRef.length) { largar(); return; }
    confirmar({ titulo: 'Trocar de foto?', texto: 'Os pontos marcados nesta foto serão perdidos.', sim: 'Trocar de foto', fazer: largar });
  };

  const observador = new ResizeObserver(() => { v = null; desenhar(); });
  const el = h('section.tela.marcar-foto', null,
    h('header.topo', null, botaoIcone('v', 'Voltar e trocar de foto', sair), h('h1', { tabindex: '-1' }, 'Medir por foto'), desf),
    h('div.guia', { role: 'status' }, titulo, texto), palco,
    h('div.pe.col', null, leitura, h('div.par.dupla', null, voltar, girar, seguir)));
  el.aoMostrar = () => { mudou(); observador.observe(palco); document.fonts?.ready.then(desenhar); };
  el.aoSair = () => { observador.disconnect(); clearTimeout(gesto?.relogio); };
  return el;
}

export function novaFoto() {
  trabalho = null;
  prefs.apagar('continuar');
  location.hash = '#/foto';
}
