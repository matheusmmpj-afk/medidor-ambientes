// Medição em realidade aumentada (WebXR). Só lê a posição do celular e o plano do piso; as contas
// são do núcleo e o passo a passo é da Medicao.
import { alturaNaParede, raioNoPlano } from '../../nucleo/ar.js';
import { DESCIDA_MINIMA, alturaNaVertical } from '../../nucleo/mira.js';
import { Medicao } from './medicao.js';
import { montarCena, porPlaca } from './cena.js';
import { criarPintor } from './gl.js';

const JUNTOS = 0.04; // m: leituras do mesmo plano
const DEGRAU = 0.1; // m: acima disso já é outra superfície
const JANELA = 250; // ms de leitura para considerar firme
const SEM_POSICAO = 300; // ms

export async function arDisponivel() {
  try { return Boolean(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; }
}

const mediana = (v) => { const o = [...v].sort((a, b) => a - b); return o[o.length >> 1]; };
// Mesma troca de eixos de deAR (núcleo), que só aceita o cômodo inteiro: a frente é -z.
const naPlanta = (p) => ({ x: p.x, y: -p.z });

/**
 * Chame direto no toque: requestSession exige o gesto da pessoa.
 * Devolve { fechar }. Rejeita com erro.tela = nome da tela que explica o que houve.
 */
export async function abrirAR({ raiz, retomar, tipo, aoConcluir, aoSair, aoUsarMira, aoInterromper }) {
  let sessao;
  raiz.hidden = false;
  try {
    sessao = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['dom-overlay', 'anchors'],
      domOverlay: { root: raiz },
    });
  } catch (erro) {
    raiz.hidden = true;
    throw Object.assign(erro, { tela: erro.name === 'NotAllowedError' ? 'negada' : 'arfalhou' });
  }

  let acabou = false;
  let fonte = null;
  let gl = null;
  let medicao = null;
  const terminar = async () => {
    if (acabou) return;
    acabou = true;
    try { fonte?.cancel(); } catch { /* já encerrada */ }
    try { await sessao.end(); } catch { /* o sistema encerrou antes */ }
    limpar();
  };
  const limpar = () => {
    medicao?.desmontar();
    raiz.hidden = true;
    document.documentElement.classList.remove('em-ar');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    gl = null;
  };
  // Botão voltar, ligação, tela apagada: os cantos ficam guardados.
  sessao.addEventListener('end', () => {
    if (acabou) return;
    acabou = true;
    medicao?.guardar();
    limpar();
    aoInterromper();
  });

  // Sem a camada de HTML não haveria nem o botão de marcar.
  if (!sessao.domOverlayState) {
    await terminar();
    throw Object.assign(new Error('sem dom-overlay'), { tela: 'semcamada' });
  }

  let espaco;
  let pintar;
  try {
    const tela = document.createElement('canvas');
    gl = tela.getContext('webgl', { xrCompatible: true, alpha: true, antialias: true });
    if (!gl) throw new Error('sem WebGL');
    pintar = criarPintor(gl);
    sessao.updateRenderState({ baseLayer: new XRWebGLLayer(sessao, gl) });
    espaco = await sessao.requestReferenceSpace('local');
    const olho = await sessao.requestReferenceSpace('viewer');
    fonte = await sessao.requestHitTestSource({ space: olho });
  } catch (erro) {
    if (acabou) throw Object.assign(erro, { tela: null });
    await terminar();
    throw Object.assign(erro, { tela: 'arfalhou' });
  }
  if (acabou) throw Object.assign(new Error('encerrada'), { tela: null });
  document.documentElement.classList.add('em-ar');

  // ---------- piso e âncoras ----------
  let piso = null;
  let amostras = []; // { y, t } enquanto procura
  let maisBaixas = 0;
  let recentes = []; // { x, y, t } do ponto mirado
  let alturas = []; // { v, t } no pé-direito
  let semPosicao = null;
  const ancoras = new Map(); // canto -> âncora
  const porAncorar = new Set();

  medicao = new Medicao({
    modo: 'ar', raiz, retomar, tipo,
    aoConcluir: async (r) => { await terminar(); aoConcluir(r); },
    aoSair: async (o) => { await terminar(); aoSair(o); },
    aoUsarMira: async () => { await terminar(); aoUsarMira(); },
    aoMarcar: (c) => porAncorar.add(c),
    aoTirar: (c) => { porAncorar.delete(c); ancoras.get(c)?.delete(); ancoras.delete(c); },
  });
  medicao.aoRecomecar = () => { amostras = []; maisBaixas = 0; };
  const travado = () => medicao.k > 0 || medicao.aux.length > 0;

  espaco.addEventListener('reset', (e) => {
    medicao.firme = null;
    recentes = [];
    if (!e.transform) { piso = null; amostras = []; medicao.perderReferencia(); medicao.fase = 'procura'; return; }
    // transform descreve a origem nova vista da antiga: os pontos fazem o caminho contrário.
    const m = e.transform.inverse.matrix;
    const levar = (x, y, z) => ({
      x: m[0] * x + m[4] * y + m[8] * z + m[12], y: m[1] * x + m[5] * y + m[9] * z + m[13], z: m[2] * x + m[6] * y + m[10] * z + m[14],
    });
    const base = piso ?? 0;
    for (const c of [...medicao.cantos, ...medicao.aux]) Object.assign(c, naPlanta(levar(c.x, base, -c.y)));
    if (piso != null) piso = levar(0, piso, 0).y;
  });
  sessao.addEventListener('visibilitychange', () => { recentes = []; alturas = []; });

  /** Superfície horizontal mais próxima no centro da tela. */
  function planoMirado(quadro) {
    for (const r of quadro.getHitTestResults(fonte)) {
      const m = r.getPose(espaco)?.transform.matrix;
      if (m && m[5] > 0.9) return m[13];
    }
    return null;
  }

  function acharPiso(y, camera, t) {
    if (y == null || camera - y < 0.5 || camera - y > 2.4) return;
    if (piso == null) {
      amostras.push({ y, t });
      amostras = amostras.slice(-90);
      const menor = Math.min(...amostras.map((a) => a.y));
      const juntas = amostras.filter((a) => a.y - menor < JUNTOS);
      if (juntas.length >= 12 && t - juntas[0].t > 500) {
        piso = mediana(juntas.map((a) => a.y));
        medicao.pisoAchado();
      }
    } else if (!travado()) {
      // Antes do primeiro canto ainda dá para corrigir: a mesa pode ter aparecido antes do piso.
      if (y < piso - JUNTOS) {
        maisBaixas += 1;
        if (maisBaixas >= 5) { piso = y; maisBaixas = 0; recentes = []; }
      } else {
        maisBaixas = 0;
        if (Math.abs(y - piso) < JUNTOS) piso += (y - piso) * 0.1;
      }
    }
  }

  function lerTeto(o, d) {
    if (medicao.parede) {
      const [a, b] = medicao.cantos.map((p) => ({ x: p.x, z: -p.y }));
      const r = alturaNaParede(o, d, a, b, piso);
      return { altura: r?.altura ?? null, virado: !r || r.fora > 0.5 };
    }
    const c = medicao.cantos[0];
    const [dx, dy] = [c.x - o.x, c.y + o.z];
    const longe = Math.hypot(dx, dy);
    const direcao = { x: d.x, y: -d.z, z: d.y };
    const plana = Math.hypot(direcao.x, direcao.y);
    return {
      virado: plana > 0.05 && longe > 0.05 && (dx * direcao.x + dy * direcao.y) / (longe * plana) < Math.cos(Math.PI / 12),
      altura: longe > 0.05 ? alturaNaVertical(direcao, o.y - piso, longe) : null,
    };
  }

  function ler(o, d, y, t) {
    const leitura = { ponto: null, distancia: null, erro: null, firme: false, motivo: null, altura: null, virado: false };
    if (medicao.fase === 'teto') {
      Object.assign(leitura, lerTeto(o, d));
      alturas = leitura.altura == null || leitura.virado ? [] : [...alturas.filter((a) => t - a.t < JANELA), { v: leitura.altura, t }];
      const v = alturas.map((a) => a.v);
      leitura.firme = v.length > 3 && t - alturas[0].t > JANELA * 0.6 && Math.max(...v) - Math.min(...v) < 0.06;
      if (leitura.firme) leitura.altura = mediana(v);
      return leitura;
    }
    alturas = [];
    if (y != null && y > piso + DEGRAU) { leitura.motivo = 'acima'; leitura.acima = y - piso; }
    if (y != null && y < piso - DEGRAU) {
      maisBaixas += 1;
      if (maisBaixas > 10) { leitura.motivo = 'abaixo'; leitura.acima = piso - y; }
    } else if (travado()) maisBaixas = 0;
    const p = o.y > piso ? raioNoPlano(o, d, piso) : null;
    if (!p) leitura.motivo ??= -d.y < Math.sin(DESCIDA_MINIMA) ? 'horizonte' : 'longe';
    if (!p || leitura.motivo) { recentes = []; return leitura; }

    const q = naPlanta(p);
    leitura.distancia = Math.hypot(p.x - o.x, p.z - o.z);
    recentes = [...recentes.filter((r) => t - r.t < JANELA), { ...q, t }];
    const meio = { x: mediana(recentes.map((r) => r.x)), y: mediana(recentes.map((r) => r.y)) };
    const balanco = Math.max(...recentes.map((r) => Math.hypot(r.x - meio.x, r.y - meio.y)));
    leitura.firme = recentes.length > 3 && t - recentes[0].t > JANELA * 0.6 && balanco < Math.max(0.03, leitura.distancia * 0.02);
    leitura.ponto = leitura.firme ? meio : q;
    return leitura;
  }

  /** Leitura de um toque: vale o que está sob o dedo naquele instante, sem esperar firmar. */
  function lerToque(o, d) {
    const leitura = { ponto: null, distancia: null, erro: null, firme: true, motivo: null, altura: null, virado: false };
    if (medicao.fase === 'teto') return { ...leitura, ...lerTeto(o, d) };
    const p = o.y > piso ? raioNoPlano(o, d, piso) : null;
    if (!p) return { ...leitura, motivo: -d.y < Math.sin(DESCIDA_MINIMA) ? 'horizonte' : 'longe' };
    return { ...leitura, ponto: naPlanta(p), distancia: Math.hypot(p.x - o.x, p.z - o.z) };
  }

  /** Direção, no mundo, do que aparece no ponto (x, y) da tela. */
  function direcaoDaTela(vista, x, y) {
    const P = vista.projectionMatrix;
    const m = vista.transform.matrix;
    const [W, H] = [raiz.clientWidth || innerWidth, raiz.clientHeight || innerHeight];
    const a = ((x / W) * 2 - 1 + P[8]) / P[0];
    const b = (1 - (y / H) * 2 + P[9]) / P[5];
    const v = [0, 1, 2].map((i) => m[i] * a + m[4 + i] * b - m[8 + i]);
    const n = Math.hypot(...v);
    return { x: v[0] / n, y: v[1] / n, z: v[2] / n };
  }

  function corrigirPelasAncoras(quadro) {
    if (!quadro.createAnchor) { porAncorar.clear(); return; }
    for (const c of porAncorar) {
      porAncorar.delete(c);
      quadro.createAnchor(new XRRigidTransform({ x: c.x, y: piso, z: -c.y }), espaco).then((a) => {
        if (!acabou && medicao.cantos.includes(c)) ancoras.set(c, a); else a.delete();
      }, () => { /* sem âncora o canto só não recebe correção */ });
    }
    for (const [c, a] of ancoras) {
      if (quadro.trackedAnchors && !quadro.trackedAnchors.has(a)) continue;
      const p = quadro.getPose(a.anchorSpace, espaco)?.transform.position;
      if (p) Object.assign(c, naPlanta(p));
    }
  }

  function quadro(t, q) {
    if (acabou) return;
    sessao.requestAnimationFrame(quadro);
    const camada = sessao.renderState.baseLayer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, camada.framebuffer);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const pose = q.getViewerPose(espaco);
    if (!pose || pose.emulatedPosition) {
      semPosicao ??= t;
      recentes = [];
      if (t - semPosicao > SEM_POSICAO) {
        if (medicao.fase !== 'procura') medicao.perder(true);
        medicao.atualizar(null);
        porPlaca(medicao.placa, null, 0);
      }
      return;
    }
    semPosicao = null;
    medicao.perder(false);
    const m = pose.transform.matrix;
    const o = { x: m[12], y: m[13], z: m[14] };
    const d = { x: -m[8], y: -m[9], z: -m[10] };
    const y = planoMirado(q);
    acharPiso(y, o.y, t);
    if (piso == null) { medicao.atualizar(null); porPlaca(medicao.placa, null, 0); return; }
    corrigirPelasAncoras(q);
    const [olho] = pose.views;
    const origem = { x: olho.transform.matrix[12], y: olho.transform.matrix[13], z: olho.transform.matrix[14] };
    medicao.lerEm = (x, alto) => lerToque(origem, direcaoDaTela(olho, x, alto));
    const alvo = medicao.alvo();
    if (alvo) {
      const l = medicao.lerEm(...alvo);
      medicao.anotar(l);
      recentes = [];
      alturas = [];
      medicao.atualizar(l);
    } else medicao.atualizar(ler(o, d, y, t));

    const [W, H] = [raiz.clientWidth || innerWidth, raiz.clientHeight || innerHeight];
    let placa = null;
    for (const vista of pose.views) {
      const v = vista.transform.inverse.matrix;
      const P = vista.projectionMatrix;
      const cena = montarCena(medicao, {
        W, H, centro: alvo,
        camera: (p) => {
          const [x, alto, z] = [p.x, piso + (p.z ?? 0), -p.y];
          return [v[0] * x + v[4] * alto + v[8] * z + v[12], v[1] * x + v[5] * alto + v[9] * z + v[13], -(v[2] * x + v[6] * alto + v[10] * z + v[14])];
        },
        tela: ([x, alto, frente]) => [
          (((P[0] * x) / frente - P[8] + 1) / 2) * W,
          ((1 - ((P[5] * alto) / frente - P[9])) / 2) * H,
        ],
      });
      const j = camada.getViewport(vista);
      gl.viewport(j.x, j.y, j.width, j.height);
      pintar(cena.tracos, W, H);
      placa ??= cena.placa;
    }
    porPlaca(medicao.placa, placa, W);
  }
  sessao.requestAnimationFrame(quadro);

  return { fechar: async () => { medicao.guardar(); await terminar(); } };
}
