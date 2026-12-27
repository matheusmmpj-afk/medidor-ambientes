// Medição pela mira: câmera traseira + sensor de orientação, com o celular a uma altura conhecida.
import { alturaNaVertical, criarEstabilizador, direcaoDaCamera, pontoNoPiso } from '../../nucleo/mira.js';
import { h, ic, torrada } from '../base.js';
import { Medicao } from './medicao.js';
import { montarCena, pintar2D, porPlaca } from './cena.js';

const ESPERA_SENSOR = 2000; // ms
// Abertura típica da câmera principal em vídeo, no lado maior. Só posiciona os desenhos sobre a
// imagem; a medida depende do centro da tela e não usa este número.
const ABERTURA = (66 * Math.PI) / 180;

const semTela = (tela, erro) => Object.assign(erro ?? new Error(tela), { tela });

async function ligarCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw semTela('semcamera');
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
  } catch (erro) {
    throw semTela({ NotAllowedError: 'negada', SecurityError: 'negada', NotReadableError: 'ocupada', AbortError: 'ocupada' }[erro.name] ?? 'semcamera', erro);
  }
}

/** Chame no toque. Rejeita com erro.tela = nome da tela que explica o que houve. */
export async function abrirMira({ raiz, altura, retomar, tipo, aoConcluir, aoSair, aoFalhar }) {
  if (typeof globalThis.DeviceOrientationEvent === 'undefined') throw semTela('semsensor');
  // Existe no iPhone e, desde 2026, também no Chrome. A resposta só escolhe a explicação: quem
  // decide se dá para medir é o sensor mandar leitura ou não.
  let negou = false;
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    negou = await DeviceOrientationEvent.requestPermission().catch(() => 'denied') !== 'granted';
  }

  const estabilizador = criarEstabilizador();
  let angulos = null;
  let chegou;
  const primeira = new Promise((ok) => { chegou = ok; });
  const ouvir = (e) => {
    if (e.alpha == null || e.beta == null || e.gamma == null) return; // computador manda um evento vazio
    angulos = e;
    estabilizador.adicionar(direcaoDaCamera(e.alpha, e.beta, e.gamma), performance.now());
    chegou(true);
  };
  addEventListener('deviceorientation', ouvir);

  let fluxo = null;
  let acabou = false;
  let trava = null;
  let medicao = null;
  const pararCamera = () => { fluxo?.getTracks().forEach((f) => { f.onended = null; f.stop(); }); fluxo = null; };
  const terminar = () => {
    if (acabou) return;
    acabou = true;
    removeEventListener('deviceorientation', ouvir);
    document.removeEventListener('visibilitychange', trocouDeTela);
    pararCamera();
    trava?.release().catch(() => {});
    medicao?.desmontar();
    raiz.replaceChildren();
    raiz.hidden = true;
  };

  function trocouDeTela() {
    if (document.visibilityState === 'hidden') {
      medicao?.guardar();
      pararCamera();
    } else religar();
  }
  async function religar() {
    if (acabou || fluxo) return;
    estabilizador.reiniciar();
    angulos = null;
    try { await mostrarCamera(); } catch (erro) { medicao?.guardar(); terminar(); aoFalhar(erro.tela); return; }
    // O sensor recomeça de outro zero e a pessoa pode ter andado: os cantos precisam de referência.
    const tinha = medicao.k;
    medicao.perderReferencia();
    if (tinha === 1) torrada('A câmera foi interrompida. Marque o canto 1 de novo.');
    segurarTela();
  }
  const segurarTela = async () => { try { trava = await navigator.wakeLock?.request('screen'); } catch { /* opcional */ } };

  const video = h('video', { playsinline: true, muted: true, autoplay: true, 'aria-hidden': 'true' });
  video.muted = true;
  const luz = h('button.ic', { 'aria-label': 'Lanterna', 'aria-pressed': 'false', hidden: true, onclick: async () => {
    const acender = luz.getAttribute('aria-pressed') !== 'true';
    try {
      await fluxo.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: acender }] });
      luz.setAttribute('aria-pressed', String(acender));
    } catch { torrada('A lanterna não respondeu.'); }
  } }, ic('luz'));

  async function mostrarCamera() {
    const novo = await ligarCamera();
    if (acabou || document.visibilityState === 'hidden') { novo.getTracks().forEach((f) => f.stop()); return; }
    fluxo = novo;
    const faixa = fluxo.getVideoTracks()[0];
    faixa.onended = () => { medicao?.guardar(); terminar(); aoFalhar('ocupada'); };
    luz.hidden = !faixa.getCapabilities?.().torch;
    luz.setAttribute('aria-pressed', 'false');
    video.srcObject = fluxo;
    await video.play().catch(() => {});
  }

  try {
    await mostrarCamera();
    const veio = await Promise.race([primeira, new Promise((ok) => { setTimeout(ok, ESPERA_SENSOR, false); })]);
    if (!veio) throw semTela(negou ? 'sensornegado' : 'semsensor');
  } catch (erro) {
    terminar();
    throw erro;
  }

  const tela = h('canvas');
  raiz.replaceChildren(video, tela);
  raiz.hidden = false;
  medicao = new Medicao({
    modo: 'mira', raiz, altura, retomar, tipo, extras: [luz],
    aoConcluir: (r) => { terminar(); aoConcluir(r); },
    aoSair: (o) => { terminar(); aoSair(o); },
  });
  document.addEventListener('visibilitychange', trocouDeTela);
  segurarTela();
  const g = tela.getContext('2d');

  function ler(l) {
    const r = { ponto: null, distancia: null, erro: null, firme: l.estavel, motivo: 'horizonte', altura: null, virado: false };
    if (medicao.fase === 'teto') {
      const c = medicao.cantos[0];
      const longe = Math.hypot(c.x, c.y);
      const plana = Math.hypot(l.direcao.x, l.direcao.y);
      r.virado = plana > 0.05 && (c.x * l.direcao.x + c.y * l.direcao.y) / (longe * plana) < Math.cos(Math.PI / 12);
      if (longe > 0.05) r.altura = alturaNaVertical(l.direcao, altura, longe);
      return r;
    }
    const p = pontoNoPiso(l.direcao, altura);
    if (!p) return r;
    return { ...r, motivo: null, ponto: { x: p.x, y: p.y }, distancia: p.distancia, erro: p.erroEstimado };
  }

  /** Eixos da tela no mundo, para desenhar por cima da imagem. */
  function eixos() {
    const [a, b, c] = [angulos.alpha, angulos.beta, angulos.gamma].map((v) => (v * Math.PI) / 180);
    const [sa, ca, sb, cb, sg, cg] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
    const X = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg];
    const Y = [-sa * cb, ca * cb, sb];
    const Z = [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg];
    const giro = ((screen.orientation?.angle ?? 0) * Math.PI) / 180;
    return {
      direita: X.map((v, i) => v * Math.cos(giro) - Y[i] * Math.sin(giro)),
      cima: X.map((v, i) => v * Math.sin(giro) + Y[i] * Math.cos(giro)),
      frente: Z.map((v) => -v),
    };
  }

  function quadro() {
    if (acabou) return;
    requestAnimationFrame(quadro);
    const [W, H] = [tela.clientWidth, tela.clientHeight];
    const r = Math.min(devicePixelRatio || 1, 2);
    if (tela.width !== Math.round(W * r) || tela.height !== Math.round(H * r)) { tela.width = Math.round(W * r); tela.height = Math.round(H * r); }
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    const l = estabilizador.leitura(performance.now());
    if (!l.direcao || !angulos || !fluxo) { porPlaca(medicao.placa, null, W); return; }
    medicao.atualizar(ler(l));
    const e = eixos();
    const [vw, vh] = [video.videoWidth || 16, video.videoHeight || 9];
    const foco = (Math.max(vw, vh) / 2 / Math.tan(ABERTURA / 2)) * Math.max(W / vw, H / vh);
    const eixo = (v, p) => v[0] * p.x + v[1] * p.y + v[2] * ((p.z ?? 0) - altura);
    const { tracos, placa } = montarCena(medicao, {
      W, H,
      camera: (p) => [eixo(e.direita, p), eixo(e.cima, p), eixo(e.frente, p)],
      tela: ([x, y, z]) => [W / 2 + (foco * x) / z, H / 2 - (foco * y) / z],
    });
    pintar2D(g, tracos);
    porPlaca(medicao.placa, placa, W);
  }
  requestAnimationFrame(quadro);

  return { fechar: async () => { medicao.guardar(); terminar(); } };
}
