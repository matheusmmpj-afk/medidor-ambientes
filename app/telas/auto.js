// Medir por foto sem marcar nada: o app acha piso, paredes e vãos e mostra as medidas em cima deles.
// A pessoa toca numa medida que sabe, digita o valor, e todas as outras e as áreas aparecem.
// Uma segunda foto do mesmo lugar completa o que a primeira não mostra. A aba 3D junta tudo.
import { cm, digitado, h, ic, m2, n, NBSP, num, plural, recado, somar1, torrada } from '../base.js';
import { agrupar, calcular, donoDe, sabidas } from '../conjunto.js';
import { abrirFolha, campo, campoDeMedida, confirmar, linhaDeErro } from '../folha.js';
import { em, encaixar, ler, novaFoto, parar } from '../leitura.js';
import { COR, quadro } from '../quadro.js';
import { dentro, lugares, materiais, OLHAR, relevo } from '../relevo.js';
import { botaoIcone, opcao, valorDaFita } from './comum.js';
import { guardarMedicao } from './medir.js';

const NOME = { altura: 'Altura', piso: 'Largura', parede: 'Largura ou altura do vão' };
const TITULO = { altura: 'Altura desta parede', piso: 'Largura deste piso', parede: NOME.parede };
const FUNDO = { piso: 'rgb(255 199 31 / .13)', canteiro: 'rgb(134 180 105 / .22)' };
const PEQUENA = 0.8; // m: medida calculada menor que isto só aparece com a foto ampliada
const VAIVEM_MS = 1600; // a fita enquanto não há andamento para mostrar
const PODE_ERRAR = 0.15;

/** `base`: { foto, focal35 }. */
export const trabalhoAutomatico = (base) => ({ tipo: 'auto', fotos: [novaFoto(base)], aba: 0, grupos: [], junta: null, encaixe: null, olhar: { ...OLHAR }, lista: false, saiu: false, escondidas: new Set() });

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
  /** Camada à vista, pelo nome dela ou por uma área ou região. */
  const mostra = (camada, g = null) => !t.escondidas.has(camada ?? CAMADA_DE[g.tipo] ?? 'paredes');
  const escondida = (v) => !mostra('medidas') || !mostra(null, v.regiao ?? v);
  const contar = (g, sim) => { g.conta = sim; if (sim) t.escondidas.delete(CAMADA_DE[g.tipo] ?? 'paredes'); }; // contar o que não se vê confunde
  const vista = () => contas?.vistas[t.fotos.indexOf(f)] ?? null;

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
  const abas = h('div.modos.fotos', { role: 'group', 'aria-label': 'Fotos' });
  const mais = botaoIcone('menu', 'Mais opções', folhaMais);
  const camadas = botaoIcone('camadas', 'Camadas', folhaCamadas);
  camadas.classList.add('camadas');
  let vaivem = null;

  const q = em3d ? relevo({ cena: () => contas.cena(), area: (g) => contas.area(g)?.valor ?? null, mostra, aoTocar: folhaArea, olhar: t.olhar, folga: () => ({ topo: guia.offsetTop + guia.offsetHeight + 12, base: innerHeight > 700 ? 56 : 40, lados: 40 }) }) : quadro(f.foto, {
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
      vez[t.aba].forEach((p, i) => { d.alca(p, COR.conta); d.texto({ x: p.x, y: p.y + f.foto.height * 0.05 }, [`${i + 1}`]); });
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
    if (t.fotos[0].estado === 'pronto') {
      if (!t.grupos.length) agrupar(t);
      contas = calcular(t);
    }
    montarAbas();
    const lendo = f.estado === 'lendo' || Boolean(t.encaixe?.procurando && !em3d && !lida());
    barra.hidden = !lendo;
    leitura.textContent = '';
    clearInterval(vaivem);
    if (ajuste) telaAjuste(); else if (vez || (t.encaixe && !em3d && !lida())) telaEncaixe(); else if (em3d || lida()) telaPronta(); else telaLendo();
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
    abas.hidden = t.fotos[0].estado !== 'pronto' || Boolean(ajuste);
    const ir = (aba) => () => { if (t.aba !== aba) { t.aba = aba; redesenhar(); } };
    const aba = (qual, nome) => h('button', { 'aria-pressed': String(t.aba === qual), disabled: Boolean(vez) && t.aba !== qual, onclick: ir(qual) }, nome);
    abas.replaceChildren(aba(0, segunda ? 'Foto 1' : 'Foto'), segunda ? aba(1, 'Foto 2') : h('button', { onclick: folhaOutra }, ic('mais'), '2ª foto'), aba('3d', '3D'));
  }

  // ---------- estados da leitura ----------
  const tirarSegunda = () => { parar(segunda); t.fotos.pop(); t.junta = null; t.encaixe = null; t.fotos[0].t = t.fotos[0].lida; t.aba = 0; agrupar(t); redesenhar(); };
  const marcarAMao = () => { t.fotos.forEach(parar); aMao(t); };
  function telaLendo() {
    const outra = f === segunda;
    const desistir = outra ? h('button.b.dois', { onclick: tirarSegunda }, 'Remover esta foto') : h('button.b.dois', { onclick: marcarAMao }, 'Marcar à mão');
    const TEXTOS = {
      rede: ['Não consegui baixar o reconhecimento', 'Ele é baixado uma vez só. Confira a internet e tente de novo, ou marque à mão.'],
      falhou: ['Não consegui ler esta foto', 'O celular pode estar sem memória livre. Feche outros aplicativos e tente de novo, ou marque à mão.'],
      nada: ['Não achei o que medir', 'O app precisa ver um pedaço do piso e o pé das paredes. Tire a foto mais de longe ou de um canto.'],
    };
    if (f.estado !== 'lendo') {
      [titulo.textContent, texto.textContent] = TEXTOS[f.estado];
      partes({ saiu: 0, botoes: [desistir, f.estado === 'nada' ? h('button.b', { onclick: outra ? () => { tirarSegunda(); folhaOutra(); } : largar }, 'Outra foto') : h('button.b', { onclick: () => { comecar(f); mudou(); } }, 'Tentar de novo')] });
      return;
    }
    barra.value = f.parte;
    const baixando = f.etapa === 'baixar' && f.parte > 0;
    titulo.textContent = baixando ? `Baixando o reconhecimento: ${n(f.parte * 100, 0)}%` : outra ? 'Reconhecendo a segunda foto' : 'Reconhecendo a foto';
    texto.textContent = baixando ? 'São 66 MB, só na primeira vez. Depois funciona sem internet.' : 'Procurando piso, paredes, portão e portas. A foto não sai do celular.';
    partes({ saiu: f.parte, botoes: [desistir] });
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
      partes({ saiu: 0.5, botoes: [h('button.b.dois', { onclick: tirarSegunda }, 'Cancelar')] });
      if (!matchMedia('(prefers-reduced-motion:reduce)').matches) {
        let ida = true;
        const mexer = () => { fita.style.setProperty('--saiu', ida ? 0.9 : 0.1); ida = !ida; };
        fita.classList.add('vaivem');
        mexer();
        vaivem = setInterval(mexer, VAIVEM_MS);
      }
      return;
    }
    const marcado = e.pontos[t.aba].length > e.numero;
    titulo.textContent = t.aba === 0 ? `Ponto ${e.numero + 1} de 2` : `O mesmo ponto ${e.numero + 1}, na foto 2`;
    texto.textContent = t.aba === 0
      ? `${e.falhou ? 'Esses pontos não encaixaram. ' : e.numero ? '' : 'Não consegui juntar sozinho. '}Toque num ponto do piso que apareça nas duas fotos, como um canto${e.numero ? ', longe do primeiro' : ''}.`
      : 'Toque exatamente no mesmo lugar do piso. Arraste para acertar com a lupa.';
    partes({ botoes: [h('button.b.dois', { onclick: tirarSegunda }, 'Remover 2ª foto'), h('button.b', {
      'aria-disabled': String(!marcado),
      onclick: () => {
        if (e.pontos[t.aba].length <= e.numero) return;
        if (t.aba === 0) t.aba = 1;
        else if (e.numero === 0) { t.aba = 0; e.numero = 1; } else { juntarFotos(e.pontos); return; }
        redesenhar();
      },
    }, 'Próximo')] });
  }

  // ---------- lida ----------
  function telaPronta() {
    const ruim = t.fotos.some((o) => sabidas(o).some((v) => !contas.combina(o, v)));
    const dizer = (a, ...b) => { titulo.textContent = a; texto.replaceChildren(...b); };
    if (contas.problema) dizer('Algo não bate', contas.problema);
    else if (ruim) dizer('As medidas não combinam', 'Alguma foi digitada errada ou está com as pontas fora do lugar. Toque nela para conferir.');
    else if (em3d && t.junta) dizer('As duas fotos juntas', tem() ? 'Confira o contorno em Foto 1 e Foto 2. Um dedo gira, dois ampliam.' : 'Volte a uma das fotos e toque numa medida que você sabe. Vale para as duas.');
    else if (em3d) dizer('A área em 3D', tem() ? 'Um dedo gira, dois ampliam. Uma segunda foto completa o que falta.' : 'Volte à foto e toque numa medida que você sabe para ver os metros.');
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
          h('span.cx', null, ic('ok')), h('span.nm', null, g.nome, g.tipo === 'canteiro' && h('small', null, 'à parte, não soma no piso')), h('span.vl', null, a && m2(a.valor))),
        botaoIcone('editar', `Editar ${g.nome}`, () => folhaArea(g, em3d ? null : g.membros.find((m) => t.fotos[m.foto] === f)?.r ?? null)));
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
        t.junta ? opcao('lixo', 'Remover 2ª foto', 'A primeira continua', () => confirmar({ titulo: 'Remover a segunda foto?', texto: 'As medidas digitadas nela serão perdidas. A primeira foto continua.', sim: 'Remover foto', fazer: tirarSegunda }))
          : opcao('esq', 'Marcar à mão', 'Você contorna o piso com o dedo', () => { fechar(); marcarAMao(); }),
        opcao('foto', 'Trocar de foto', 'Começa de novo com outra', () => { fechar(); sair(); })),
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
      const ok = (e) => { e.preventDefault(); g.nome = nome.entrada.value.trim() || g.nome; if (g.conta !== conta.checked) contar(g, conta.checked); fechar(); mudou(); };
      const a = contas.area(g);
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
    const fim = () => { t.fotos.forEach(parar); largar(); };
    if (!t.fotos.some((o) => sabidas(o).length) && !t.junta) { fim(); return; }
    confirmar({ titulo: 'Trocar de foto?', texto: 'As medidas digitadas serão perdidas.', sim: 'Trocar de foto', fazer: fim });
  };

  const el = h(`section.tela.marcar-foto.${em3d ? 'relevo-tela' : 'sobre-imagem'}`, null,
    !em3d && h('div.cama', { 'aria-hidden': 'true' }, miniatura(f.foto)),
    h('header.controles', null, botaoIcone('v', 'Voltar e trocar de foto', sair), abas, mais, camadas), h('h1.so-leitor', { tabindex: '-1' }, 'Medir por foto'),
    guia, q.el, painel, fita, pe);
  if (!em3d && f.foto.height > f.foto.width) el.classList.add('em-pe'); // a lista encolhe para a foto crescer
  el.aoMostrar = () => {
    t.avisar = mudou;
    t.refazer = redesenhar;
    for (const o of t.fotos) if (o.estado === 'lendo' && !o.leitor) comecar(o);
    mudou();
    q.iniciar();
  };
  el.aoSair = () => { clearInterval(vaivem); t.avisar = null; t.refazer = null; q.parar(); };
  return el;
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
    areas: t.grupos.flatMap((g) => (g.tipo !== 'piso' ? [] : g.membros.filter((m) => m.foto === 0).map((m) => ({ nome: g.nome, pontos: m.r.pontos, conta: g.conta, reto: false, id: g.id })))),
  };
}
