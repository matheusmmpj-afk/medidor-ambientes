// Medir por foto. Aqui: escolher a foto e medir parede à mão (referência e contorno). O caminho normal,
// em que o app reconhece tudo, fica em auto.js; marcar o piso à mão, em piso.js.
// A foto fica só na memória.
import { contornoDaFoto, criarRegua, lerFocal35 } from '../../nucleo/foto.js';
import { cm, digitado, h, ic, n, NBSP, num, prefs, recado, torrada } from '../base.js';
import { campo, confirmar, linhaDeErro } from '../folha.js';
import { quadro } from '../quadro.js';
import { medirSozinho, paraMarcarAMao, trabalhoAutomatico } from './auto.js';
import { botaoIcone, topo } from './comum.js';
import { guardarMedicao } from './medir.js';
import { marcarPiso, trabalhoDePiso } from './piso.js';

const LADO_MAXIMO = 4096; // px: acima disso o canvas falha em alguns aparelhos
const COR = { ref: '#6ea8ff', obj: '#ffcb2e' };
const REFERENCIAS = {
  lado: { nome: 'Só um lado', l: null, a: null },
  a4: { nome: 'Folha A4', l: 0.297, a: 0.21 },
  porta: { nome: 'Porta', l: 0.8, a: 2.1 },
  outro: { nome: 'Outro objeto', l: null, a: null },
};
let modo = 'auto'; // vale até fechar o app: trocar de foto não volta ao começo
let ultimo = null; // piso já gravado: dá para voltar à foto e mudar de ideia
let trabalho = null; // { foto, tipo, ref, l, a }: sobrevive à troca de tela, não ao fechar o app

// ---------- escolher ----------
export function foto() {
  const pronto = () => { ultimo = trabalho; trabalho = null; };
  if (trabalho?.tipo === 'auto') {
    return medirSozinho(trabalho, {
      largar, pronto, redesenhar, abrir: pedirFoto,
      aMao: (t) => { trabalho = trabalhoDePiso({ foto: t.fotos[0].foto, focal35: t.fotos[0].focal35 }, paraMarcarAMao(t)); redesenhar(); },
    });
  }
  if (trabalho?.tipo === 'area') return marcarPiso(trabalho, { largar, pronto });
  if (trabalho) return marcar(trabalho);
  let tipo = modo;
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
  const erroGeral = linhaDeErro();
  const parede = h('div', null);
  const comoAuto = h('ol.passos', null,
    h('li', null, h('b', null, 'Tire a foto'), ' de um canto, mostrando o piso e o pé das paredes.'),
    h('li', null, h('b', null, 'O app acha'), ' piso, paredes, portão e portas, e marca as medidas em cima.'),
    h('li', null, h('b', null, 'Toque numa medida que você sabe'), ' e digite o valor. As outras e as áreas aparecem.'));
  const comoPiso = h('ol.passos', null,
    h('li', null, h('b', null, 'Tire a foto'), ' mostrando o piso todo e algo que você sabe a medida.'),
    h('li', null, h('b', null, 'Marque o que você sabe:'), ' altura do muro ou do portão, largura do portão ou da calçada. Uma altura e uma largura já funcionam bem.'),
    h('li', null, h('b', null, 'Contorne só o que interessa.'), ' Pode ser mais de uma área.'));
  const aviso = h('span');
  const pintar = () => {
    parede.hidden = tipo !== 'parede';
    comoPiso.hidden = tipo !== 'area';
    comoAuto.hidden = tipo !== 'auto';
    aviso.textContent = tipo === 'parede' ? 'Mede uma parede por vez. O que está na frente dela sai errado.' : 'O piso precisa ser plano. Degrau, rampa e canteiro alto saem errados.';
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
  const pegar = (camera) => async () => {
    erro.textContent = '';
    erroGeral.textContent = '';
    const m = tipo === 'parede' ? lerRef() : {};
    if (!m) return;
    try {
      const base = await pedirFoto(camera);
      ultimo = null; // um trabalho por vez na memória
      trabalho = tipo === 'auto' ? trabalhoAutomatico(base) : tipo === 'area' ? trabalhoDePiso(base) : { ...base, tipo, ref, ...m, pontosRef: [], pontos: [], passo: 'ref' };
      redesenhar();
    } catch { (tipo === 'parede' ? erro : erroGeral).dizer('Não consegui abrir esta foto. Tente outra, em JPG ou PNG.'); }
  };
  parede.append(grupo('ref', 'O que você já sabe o tamanho?', Object.entries(REFERENCIAS).map(([k, r]) => [k, r.nome]), ref, (v) => { ref = v; pintar(); }), medidas, dica, erro);
  pintar();
  return h('section.tela', null, topo('Medir por foto', '#/'),
    h('div.rola.pilha', null,
      ultimo && h('div.faixa.solta', null, h('p', null, 'A última foto ainda está aqui.'),
        h('button.b.dois', { onclick: () => { trabalho = ultimo; redesenhar(); } }, 'Voltar a ela')),
      comoAuto,
      h('details.outros', { open: tipo !== 'auto' }, h('summary', null, 'Prefere marcar à mão?'),
        grupo('tipo', 'Como medir', [['auto', 'Automático'], ['area', 'Piso, à mão'], ['parede', 'Parede, à mão']], tipo, (v) => { tipo = v; modo = v; pintar(); })),
      parede, comoPiso, erroGeral,
      h('ul.lista', null,
        h('li', null, ic('cam'), h('span', null, 'Pode usar a câmera em 0,5x. Use a foto original inteira: cortada ou recebida por mensagem, erra mais.')),
        h('li', null, ic('aten'), aviso))),
    h('div.pe.col', null,
      h('button.b', { onclick: pegar(true) }, ic('cam'), 'Tirar foto'),
      h('button.b.txt', { onclick: pegar(false) }, 'Escolher da galeria')));
}

const largar = () => { trabalho = null; redesenhar(); };
const redesenhar = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

/** Abre a câmera ou a galeria. Quem desiste não recebe resposta. */
const pedirFoto = (camera) => new Promise((ok, falha) => {
  const entrada = h('input', { type: 'file', accept: 'image/*', capture: camera && 'environment' });
  entrada.onchange = async () => {
    const [arquivo] = entrada.files;
    if (!arquivo) return;
    try { ok({ foto: await abrirFoto(arquivo), focal35: lerFocal35(await arquivo.slice(0, 262144).arrayBuffer()) }); } catch (erro) { falha(erro); }
  };
  entrada.click();
});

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
  const titulo = h('b');
  const texto = h('span');
  const leitura = h('p.leitura', { role: 'status' });
  const desf = botaoIcone('desf', 'Desfazer ponto', () => { atuais().pop(); mudou(); });
  const girar = h('button.b.dois', { onclick: () => { [t.l, t.a] = [t.a, t.l]; t.virou = true; mudou(); } }, 'Trocar os lados');
  const seguir = h('button.b', { onclick: avancar });
  const voltar = h('button.b.dois', { onclick: () => { t.passo = 'ref'; mudou(); } }, 'Referência');
  let regua = null;
  const atuais = () => (t.passo === 'ref' ? t.pontosRef : t.pontos);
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
    const quantos = atuais().length;
    const nome = lado ? (t.tipo === 'parede' ? 'parede' : 'área') : t.ref === 'a4' ? 'folha' : 'referência';
    titulo.textContent = ref ? (quantos < 4 ? `Canto ${quantos + 1} de 4 da ${nome}` : problema ? 'Confira os cantos' : lado ? 'Pronto, confira os cantos' : 'Os lados estão certos?')
      : quantos ? `Ponto ${quantos + 1}` : t.tipo === 'parede' ? 'Agora a parede' : 'Agora o piso';
    texto.textContent = ref ? (quantos < 4 ? 'Toque no canto. Segure para ajustar com a lupa e use dois dedos para ampliar.' : problema || (lado ? 'Arraste um canto para acertar. Dois dedos ampliam a foto.' : 'Compare os números na foto. Arraste um canto para acertar.'))
      : quantos < 3 ? 'Toque nos cantos, em ordem. Dois pontos já dão uma medida.' : 'Toque no próximo canto ou em Concluir.';
    girar.hidden = !ref || quantos < 4 || Boolean(problema);
    voltar.hidden = ref;
    seguir.textContent = ref && !lado ? 'Usar esta referência' : 'Concluir';
    seguir.setAttribute('aria-disabled', String(ref ? !regua : quantos < 3));
    desf.setAttribute('aria-disabled', String(!quantos));
    leitura.textContent = '';
    if (lado && regua) {
      const [a, b, c] = regua.referencia;
      const frase = (nomeDoLado, p, r) => { const d = regua.distancia(p, r); return `${nomeDoLado}: ${n(d.valor)}${NBSP}m. Pode errar uns ${cm(Math.max(0.01, d.erro))}`; };
      leitura.textContent = t.l && t.a ? '' : t.l ? frase(t.tipo === 'parede' ? 'Altura' : 'Comprimento', b, c) : frase('Largura', a, b);
    }
    if (!ref && quantos > 1 && regua) {
      const d = regua.distancia(t.pontos[quantos - 2], t.pontos[quantos - 1]);
      leitura.textContent = d ? `Último lado: ${n(d.valor)}${NBSP}m. Pode errar uns ${cm(Math.max(0.01, d.erro))}` : 'Longe demais da referência para medir.';
    }
    q.desenhar();
  }

  const q = quadro(img, {
    pontos: atuais,
    criar(p) {
      if (t.passo === 'ref' && t.pontosRef.length === 4) return null;
      atuais().push(p);
      return p;
    },
    tirar: (p) => atuais().splice(atuais().indexOf(p), 1),
    aoMudar: mudou,
    pintar(d) {
      const ordem = regua?.referencia ?? t.pontosRef;
      d.contorno(ordem, COR.ref, ordem.length === 4);
      if (t.passo === 'ref' && regua) {
        ordem.forEach((p, i) => d.etiqueta(p, ordem[(i + 1) % 4], lado ? `${n(i % 2 ? regua.altura : regua.largura)} m` : `${n((i % 2 ? t.a : t.l) * 100, 1)} cm`));
      }
      if (t.passo === 'obj') {
        d.contorno(t.pontos, COR.obj, t.pontos.length > 2);
        t.pontos.forEach((p, i) => {
          if (i === t.pontos.length - 1 && t.pontos.length < 3) return;
          const r = t.pontos[(i + 1) % t.pontos.length];
          const m = regua?.distancia(p, r);
          if (m) d.etiqueta(p, r, `${n(m.valor)} m`);
        });
      }
      atuais().forEach((p) => d.alca(p, t.passo === 'ref' ? COR.ref : COR.obj));
    },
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
    if (!t.pontosRef.length) { largar(); return; }
    confirmar({ titulo: 'Trocar de foto?', texto: 'Os pontos marcados nesta foto serão perdidos.', sim: 'Trocar de foto', fazer: largar });
  };

  const el = h('section.tela.marcar-foto', null,
    h('header.topo', null, botaoIcone('v', 'Voltar e trocar de foto', sair), h('h1', { tabindex: '-1' }, 'Medir por foto'), desf),
    h('div.guia', { role: 'status' }, titulo, texto), q.el,
    h('div.pe.col', null, leitura, h('div.par.dupla', null, voltar, girar, seguir)));
  el.aoMostrar = () => { mudou(); q.iniciar(); };
  el.aoSair = q.parar;
  return el;
}

export function novaFoto() {
  trabalho = null;
  prefs.apagar('continuar');
  location.hash = '#/foto';
}
