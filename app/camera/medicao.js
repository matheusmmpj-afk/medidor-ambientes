// O passo a passo de marcar cantos, igual para realidade aumentada e mira. Quem lê a câmera
// chama `atualizar(leitura)` a cada quadro; aqui ficam as fases, o painel e os cantos marcados.
import { area, cantoPorParedes, erroDeFechamento, paredeDeFrente } from '../../nucleo/geometria.js';
import { $, cm, h, ic, n, NBSP, plural, prefs, recado, s, vibrar } from '../base.js';
import { deitar, reencaixar } from '../edicao.js';
import { abrirFolha, botaoFechar, folhaAberta } from '../folha.js';

const LONGE = 8; // m: acima disso a mira não serve
const IMPRECISO = 3;
const FECHO_RUIM = 0.1; // m, limite inicial do projeto
const TETO = [1.8, 6];
const ALTO = [0.1, 8]; // parede ou vão: pode ser baixo
const PERTO_DEMAIS = 0.1;
// O dedo no botão balança o celular: vale a última leitura firme, se for recente e quase no mesmo lugar.
const BALANCO_MS = 400;
const BALANCO = 0.15; // m
// Toque na imagem: rápido marca onde o dedo encostou; segurando, o alvo sobe para o dedo não tapar.
const SEGURAR_MS = 220;
const ARRASTO = 12; // px
const ACIMA_DO_DEDO = 72; // px
const PEGAR = 34; // px, em volta de um canto já marcado
const SOLTAR_MS = 80; // o dedo escorrega ao sair da tela: vale a leitura de pouco antes
const DICA_MS = 2500;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const metro1 = (v) => `${n(v, 1)}${NBSP}m`;

/**
 * leitura = { ponto: {x, y} | null, distancia, erro, firme, motivo, altura, virado }
 * `motivo` explica a falta de ponto; `altura` é a do ponto mirado na vertical do canto 1.
 */
export class Medicao {
  constructor({ modo, raiz, altura = null, retomar = null, extras = [], tipo = 'comodo', aoConcluir, aoSair, aoUsarMira, aoMarcar, aoTirar }) {
    Object.assign(this, { modo, raiz, altura, tipo, aoConcluir, aoSair, aoUsarMira, aoMarcar, aoTirar });
    this.cantos = [];
    this.aux = [];
    this.fase = modo === 'ar' ? 'procura' : 'cantos';
    this.perdido = false;
    this.fecho = null;
    this.leitura = null;
    this.dedo = null; // toque em andamento na imagem
    this.lerEm = null; // (x, y) da tela -> leitura; só na realidade aumentada
    this.telaCantos = []; // onde cada canto aparece, em px
    this.inicio = performance.now();
    this.antigos = retomar?.length >= 2 ? retomar.map(({ x, y }) => ({ x, y })) : null;
    if (this.antigos && modo !== 'ar') this.fase = 'retoma';
    this.montar(extras);
  }

  get k() { return this.cantos.length; }
  get ar() { return this.modo === 'ar'; }
  get parede() { return this.tipo === 'parede'; }
  get limites() { return this.parede ? ALTO : TETO; }

  montar(extras) {
    this.aviso = h('div.aviso', { role: 'status' }, h('b'), h('span'));
    this.mini = s('svg.mini', { viewBox: '0 0 84 76', 'aria-hidden': 'true' });
    this.leu = h('div', { id: 'lei' }, h('b'), h('span'));
    this.botaoMarcar = h('button.marcar', { id: 'mar', onclick: () => this.marcar() });
    this.botaoDesfazer = h('button.des', { id: 'des', onclick: () => this.desfazer() }, ic('desf'), 'Desfazer');
    this.botaoEsc = h('button.link', { id: 'esc', onclick: () => { this.aux = []; this.fase = 'esc'; this.desenhar(); } }, 'Canto escondido');
    this.botaoPula = h('button.link', { id: 'pula', onclick: () => this.pular() });
    this.placa = h('div.placa', { 'aria-hidden': 'true', hidden: true });
    this.zona = h('div.zona', {
      onpointerdown: (e) => this.encostar(e), onpointermove: (e) => this.mover(e),
      onpointerup: (e) => this.soltar(e), onpointercancel: () => this.largar(), oncontextmenu: (e) => e.preventDefault(),
    });
    this.painel = h(this.ar ? 'section.painel.compacto' : 'section.painel', null, this.zona, this.placa,
      h('div.ct', null, h('button.ic', { 'aria-label': 'Sair da medição', onclick: () => this.pedirSaida() }, ic('x')), this.aviso, extras),
      h('div.cb', null, h('div.le', null, this.mini, this.leu),
        h('div.ac', null, this.botaoDesfazer, this.botaoMarcar),
        h('div.ac.links', null, this.botaoEsc, this.botaoPula)));
    // Sem isto o toque no botão também vale como toque na cena.
    this.painel.addEventListener('beforexrselect', (e) => e.preventDefault());
    this.raiz.append(this.painel);
    this.desenhar();
  }

  atualizar(leitura) {
    this.leitura = leitura;
    this.desenhar();
    if (this.pode && leitura.firme && !this.dedo) this.firme = { leitura, t: performance.now(), passo: this.passo() };
  }

  passo() { return `${this.fase}/${this.k}/${this.aux.length}`; }

  /** Leitura que vale para o toque de agora, ou null. */
  leituraDoToque() {
    const { firme, leitura: l } = this;
    const agora = this.pode ? l : null;
    if (agora?.firme) return agora;
    if (!firme || !l || l.motivo || l.virado || this.perdido) return agora;
    if (firme.passo !== this.passo() || performance.now() - firme.t > BALANCO_MS) return agora;
    const antes = firme.leitura;
    const desvio = this.fase === 'teto'
      ? (l.altura == null ? Infinity : Math.abs(l.altura - antes.altura))
      : (l.ponto ? dist(l.ponto, antes.ponto) : Infinity);
    return desvio <= BALANCO ? antes : agora;
  }

  // ---------- toque na imagem ----------
  encostar(e) {
    if (this.dedo || folhaAberta() || !e.isPrimary) return;
    if (this.perdido) return;
    if (this.fase === 'procura') { this.dica('Espere achar o piso', 'Mova o celular devagar. Depois é só tocar nos cantos.'); return; }
    if (!this.lerEm) { // mira: só o centro da tela é medido
      if (Math.hypot(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2) < 70) this.marcar();
      else this.dica('Leve a cruz até o canto', 'Na mira a medida é no centro da tela. Com a cruz no canto, toque nela.');
      return;
    }
    e.preventDefault();
    try { this.zona.setPointerCapture(e.pointerId); } catch { /* o dedo já saiu */ }
    const perto = this.fase === 'cantos'
      ? this.telaCantos.findIndex((c) => c && Math.hypot(c[0] - e.clientX, c[1] - e.clientY) < PEGAR) : -1;
    this.dedo = {
      id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(),
      segurou: false, perto, pego: null, passo: this.passo(), leituras: [],
    };
    this.dedo.primeira = this.lerEm(e.clientX, e.clientY);
  }

  mover(e) {
    const d = this.dedo;
    if (!d || d.id !== e.pointerId) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (Math.hypot(d.x - d.x0, d.y - d.y0) > ARRASTO) this.segurar();
  }

  segurar() {
    const d = this.dedo;
    if (d.segurou) return;
    d.segurou = true;
    if (d.perto < 0) return;
    const c = this.cantos[d.perto];
    if (!c) return;
    d.pego = { canto: c, antes: { x: c.x, y: c.y } };
    this.aoTirar?.(c); // a âncora puxaria o canto de volta
    vibrar(15);
  }

  /** Chamado a cada quadro. Ponto da tela que está valendo, ou null para o centro. */
  alvo() {
    const d = this.dedo;
    if (!d) return null;
    if (this.perdido || d.passo !== this.passo()) { this.largar(); return null; }
    if (!d.segurou && performance.now() - d.t0 > SEGURAR_MS) this.segurar();
    return d.segurou ? [d.x, Math.max(8, d.y - ACIMA_DO_DEDO)] : [d.x0, d.y0];
  }

  /** Leitura do quadro para o alvo do dedo. */
  anotar(leitura) {
    const d = this.dedo;
    if (!d?.segurou) return;
    const t = performance.now();
    d.leituras = [...d.leituras.filter((l) => t - l.t < 400), { leitura, t }];
    if (d.pego && leitura.ponto) Object.assign(d.pego.canto, leitura.ponto);
  }

  soltar(e) {
    const d = this.dedo;
    if (!d || d.id !== e.pointerId) return;
    const t = performance.now();
    const l = d.segurou ? (d.leituras.findLast((x) => t - x.t >= SOLTAR_MS) ?? d.leituras[0])?.leitura : d.primeira;
    this.dedo = null;
    if (this.perdido || d.passo !== this.passo() || !l) { this.devolver(d); return; }
    if (d.pego) {
      if (!l.ponto) { this.devolver(d); return; }
      Object.assign(d.pego.canto, l.ponto);
      this.aoMarcar?.(d.pego.canto);
      this.firme = null;
      vibrar(30);
      this.guardar();
      this.desenhar();
      return;
    }
    if (!d.segurou && d.perto === 0 && this.k >= 3) { this.pular(); return; } // tocar no canto 1 fecha o cômodo
    this.tocar(l);
  }

  devolver(d) {
    if (!d?.pego) return;
    if (this.cantos.includes(d.pego.canto)) {
      Object.assign(d.pego.canto, d.pego.antes);
      this.aoMarcar?.(d.pego.canto);
    }
  }

  largar() {
    const d = this.dedo;
    this.dedo = null;
    this.devolver(d);
  }

  tocar(l) {
    if (this.fase === 'teto') {
      if (this.parede && (l.virado || l.altura == null)) this.dica('Toque na parede', 'Aponte para o trecho entre as duas pontas marcadas.');
      else if (l.virado || l.altura == null) this.dica('Toque na linha do canto 1', 'A altura é medida onde a quina do canto 1 encontra o teto.');
      else if (l.altura < this.limites[0] || l.altura > this.limites[1]) this.dica(`Deu ${metro1(Math.max(0, l.altura))} de altura`, this.parede ? 'Não parece certo. Toque no alto da parede.' : 'Não parece um teto. Toque onde a quina do canto 1 encontra o teto.');
      else this.marcarLeitura(l);
      return;
    }
    if (!l.ponto) {
      if (l.motivo === 'longe') this.dica('Longe demais', 'Chegue mais perto deste canto e toque de novo.');
      else this.dica('Toque no piso', 'Marque onde as paredes encontram o chão.');
      return;
    }
    const antes = this.fase === 'cantos' ? this.cantos.at(-1) : null;
    if (antes && dist(antes, l.ponto) < PERTO_DEMAIS) {
      this.dica(`Ainda está no canto ${this.k}`, 'Para corrigir um canto, segure nele e arraste.');
      return;
    }
    this.marcarLeitura(l);
  }

  dica(titulo, texto) {
    this.recadinho = { titulo, texto, ate: performance.now() + DICA_MS };
    this.desenhar();
  }

  pisoAchado() {
    if (this.fase !== 'procura') return;
    this.fase = this.antigos ? 'retoma' : 'cantos';
    this.desenhar();
  }

  perder(perdido) {
    if (this.perdido === perdido) return;
    this.perdido = perdido;
    if (perdido) vibrar(60);
    this.desenhar();
  }

  /** O sistema trocou a origem e não disse para onde: só remarcando dois cantos. */
  perderReferencia() {
    this.largar();
    this.aux = [];
    this.firme = null; // coordenadas da origem antiga
    if (this.k >= 2) {
      this.antigos = this.cantos.map(({ x, y }) => ({ x, y }));
      this.trocarCantos([]);
      this.fase = 'retoma';
    } else if (this.fase !== 'procura') {
      this.trocarCantos([]);
      if (!this.antigos) this.fase = 'cantos';
    }
    this.desenhar();
  }

  trocarCantos(novos) {
    this.cantos.forEach((c) => this.aoTirar?.(c));
    this.cantos = novos;
    novos.forEach((c) => this.aoMarcar?.(c));
  }

  guardar() {
    const cantos = (this.k ? this.cantos : this.antigos ?? []).map(({ x, y }) => ({ x, y }));
    if (cantos.length) prefs.gravar('rascunho', { metodo: this.modo, tipo: this.tipo, altura: this.altura, cantos, quando: Date.now() });
    else prefs.apagar('rascunho');
  }

  // ---------- estado -> texto ----------
  situacao() {
    const { fase, k, ar, parede } = this;
    const l = this.leitura ?? {};
    const r = { titulo: '', texto: '', valor: '', detalhe: '', botao: '', pode: true, ruim: false, pula: '' };
    if (this.perdido) {
      const guardados = this.k || this.antigos?.length || 0;
      return {
        ...r, titulo: 'Perdi a posição', texto: 'Volte a apontar para a parte do piso que você já mediu.', ruim: true,
        valor: guardados ? plural(guardados, 'canto guardado', 'cantos guardados') : 'Aguarde', detalhe: 'A medição continua de onde parou',
        botao: 'Aguardando a posição', pode: false, pula: 'Recomeçar este ambiente',
      };
    }
    if (fase === 'procura') {
      const demora = performance.now() - this.inicio > 8000;
      return {
        ...r, titulo: 'Procurando o piso', texto: 'Aponte para baixo e mova o celular devagar, de um lado para o outro.',
        valor: 'Aguarde', detalhe: 'Piso liso ou escuro demora. Um jornal no chão ajuda.', botao: 'Marcar canto 1', pode: false,
        pula: demora ? 'Não acha o piso? Medir pela mira' : '',
      };
    }
    if (fase === 'teto') {
      const alt = l.altura;
      const bom = alt != null && alt >= this.limites[0] && alt <= this.limites[1];
      if (parede) {
        return {
          ...r, titulo: 'Agora a altura',
          texto: l.virado ? 'Aponte para a parede que você marcou.'
            : ar ? 'Toque no alto da parede, ou até onde o armário pode ir.' : 'Sem sair do lugar, suba a mira pela ponta 1 até o alto.',
          valor: alt == null || l.virado ? 'Sem medida' : metro1(Math.max(0, alt)),
          detalhe: `Largura: ${metro1(dist(this.cantos[0], this.cantos[1]))}`,
          botao: 'Marcar a altura', pode: bom && !l.virado && (ar || Boolean(l.firme)),
        };
      }
      return {
        ...r, titulo: 'Agora o pé-direito',
        texto: l.virado ? 'Vire para o canto 1: a altura é medida na linha dele.'
          : ar ? 'Aponte para cima e toque onde a quina do canto 1 encontra o teto.' : 'Sem sair do lugar, suba a mira pelo canto 1 até o teto.',
        valor: alt == null || l.virado ? 'Sem medida' : metro1(Math.max(0, alt)),
        detalhe: this.fecho == null ? 'Cantos fechados' : `Cantos fechados com ${cm(this.fecho)} de diferença`,
        botao: 'Marcar o teto', pode: bom && !l.virado && (ar || Boolean(l.firme)), pula: 'Pular o pé-direito',
      };
    }

    // Daqui para baixo tudo depende de um ponto no piso.
    const longe = l.ponto && !ar && l.distancia > LONGE;
    if (!l.ponto || longe) {
      const base = {
        titulo: 'Aponte para o piso', texto: ar ? 'Incline para baixo até ver o canto e toque nele.' : 'A mira está acima da linha do piso.', valor: 'Sem medida',
      };
      if (longe || l.motivo === 'longe') base.texto = 'Longe demais para medir bem. Chegue mais perto do canto.';
      if (l.motivo === 'acima') Object.assign(base, { titulo: 'Isto não é o piso', texto: `A superfície está ${cm(l.acima)} acima do piso. Se um móvel tapa o canto, use Canto escondido.` });
      if (l.motivo === 'abaixo') Object.assign(base, { titulo: 'O piso é mais baixo', texto: `Achei piso ${cm(l.acima)} abaixo do usado até aqui. Desfaça os cantos e comece de novo.` });
      return {
        ...r, ...base, ruim: true, pode: false,
        botao: fase === 'esc' ? `Marcar ponto ${this.aux.length + 1}` : fase === 'volta' ? 'Fechar no canto 1' : fase === 'retoma' ? `Marcar canto ${this.aux.length + 1}` : `Marcar canto ${k + 1}`,
        pula: fase === 'esc' ? 'O canto está visível' : fase === 'retoma' ? 'Recomeçar este ambiente' : '',
      };
    }
    const margem = l.erro != null ? `Pode errar uns ${cm(l.erro)}` : null;
    const firme = Boolean(l.firme);
    if (fase === 'retoma') {
      const i = this.aux.length + 1;
      Object.assign(r, {
        titulo: `Volte ao canto ${i}`, texto: `${ar ? 'Toque' : 'Mire'} no canto ${i} de antes. Com os cantos 1 e 2 o app recoloca os outros.`,
        valor: `${this.antigos.length} cantos guardados`, detalhe: `Marca ${i} de 2 para continuar`, botao: `Marcar canto ${i}`, pula: 'Recomeçar este ambiente',
      });
    } else if (fase === 'esc') {
      const i = this.aux.length;
      const qual = i < 2 ? 'primeira' : 'segunda';
      Object.assign(r, {
        titulo: `Canto ${k + 1} escondido`, texto: `${ar ? 'Toque em' : 'Marque'} dois pontos na linha entre o piso e a ${qual} parede, bem afastados.`,
        valor: `Ponto ${i + 1} de 4`, detalhe: `${qual === 'primeira' ? 'Primeira' : 'Segunda'} parede. O app calcula o canto.`,
        botao: `Marcar ponto ${i + 1}`, pula: 'O canto está visível',
      });
    } else {
      const volta = fase === 'volta';
      const antes = this.cantos.at(-1);
      Object.assign(r, {
        titulo: volta ? 'Volte ao canto 1' : k ? `Canto ${k + 1}` : ar ? 'Piso encontrado' : 'Comece por um canto',
        texto: volta ? `${ar ? 'Toque' : 'Mire'} de novo no mesmo ponto. A diferença mostra o erro da medição.`
          : ar ? (k ? 'Toque no próximo canto. Segure para ajustar com precisão.' : 'Toque na imagem, onde as paredes encontram o piso.')
            : k ? 'Siga pela parede até o próximo canto, no piso.'
              : 'Coloque a mira no encontro das paredes com o piso.',
        valor: k ? metro1(dist(antes, l.ponto)) : ar ? 'Canto 1' : `${metro1(l.distancia)} até a mira`,
        detalhe: k ? (margem ? `Parede ${k}. ${margem}` : `Parede ${k}, do canto ${k} ${volta ? 'ao 1' : 'até o círculo'}`)
          : margem ?? 'Os cantos entram na ordem em que você marca',
        botao: volta ? 'Fechar no canto 1' : `Marcar canto ${k + 1}`,
        pula: volta ? 'Fechar sem conferir' : k >= 3 ? 'Fechar cômodo' : '',
      });
      if (!volta && k && dist(antes, l.ponto) < PERTO_DEMAIS) {
        r.pode = false;
        r.texto = `Ainda está no canto ${k}. Siga até o próximo.`;
      } else if (!volta && k >= 3 && dist(this.cantos[0], l.ponto) < 0.25) {
        r.texto = 'Este parece ser o canto 1. Se deu a volta, toque em Fechar cômodo.';
      }
      if (!ar && l.distancia > IMPRECISO) {
        r.ruim = true;
        r.texto = 'Acima de 3 m a mira erra bastante. Prefira a trena nesta parede.';
      }
    }
    if (this.dedo?.pego) {
      const i = this.dedo.perto;
      const vizinhos = [this.cantos[i - 1], this.cantos[i + 1]].filter(Boolean);
      Object.assign(r, {
        titulo: `Ajustando o canto ${i + 1}`, texto: 'Arraste até o alvo ficar no canto e solte.', ruim: false,
        valor: vizinhos.length ? vizinhos.map((v) => metro1(dist(v, this.cantos[i]))).join(' e ') : `Canto ${i + 1}`, detalhe: vizinhos.length > 1 ? 'Paredes dos dois lados' : 'Parede ao lado',
      });
    } else if (this.dedo?.segurou) r.texto = 'O alvo está acima do dedo. Solte para marcar.';
    if (parede && fase === 'cantos' && !this.dedo?.pego) {
      const ponta = k ? 'direita' : 'esquerda';
      Object.assign(r, { titulo: k ? 'Outra ponta da parede' : 'Uma ponta da parede', botao: `Marcar ponta ${k + 1}`, pula: '' });
      if (!r.ruim && !this.dedo?.segurou && (r.pode || !k)) r.texto = `${ar ? 'Toque' : 'Mire'} no piso, no pé da parede, na ponta ${ponta}.`;
      r.detalhe = k ? 'Largura' : 'Marque só o trecho que interessa';
    }
    if (!firme && !ar) {
      r.pode = false;
      r.titulo = 'Segure firme';
      if (!r.ruim) r.texto = 'Gire o corpo com o celular sobre o mesmo ponto, sem esticar o braço.';
    }
    return r;
  }

  desenhar() {
    const r = this.situacao();
    if (this.recadinho && !this.perdido) {
      if (performance.now() < this.recadinho.ate) Object.assign(r, { titulo: this.recadinho.titulo, texto: this.recadinho.texto, ruim: true });
      else this.recadinho = null;
    }
    const por = (el, t) => { if (el.textContent !== t) el.textContent = t; };
    this.aviso.classList.toggle('ruim', r.ruim);
    por(this.aviso.firstChild, r.titulo);
    por(this.aviso.lastChild, r.texto);
    por(this.leu.firstChild, r.valor);
    por(this.leu.lastChild, r.detalhe);
    por(this.botaoMarcar, r.botao);
    por(this.botaoPula, r.pula);
    this.pode = r.pode;
    this.botaoMarcar.setAttribute('aria-disabled', String(!r.pode));
    this.botaoPula.hidden = !r.pula;
    this.botaoEsc.hidden = this.fase !== 'cantos' || this.perdido || this.parede;
    this.botaoDesfazer.disabled = this.perdido || (!this.k && !this.aux.length);
    this.desenharMini();
  }

  desenharMini() {
    const guia = (this.fase === 'cantos' || this.fase === 'volta') && !this.perdido && this.k ? this.leitura?.ponto : null;
    const base = this.k ? this.cantos : this.antigos ?? [];
    const todos = guia ? [...base, guia] : base;
    const chave = JSON.stringify([this.fase, todos.map((p) => [Math.round(p.x * 50), Math.round(p.y * 50)])]);
    if (chave === this.chaveMini) return;
    this.chaveMini = chave;
    const xs = todos.map((p) => p.x);
    const ys = todos.map((p) => p.y);
    const [x0, x1, y0, y1] = todos.length ? [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] : [0, 1, 0, 1];
    const k = Math.min(60 / Math.max(x1 - x0, 1), 52 / Math.max(y1 - y0, 1));
    const pt = (p) => `${(42 + (p.x - (x0 + x1) / 2) * k).toFixed(1)},${(38 - (p.y - (y0 + y1) / 2) * k).toFixed(1)}`;
    const fechado = this.fase === 'teto' || this.fase === 'retoma';
    this.mini.replaceChildren(s('rect.fundo', { width: 84, height: 76, rx: 3 }),
      ...(base.length ? [s(fechado ? 'polygon.feito' : 'polyline', { points: base.map(pt).join(' ') })] : []),
      ...(guia ? [s('path.guia', { d: `M${pt(base.at(-1))}L${pt(guia)}` })] : []),
      ...base.map((p) => { const [cx, cy] = pt(p).split(','); return s('circle', { cx, cy, r: 3.5 }); }));
  }

  // ---------- ações ----------
  marcar() {
    const l = this.leituraDoToque();
    if (l && !folhaAberta()) this.marcarLeitura(l);
  }

  marcarLeitura(l) {
    this.firme = null;
    this.recadinho = null;
    vibrar(30);
    if (this.fase === 'teto') { this.concluir(l.altura); return; }
    const p = { x: l.ponto.x, y: l.ponto.y };
    if (this.fase === 'cantos') this.incluir(p);
    else if (this.fase === 'esc') {
      this.aux.push(p);
      if (this.aux.length === 4) {
        const pontos = this.aux;
        this.aux = [];
        try {
          this.incluir(cantoPorParedes(...pontos));
          this.fase = 'cantos';
        } catch (erro) {
          this.folha('Não deu para achar o canto', recado(erro), [['Marcar de novo', () => {}]]);
        }
      }
    } else if (this.fase === 'retoma') this.retomar(p);
    else if (this.fase === 'volta') {
      this.fecho = erroDeFechamento(this.cantos, p).distancia;
      if (this.fecho > FECHO_RUIM) {
        this.folha('Os cantos não fecharam bem', `A diferença foi de ${cm(this.fecho)}. Alguma marca saiu do lugar ou o celular perdeu a posição.`,
          [['Refazer os cantos', () => this.recomecar()], ['Usar mesmo assim', () => this.fechado()]]);
      } else { this.fechado(); return; }
    }
    this.guardar();
    this.desenhar();
  }

  /** Contorno pronto. Área aberta não tem teto para medir. */
  fechado() {
    if (this.tipo === 'area') { this.concluir(null); return; }
    this.fase = 'teto';
    this.guardar();
    this.desenhar();
  }

  incluir(p) {
    this.cantos.push(p);
    this.aoMarcar?.(p);
    if (this.parede && this.k === 2) this.fase = 'teto';
  }

  retomar(p) {
    this.aux.push(p);
    if (this.aux.length < 2) return;
    const [a, b] = this.aux;
    this.aux = [];
    if (dist(a, b) < PERTO_DEMAIS) return;
    const { cantos, diferenca } = reencaixar(this.antigos, a, b);
    const valer = () => { this.antigos = null; this.trocarCantos(cantos); this.fase = this.parede && cantos.length >= 2 ? 'teto' : 'cantos'; this.guardar(); this.desenhar(); };
    if (diferenca <= FECHO_RUIM) { valer(); return; }
    this.folha('As marcas não batem', `A parede 1 deu ${cm(diferenca)} de diferença da outra vez. Confira se mirou nos mesmos cantos.`,
      [['Marcar de novo', () => {}], ['Usar mesmo assim', valer]]);
  }

  pular() {
    if (folhaAberta()) return;
    if (this.perdido || this.fase === 'retoma') {
      this.folha('Recomeçar este ambiente?', 'Os cantos marcados serão apagados.', [['Continuar medindo', () => {}], ['Recomeçar', () => this.recomecar()]]);
    } else if (this.fase === 'procura') this.aoUsarMira?.();
    else if (this.fase === 'esc') { this.fase = 'cantos'; this.aux = []; } else if (this.fase === 'teto') this.concluir(null);
    else if (this.fase === 'volta') { this.fecho = null; this.fechado(); return; } else {
      try {
        area(this.cantos);
        this.fase = 'volta';
      } catch (erro) { this.folha('Não dá para fechar assim', recado(erro), [['Voltar', () => {}]]); }
    }
    this.desenhar();
  }

  recomecar() {
    this.trocarCantos([]);
    Object.assign(this, { aux: [], antigos: null, fecho: null });
    if (this.fase !== 'procura') this.fase = 'cantos';
    this.aoRecomecar?.();
    this.guardar();
    this.desenhar();
  }

  desfazer() {
    if (this.fase === 'esc' || this.fase === 'retoma') {
      if (this.aux.length) this.aux.pop(); else if (this.fase === 'esc') this.fase = 'cantos';
    } else if (this.fase === 'teto' && this.parede) {
      this.aoTirar?.(this.cantos.at(-1));
      this.cantos.pop();
      this.fase = 'cantos';
    } else if (this.fase === 'teto') { this.fase = 'volta'; this.fecho = null; } else if (this.fase === 'volta') this.fase = 'cantos';
    else if (this.k) {
      const tirado = this.cantos.pop(); // fora da chamada opcional: com ?. o argumento pode nem ser avaliado
      this.aoTirar?.(tirado);
      if (!this.k) this.aoRecomecar?.();
    }
    this.guardar();
    this.desenhar();
  }

  concluir(peDireito) {
    try {
      if (this.parede) {
        const cantos = paredeDeFrente(dist(this.cantos[0], this.cantos[1]), peDireito);
        this.aoConcluir({ metodo: this.modo, tipo: this.tipo, cantos, peDireito: null, fecho: null });
        return;
      }
      const cantos = deitar(this.cantos.map(({ x, y }) => ({ x, y })));
      area(cantos);
      this.aoConcluir({ metodo: this.modo, tipo: this.tipo, cantos, peDireito, fecho: this.fecho });
    } catch (erro) { this.folha('Não dá para fechar assim', recado(erro), [['Voltar', () => {}]]); }
  }

  pedirSaida() {
    if (!this.k && !this.antigos) { this.aoSair({ apagar: true }); return; }
    const q = this.k || this.antigos.length;
    this.folha('Sair da medição?', `Você já marcou ${plural(q, 'canto', 'cantos')}.`, [
      ['Continuar medindo', () => {}],
      ['Sair e guardar os cantos', () => { this.guardar(); this.aoSair({ apagar: false }); }],
      ['Sair e apagar', () => this.aoSair({ apagar: true })],
    ]);
  }

  folha(titulo, texto, botoes) {
    abrirFolha((fechar) => [h('h2', null, titulo), h('p', null, texto),
      ...botoes.map(([t, f], i) => (i ? botaoFechar(() => { fechar(); f(); }, t) : h('button.b', { onclick: () => { fechar(); f(); } }, t)))],
    { raiz: this.raiz });
  }

  desmontar() {
    this.painel.remove();
    $('.veu', this.raiz)?.remove();
  }
}
