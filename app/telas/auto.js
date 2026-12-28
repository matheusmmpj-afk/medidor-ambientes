// Medir por foto sem marcar nada: o app acha piso, paredes e vãos e mostra as medidas em cima deles.
// A pessoa toca numa medida que sabe, digita o valor, e todas as outras e as áreas aparecem.
// Outras fotos do mesmo lugar completam o que uma não mostra; o app junta sozinho. A aba 3D mostra tudo.
import { cm, digitado, h, ic, m2, n, NBSP, num, plural, recado, somar1, torrada } from '../base.js';
import { calcular, agrupar, donoDe, encaixadas, sabidas } from '../conjunto.js';
import { acrescentar, desistir, interromper, MAX_FOTOS, prender, tirarFoto, trabalhar } from '../fila.js';
import { abrirFolha, campo, campoDeMedida, confirmar, linhaDeErro } from '../folha.js';
import { em, encaixar } from '../leitura.js';
import { COR, quadro } from '../quadro.js';
import { dentro, lugares, materiais, OLHAR, relevo } from '../relevo.js';
import { botaoIcone, opcao, valorDaFita } from './comum.js';
import { guardarMedicao } from './medir.js';

const NOME = { altura: 'Altura', piso: 'Largura', parede: 'Largura ou altura do vão' };
const TITULO = { altura: 'Altura desta parede', piso: 'Largura deste piso', parede: NOME.parede };
const FUNDO = { piso: 'rgb(255 199 31 / .13)', escondido: 'rgb(255 199 31 / .3)', canteiro: 'rgb(134 180 105 / .22)' };
const PEQUENA = 0.8; // m: medida calculada menor que isto só aparece com a foto ampliada
const VAIVEM_MS = 1600; // a fita enquanto não há andamento para mostrar
const PODE_ERRAR = 0.15;

/**
 * `bases`: [{ foto, focal35 }]. `atual`: a foto na tela. `fila`: leitura ou encaixe em andamento (fila.js).
 * `encaixe`: a pessoa mostrando pontos iguais, { nova, base, pontos: [[da base], [da nova]], numero, lado, falhou, procurando }.
 */
export function trabalhoAutomatico(bases) {
  const t = { tipo: 'auto', fotos: [], aba: 'foto', atual: null, grupos: [], fila: null, encaixe: null, olhar: { ...OLHAR }, lista: false, saiu: false, escondidas: new Set() };
  [t.atual] = acrescentar(t, bases);
  return t;
}

/** O que dá para esconder da foto e do 3D. É só para enxergar: não muda conta nenhuma. */
const CAMADAS = [
  ['paredes', 'Paredes', 'Muros, portões e portas'],
  ['pisos', 'Pisos', 'Contorno, cor e área'],
  ['canteiros', 'Canteiro', 'Contorno, cor e área'],
  ['medidas', 'Medidas', 'Alturas, larguras e lados'],
];
const CAMADA_DE = { piso: 'pisos', canteiro: 'canteiros' }; // o resto é parede

function ateLinha(p, { a, b }) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const s = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * s, p.y - a.y - dy * s);
}
/**
 * `largar`: outra foto. `pronto`: gravou. `aMao(t)`: segue marcando à mão a partir do que já há.
 * `abrir(camera, maximo)`: pede fotos à pessoa -> [{ foto, focal35 }]. `redesenhar`: monta a tela de novo.
 */
export function medirSozinho(t, { largar, pronto, aMao, abrir, redesenhar }) {
  if (!t.fotos.includes(t.atual)) [t.atual] = t.fotos;
  const em3d = t.aba === '3d' && !t.fila && !t.encaixe;
  const f = t.fila?.foto ?? (t.encaixe ? [t.encaixe.base, t.encaixe.nova][t.encaixe.lado] : t.atual);
  const varias = t.fotos.length > 1;
  // Marcando à mão os pontos iguais, um em cada foto de cada vez.
  const vez = t.encaixe && !t.encaixe.procurando ? t.encaixe.pontos[t.encaixe.lado] : null;
  let contas = t.grupos.length ? calcular(t) : null;
  let ajuste = null; // { alvo, pontos }: pontas ou contorno que a pessoa está arrastando
  let salvando = false;

  const lida = () => Boolean(f.T) && !t.fila && !t.encaixe;
  const tem = () => Boolean(contas?.tem);
  const contados = () => t.grupos.filter((g) => g.conta);
  const incerta = (a) => a && a.erro > PODE_ERRAR * a.valor;
  /** Camada à vista, pelo nome dela ou por uma área ou região. */
  const mostra = (camada, g = null) => !t.escondidas.has(camada ?? CAMADA_DE[g.tipo] ?? 'paredes');
  const escondida = (v) => !mostra('medidas') || !mostra(null, v.regiao ?? v);
  const contar = (g, sim) => { g.conta = sim; if (sim) t.escondidas.delete(CAMADA_DE[g.tipo] ?? 'paredes'); }; // contar o que não se vê confunde
  const vista = () => contas?.vistaDe(f) ?? null;

  const titulo = h('b');
  const texto = h('span');
  const barra = h('progress', { max: '1', 'aria-label': 'Andamento' });
  const guia = h('div.guia', { role: 'status' }, titulo, texto, barra);
  const itens = h('ul.itens', { 'aria-label': 'Áreas' });
  const puxador = h('button.puxador', { hidden: true, onclick: () => { t.lista = !t.lista; mudou(); } });
  const painel = h('div.painel-base', null, puxador, itens);
  const leitura = h('p.leitura.so-leitor', { role: 'status' });
  const fita = h('div.fita', null, leitura);
  const pe = h('div.pe.sobre');
  const abas = h('div.modos.fotos', { role: 'group', 'aria-label': 'Ver' });
  const tira = h('div.tira', { role: 'group', 'aria-label': 'Fotos', hidden: true });
  const mais = botaoIcone('menu', 'Mais opções', folhaMais);
  const camadas = botaoIcone('camadas', 'Camadas', folhaCamadas);
  camadas.classList.add('camadas');
  let vaivem = null;

  const q = em3d ? relevo({ cena: () => contas.cena(), area: (g) => contas.area(g)?.valor ?? null, mostra, aoTocar: folhaArea, olhar: t.olhar, folga: () => ({ topo: guia.offsetTop + guia.offsetHeight + 12, base: innerHeight > 700 ? 56 : 40, lados: 40 }) }) : quadro(f.foto, {
    pontos: () => vez ?? ajuste?.pontos ?? [],
    criar(p) {
      if (!vez || vez.length > t.encaixe.numero) return null;
      vez.push(p);
      return p;
    },
    tirar: (p) => { if (vez) vez.splice(vez.indexOf(p), 1); },
    aoMudar: () => mudou(),
    tocar: vez ? null : tocar,
    pintar,
  });

  function tocar(p, raio) {
    if (!lida() || ajuste) return;
    const perto = f.vaos.filter((v) => !v.oculta).map((v) => {
      const o = v.visto && em(v, v.visto); // rótulo que não coube não recebe toque; a linha, sim
      return { v, d: Math.min(o ? Math.hypot(o.x - p.x, o.y - p.y) : Infinity, ateLinha(p, v) + raio * 0.7) };
    }).filter((o) => o.d < raio * 1.2).sort((a, b) => a.d - b.d)[0];
    const placa = f.regioes.filter((r) => tem() && r.visto && mostra(null, r)).map((r) => ({ r, d: Math.hypot(r.visto.x - p.x, r.visto.y - p.y) }))
      .filter((o) => o.d < raio && !(perto?.d < o.d)).sort((a, b) => a.d - b.d)[0];
    if (placa) { folhaArea(donoDe(t, placa.r), placa.r); return; }
    if (perto) { folhaMedida(perto.v); return; }
    const canteiro = t.grupos.find((g) => g.tipo === 'canteiro' && mostra(null, g) && dentro(p, contas.naFoto(f, g)));
    if (canteiro) { folhaArea(canteiro); return; }
    const r = f.regioes.filter((o) => o.tipo !== 'vao' && mostra(null, o) && dentro(p, o.pontos)).sort((a, b) => (a.tipo === 'piso' ? 0 : 1) - (b.tipo === 'piso' ? 0 : 1))[0];
    if (r) folhaArea(donoDe(t, r), r);
  }

  function pintar(d) {
    if (vez) {
      vez.forEach((p, i) => { d.alca(p, COR.conta); d.texto({ x: p.x, y: p.y + f.foto.height * 0.05 }, [`${i + 1}`]); });
      return;
    }
    if (!lida()) return;
    for (const r of f.regioes) r.visto = null;
    if (ajuste) {
      const { alvo, pontos } = ajuste;
      if (alvo.pontos) d.contorno(pontos, COR.conta, true, { fundo: FUNDO.piso }); else d.medida(alvo.a, alvo.b, COR.sei);
      pontos.forEach((p) => d.alca(p, alvo.pontos ? COR.conta : COR.sei));
      return;
    }
    const area = (ps, conta, tipo) => (conta ? d.contorno(ps, tipo === 'canteiro' ? COR.canteiro : COR.conta, true, { fundo: FUNDO[tipo] ?? FUNDO.piso })
      : tipo === 'parede' ? d.leve(ps, true, { alfa: 0.55 }) : d.contorno(ps, COR.outra, true, { larg: 1.5, tracejado: [6, 4] }));
    for (const r of f.regioes.filter((o) => o.tipo !== 'piso' && mostra(null, o))) area(r.pontos, donoDe(t, r)?.conta, 'parede');
    // O mesmo piso pode ter sido achado em pedaços: um contorno só.
    for (const g of new Set(f.regioes.filter((r) => r.tipo === 'piso' && mostra(null, r)).map((r) => donoDe(t, r)))) if (g) area(contas.naFoto(f, g), g.conta, 'piso');
    // O que foi deduzido atrás de objetos aparece tracejado, para a pessoa conferir.
    for (const r of f.regioes) { const g = r.escondido && !r.aMao && mostra(null, r) && donoDe(t, r); if (g && g.conta && !g.soVisto) for (const l of r.escondido) d.contorno(l, COR.conta, true, { larg: 1.5, tracejado: [5, 4], fundo: FUNDO.escondido }); }
    const canteiros = t.grupos.filter((g) => g.tipo === 'canteiro' && mostra(null, g)).map((g) => ({ g, ps: contas.naFoto(f, g) })).filter(({ ps }) => ps.length > 2);
    for (const { g, ps } of canteiros) area(ps, g.conta, 'canteiro');

    const valores = new Map(f.vaos.map((v) => [v, v.valor ?? vista()?.medir(v)?.valor ?? 0]));
    const ruim = (v) => !contas.combina(f, v);
    for (const v of f.vaos) {
      v.oculta = escondida(v) || tem() && !v.valor && valores.get(v) < PEQUENA && !d.ampliada();
      if (v.oculta) continue;
      if (v.valor || !tem()) d.medida(v.a, v.b, ruim(v) ? COR.ruim : COR.sei, v.valor && !ruim(v) ? 2.5 : 3);
      else d.leve([v.a, v.b], false, { larg: 1.25, tracejado: [3, 3] });
    }
    const rotulo = (v) => {
      const valor = valores.get(v);
      const frase = valor ? `${ruim(v) ? '! ' : ''}${n(valor)} m` : tem() || v.oculta ? null : v.tipo === 'altura' ? 'altura ?' : 'largura ?';
      v.visto = frase && !v.oculta ? [v.onde, 0.5, 0.35, 0.65, 0.2, 0.8].find((s) => d.texto(em(v, s), [frase], ruim(v) ? COR.ruim : v.valor || !tem() ? COR.sei : null)) ?? null : null;
    };
    // O que a pessoa digitou, depois as áreas, e o resto da maior para a menor, onde couber.
    f.vaos.filter((v) => v.valor).forEach(rotulo);
    const feitos = new Set();
    for (const r of tem() ? [...f.regioes].sort((a, b) => Math.abs(tamanho(b)) - Math.abs(tamanho(a))) : []) {
      const g = donoDe(t, r);
      const a = g && !feitos.has(g) && contas.area(g);
      if (!a || (r.tipo !== 'piso' && !g.conta) || !mostra(null, r)) continue;
      feitos.add(g);
      r.visto = lugares(r.tipo === 'piso' ? contas.naFoto(f, g) : r.pontos).find((p) => d.texto(p, [g.nome, m2(a.valor)], g.conta ? COR.conta : COR.outra));
    }
    for (const { g, ps } of tem() ? canteiros : []) lugares(ps).find((p) => d.texto(p, [g.nome, m2(contas.area(g).valor)], g.conta ? COR.canteiro : COR.outra));
    f.vaos.filter((v) => !v.valor).sort((a, b) => valores.get(b) - valores.get(a)).forEach(rotulo);
  }
  const tamanho = ({ pontos: ps }) => ps.reduce((s, a, i) => { const b = ps[(i + 1) % ps.length]; return s + a.x * b.y - b.x * a.y; }, 0);

  function mudou() {
    if (t.grupos.length) contas = calcular(t);
    montarAbas();
    barra.hidden = !t.fila && !t.encaixe?.procurando;
    leitura.textContent = '';
    clearInterval(vaivem);
    if (ajuste) telaAjuste(); else if (t.fila?.etapa === 'juntar' || t.encaixe?.procurando) telaJuntando(); else if (t.fila) telaLendo(); else if (vez) telaPontos(); else if (em3d || lida()) telaPronta(); else telaDeFora();
    if (em3d) q.refazer(); else q.desenhar();
  }
  /** Quatro partes: guia, lista, fita e botões. Cada estado usa as suas; lendo, a guia fica dentro da fita. */
  function partes({ lista = false, saiu = null, resultado = false, botoes = [] }) {
    painel.hidden = !lista;
    mais.hidden = !lista;
    camadas.hidden = !lista;
    camadas.classList.toggle('alguma', t.escondidas.size > 0);
    camadas.setAttribute('aria-label', t.escondidas.size ? `Camadas, ${plural(t.escondidas.size, 'escondida', 'escondidas')}` : 'Camadas');
    pe.hidden = !botoes.length;
    pe.replaceChildren(...(botoes.length > 1 ? [h('div.lado-a-lado', null, botoes)] : botoes));
    fita.hidden = saiu == null && !resultado;
    fita.classList.toggle('enrolada', saiu != null);
    fita.classList.remove('vaivem');
    if (saiu != null) fita.style.setProperty('--saiu', saiu);
    const naFita = saiu != null && !lista;
    if (naFita !== fita.contains(guia)) { if (naFita) encherFita(guia); else q.el.before(guia); }
  }

  const encherFita = (...partesDela) => { while (leitura.nextSibling) leitura.nextSibling.remove(); fita.append(...partesDela); };

  function montarAbas() {
    const livre = !t.fila && !t.encaixe && !ajuste;
    abas.hidden = !livre || !encaixadas(t).length;
    const ir = (aba) => () => { if (t.aba !== aba) { t.aba = aba; redesenhar(); } };
    const aba = (qual, nome) => h('button', { 'aria-pressed': String((em3d ? '3d' : 'foto') === qual), onclick: ir(qual) }, nome);
    abas.replaceChildren(aba('foto', varias ? 'Fotos' : 'Foto'), aba('3d', '3D'), h('button', { 'aria-label': 'Pôr mais fotos', onclick: folhaOutras }, ic('mais'), 'Fotos'));
    tira.hidden = !livre || !varias || em3d;
    el.classList.toggle('com-tira', !tira.hidden);
    if (tira.hidden || tira.childElementCount) return;
    tira.append(...t.fotos.map((o, i) => h('button', {
      'aria-pressed': String(o === f), 'aria-label': `Foto ${i + 1} de ${t.fotos.length}${o.T ? '' : ', ficou de fora'}`,
      onclick: () => { if (o !== f) { t.atual = o; redesenhar(); } },
    }, amostraDe(o), !o.T && h('span.fora', null, ic('aten')))));
  }

  // ---------- leitura e encaixe ----------
  const marcarAMao = () => { interromper(t); aMao(t); };
  const comecar = () => trabalhar(t, () => {
    const [juntas, total] = [encaixadas(t), t.fotos.length];
    const deFora = t.fotos.find((o) => !o.T);
    // Sem ninguém para juntar, mostra logo a que deu errado e o que fazer com ela.
    t.atual = juntas.length < 2 && deFora ? deFora : juntas[0];
    t.aba = juntas.length > 1 && calcular(t).tem ? '3d' : 'foto';
    if (total > 1 && juntas.length > 1) torrada(deFora ? `${juntas.length} de ${total} fotos juntas. Toque na marcada com aviso.` : `${total} fotos juntas.`);
    t.refazer?.();
  });
  const cancelar = () => { desistir(t); if (t.fotos.length) redesenhar(); else largar(); };
  const remover = (o) => { tirarFoto(t, o); if (encaixadas(t).length || !t.fotos.some((x) => x.estado === 'pronto')) redesenhar(); else comecar(); };
  function telaLendo() {
    const { vez: i, total } = t.fila;
    barra.value = f.parte;
    const baixando = f.etapa === 'baixar' && f.parte > 0;
    titulo.textContent = baixando ? `Baixando o reconhecimento: ${n(f.parte * 100, 0)}%` : total > 1 ? `Reconhecendo a foto ${i + 1} de ${total}` : 'Reconhecendo a foto';
    texto.textContent = baixando ? 'São 66 MB, só na primeira vez. Depois funciona sem internet.' : total > 1 ? 'Depois o app junta todas sozinho. Nenhuma sai do celular.' : 'Procurando piso, paredes, portão e portas. A foto não sai do celular.';
    const semAsOutras = () => { t.fotos = t.fotos.filter((o) => o.estado !== 'fila' && o.estado !== 'lendo'); comecar(); };
    partes({
      saiu: baixando ? f.parte : (i + f.parte) / total,
      botoes: varias ? [h('button.b.dois', { onclick: cancelar }, 'Cancelar'), i > 0 && t.fotos.some((o) => o.estado === 'pronto') && h('button.b.dois', { onclick: semAsOutras }, 'Usar só as lidas')].filter(Boolean)
        : [h('button.b.dois', { onclick: marcarAMao }, 'Marcar à mão')],
    });
  }
  function telaJuntando() {
    barra.removeAttribute('value');
    titulo.textContent = 'Juntando as fotos';
    texto.textContent = 'Procurando as mesmas marcas do piso entre elas. Pode levar meio minuto.';
    partes({ saiu: 0.5, botoes: [h('button.b.dois', { onclick: t.encaixe ? () => { interromper(t); t.encaixe = null; redesenhar(); } : cancelar }, 'Cancelar')] });
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    let ida = true;
    const mexer = () => { fita.style.setProperty('--saiu', ida ? 0.9 : 0.1); ida = !ida; };
    fita.classList.add('vaivem');
    mexer();
    vaivem = setInterval(mexer, VAIVEM_MS);
  }
  /** Foto que não entrou nas contas: diz por quê e o que dá para fazer. */
  function telaDeFora() {
    const TEXTOS = {
      rede: ['Não consegui baixar o reconhecimento', 'Ele é baixado uma vez só. Confira a internet e tente de novo, ou marque à mão.'],
      falhou: ['Não consegui ler esta foto', 'O celular pode estar sem memória livre. Feche outros aplicativos e tente de novo, ou marque à mão.'],
      nada: ['Não achei o que medir', 'O app precisa ver um pedaço do piso e o pé das paredes. Tire a foto mais de longe ou de um canto.'],
      pronto: ['Esta foto não encaixou', 'Não achei nela o mesmo pedaço de piso das outras. Mostre 2 pontos iguais ou remova a foto.'],
    };
    [titulo.textContent, texto.textContent] = TEXTOS[f.estado];
    const deNovo = () => { for (const o of t.fotos) if (o.estado === f.estado) o.estado = 'fila'; comecar(); };
    const sai = varias ? h('button.b.dois', { onclick: () => remover(f) }, 'Remover foto') : h('button.b.dois', { onclick: marcarAMao }, 'Marcar à mão');
    const segue = f.estado === 'pronto' ? h('button.b', { onclick: () => { t.encaixe = { nova: f, base: encaixadas(t)[0], pontos: [[], []], numero: 0, lado: 0 }; redesenhar(); } }, 'Mostrar pontos')
      : f.estado !== 'nada' ? h('button.b', { onclick: deNovo }, 'Tentar de novo') : varias ? null : h('button.b', { onclick: largar }, 'Outra foto');
    partes({ saiu: 0, botoes: [sai, segue].filter(Boolean) });
  }
  function telaPontos() {
    const e = t.encaixe;
    const marcado = vez.length > e.numero;
    titulo.textContent = e.lado === 0 ? `Ponto ${e.numero + 1} de 2` : `O mesmo ponto ${e.numero + 1}, na outra foto`;
    texto.textContent = e.lado === 0
      ? `${e.falhou ? 'Esses pontos não encaixaram. ' : ''}Toque num ponto do piso que apareça nas duas fotos, como um canto${e.numero ? ', longe do primeiro' : ''}.`
      : 'Toque exatamente no mesmo lugar do piso. Arraste para acertar com a lupa.';
    partes({ botoes: [h('button.b.dois', { onclick: () => { t.encaixe = null; redesenhar(); } }, 'Cancelar'), h('button.b', {
      'aria-disabled': String(!marcado),
      onclick: () => {
        if (vez.length <= e.numero) return;
        if (e.lado === 1 && e.numero === 1) { encaixarPelosPontos(e); return; }
        e.numero += e.lado;
        e.lado = 1 - e.lado;
        redesenhar();
      },
    }, 'Próximo')] });
  }
  function encaixarPelosPontos(e) {
    e.procurando = true;
    encaixar(e.base, e.nova, [0, 1].map((i) => [e.pontos[0][i], e.pontos[1][i]]), encaixadas(t).length > 1, (r) => {
      if (t.encaixe !== e) return; // cancelou
      if (!r) Object.assign(e, { procurando: false, falhou: true, pontos: [[], []], numero: 0, lado: 0 });
      else {
        t.encaixe = null;
        prender(e.base, e.nova, r);
        agrupar(t);
        comecar(); // a que entrou pode servir de ponte para as que ficaram de fora
        return;
      }
      t.refazer?.();
    });
    redesenhar();
  }

  // ---------- lida ----------
  function telaPronta() {
    const ruim = encaixadas(t).some((o) => sabidas(o).some((v) => !contas.combina(o, v)));
    const dizer = (a, ...b) => { titulo.textContent = a; texto.replaceChildren(...b); };
    if (contas.problema) dizer('Algo não bate', contas.problema);
    else if (ruim) dizer('As medidas não combinam', 'Alguma foi digitada errada ou está com as pontas fora do lugar. Toque nela para conferir.');
    else if (em3d && encaixadas(t).length > 1) dizer('As fotos juntas', tem() ? 'Confira o contorno em cada foto. Um dedo gira, dois ampliam.' : 'Volte às fotos e toque numa medida que você sabe. Vale para todas.');
    else if (em3d) dizer('A área em 3D', tem() ? 'Um dedo gira, dois ampliam. Mais fotos completam o que falta.' : 'Volte à foto e toque numa medida que você sabe para ver os metros.');
    else if (!tem() && f.vaos.every(escondida)) dizer('Medidas escondidas', 'Ligue em Camadas para tocar numa que você sabe.');
    else if (!tem()) dizer('Toque numa medida que você sabe', h('i.toque'), 'Uma altura ou largura basta. O app calcula o resto.');
    else dizer('Áreas calculadas', 'Toque numa área ou medida para corrigir. Mais um valor real diminui o erro.');
    partes({ lista: true, ...(tem() ? resultado() : { saiu: contas.problema ? 0 : 0.09 }) });
    if (!tem()) encherFita(...faltando('Falta uma medida', contas.problema ? 'Os m² voltam quando elas baterem.' : 'Os m² aparecem aqui.'));
    listar();
  }
  const faltando = (a, b) => [h('p.falta', null, a, h('span', null, b)), h('button.b', { 'aria-disabled': 'true' }, 'Salvar')];

  /** Enche a fita com o total e diz como ela fica. */
  function resultado() {
    const canteiros = contados().filter((g) => g.tipo === 'canteiro');
    const somados = contados().filter((g) => g.tipo !== 'canteiro');
    const medidas = somados.map(contas.area);
    const semMedida = somados.find((g, i) => !medidas[i]);
    const verde = canteiros.length ? somar1(canteiros.map((g) => contas.area(g).valor)) : 0;
    if (semMedida || !contados().length) {
      encherFita(...(semMedida ? faltando(`Não dá para medir: ${semMedida.nome}`, 'Acerte o contorno ou tire da conta.') : faltando('Nenhuma área contada', 'Toque numa área da lista para somar.')));
      return { saiu: 0.09 };
    }
    let [numero, margem] = [verde, 'de canteiro, fora do piso'];
    if (medidas.length) {
      numero = somar1(medidas.map((a) => a.valor));
      const erro = medidas.reduce((s, x) => s + x.erro, 0);
      const alta = erro > PODE_ERRAR * numero;
      const uns = `pode errar uns ${m2(Math.max(0.1, erro))}`;
      const oQue = somados.every((g) => g.tipo === 'piso') ? 'de piso, ' : somados.every((g) => g.tipo === 'parede') ? 'de parede, ' : '';
      margem = alta ? 'Estimativa. Ponha mais uma medida.' : oQue + uns;
      leitura.textContent = `${medidas.length > 1 ? 'Total' : somados[0].nome}: ${m2(numero)}${alta ? '. Estimativa: ponha mais uma medida' : `, ${uns}`}`;
    }
    if (canteiros.length) leitura.textContent += `${leitura.textContent ? '. ' : ''}Canteiro à parte: ${m2(verde)}`;
    const conta = valorDaFita(n(numero, 1), 'm²', margem);
    conta.setAttribute('aria-hidden', 'true'); // quem ouve a tela tem a frase inteira em `leitura`
    encherFita(conta, h('button.b', { onclick: concluir }, 'Salvar'));
    fita.classList.toggle('saindo', !t.saiu); // corre só na primeira vez
    t.saiu = true;
    return { resultado: true };
  }

  function listar() {
    const foco = [...itens.querySelectorAll('button')].indexOf(document.activeElement);
    const cores = materiais(t.grupos.map((g) => g.tipo));
    puxador.hidden = !em3d;
    itens.hidden = em3d && !t.lista;
    itens.replaceChildren(...t.grupos.map((g, i) => {
      const a = contas.area(g);
      const li = h('li', null,
        h('button.conta-area', { 'aria-pressed': String(g.conta), 'aria-label': `${g.nome}${a ? `, ${m2(a.valor)}` : ''}. ${g.conta ? 'Tirar da conta' : 'Contar'}`, onclick: () => { contar(g, !g.conta); mudou(); } },
          h('span.cx', null, ic('ok')), h('span.nm', null, g.nome, g.tipo === 'canteiro' && h('small', null, 'à parte, não soma no piso'), a && !g.soVisto && contas.escondida(g) > 0 && h('small', null, `${m2(contas.escondida(g))} atrás de objetos`)), h('span.vl', null, a && m2(a.valor))),
        botaoIcone('editar', `Editar ${g.nome}`, () => folhaArea(g, em3d ? null : g.membros.find((m) => m.foto === f)?.r ?? null)));
      li.style.setProperty('--cor', `var(${cores[i]})`);
      return li;
    }));
    if (foco >= 0) itens.querySelectorAll('button')[foco]?.focus({ preventScroll: true });
    if (!em3d) return;
    const amostras = t.grupos.map((g, i) => ({ g, cor: cores[i] })).filter(({ g }) => g.conta).slice(0, 5).map(({ cor }) => { const el = h('i'); el.style.setProperty('--cor', `var(${cor})`); return el; });
    const quantas = contados().length;
    puxador.setAttribute('aria-expanded', String(t.lista));
    puxador.replaceChildren(h('span.amostras', { 'aria-hidden': 'true' }, amostras),
      h('span.t', null, `${quantas ? plural(quantas, 'área', 'áreas') : 'Nenhuma área contada'}${contados().some((g) => g.tipo === 'canteiro') ? ', canteiro à parte' : ''}`), ic('sobe'));
  }

  function telaAjuste() {
    titulo.textContent = ajuste.alvo.pontos ? 'Arraste os cantos' : 'Arraste as pontas';
    texto.textContent = 'Dois dedos ampliam a foto. A lupa mostra o ponto exato.';
    partes({ botoes: [h('button.b', { onclick: fimDoAjuste }, 'Pronto')] });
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
  function folhaMais() {
    abrirFolha((fechar) => [
      h('h2', null, 'Opções'),
      h('div', null,
        varias ? !em3d && opcao('lixo', 'Remover esta foto', 'As outras continuam', () => confirmar({ titulo: 'Remover esta foto?', texto: 'As medidas digitadas nela serão perdidas. As outras fotos continuam.', sim: 'Remover foto', fazer: () => remover(f) }))
          : opcao('esq', 'Marcar à mão', 'Você contorna o piso com o dedo', () => { fechar(); marcarAMao(); }),
        opcao('foto', varias ? 'Trocar as fotos' : 'Trocar de foto', 'Começa de novo', () => { fechar(); sair(); })),
    ], { sair: 'Fechar' });
  }
  function folhaCamadas() {
    abrirFolha((fechar) => [
      h('h2', null, 'Camadas'),
      h('p.apoio', null, 'Esconda o que atrapalha a vista. A conta não muda.'),
      h('div', null, CAMADAS.filter(([c]) => c !== 'canteiros' || t.grupos.some((g) => g.tipo === 'canteiro')).map(([c, nome, oQue]) => h('label.marca', null,
        h('span', null, nome, h('small', null, oQue)),
        h('input', { type: 'checkbox', role: 'switch', checked: mostra(c), onchange: (e) => { if (e.target.checked) t.escondidas.delete(c); else t.escondidas.add(c); mudou(); } })))),
      h('button.b', { onclick: fechar }, 'Pronto'),
    ], { classe: 'sobre-foto', sair: 'Fechar' });
  }
  function folhaOutras() {
    const cabem = MAX_FOTOS - t.fotos.length;
    if (!cabem) { torrada(`Dá para usar até ${MAX_FOTOS} fotos. Remova uma para pôr outra.`); return; }
    abrirFolha((fechar) => {
      const pegar = (camera) => async () => {
        const novas = await abrir(camera, cabem).catch(() => { torrada('Não consegui abrir. Tente outra foto, em JPG ou PNG.'); return null; });
        if (!novas || t.fila) return;
        fechar();
        acrescentar(t, novas);
        comecar();
      };
      return [
        h('h2', null, 'Mais fotos'),
        h('p.apoio', null, `Do mesmo lugar, de outros cantos. Um bom pedaço do piso precisa aparecer em mais de uma, e nada pode ter mudado de lugar. ${cabem === 1 ? 'Cabe mais uma.' : `Cabem mais ${cabem}, de uma vez se quiser.`}`),
        h('button.b', { onclick: pegar(false) }, ic('foto'), 'Escolher da galeria'),
        h('button.b.dois', { onclick: pegar(true) }, 'Tirar foto'),
      ];
    });
  }
  function folhaMedida(v) {
    const m = v.valor ? null : vista()?.medir(v);
    const { el: folha } = abrirFolha((fechar) => {
      const valor = campoDeMedida('Valor real (m)', v.valor ? digitado(v.valor) : '', { placeholder: v.tipo === 'altura' ? '2,80' : '1,00', autofocus: true });
      const erro = linhaDeErro();
      const ok = (e) => {
        e.preventDefault();
        const x = num(valor.entrada.value);
        if (!x) erro.dizer(`Digite a medida em metros. Ex.: ${valor.entrada.placeholder}`, valor.entrada);
        else if (x > 50) erro.dizer(`${valor.entrada.value} m é grande demais. Confira a vírgula.`, valor.entrada);
        else { fechar(); v.valor = x; mudou(); }
      };
      return [
        h('h2', null, TITULO[v.tipo]),
        m && h('p.apoio', null, `Pela foto: ${n(m.valor)}${NBSP}m, pode errar uns ${cm(Math.max(0.01, m.erro))}. Se medir com a trena, ponha o valor certo.`),
        h('form.pilha', { onsubmit: ok, novalidate: true }, valor, erro, h('button.b', { type: 'submit' }, 'Usar esta medida')),
        h('button.b.txt', { onclick: () => { fechar(); ajustar(v); } }, 'Acertar as pontas na foto'),
        v.valor && h('button.b.txt', { onclick: () => { fechar(); v.valor = null; mudou(); } }, 'Tirar este valor'),
      ];
    }, { classe: 'sobre-foto', aoFechar: () => q.mirar(null) });
    q.mirar([v.a, v.b], () => folha.getBoundingClientRect().top - q.el.getBoundingClientRect().top);
  }
  /** Os lados da área, em metros, ou [] quando ainda não há medida. */
  function lados(g) {
    if (!tem()) return [];
    let ps;
    try { ps = g.tipo === 'parede' ? contas.gravavel(g).cantos : contas.contorno(g); } catch { return []; }
    return ps.map((a, i) => { const b = ps[(i + 1) % ps.length]; return Math.hypot(a.x - b.x, a.y - b.y); }).filter((l) => l >= 0.05);
  }
  /** `r`: o pedaço tocado nesta foto; no 3D não há. */
  function folhaArea(g, r = null) {
    if (!g) return;
    abrirFolha((fechar) => {
      const nome = campo('Nome', g.nome, { inputmode: 'text', maxlength: '60', autocapitalize: 'sentences' });
      const conta = h('input', { type: 'checkbox', role: 'switch', checked: g.conta });
      const a = contas.area(g);
      const tapado = a ? contas.escondida(g) : 0;
      const atras = tapado > 0 && h('input', { type: 'checkbox', role: 'switch', checked: !g.soVisto });
      const ok = (e) => { e.preventDefault(); g.nome = nome.entrada.value.trim() || g.nome; if (g.conta !== conta.checked) contar(g, conta.checked); if (atras) g.soVisto = !atras.checked; fechar(); mudou(); };
      const sugestoes = g.tipo === 'piso' ? ['Concreto', 'Intertravado', 'Garagem', 'Calçada', 'Quintal'] : g.tipo === 'canteiro' ? ['Canteiro', 'Jardim', 'Horta', 'Grama'] : ['Parede', 'Muro', 'Portão', 'Porta'];
      const amostra = h('i.amostra');
      amostra.style.setProperty('--cor', `var(${materiais(t.grupos.map((o) => o.tipo))[t.grupos.indexOf(g)]})`);
      const nota = (icone, frase) => h('p.nota', null, ic(icone), h('span', null, frase));
      const medidos = lados(g).map((l) => `${n(l)}${NBSP}m`);
      return [
        [amostra, h('h2', null, g.nome), a && h('span.vl', null, m2(a.valor))],
        medidos.length > 0 && h('p.lados-da-area', null, h('b', null, 'Lados: '), medidos.join(', ')),
        g.tipo === 'canteiro' && nota('aten', 'Fica separado: não entra no total de piso nem na conta de material.'),
        g.membros.length > 0 && g.membros.every((m) => m.r.cortada) && nota('aten', 'A foto corta esta área. Só entra a parte que aparece.'),
        g.tipo === 'piso' && contas.completado(g) && nota('aten', 'Um pedaço estava escondido na foto e foi completado em linha reta. Confira esse canto.'),
        h('form.pilha', { onsubmit: ok, novalidate: true }, nome,
          h('div.fichas', null, sugestoes.map((s) => h('button', { onclick: () => { nome.entrada.value = s; } }, s))),
          h('label.marca', null, h('span', null, 'Contar e salvar esta área', h('small', null, 'Desligada, ela sai do total.')), conta),
          atras && h('label.marca', null, h('span', null, `Contar ${m2(tapado)} atrás de objetos`, h('small', null, 'O app viu a parede por cima deles e levou o piso até ela.')), atras),
          h('button.b', { type: 'submit' }, 'Pronto')),
        r && h('button.b.txt', { onclick: () => { fechar(); ajustar(r); } }, 'Acertar o contorno'),
      ];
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
    if (t.encaixe) { t.encaixe = null; redesenhar(); return; }
    const fim = () => { interromper(t); largar(); };
    if (!t.fotos.some((o) => sabidas(o).length) && encaixadas(t).length < 2) { fim(); return; }
    confirmar({ titulo: varias ? 'Trocar as fotos?' : 'Trocar de foto?', texto: 'As medidas digitadas serão perdidas.', sim: varias ? 'Trocar as fotos' : 'Trocar de foto', fazer: fim });
  };

  const el = h(`section.tela.marcar-foto.${em3d ? 'relevo-tela' : 'sobre-imagem'}`, null,
    !em3d && h('div.cama', { 'aria-hidden': 'true' }, miniatura(f.foto)),
    h('header.controles', null, botaoIcone('v', 'Voltar e trocar de foto', sair), abas, mais, camadas), h('h1.so-leitor', { tabindex: '-1' }, 'Medir por foto'),
    guia, q.el, tira, painel, fita, pe);
  if (!em3d && f.foto.height > f.foto.width) el.classList.add('em-pe'); // a lista encolhe para a foto crescer
  el.aoMostrar = () => {
    t.avisar = mudou;
    t.refazer = redesenhar;
    if (!t.fila && t.fotos.some((o) => o.estado === 'fila')) comecar();
    mudou();
    q.iniciar();
  };
  el.aoSair = () => { clearInterval(vaivem); t.avisar = null; t.refazer = null; q.parar(); };
  return el;
}

/** A foto na tira, feita uma vez só. */
function amostraDe(f) {
  if (f.amostra) return f.amostra;
  const c = h('canvas', { 'aria-hidden': 'true' });
  [c.width, c.height] = [168, 132];
  const k = Math.max(c.width / f.foto.width, c.height / f.foto.height);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(f.foto, (c.width - f.foto.width * k) / 2, (c.height - f.foto.height * k) / 2, f.foto.width * k, f.foto.height * k);
  f.amostra = c;
  return c;
}

/**
 * A foto pequena e já desfocada, para o fundo: o CSS só amplia. Desfocar no CSS refaz a conta a cada quadro
 * e rouba o processador do reconhecimento.
 */
export function miniatura(img) {
  const c = h('canvas');
  c.width = 48;
  c.height = Math.max(1, Math.round((48 * img.height) / img.width));
  const g = c.getContext('2d');
  g.filter = 'blur(2.5px) saturate(1.1)';
  g.drawImage(img, -6, -6, c.width + 12, c.height + 12); // sobra para a beira não clarear
  return c;
}

/** O que já foi achado na primeira foto, no formato da tela de marcar à mão. */
export function paraMarcarAMao(t) {
  const [f] = t.fotos;
  if (f.estado !== 'pronto') return {};
  return {
    orientacao: [f.t[0], f.t[1], f.t[3]],
    medidas: sabidas(f).map((v) => ({ tipo: v.tipo, nome: NOME[v.tipo], a: v.a, b: v.b, base: v.base, valor: v.valor })),
    areas: t.grupos.flatMap((g) => (g.tipo !== 'piso' ? [] : g.membros.filter((m) => m.foto === f).map((m) => ({ nome: g.nome, pontos: m.r.pontos, conta: g.conta, reto: false, id: g.id })))),
  };
}
