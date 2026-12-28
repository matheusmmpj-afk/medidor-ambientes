// Planta interativa em SVG. A escala é só para desenhar; toda medida mostrada vem do núcleo.
import { area, areaComSinal, autoIntersecta, esquadrejar, extensao, paredes } from '../../nucleo/geometria.js';
import { cantosDoMovel, verificarMoveis } from '../../nucleo/moveis.js';
import { novoId } from '../../nucleo/modelo.js';
import { $, digitado, h, ic, metros, n, NBSP, num, recado, s, torrada } from '../base.js';
import { cotas } from '../cotas.js';
import { copiar, dividirParede, moverCanto, mudarParede, tirarCanto, trocarCantos } from '../edicao.js';
import { abrirFolha, campo, linhaDeErro } from '../folha.js';
import { abas, botaoConferir, botaoIcone, corDoAmbiente, folhaConferir, maiorParede, topo, valorDaFita } from './comum.js';

const ARRASTO = 6; // px até o toque virar arraste
const SETAS = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, 0.01], ArrowDown: [0, -0.01] };

export function planta(acoes) {
  const { amb, mudar } = acoes;
  const comParede = amb.tipo !== 'area' && amb.tipo !== 'canteiro';
  const frente = amb.tipo === 'parede'; // desenho de frente: y é altura, e o "móvel" é o armário
  let esc = null; // { W, H, k, ox, oy }
  let ultimas = []; // cotas do último desenho
  let gesto = null;
  let escolhido = null; // id do móvel tocado

  const desenho = h('div', { id: 'desenho' });
  const escala = h('p.escala', { 'aria-hidden': 'true' }, h('i'), '1 m');
  desenho.style.setProperty('--cor', `var(${corDoAmbiente(amb)})`);
  const faixa = h('div.fita.baixa', { id: 'faixa' });
  const desf = botaoIcone('desf', 'Desfazer', acoes.desfazer);
  const ferramenta = (icone, texto, fazer) => h('button', { onclick: fazer }, ic(icone), texto);
  const trancado = acoes.trancado;
  const cadeado = h('span.cadeado');
  const ferramentas = h('div.ferr');
  const tela = h('section.tela', null,
    topo(amb.nome, '#/', desf, cadeado, acoes.exportar(), acoes.menu()),
    desenho,
    ferramentas,
    faixa,
    abas(amb.id, 'planta', amb.tipo));
  /** Trancado, o desenho só se olha: sem alças, sem ferramentas e sem desfazer. */
  function porCadeado() {
    const foco = cadeado.contains(document.activeElement) || ferramentas.contains(document.activeElement);
    cadeado.replaceChildren(acoes.cadeado());
    desf.hidden = trancado();
    ferramentas.replaceChildren(...(trancado() ? [ferramenta('cadeado', 'Destrancar para ajustar', () => acoes.trancar(false))] : [
      ...(frente ? [
        ferramenta('movel', 'Armário', () => folhaMovel(null)),
        ferramenta('janela', 'Obstáculo', () => folhaMovel(null, { nome: 'Janela', l: 1.2, p: 1.2, y: 1 })),
      ] : [
        ...(comParede ? [ferramenta('porta', 'Porta', () => folhaAbertura(null, 'porta')), ferramenta('janela', 'Janela', () => folhaAbertura(null, 'janela'))] : []),
        ferramenta('movel', 'Móvel', () => folhaMovel(null)),
      ]),
      ferramenta('esq', 'Endireitar', folhaEndireitar)]));
    if (foco) cadeado.firstChild.focus({ preventScroll: true });
  }

  // ---------- desenho ----------
  const px = (p) => [esc.ox + p.x * esc.k, esc.oy - p.y * esc.k];
  const naPlanta = (e) => {
    const r = desenho.getBoundingClientRect();
    return { x: (e.clientX - r.left - esc.ox) / esc.k, y: (esc.oy - (e.clientY - r.top)) / esc.k };
  };

  function enquadrar(cantos) {
    const W = desenho.clientWidth;
    const H = desenho.clientHeight;
    const xs = cantos.map((p) => p.x);
    const ys = cantos.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.max(4, Math.min((W - 128) / (x1 - x0), (H - 120) / (y1 - y0)));
    esc = { W, H, k, ox: (W - (x1 - x0) * k) / 2 - x0 * k, oy: (H - (y1 - y0) * k) / 2 + y1 * k };
  }

  function desenhar(a = amb) {
    if (!desenho.clientWidth) return;
    if (!esc || esc.W !== desenho.clientWidth || esc.H !== desenho.clientHeight) enquadrar(a.cantos);
    const { W, H, k } = esc;
    const ps = paredes(a.cantos);
    const pc = a.cantos.map(px);
    const fora = areaComSinal(a.cantos) > 0 ? 1 : -1;
    const rotulo = (p) => (a.trena?.parede === p.i ? metros(a.trena.medida, true) : metros(p.comprimento, a.calibrado));
    // Quadrado que a folha da porta varre: a cota de dentro não pode cair nele.
    const portas = a.aberturas.filter((ab) => ab.tipo === 'porta').map((ab) => {
      const { angulo } = ps[ab.parede];
      const { x, y } = a.cantos[ab.parede];
      const [c, sn] = [Math.cos(angulo), Math.sin(angulo)];
      const em = (d, p) => px({ x: x + c * d - sn * p * fora, y: y + sn * d + c * p * fora });
      return [em(ab.posicao, 0.05), em(ab.posicao + ab.largura, 0.05), em(ab.posicao + ab.largura, ab.largura), em(ab.posicao, ab.largura)];
    });
    ultimas = cotas(pc, fora, ps.map(rotulo), W, H, { antes: gesto?.arrastando ? ultimas : [], obstaculos: [...portas, ...a.moveis.map((m) => cantosDoMovel(m).map(px))] });
    const partes = [s('polygon.piso', { points: pc.map((p) => p.join(',')).join(' ') })];
    const legenda = [];

    // Paredes e cotas
    ps.forEach((p, i) => {
      const c = ultimas[i];
      const trena = a.trena?.parede === i;
      const [A, B] = [pc[i], pc[(i + 1) % pc.length]];
      const toque = 16 * c.lado;
      const g = s(c.lado < 0 ? 'g.parede.dentro' : 'g.parede', { 'data-parede': i, tabindex: '0', role: 'button', 'aria-label': `Parede ${i + 1}, ${c.texto}${trena ? ', medida com a trena' : ''}. Digitar medida` },
        s('path.muro', { d: `M${A}L${B}` }));
      if (c.linha) {
        const [q1, q2] = c.linha;
        g.append(s(a.calibrado || c.chamada ? 'path.cota' : 'path.cota.estimada', { d: `M${q1}L${q2}` }));
        if (!c.chamada) g.append(s('path.tique', { d: [q1, q2].map((q) => `M${q[0] - 5} ${q[1] + 5}L${q[0] + 5} ${q[1] - 5}`).join('') }));
      }
      if (c.numerada) {
        legenda.push(`${legenda.length + 1}: ${c.texto}`);
        if (c.centro) {
          g.append(s('circle.numero', { cx: c.centro[0], cy: c.centro[1], r: 11 }),
            s('text.no-numero', { x: c.centro[0], y: c.centro[1] }, String(legenda.length)));
        }
      } else {
        g.append(s(trena ? 'g.etiqueta.trena' : 'g.etiqueta', { transform: `translate(${c.centro}) rotate(${c.angulo})` },
          s('rect', { x: -c.largura / 2, y: -13, width: c.largura, height: 26, rx: 2 }), s('text', null, c.texto)));
      }
      g.append(s('path.toque', { d: `M${A[0] + c.normal[0] * toque} ${A[1] + c.normal[1] * toque}L${B[0] + c.normal[0] * toque} ${B[1] + c.normal[1] * toque}` }));
      partes.push(g);
    });

    // Portas e janelas
    for (const ab of a.aberturas) {
      const c = ultimas[ab.parede];
      const A = pc[ab.parede];
      const ponto = (d) => [A[0] + c.u[0] * d * k, A[1] + c.u[1] * d * k];
      const [i, f] = [ponto(ab.posicao), ponto(ab.posicao + ab.largura)];
      const r = ab.largura * k;
      const g = s('g.abertura', { 'data-abertura': ab.id, tabindex: '0', role: 'button', 'aria-label': `${ab.tipo === 'porta' ? 'Porta' : 'Janela'} na parede ${ab.parede + 1}, ${n(ab.largura)} m. Setas movem; Enter edita` },
        s('path.vao', { d: `M${i}L${f}` }));
      if (ab.tipo === 'porta') g.append(s('path.folha-porta', { d: `M${i}L${i[0] - c.normal[0] * r} ${i[1] - c.normal[1] * r}A${r} ${r} 0 0 ${fora > 0 ? 1 : 0} ${f}` }));
      else g.append(s('path.janela-fora', { d: `M${i}L${f}` }), s('path.janela-dentro', { d: `M${i}L${f}` }));
      g.append(s('path.toque.curto', { d: `M${i}L${f}` }));
      partes.push(g);
    }

    // Móveis
    const estados = new Map(verificarMoveis(a).map((v) => [v.id, v]));
    for (const m of a.moveis) {
      const v = estados.get(m.id);
      const ruim = !v.dentro ? 'Não cabe' : v.colideCom.length ? 'Bate em outro' : '';
      const q = cantosDoMovel(m).map(px);
      const centro = px(m);
      const espaco = Math.max(m.largura, m.profundidade) * k;
      const cabem = Math.max(3, Math.floor((espaco - 8) / 8));
      const nome = m.nome.length > cabem ? `${m.nome.slice(0, cabem - 1)}…` : m.nome;
      let gira = -(((m.rotacao * 180) / Math.PI) % 180);
      if (m.profundidade > m.largura) gira += 90;
      while (gira > 90) gira -= 180;
      while (gira <= -90) gira += 180;
      const alto = Math.min(m.largura, m.profundidade) * k;
      partes.push(s('g.movel', {
        class: ['movel', ruim && 'ruim', escolhido === m.id && 'escolhido'].filter(Boolean).join(' '),
        'data-movel': m.id, tabindex: '0', role: 'button', 'aria-label': `${m.nome}, ${ruim || 'cabe'}. Setas movem; Enter abre as opções`,
      },
      s('polygon', { points: q.map((p) => p.join(',')).join(' ') }),
      s('circle.toque-movel', { cx: centro[0], cy: centro[1], r: 24 }),
      s('g', { transform: `translate(${centro}) rotate(${gira})` },
        alto > 16 && s('text', { y: ruim && alto > 38 ? -9 : 0 }, nome),
        ruim && alto > 38 && s('text.aviso-movel', { y: 9 }, espaco > ruim.length * 8 ? ruim : '!'))));
    }

    // Cantos por cima de tudo
    if (!trancado()) pc.forEach((p, i) => partes.push(s('g.canto', { 'data-canto': i, tabindex: '0', role: 'button', 'aria-label': `Canto ${i + 1}. Setas movem 1 centímetro; Enter abre as opções` },
      s('circle.toque-canto', { cx: p[0], cy: p[1], r: 23 }), s('circle.alca', { cx: p[0], cy: p[1], r: 8 }))));

    if (trancado()) for (const g of partes) if (g.hasAttribute('tabindex') && g.dataset.movel == null) { g.removeAttribute('tabindex'); g.setAttribute('role', 'img'); g.setAttribute('aria-label', g.getAttribute('aria-label').split('. ')[0]); }
    if (legenda.length) partes.push(s('text.legenda-cotas', { x: W / 2, y: H - 14 }, legenda.join(' · ')));
    const foco = document.activeElement?.closest?.('#desenho [tabindex]');
    const chave = foco && ['canto', 'parede', 'movel', 'abertura'].find((c) => c in foco.dataset);
    const qual = chave && foco.dataset[chave];
    desenho.replaceChildren(s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': `${frente ? 'Vista de frente' : 'Planta'}: ${a.nome}` }, partes), escala);
    // Quadriculado de 1 m, preso ao primeiro canto do desenho.
    for (const [nome, v] of [['--metro', k], ['--ox', pc[0][0]], ['--oy', pc[0][1]]]) desenho.style.setProperty(nome, `${v}px`);
    const numero = $('.valor', faixa); // arrastando um canto, a área acompanha
    if (numero && !escolhido) numero.firstChild.data = n(area(a.cantos), 1);
    if (chave) desenho.querySelector(`[data-${chave}="${CSS.escape(qual)}"]`)?.focus({ preventScroll: true });
  }

  function desenharFaixa() {
    const m = amb.moveis.find((x) => x.id === escolhido);
    if (m) {
      faixa.replaceChildren(
        h('p.escolhido', null, h('b', null, m.nome), ` ${n(m.largura)} × ${n(m.profundidade)}${NBSP}m`, frente && h('br'), frente && sobras(m)),
        ...(frente || trancado() ? [] : [h('button.b.dois', { onclick: () => girar(m.id) }, ic('gira'), 'Girar')]),
        ...(trancado() ? [] : [h('button.b.dois', { onclick: () => folhaMovel(m) }, 'Editar')]));
      return;
    }
    const frase = amb.trena ? `Escala conferida: ${metros(amb.trena.medida, true)} na trena`
      : amb.calibrado ? (amb.metodo === 'manual' ? 'Medidas digitadas' : 'Escala conferida com a trena') : 'Estimativa, confira com a trena';
    faixa.replaceChildren(valorDaFita(n(area(amb.cantos), 1), 'm²', frase),
      ...(amb.calibrado ? [] : [botaoConferir(() => folhaLado(amb, mudar, maiorParede(amb), trancado()))]));
  }

  /** Quanto sobra em volta do armário. Negativo é o quanto falta. */
  function sobras(m) {
    const e = extensao(amb.cantos);
    const q = extensao(cantosDoMovel(m));
    const cm = (v) => `${Math.round(v * 100)}${NBSP}cm`;
    return `Sobra: esquerda ${cm(q.x0 - e.x0)}, direita ${cm(e.x1 - q.x1)}, em cima ${cm(e.y1 - q.y1)}, embaixo ${cm(q.y0 - e.y0)}`;
  }

  const girar = (id) => mudar((a) => {
    const m = a.moveis.find((x) => x.id === id);
    m.rotacao = (m.rotacao + Math.PI / 2) % (2 * Math.PI);
  });

  // ---------- gestos ----------
  const tentar = (f) => { try { f(); return true; } catch (erro) { torrada(recado(erro)); return false; } };

  const alvoDe = (el) => {
    const g = el.closest?.('[data-canto],[data-movel],[data-abertura],[data-parede]');
    if (!g) return null;
    const d = g.dataset;
    if (d.canto != null) return { tipo: 'canto', i: Number(d.canto) };
    if (d.movel != null) return { tipo: 'movel', id: d.movel };
    if (d.abertura != null) return { tipo: 'abertura', id: d.abertura };
    return { tipo: 'parede', i: Number(d.parede) };
  };

  function abrirAlvo(alvo) {
    if (trancado()) { torrada('Está trancado. Toque no cadeado para ajustar.'); return; }
    if (alvo.tipo === 'canto') folhaCanto(alvo.i);
    else if (alvo.tipo === 'parede') folhaParede(alvo.i);
    else if (alvo.tipo === 'abertura') folhaAbertura(amb.aberturas.find((x) => x.id === alvo.id));
  }

  /** Aplica o deslocamento do gesto sobre uma cópia do começo. */
  function deslocar(a, g, p) {
    if (g.alvo.tipo === 'canto') {
      moverCanto(a, g.alvo.i, { x: g.de.x + p.x - g.toque.x, y: g.de.y + p.y - g.toque.y });
    } else if (g.alvo.tipo === 'movel') {
      const m = a.moveis.find((x) => x.id === g.alvo.id);
      Object.assign(m, { x: g.de.x + p.x - g.toque.x, y: g.de.y + p.y - g.toque.y });
      if (frente && g.x != null) encostar(a, m); // só com o dedo: a seta precisa andar 1 cm
    } else {
      const ab = a.aberturas.find((x) => x.id === g.alvo.id);
      const parede = paredes(a.cantos)[ab.parede];
      const anda = (p.x - g.toque.x) * Math.cos(parede.angulo) + (p.y - g.toque.y) * Math.sin(parede.angulo);
      ab.posicao = Math.max(0, Math.min(parede.comprimento - ab.largura, g.de + anda));
    }
  }

  /** Armário solto perto do piso, do teto ou da ponta encosta sozinho. */
  function encostar(a, m) {
    const e = extensao(a.cantos);
    const q = extensao(cantosDoMovel(m));
    const perto = (...ds) => ds.filter((d) => Math.abs(d) < 0.05).sort((x, y) => Math.abs(x) - Math.abs(y))[0] ?? 0;
    m.x += perto(e.x0 - q.x0, e.x1 - q.x1);
    m.y += perto(e.y0 - q.y0, e.y1 - q.y1);
  }

  desenho.addEventListener('pointerdown', (e) => {
    if (gesto || e.button > 0) return;
    const alvo = alvoDe(e.target);
    if (!alvo) {
      if (escolhido) { escolhido = null; atualizar(); }
      return;
    }
    const de = {
      canto: () => ({ ...amb.cantos[alvo.i] }),
      movel: () => { const m = amb.moveis.find((x) => x.id === alvo.id); return { x: m.x, y: m.y }; },
      abertura: () => amb.aberturas.find((x) => x.id === alvo.id).posicao,
      parede: () => null,
    }[alvo.tipo]();
    gesto = { alvo, de, toque: naPlanta(e), x: e.clientX, y: e.clientY, dedo: e.pointerId, arrastando: false, valido: true, novo: null };
    desenho.setPointerCapture(e.pointerId);
  });

  desenho.addEventListener('pointermove', (e) => {
    if (!gesto || e.pointerId !== gesto.dedo || gesto.alvo.tipo === 'parede' || trancado()) return;
    if (!gesto.arrastando && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) < ARRASTO) return;
    gesto.arrastando = true;
    const novo = copiar(amb);
    let valido = true;
    try {
      gesto.ponto = naPlanta(e);
      deslocar(novo, gesto, gesto.ponto);
      if (autoIntersecta(novo.cantos)) valido = false;
    } catch { valido = false; }
    gesto.valido = valido;
    if (valido) { gesto.novo = novo; gesto.bom = gesto.ponto; desenhar(novo); }
    desenho.classList.toggle('bloqueado', !valido);
    if (gesto.alvo.tipo === 'canto') lupa(e, gesto.novo ?? amb, gesto.alvo.i);
  });

  function soltar(e, cancelado) {
    if (!gesto || e.pointerId !== gesto.dedo) return;
    const g = gesto;
    gesto = null;
    $('.lupa', tela)?.remove();
    desenho.classList.remove('bloqueado');
    if (!g.arrastando) {
      if (cancelado) return;
      if (g.alvo.tipo === 'movel') { escolhido = escolhido === g.alvo.id ? null : g.alvo.id; atualizar(); } else abrirAlvo(g.alvo);
      return;
    }
    esc = null;
    if (cancelado) { atualizar(); return; }
    if (!g.valido) { torrada('As paredes não podem se cruzar.'); atualizar(); return; }
    if (g.alvo.tipo === 'movel') escolhido = g.alvo.id;
    if (!tentar(() => mudar((a) => deslocar(a, g, g.bom)))) atualizar();
  }
  desenho.addEventListener('pointerup', (e) => soltar(e, false));
  desenho.addEventListener('pointercancel', (e) => soltar(e, true));

  desenho.addEventListener('keydown', (e) => {
    const alvo = alvoDe(e.target);
    if (!alvo) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (alvo.tipo === 'movel') { escolhido = alvo.id; atualizar(); faixa.querySelector('button')?.focus(); } else abrirAlvo(alvo);
      return;
    }
    const d = SETAS[e.key];
    if (!d || alvo.tipo === 'parede' || trancado()) return;
    e.preventDefault();
    const de = alvo.tipo === 'canto' ? amb.cantos[alvo.i]
      : alvo.tipo === 'movel' ? amb.moveis.find((m) => m.id === alvo.id) : amb.aberturas.find((x) => x.id === alvo.id).posicao;
    // Na porta, qualquer seta para a direita ou para cima avança ao longo da parede.
    let p = { x: d[0], y: d[1] };
    if (alvo.tipo === 'abertura') {
      const { angulo } = paredes(amb.cantos)[amb.aberturas.find((x) => x.id === alvo.id).parede];
      const passo = d[0] + d[1];
      p = { x: Math.cos(angulo) * passo, y: Math.sin(angulo) * passo };
    }
    tentar(() => mudar((a) => {
      deslocar(a, { alvo, de: typeof de === 'number' ? de : { x: de.x, y: de.y }, toque: { x: 0, y: 0 } }, p);
      if (autoIntersecta(a.cantos)) throw Object.assign(new Error('As paredes não podem se cruzar.'), { name: 'ErroDeMedida' });
    }));
  });

  /** O dedo tapa o canto: a lupa mostra acima dele o encontro das paredes e as duas medidas. */
  function lupa(e, a, i) {
    const r = tela.getBoundingClientRect();
    let el = $('.lupa', tela);
    if (!el) { el = h('div.lupa', { 'aria-hidden': 'true' }); tela.append(el); }
    const [x, y] = px(a.cantos[i]);
    const ps = paredes(a.cantos);
    const N = ps.length;
    const pontos = a.cantos.map(px).map((p) => p.join(',')).join(' ');
    el.replaceChildren(
      s('svg', { viewBox: `${x - 24} ${y - 24} 48 48`, width: 96, height: 96 },
        s('polygon', { points: pontos }), s('circle', { cx: x, cy: y, r: 4 })),
      h('span', null, `${metros(ps[(i + N - 1) % N].comprimento, true)} · ${metros(ps[i].comprimento, true)}`));
    const meia = 66;
    const px0 = Math.max(meia + 4, Math.min(r.width - meia - 4, e.clientX - r.left));
    const acima = e.clientY - r.top - 176;
    el.style.left = `${px0 - meia}px`;
    el.style.top = `${acima > 4 ? acima : e.clientY - r.top + 48}px`;
  }

  // ---------- folhas ----------
  const folhaParede = (i) => folhaLado(amb, mudar, i);

  function folhaCanto(i) {
    const xs = amb.cantos.map((c) => c.x);
    const ys = amb.cantos.map((c) => c.y);
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    abrirFolha((fechar) => {
      const cx = campo('Para a direita (m)', digitado(amb.cantos[i].x - x0));
      const cy = campo('Para cima (m)', digitado(amb.cantos[i].y - y0));
      const erro = linhaDeErro();
      const ler = (c) => { const t = c.entrada.value.trim(); return t.startsWith('-') ? (num(t.slice(1)) == null ? null : -num(t.slice(1))) : num(t); };
      const ok = (e) => {
        e.preventDefault();
        const [x, y] = [ler(cx), ler(cy)];
        if (x == null || y == null) return erro.dizer('Digite a posição em metros. Ex.: 2,50', x == null ? cx.entrada : cy.entrada);
        try {
          mudar((a) => {
            moverCanto(a, i, { x: x0 + x, y: y0 + y });
            if (autoIntersecta(a.cantos)) throw Object.assign(new Error('As paredes não podem se cruzar.'), { name: 'ErroDeMedida' });
          });
          fechar();
        } catch (falha) { erro.dizer(recado(falha), cx.entrada); }
        return undefined;
      };
      return [
        h('h2', null, `Canto ${i + 1}`),
        h('p', null, 'Posição a partir da ponta de baixo, à esquerda, da planta.'),
        h('form.pilha', { onsubmit: ok, novalidate: true }, h('div.par.c2', null, cx, cy), erro, h('button.b', { type: 'submit' }, 'Mover canto')),
        amb.cantos.length > 3 && h('button.b.txt', { onclick: () => { fechar(); tentar(() => mudar((a) => tirarCanto(a, i))); } }, 'Tirar este canto'),
      ].filter(Boolean);
    });
  }

  function folhaEndireitar() {
    let novo;
    try { novo = esquadrejar(amb.cantos); } catch (erro) { torrada(recado(erro)); return; }
    const mudou = novo.reduce((m, c, i) => Math.max(m, Math.hypot(c.x - amb.cantos[i].x, c.y - amb.cantos[i].y)), 0);
    abrirFolha((fechar) => (mudou < 0.001 ? [
      h('h2', null, 'Nada para endireitar'),
      h('p', null, 'Os cantos já estão retos, ou são tão inclinados que o app prefere não mexer.'),
    ] : [
      h('h2', null, 'Endireitar os cantos?'),
      h('p', null, `Os cantos quase retos passam a ter 90 graus. O que mais anda sai ${Math.max(1, Math.round(mudou * 100))}${NBSP}cm do lugar.`),
      h('p', null, 'Isso esconde parede torta: em vistoria ou móvel sob medida, deixe como está.'),
      h('button.b', { onclick: () => { fechar(); esc = null; tentar(() => mudar((a) => trocarCantos(a, novo))); } }, 'Endireitar'),
    ]), { sair: mudou < 0.001 ? 'Fechar' : 'Cancelar' });
  }

  function folhaAbertura(ab, tipo = ab?.tipo) {
    const porta = tipo === 'porta';
    const ps = paredes(amb.cantos);
    abrirFolha((fechar) => {
      const largura = campo('Largura (m)', digitado(ab?.largura ?? (porta ? 0.8 : 1.2)));
      const altura = campo('Altura (m)', digitado(ab?.altura ?? (porta ? 2.1 : 1.2)));
      const peitoril = campo('Altura do piso até a janela (m)', digitado(ab?.peitoril ?? 1));
      const posicao = campo('Distância do começo da parede (m)', ab ? digitado(ab.posicao) : '', { placeholder: 'no meio' });
      const onde = h('select', null, ps.map((p) => h('option', { value: p.i }, `Parede ${p.i + 1}, ${metros(p.comprimento, amb.calibrado)}`)));
      onde.value = String(ab?.parede ?? maiorParede(amb));
      const erro = linhaDeErro();
      const ok = (e) => {
        e.preventDefault();
        const [l, a] = [num(largura.entrada.value), num(altura.entrada.value)];
        if (!l || !a) return erro.dizer('Digite largura e altura em metros. Ex.: 0,80', l ? altura.entrada : largura.entrada);
        const pe = porta ? 0 : num(peitoril.entrada.value);
        if (pe == null) return erro.dizer('Digite a altura em metros. Ex.: 1,00', peitoril.entrada);
        const w = Number(onde.value);
        const total = ps[w].comprimento;
        if (l > total) return erro.dizer(`A abertura é maior que a parede, que tem ${metros(total, amb.calibrado)}.`, largura.entrada);
        let pos = posicao.entrada.value.trim() ? num(posicao.entrada.value) : null;
        if (posicao.entrada.value.trim() && pos == null) return erro.dizer('Digite a distância em metros. Ex.: 0,50', posicao.entrada);
        const nova = { id: ab?.id ?? novoId(), tipo, parede: w, largura: l, altura: a, peitoril: pe };
        const outras = amb.aberturas.filter((x) => x.id !== ab?.id && x.parede === w);
        if (pos == null) pos = vaga(total, l, outras);
        if (pos + l > total + 0.001) return erro.dizer('Desse ponto a abertura passa do fim da parede.', posicao.entrada);
        if (outras.some((o) => pos < o.posicao + o.largura && o.posicao < pos + l && pe < o.peitoril + o.altura && o.peitoril < pe + a)) {
          return erro.dizer('Já existe uma porta ou janela nesse lugar.', posicao.entrada);
        }
        if (amb.peDireito != null && pe + a > amb.peDireito + 0.001) return erro.dizer(`Passa do teto, que está a ${metros(amb.peDireito, true)}.`, altura.entrada);
        try {
          mudar((x) => {
            nova.posicao = pos;
            const k = x.aberturas.findIndex((o) => o.id === nova.id);
            if (k >= 0) x.aberturas[k] = nova; else x.aberturas.push(nova);
          }, ab ? null : `Arraste a ${tipo} para acertar o lugar.`);
          fechar();
        } catch (falha) { erro.dizer(recado(falha)); }
        return undefined;
      };
      return [
        h('h2', null, ab ? (porta ? 'Porta' : 'Janela') : `Nova ${tipo}`),
        h('form.pilha', { onsubmit: ok, novalidate: true },
          h('label.campo', null, h('span', null, 'Parede'), onde),
          h('div.par.c2', null, largura, altura), !porta && peitoril, posicao, erro,
          h('button.b', { type: 'submit' }, ab ? 'Salvar' : `Colocar ${tipo}`)),
        ab && h('button.b.txt', { onclick: () => { fechar(); mudar((x) => { x.aberturas = x.aberturas.filter((o) => o.id !== ab.id); }); } }, `Tirar a ${tipo}`),
      ].filter(Boolean);
    });
  }

  /** Meio da parede ou, se estiver ocupado, o lugar livre mais perto dele. */
  function vaga(total, l, outras) {
    const meio = (total - l) / 2;
    const livre = (p) => p >= 0 && p + l <= total && outras.every((o) => p >= o.posicao + o.largura || p + l <= o.posicao);
    const opcoes = [meio, 0, total - l, ...outras.flatMap((o) => [o.posicao - l, o.posicao + o.largura])].filter(livre);
    return opcoes.sort((a, b) => Math.abs(a - meio) - Math.abs(b - meio))[0] ?? meio;
  }

  function folhaMovel(m, base = frente ? { nome: 'Armário', l: 1.6, p: 2.2, y: 0 } : { nome: 'Sofá', l: 2.2, p: 0.95 }) {
    abrirFolha((fechar) => {
      const nome = campo('Nome', m?.nome ?? base.nome, { inputmode: 'text', maxlength: '40' });
      const largura = campo('Largura (m)', digitado(m?.largura ?? base.l));
      const fundo = campo(frente ? 'Altura (m)' : 'Profundidade (m)', digitado(m?.profundidade ?? base.p));
      const giro = campo('Giro (graus)', m ? digitado(Math.round((m.rotacao * 1800) / Math.PI) / 10, 1) : '0');
      const erro = linhaDeErro();
      const ok = (e) => {
        e.preventDefault();
        const [l, p, g] = [num(largura.entrada.value), num(fundo.entrada.value), num(giro.entrada.value)];
        if (!l || !p) return erro.dizer(`Digite largura e ${frente ? 'altura' : 'profundidade'} em metros. Ex.: 0,95`, l ? fundo.entrada : largura.entrada);
        if (g == null) return erro.dizer('Digite o giro em graus, de 0 a 360.', giro.entrada);
        const novo = { id: m?.id ?? novoId(), nome: nome.entrada.value.trim() || 'Móvel', largura: l, profundidade: p, rotacao: ((g % 360) * Math.PI) / 180 };
        try {
          mudar((a) => {
            Object.assign(novo, m ? { x: m.x, y: m.y } : lugarLivre(novo, base.y));
            const k = a.moveis.findIndex((x) => x.id === novo.id);
            if (k >= 0) a.moveis[k] = novo; else a.moveis.push(novo);
          });
          escolhido = novo.id;
          fechar();
          atualizar();
        } catch (falha) { erro.dizer(recado(falha), largura.entrada); }
        return undefined;
      };
      return [
        h('h2', null, m ? `Editar ${frente ? 'item' : 'móvel'}` : frente ? (base.y ? 'Marcar um obstáculo' : 'Ver se o armário cabe') : 'Ver se um móvel cabe'),
        h('form.pilha', { onsubmit: ok, novalidate: true }, nome, h('div.par.c2', null, largura, fundo), !frente && giro,
          h('p.apoio', null, frente && base.y ? 'Janela, porta, tomada ou o que atrapalhar. Depois arraste para o lugar.' : 'Serve para estudar a posição. Para móvel planejado e esquadria, meça com trena.'), erro,
          h('button.b', { type: 'submit' }, m ? 'Salvar' : frente ? 'Colocar na parede' : 'Colocar na planta')),
        m && h('button.b.txt', { onclick: () => { escolhido = null; fechar(); mudar((a) => { a.moveis = a.moveis.filter((x) => x.id !== m.id); }); } }, frente ? 'Tirar da parede' : 'Tirar da planta'),
      ].filter(Boolean);
    });
  }

  /** Entra onde cabe, o mais perto do meio. Se não couber em lugar nenhum, entra no meio e avisa. */
  function lugarLivre(movel, base) {
    const xs = amb.cantos.map((c) => c.x);
    const ys = amb.cantos.map((c) => c.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const meio = { x: (x0 + x1) / 2, y: base == null ? (y0 + y1) / 2 : y0 + base + movel.profundidade / 2 };
    const pontos = [];
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) pontos.push({ x: x0 + ((x1 - x0) * i) / 20, y: y0 + ((y1 - y0) * j) / 20 });
    pontos.push(meio);
    if (base != null) for (let i = 0; i <= 40; i++) pontos.push({ x: x0 + movel.largura / 2 + ((x1 - x0 - movel.largura) * i) / 40, y: meio.y });
    pontos.sort((a, b) => Math.hypot(a.x - meio.x, a.y - meio.y) - Math.hypot(b.x - meio.x, b.y - meio.y));
    return pontos.find((p) => {
      const v = verificarMoveis({ ...amb, moveis: [...amb.moveis, { ...movel, ...p }] }).at(-1);
      return v.dentro && !v.colideCom.length;
    }) ?? meio;
  }

  // ---------- ciclo ----------
  function atualizar() {
    porCadeado();
    if (!amb.moveis.some((m) => m.id === escolhido)) escolhido = null;
    desf.setAttribute('aria-disabled', String(!acoes.temHistorico()));
    $('h1', tela).textContent = amb.nome;
    esc = null;
    desenharFaixa(); // antes: a altura dela muda o espaço do desenho
    desenhar();
  }
  const observador = new ResizeObserver(() => { if (!gesto) { esc = null; desenhar(); } });
  tela.atualizar = atualizar;
  tela.aoMostrar = () => { atualizar(); observador.observe(desenho); };
  tela.aoSair = () => observador.disconnect();
  return tela;
}

/** Um lado: conferir com a trena e, sem `soConferir`, mudar só ele ou pôr um canto no meio. Serve à planta e à lista de Medidas. */
export function folhaLado(amb, mudar, i, soConferir = false) {
  folhaConferir(amb, i, mudar, soConferir ? {} : {
    extras: (fechar, entrada, erro) => {
      const dividir = h('button.b.txt', { onclick: () => {
        fechar();
        try { mudar((a) => { dividirParede(a, i); }, 'Canto novo no meio da parede. Arraste para o lugar.'); } catch (falha) { torrada(recado(falha)); }
      } }, 'Pôr um canto no meio desta parede');
      if (!amb.calibrado) return [dividir];
      return [h('button.b.dois', { onclick: () => {
        const v = num(entrada.value);
        if (!v) { erro.dizer('Digite a medida em metros. Ex.: 4,10', entrada); return; }
        try {
          mudar((a) => {
            mudarParede(a, i, v);
            if (autoIntersecta(a.cantos)) throw Object.assign(new Error('Com essa medida as paredes se cruzam.'), { name: 'ErroDeMedida' });
          });
          fechar();
        } catch (falha) { erro.dizer(recado(falha), entrada); }
      } }, 'Mudar só esta parede'), dividir];
    },
  });
}
