// Medir por foto sem marcar nada: o app acha piso, paredes e vãos e mostra as medidas em cima deles.
// A pessoa toca numa medida que sabe, digita o valor, e todas as outras e as áreas aparecem.
// Uma segunda foto do mesmo lugar completa o que a primeira não mostra. A aba 3D junta tudo.
import { cm, digitado, h, ic, m2, n, NBSP, num, recado, torrada } from '../base.js';
import { agrupar, calcular, donoDe, sabidas } from '../conjunto.js';
import { abrirFolha, botaoFechar, campo, confirmar, linhaDeErro } from '../folha.js';
import { em, encaixar, ler, novaFoto, parar } from '../leitura.js';
import { quadro } from '../quadro.js';
import { relevo } from '../relevo.js';
import { botaoIcone } from './comum.js';
import { guardarMedicao } from './medir.js';

const COR = { sei: '#6ea8ff', ruim: '#ff8a7a', conta: '#ffcb2e', outra: '#ffffff', canteiro: '#9be07a' };
const TITULO = { altura: 'Altura', piso: 'Largura', parede: 'Largura ou altura do vão' };
const PODE_ERRAR = 0.15;

/** `base`: { foto, focal35 }. */
export const trabalhoAutomatico = (base) => ({ tipo: 'auto', fotos: [novaFoto(base)], aba: 0, grupos: [], junta: null, encaixe: null, olhar: { alto: 0.95, volta: 0, perto: 1.2 } });

/** Centro de massa do contorno. */
function centro(ps) {
  let [s, x, y] = [0, 0, 0];
  ps.forEach((a, i) => { const b = ps[(i + 1) % ps.length]; const c = a.x * b.y - b.x * a.y; s += c; x += (a.x + b.x) * c; y += (a.y + b.y) * c; });
  return s ? { x: x / (3 * s), y: y / (3 * s) } : { ...ps[0] };
}
function dentro(p, ps) {
  let d = false;
  ps.forEach((a, i) => { const b = ps[(i + 1) % ps.length]; if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y)) d = !d; });
  return d;
}
function ateLinha(p, { a, b }) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const s = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * s, p.y - a.y - dy * s);
}
/** No meio; se já houver algo ali, um pouco para o lado de algum canto. */
const lugares = (ps) => { const c = centro(ps); return [c, ...[0.3, 0.5].flatMap((s) => ps.map((p) => ({ x: c.x + (p.x - c.x) * s, y: c.y + (p.y - c.y) * s }))).filter((p) => dentro(p, ps))]; };

/**
 * `largar`: outra foto. `pronto`: gravou. `aMao(t)`: segue marcando à mão a partir do que já há.
 * `abrir(camera)`: pede uma foto à pessoa -> { foto, focal35 }. `redesenhar`: monta a tela de novo.
 */
export function medirSozinho(t, { largar, pronto, aMao, abrir, redesenhar }) {
  const em3d = t.aba === '3d';
  const f = em3d ? t.fotos[0] : t.fotos[t.aba];
  const segunda = t.fotos[1] ?? null;
  // Marcando à mão os pontos iguais: foto 1, foto 2, foto 1, foto 2.
  const vez = t.encaixe && !t.encaixe.procurando && !em3d ? t.encaixe.pontos : null;
  let contas = t.grupos.length ? calcular(t) : null;
  let ajuste = null; // { alvo, pontos }: pontas ou contorno que a pessoa está arrastando
  let salvando = false;

  const lida = () => f.estado === 'pronto' && (f === t.fotos[0] || Boolean(t.junta));
  const tem = () => Boolean(contas?.vistas[0]);
  const contados = () => t.grupos.filter((g) => g.conta);
  const incerta = (a) => a && a.erro > PODE_ERRAR * a.valor;
  const vista = () => contas?.vistas[t.fotos.indexOf(f)] ?? null;

  const titulo = h('b');
  const texto = h('span');
  const barra = h('progress', { max: '1', 'aria-label': 'Andamento' });
  const leitura = h('p.leitura', { role: 'status' });
  const itens = h('div.itens');
  const botoes = h('div.par.dupla');
  const abas = h('div.modos.fotos', { role: 'group', 'aria-label': 'Fotos' });

  const q = em3d ? relevo({ cena: () => contas.cena(), textos: textos3d, aoTocar: folhaArea, olhar: t.olhar }) : quadro(f.foto, {
    pontos: () => (vez ? vez[t.aba] : ajuste?.pontos ?? []),
    criar(p) {
      if (!vez || t.encaixe.procurando || vez[t.aba].length > t.encaixe.numero) return null;
      vez[t.aba].push(p);
      return p;
    },
    tirar: (p) => { if (vez) vez[t.aba].splice(vez[t.aba].indexOf(p), 1); },
    aoMudar: () => mudou(),
    tocar: vez ? null : tocar,
    pintar,
  });

  function tocar(p, raio) {
    if (!lida() || ajuste) return;
    const perto = f.vaos.map((v) => {
      const o = v.visto && em(v, v.visto); // rótulo que não coube não recebe toque; a linha, sim
      return { v, d: Math.min(o ? Math.hypot(o.x - p.x, o.y - p.y) : Infinity, ateLinha(p, v) + raio * 0.7) };
    }).filter((o) => o.d < raio * 1.2).sort((a, b) => a.d - b.d)[0];
    const placa = f.regioes.filter((r) => tem() && r.visto).map((r) => ({ r, d: Math.hypot(r.visto.x - p.x, r.visto.y - p.y) }))
      .filter((o) => o.d < raio && !(perto?.d < o.d)).sort((a, b) => a.d - b.d)[0];
    if (placa) { folhaArea(donoDe(t, placa.r), placa.r); return; }
    if (perto) { folhaMedida(perto.v); return; }
    const canteiro = t.grupos.find((g) => g.tipo === 'canteiro' && dentro(p, contas.naFoto(f, g)));
    if (canteiro) { folhaArea(canteiro); return; }
    const r = f.regioes.filter((o) => o.tipo !== 'vao' && dentro(p, o.pontos)).sort((a, b) => (a.tipo === 'piso' ? 0 : 1) - (b.tipo === 'piso' ? 0 : 1))[0];
    if (r) folhaArea(donoDe(t, r), r);
  }

  function pintar(d) {
    if (vez) {
      vez[t.aba].forEach((p, i) => { d.alca(p, COR.conta); d.texto({ x: p.x, y: p.y + f.foto.height * 0.05 }, [`${i + 1}`]); });
      return;
    }
    if (!lida()) return;
    for (const r of f.regioes) r.visto = null;
    const mostrar = ajuste ? [ajuste.alvo] : null;
    const feitosNoPiso = new Set();
    for (const r of f.regioes) {
      if (mostrar && !mostrar.includes(r)) continue;
      const g = donoDe(t, r);
      const conta = g?.conta;
      if (r.tipo === 'piso' && !ajuste) { // o mesmo piso pode ter sido achado em pedaços
        if (feitosNoPiso.has(g)) continue;
        feitosNoPiso.add(g);
      }
      d.contorno(r.tipo === 'piso' && !ajuste ? contas.naFoto(f, g) : r.pontos, conta ? COR.conta : COR.outra, true, { larg: conta ? 2.5 : 1, fundo: conta ? 'rgba(255,203,46,.25)' : r.tipo === 'piso' ? null : 'rgba(110,168,255,.10)' });
    }
    const canteiros = ajuste ? [] : t.grupos.filter((g) => g.tipo === 'canteiro').map((g) => ({ g, ps: contas.naFoto(f, g) })).filter(({ ps }) => ps.length > 2);
    for (const { g, ps } of canteiros) d.contorno(ps, g.conta ? COR.canteiro : COR.outra, true, { larg: g.conta ? 2.5 : 1, fundo: null });
    for (const v of f.vaos) {
      if (mostrar && !mostrar.includes(v)) continue;
      d.contorno([v.a, v.b], !contas.combina(f, v) ? COR.ruim : v.valor || !tem() ? COR.sei : COR.outra, false, { larg: v.valor || !tem() ? 3 : 1.5 });
    }
    if (ajuste) { ajuste.pontos.forEach((p) => d.alca(p, COR.conta)); return; }
    const rotulo = (v) => {
      const valor = v.valor ?? vista()?.medir(v)?.valor;
      if (!valor && tem()) return;
      const linhas = [valor ? `${n(valor)} m` : v.tipo === 'altura' ? 'altura ?' : 'largura ?'];
      v.visto = [v.onde, 0.5, 0.35, 0.65, 0.2, 0.8].find((s) => d.texto(em(v, s), linhas, v.valor ? COR.sei : null)) ?? null;
    };
    // O que a pessoa digitou, depois as áreas, e o resto onde couber. Ampliar a foto abre espaço.
    f.vaos.filter((v) => v.valor).forEach(rotulo);
    const feitos = new Set();
    for (const r of tem() ? [...f.regioes].sort((a, b) => Math.abs(tamanho(b)) - Math.abs(tamanho(a))) : []) {
      const g = donoDe(t, r);
      const a = g && !feitos.has(g) && contas.area(g);
      if (!a || (r.tipo !== 'piso' && !g.conta)) continue;
      feitos.add(g);
      r.visto = lugares(r.tipo === 'piso' ? contas.naFoto(f, g) : r.pontos).find((p) => d.texto(p, [g.nome, m2(a.valor)]));
    }
    for (const { g, ps } of tem() ? canteiros : []) lugares(ps).find((p) => d.texto(p, [g.nome, m2(contas.area(g).valor)]));
    f.vaos.filter((v) => !v.valor).forEach(rotulo);
  }
  const tamanho = ({ pontos: ps }) => ps.reduce((s, a, i) => { const b = ps[(i + 1) % ps.length]; return s + a.x * b.y - b.x * a.y; }, 0);

  /** Nome e área no meio, e o comprimento dos lados que importam. */
  function textos3d() {
    const pisos = t.grupos.filter((g) => g.tipo !== 'parede');
    const areas = pisos.map((g) => { const a = contas.area(g); return { em: lugares(contas.contorno(g)), linhas: a ? [g.nome, m2(a.valor)] : [g.nome] }; });
    if (!tem()) return areas;
    const vistos = [];
    const lados = [...pisos].sort((a, b) => b.conta - a.conta).flatMap((g) => {
      const ps = contas.contorno(g);
      return ps.map((a, i) => {
        const b = ps[(i + 1) % ps.length];
        return { l: Math.hypot(a.x - b.x, a.y - b.y), em: [0.5, 0.3, 0.7, 0.15, 0.85].map((s) => ({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s })) };
      });
    }).filter(({ l, em: [m] }) => {
      // O lado que dois pisos dividem é escrito uma vez só.
      if (l < 0.2 || vistos.some((v) => Math.abs(v.l - l) < 0.05 && Math.hypot(v.m.x - m.x, v.m.y - m.y) < 0.1)) return false;
      return vistos.push({ l, m });
    }).sort((a, b) => b.l - a.l).map(({ em: onde, l }) => ({ em: onde, linhas: [`${n(l)} m`] }));
    return [...areas, ...lados];
  }

  function mudou() {
    if (t.fotos[0].estado === 'pronto') {
      if (!t.grupos.length) agrupar(t);
      contas = calcular(t);
    }
    montarAbas();
    barra.hidden = f.estado !== 'lendo' && !(t.encaixe?.procurando && !em3d && (vez || !lida()));
    itens.replaceChildren();
    leitura.textContent = '';
    if (ajuste) telaAjuste(); else if (vez || (t.encaixe && !em3d && !lida())) telaEncaixe(); else if (em3d || lida()) telaPronta(); else telaLendo();
    if (em3d) q.refazer(); else q.desenhar();
  }

  function montarAbas() {
    abas.hidden = t.fotos[0].estado !== 'pronto' || Boolean(ajuste);
    const ir = (aba) => () => { if (t.aba !== aba) { t.aba = aba; redesenhar(); } };
    const aba = (qual, nome) => h('button', { 'aria-pressed': String(t.aba === qual), disabled: Boolean(vez) && t.aba !== qual, onclick: ir(qual) }, nome);
    abas.replaceChildren(aba(0, segunda ? 'Foto 1' : 'Foto'), segunda ? aba(1, 'Foto 2') : h('button', { onclick: folhaOutra }, ic('mais'), '2ª foto'), aba('3d', '3D'));
  }

  // ---------- estados da leitura ----------
  const tirarSegunda = () => { parar(segunda); t.fotos.pop(); t.junta = null; t.encaixe = null; t.fotos[0].t = t.fotos[0].lida; t.aba = 0; agrupar(t); redesenhar(); };
  function telaLendo() {
    const outra = f === segunda;
    const desistir = outra ? h('button.b.dois', { onclick: tirarSegunda }, 'Remover esta foto') : h('button.b.dois', { onclick: () => { parar(f); aMao(t); } }, 'Marcar à mão');
    const TEXTOS = {
      rede: ['Não consegui baixar o reconhecimento', 'Ele é baixado uma vez só. Confira a internet e tente de novo, ou marque à mão.'],
      falhou: ['Não consegui ler esta foto', 'O celular pode estar sem memória livre. Feche outros aplicativos e tente de novo, ou marque à mão.'],
      nada: ['Não achei o que medir', 'O app precisa ver um pedaço do piso e o pé das paredes. Tire a foto mais de longe ou de um canto.'],
    };
    if (f.estado !== 'lendo') {
      [titulo.textContent, texto.textContent] = TEXTOS[f.estado];
      botoes.replaceChildren(desistir, f.estado === 'nada' ? h('button.b', { onclick: outra ? () => { tirarSegunda(); folhaOutra(); } : largar }, 'Outra foto') : h('button.b', { onclick: () => { comecar(f); mudou(); } }, 'Tentar de novo'));
      return;
    }
    barra.value = f.parte;
    const baixando = f.etapa === 'baixar' && f.parte > 0;
    titulo.textContent = baixando ? `Baixando o reconhecimento: ${n(f.parte * 100, 0)}%` : outra ? 'Reconhecendo a segunda foto' : 'Reconhecendo a foto';
    texto.textContent = baixando ? 'São 66 MB, só na primeira vez. Depois funciona sem internet.' : 'Procurando piso, paredes, portão e portas. A foto não sai do celular.';
    botoes.replaceChildren(desistir);
  }
  function comecar(foto) {
    ler(foto, () => {
      if (foto === t.fotos[1] && foto.estado === 'pronto') { juntarFotos(null); return; }
      t.avisar?.();
    });
  }
  function juntarFotos(pontos) {
    t.encaixe = { procurando: true, pontos: pontos ?? [[], []], numero: 0 };
    encaixar(t.fotos[0], t.fotos[1], pontos && [0, 1].map((i) => [pontos[0][i], pontos[1][i]]), (r) => {
      if (!r) {
        t.encaixe = { procurando: false, pontos: [[], []], numero: 0, falhou: Boolean(pontos) };
        t.aba = 0;
      } else {
        t.encaixe = null;
        t.junta = r;
        [t.fotos[0].t, t.fotos[1].t] = [r.a, r.b];
        agrupar(t);
        t.aba = '3d';
      }
      t.refazer?.();
    });
    t.avisar?.();
  }
  function telaEncaixe() {
    const e = t.encaixe;
    if (e.procurando) {
      barra.removeAttribute('value');
      titulo.textContent = 'Juntando as duas fotos';
      texto.textContent = 'Procurando as mesmas marcas do piso nas duas. Pode levar meio minuto.';
      botoes.replaceChildren(h('button.b.dois', { onclick: tirarSegunda }, 'Cancelar'));
      return;
    }
    const marcado = e.pontos[t.aba].length > e.numero;
    titulo.textContent = t.aba === 0 ? `Ponto ${e.numero + 1} de 2` : `O mesmo ponto ${e.numero + 1}, na foto 2`;
    texto.textContent = t.aba === 0
      ? `${e.falhou ? 'Esses pontos não encaixaram. ' : e.numero ? '' : 'Não consegui juntar sozinho. '}Toque num ponto do piso que apareça nas duas fotos, como um canto${e.numero ? ', longe do primeiro' : ''}.`
      : 'Toque exatamente no mesmo lugar do piso. Arraste para acertar com a lupa.';
    botoes.replaceChildren(h('button.b.dois', { onclick: tirarSegunda }, 'Remover 2ª foto'), h('button.b', {
      'aria-disabled': String(!marcado),
      onclick: () => {
        if (e.pontos[t.aba].length <= e.numero) return;
        if (t.aba === 0) t.aba = 1;
        else if (e.numero === 0) { t.aba = 0; e.numero = 1; } else { juntarFotos(e.pontos); return; }
        redesenhar();
      },
    }, 'Próximo'));
  }

  // ---------- lida ----------
  function telaPronta() {
    const ruim = t.fotos.some((o) => sabidas(o).some((v) => !contas.combina(o, v)));
    const dizer = (a, b) => { titulo.textContent = a; texto.textContent = b; };
    if (contas.problema) dizer('Algo não bate', contas.problema);
    else if (ruim) dizer('As medidas não combinam', 'Alguma foi digitada errada ou está com as pontas fora do lugar. Toque nela para conferir.');
    else if (em3d && t.junta) dizer('As duas fotos juntas', tem() ? 'Confira em Foto 1 e Foto 2 se o contorno amarelo bate com o piso. Aqui, um dedo gira e dois ampliam.' : 'Volte a uma das fotos e toque numa medida que você sabe. Vale para as duas.');
    else if (em3d) dizer('A área em 3D', tem() ? 'Um dedo gira, dois ampliam. Uma segunda foto, de outro canto, completa o que falta.' : 'Volte à foto e toque numa medida que você sabe para ver os metros.');
    else if (!tem()) dizer('Toque numa medida que você sabe', 'Cada linha azul é uma altura ou largura. Digite o valor de uma e o app calcula o resto.');
    else dizer('Áreas calculadas', 'Toque em outra medida para pôr o valor real e errar menos. Toque numa área para incluir, tirar ou dar nome.');
    const canteiros = contados().filter((g) => g.tipo === 'canteiro');
    const somados = contados().filter((g) => g.tipo !== 'canteiro');
    const medidas = somados.map(contas.area);
    if (tem() && medidas.length && !medidas.includes(null)) {
      const valor = medidas.reduce((s, x) => s + x.valor, 0);
      const erro = medidas.reduce((s, x) => s + x.erro, 0);
      leitura.textContent = `${medidas.length > 1 ? 'Total' : somados[0].nome}: ${m2(valor)}${erro > PODE_ERRAR * valor ? '. Estimativa: ponha mais uma medida' : `, pode errar uns ${m2(Math.max(0.1, erro))}`}`;
    }
    if (tem() && canteiros.length) leitura.textContent += `${leitura.textContent ? '. ' : ''}Canteiro à parte: ${m2(canteiros.reduce((s, g) => s + contas.area(g).valor, 0))}`;
    itens.replaceChildren(...t.grupos.map((g) => {
      const a = contas.area(g);
      return h('button', { 'aria-pressed': String(g.conta), 'aria-label': `${g.nome}${a ? `, ${m2(a.valor)}` : ''}. ${g.conta ? 'Tirar da conta' : 'Contar'}`, onclick: () => { g.conta = !g.conta; mudou(); } }, `${g.nome}${a ? `: ${m2(a.valor)}` : ''}`);
    }));
    const pode = tem() && contados().length > 0 && !medidas.includes(null);
    botoes.replaceChildren(
      t.junta ? h('button.b.dois', { onclick: () => confirmar({ titulo: 'Remover a segunda foto?', texto: 'As medidas digitadas nela serão perdidas. A primeira foto continua.', sim: 'Remover foto', fazer: tirarSegunda }) }, 'Remover 2ª foto')
        : h('button.b.dois', { onclick: () => { parar(segunda); aMao(t); } }, 'Marcar à mão'),
      h('button.b', { 'aria-disabled': String(!pode), onclick: concluir }, 'Salvar'),
    );
  }
  function telaAjuste() {
    titulo.textContent = ajuste.pontos.length === 2 ? 'Arraste as pontas' : 'Arraste os cantos';
    texto.textContent = 'Dois dedos ampliam a foto. A lupa mostra o ponto exato.';
    botoes.replaceChildren(h('button.b', { onclick: fimDoAjuste }, 'Pronto'));
  }
  function ajustar(alvo) {
    const antes = alvo.pontos;
    // Parte do desenho limpo: são poucos cantos para arrastar.
    if (alvo.tipo === 'piso' && antes && !alvo.aMao) { const limpo = contas.naFoto(f, donoDe(t, alvo)); if (limpo.length > 2) alvo.pontos = limpo; }
    ajuste = { alvo, antes, pontos: alvo.pontos ?? [alvo.a, alvo.b], como: JSON.stringify(alvo.pontos) };
    mudou();
  }
  function fimDoAjuste() {
    const { alvo, antes, como } = ajuste;
    if (antes && JSON.stringify(alvo.pontos) === como) alvo.pontos = antes; // não mexeu
    else if (antes) {
      alvo.aMao = true;
      alvo.cortada = alvo.pontos.some((p) => p.x < 6 || p.y < 6 || p.x > f.foto.width - 6 || p.y > f.foto.height - 6);
    }
    ajuste = null;
    mudou();
  }

  // ---------- folhas ----------
  function folhaOutra() {
    abrirFolha((fechar) => {
      const pegar = (camera) => async () => {
        const nova = await abrir(camera).catch(() => { torrada('Não consegui abrir esta foto. Tente outra, em JPG ou PNG.'); return null; });
        if (!nova || t.fotos.length > 1) return;
        fechar();
        t.fotos.push(novaFoto(nova));
        t.aba = 1;
        redesenhar();
      };
      return [
        h('h2', null, 'Segunda foto'),
        h('p.apoio', null, 'Do mesmo lugar, de outro canto. Um bom pedaço do piso precisa aparecer nas duas, e nada pode ter mudado de lugar.'),
        h('button.b', { onclick: pegar(true) }, ic('cam'), 'Tirar foto'),
        h('button.b.dois', { onclick: pegar(false) }, 'Escolher da galeria'),
        botaoFechar(fechar),
      ];
    });
  }
  function folhaMedida(v) {
    const m = v.valor ? null : vista()?.medir(v);
    abrirFolha((fechar) => {
      const valor = campo('Valor real (m)', v.valor ? digitado(v.valor) : '', { placeholder: v.tipo === 'altura' ? '2,80' : '1,00', autofocus: true });
      const erro = linhaDeErro();
      const ok = (e) => {
        e.preventDefault();
        const x = num(valor.entrada.value);
        if (!x) erro.dizer(`Digite a medida em metros. Ex.: ${valor.entrada.placeholder}`, valor.entrada);
        else if (x > 50) erro.dizer(`${valor.entrada.value} m é grande demais. Confira a vírgula.`, valor.entrada);
        else { v.valor = x; fechar(); mudou(); }
      };
      return [
        h('h2', null, TITULO[v.tipo]),
        m && h('p.apoio', null, `Pela foto: ${n(m.valor)}${NBSP}m, pode errar uns ${cm(Math.max(0.01, m.erro))}. Se medir com a trena, ponha o valor certo.`),
        h('form.pilha', { onsubmit: ok, novalidate: true }, valor, erro, h('button.b', { type: 'submit' }, 'Usar esta medida')),
        h('button.b.txt', { onclick: () => { fechar(); ajustar(v); } }, 'Acertar as pontas na foto'),
        v.valor && h('button.b.txt', { onclick: () => { v.valor = null; fechar(); mudou(); } }, 'Tirar este valor'),
        botaoFechar(fechar),
      ].filter(Boolean);
    });
  }
  /** `r`: o pedaço tocado nesta foto; no 3D não há. */
  function folhaArea(g, r = null) {
    if (!g) return;
    abrirFolha((fechar) => {
      const nome = campo('Nome', g.nome, { inputmode: 'text', maxlength: '60', autocapitalize: 'sentences' });
      const conta = h('input', { type: 'checkbox', checked: g.conta });
      const ok = (e) => { e.preventDefault(); g.nome = nome.entrada.value.trim() || g.nome; g.conta = conta.checked; fechar(); mudou(); };
      const a = contas.area(g);
      const sugestoes = g.tipo === 'piso' ? ['Concreto', 'Intertravado', 'Garagem', 'Calçada', 'Quintal'] : g.tipo === 'canteiro' ? ['Canteiro', 'Jardim', 'Horta', 'Grama'] : ['Parede', 'Muro', 'Portão', 'Porta'];
      return [
        h('h2', null, a ? `${g.nome}: ${m2(a.valor)}` : g.nome),
        g.tipo === 'canteiro' && h('p.apoio', null, 'Fica separado: não entra no total de piso nem na conta de material.'),
        g.membros.length > 0 && g.membros.every((m) => m.r.cortada) && h('p.apoio', null, 'A foto corta esta área. Só entra a parte que aparece.'),
        g.tipo === 'piso' && contas.completado(g) && h('p.apoio', null, 'Um pedaço estava escondido na foto e foi completado em linha reta. Confira esse canto.'),
        h('div.fichas', null, sugestoes.map((s) => h('button', { onclick: () => { nome.entrada.value = s; } }, s))),
        h('form.pilha', { onsubmit: ok, novalidate: true }, nome,
          h('label.marca', null, conta, h('span', null, 'Contar e salvar esta área')),
          h('button.b', { type: 'submit' }, 'Pronto')),
        r && h('button.b.txt', { onclick: () => { fechar(); ajustar(r); } }, 'Acertar o contorno'),
        botaoFechar(fechar),
      ].filter(Boolean);
    });
  }

  async function concluir(e) {
    if (e.currentTarget.getAttribute('aria-disabled') === 'true' || salvando) return;
    let prontas;
    try { prontas = contados().map((g) => ({ g, c: contas.gravavel(g) })); } catch (erro) { torrada(recado(erro)); return; }
    const gravar = async () => {
      salvando = true;
      pronto();
      for (const { g, c } of prontas) {
        g.id = await guardarMedicao({ metodo: 'foto', tipo: g.tipo === 'piso' ? 'area' : g.tipo, cantos: c.cantos, peDireito: null, margem: Math.max(0.01, c.margem), nome: /^(Piso|Parede) \d+$/.test(g.nome) ? null : g.nome, id: g.id, seguir: prontas.length === 1 });
      }
      if (prontas.length > 1) { location.replace('#/'); torrada(`${prontas.length} áreas salvas.`); }
    };
    if (contados().some((g) => incerta(contas.area(g)))) {
      confirmar({ titulo: 'Salvar mesmo assim?', texto: 'A margem de erro está grande. Pôr mais uma medida que você sabe diminui o erro.', sim: 'Salvar mesmo assim', fazer: gravar });
    } else await gravar();
  }
  const sair = () => {
    if (ajuste) { fimDoAjuste(); return; }
    const fim = () => { t.fotos.forEach(parar); largar(); };
    if (!t.fotos.some((o) => sabidas(o).length) && !t.junta) { fim(); return; }
    confirmar({ titulo: 'Trocar de foto?', texto: 'As medidas digitadas serão perdidas.', sim: 'Trocar de foto', fazer: fim });
  };

  const el = h('section.tela.marcar-foto', null,
    h('header.topo', null, botaoIcone('v', 'Voltar e trocar de foto', sair), h('h1', { tabindex: '-1' }, 'Medir por foto')),
    abas, h('div.guia', { role: 'status' }, titulo, texto, barra), q.el,
    h('div.pe.col', null, itens, leitura, botoes));
  el.aoMostrar = () => {
    t.avisar = mudou;
    t.refazer = redesenhar;
    for (const o of t.fotos) if (o.estado === 'lendo' && !o.leitor) comecar(o);
    mudou();
    q.iniciar();
  };
  el.aoSair = () => { t.avisar = null; t.refazer = null; q.parar(); };
  return el;
}

/** O que já foi achado na primeira foto, no formato da tela de marcar à mão. */
export function paraMarcarAMao(t) {
  const [f] = t.fotos;
  if (f.estado !== 'pronto') return {};
  return {
    orientacao: [f.t[0], f.t[1], f.t[3]],
    medidas: sabidas(f).map((v) => ({ tipo: v.tipo, nome: TITULO[v.tipo], a: v.a, b: v.b, base: v.base, valor: v.valor })),
    areas: t.grupos.flatMap((g) => (g.tipo !== 'piso' ? [] : g.membros.filter((m) => m.foto === 0).map((m) => ({ nome: g.nome, pontos: m.r.pontos, conta: g.conta, reto: false, id: g.id })))),
  };
}
