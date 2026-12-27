// Medir o piso numa foto: a pessoa marca o que já sabe (muro, portão, calçada) e contorna o que quer.
import { ErroDeMedida } from '../../nucleo/erros.js';
import { contornoDaFoto } from '../../nucleo/foto.js';
import { criarVista } from '../../nucleo/vista.js';
import { cm, digitado, h, m2, n, NBSP, num, recado, somar1, torrada } from '../base.js';
import { abrirFolha, campo, campoDeMedida, confirmar, linhaDeErro } from '../folha.js';
import { COR, quadro } from '../quadro.js';
import { miniatura } from './auto.js';
import { botaoIcone, valorDaFita } from './comum.js';
import { guardarMedicao } from './medir.js';

const OPCOES = [
  ['altura', 'Altura do muro'], ['altura', 'Altura do portão'], ['altura', 'Altura da porta'],
  ['piso', 'Largura do portão'], ['piso', 'Largura da calçada'], ['piso', 'Largura da garagem'],
  ['altura', 'Outra altura'], ['piso', 'Outra medida no piso'],
];
const PODE_ERRAR = 0.15; // acima disto o app pede mais uma medida

export const trabalhoDePiso = (base, achado = {}) => ({ orientacao: null, medidas: [], ...base, tipo: 'area', modo: 'sei', novo: null, atual: 0, ...achado, areas: achado.areas?.length ? achado.areas : [novaArea(1)] });
const novaArea = (i) => ({ nome: `Área ${i}`, pontos: [], conta: true, reto: false, id: null });

/** `largar`: volta à escolha da foto. `pronto`: gravou, a foto fica disponível para voltar. */
export function marcarPiso(t, { largar, pronto }) {
  const { foto: img } = t;
  const imprecisao = Math.max(1, Math.max(img.width, img.height) / 2000);
  const imagem = { largura: img.width, altura: img.height, focal35: t.focal35 };
  let vista = null;
  let problema = '';
  let salvando = false;

  const area = () => t.areas[t.atual];
  const sei = () => t.modo === 'sei';
  const cheias = () => t.areas.filter((a) => a.pontos.length > 2);
  const contadas = () => cheias().filter((a) => a.conta);

  function calcular(rapido) {
    const anterior = rapido ? vista : null;
    vista = null;
    problema = '';
    if (!t.medidas.some((m) => m.valor != null)) return;
    const retos = t.areas.filter((a) => a.reto && a.pontos.length === 4)
      .flatMap(({ pontos: p }) => p.map((b, i) => ({ a: p[(i + 3) % 4], b, c: p[(i + 1) % 4] })));
    try { vista = criarVista(t.medidas, imagem, { retos, imprecisao, anterior, orientacao: t.orientacao }); } catch (erro) {
      if (!(erro instanceof ErroDeMedida)) throw erro;
      problema = erro.message;
    }
  }
  /** Com três medidas não dá para saber qual é a errada: não acusa nenhuma. */
  const suspeita = (i) => Boolean(vista) && t.medidas.length > 3 && !vista.medidas[i].combina;
  const medir = (a) => (vista && a.pontos.length > 2 ? vista.area(a.pontos) : null);
  const incerta = (r) => r && r.erro > PODE_ERRAR * r.valor;

  /** Que medida ajudaria mais, em uma frase. */
  function falta() {
    const tem = (tipo) => t.medidas.some((m) => m.tipo === tipo && m.valor != null);
    if (!tem('altura')) return 'Marque também uma altura, como a do muro.';
    if (!tem('piso')) return 'Marque também uma medida no piso, como a largura do portão.';
    return 'Mais uma medida no piso, perto de você, como a largura da calçada, diminui o erro.';
  }

  // ---------- partes da tela ----------
  const titulo = h('b');
  const texto = h('span');
  const leitura = h('p.leitura.so-leitor', { role: 'status' });
  const itens = h('div.itens.soltos');
  const botoes = h('div.lado-a-lado');
  const fita = h('div.fita.baixa', null, leitura);
  const modo = (qual, nome) => h('button', { onclick: () => { t.modo = qual; t.novo = null; mudou(false); } }, nome);
  const abaSei = modo('sei', '1. O que eu sei');
  const abaQuero = modo('quero', '2. O que medir');
  const desf = botaoIcone('desf', 'Desfazer ponto', () => {
    if (!sei()) area().pontos.pop();
    else if (t.novo?.a) t.novo.a = null;
    else if (t.novo) t.novo = null;
    else t.medidas.pop();
    mudou(false);
  });

  const q = quadro(img, {
    // Marcando uma medida nova, as antigas não se mexem: o pé do muro pode estar colado no portão.
    pontos: () => (!sei() ? area().pontos : t.novo ? [t.novo.a, t.novo.b].filter(Boolean) : t.medidas.flatMap((m) => [m.a, m.b])),
    criar(p, raio) {
      if (!sei()) {
        // Perto do canto de outra área: usa o mesmo ponto, sem fresta entre as duas.
        const vizinho = t.areas.flatMap((a) => (a === area() ? [] : a.pontos)).find((o) => Math.hypot(o.x - p.x, o.y - p.y) < raio);
        const novo = vizinho ? { ...vizinho } : p;
        area().pontos.push(novo);
        return novo;
      }
      if (!t.novo) { torrada('Toque primeiro em Adicionar medida.'); return null; }
      if (t.novo.b) return null;
      t.novo[t.novo.a ? 'b' : 'a'] = p;
      return p;
    },
    tirar(p) {
      if (!sei()) area().pontos.splice(area().pontos.indexOf(p), 1);
      else if (t.novo?.b === p) t.novo.b = null;
      else if (t.novo?.a === p) t.novo.a = null;
    },
    aoMudar(arrastando) {
      mudou(arrastando);
      if (!arrastando && t.novo?.b) folhaMedida(t.novo, true);
    },
    pintar,
  });

  function pintar(d) {
    t.areas.forEach((a) => {
      if (a === area()) return;
      d.contorno(a.pontos, COR.outra, a.pontos.length > 2, { larg: 1.5, tracejado: a.conta ? [] : [6, 4], fundo: a.conta && a.pontos.length > 2 ? 'rgb(255 255 255 / .12)' : null });
    });
    const { pontos } = area();
    d.contorno(pontos, COR.conta, pontos.length > 2, { larg: sei() ? 1.5 : 2.5, fundo: area().conta && pontos.length > 2 ? 'rgb(255 199 31 / .13)' : null });
    if (!sei()) {
      pontos.forEach((p, i) => {
        if (i === pontos.length - 1 && pontos.length < 3) return;
        const r = pontos[(i + 1) % pontos.length];
        const m = vista?.distancia(p, r);
        if (m) d.etiqueta(p, r, `${n(m.valor)} m`, 46);
      });
      pontos.forEach((p) => d.alca(p, COR.conta));
    }
    if (sei()) pintarMedidas(d);
    t.areas.forEach((a) => {
      const r = medir(a);
      if (!r || (sei() && a !== area())) return;
      d.texto(meio(a.pontos), [a.nome, m2(r.valor)], a === area() ? COR.conta : COR.outra);
    });
  }
  function pintarMedidas(d) {
    t.medidas.forEach((m, i) => {
      const cor = suspeita(i) ? COR.ruim : COR.sei;
      d.contorno([m.a, m.b], cor, false);
      [m.a, m.b].forEach((p) => d.alca(p, cor));
      d.etiqueta(m.a, m.b, m.valor == null ? 'em pé' : `${n(m.valor)} m`, 0, cor);
    });
    if (t.novo?.a) { if (t.novo.b) d.contorno([t.novo.a, t.novo.b], COR.sei, false); d.alca(t.novo.a, COR.sei); if (t.novo.b) d.alca(t.novo.b, COR.sei); }
  }

  function mudou(arrastando) {
    calcular(arrastando);
    abaSei.setAttribute('aria-pressed', String(sei()));
    abaQuero.setAttribute('aria-pressed', String(!sei()));
    if (sei()) telaSei(); else telaQuero();
    q.desenhar();
  }

  function telaSei() {
    const ruim = vista?.medidas.findIndex((m) => !m.combina) ?? -1;
    if (t.novo) {
      const alto = t.novo.tipo === 'altura';
      titulo.textContent = t.novo.nome;
      texto.textContent = !t.novo.a
        ? (alto ? 'Toque no pé, bem onde encosta no piso. Segure para ajustar com a lupa.' : 'Toque numa ponta, rente ao piso. Segure para ajustar com a lupa.')
        : (alto ? 'Agora toque no alto, na mesma linha em pé.' : 'Agora toque na outra ponta, também rente ao piso.');
    } else if (problema) {
      titulo.textContent = 'Algo não bate';
      texto.textContent = problema;
    } else if (ruim >= 0) {
      titulo.textContent = 'As medidas não combinam';
      texto.textContent = !suspeita(ruim) ? 'Algum número ou ponto está errado. Confira todas as medidas.' : `Alguma está errada. A mais suspeita é "${t.medidas[ruim].nome}": pelas outras, daria ${n(vista.medidas[ruim].valor)}${NBSP}m. Confira pontos e números.`;
    } else if (!t.medidas.length) {
      titulo.textContent = 'O que você sabe medir nesta foto?';
      texto.textContent = 'O ideal é uma altura (muro, portão) e uma medida no piso (largura do portão, da calçada).';
    } else {
      const poucas = !t.medidas.some((m) => m.tipo === 'altura') || !t.medidas.some((m) => m.tipo === 'piso' && m.valor != null);
      titulo.textContent = poucas ? 'Falta pouco' : 'Pronto para medir';
      texto.textContent = poucas ? falta() : 'Vá para "O que medir". Se quiser errar menos, adicione outra medida.';
    }
    leitura.textContent = '';
    fita.hidden = true;
    itens.replaceChildren(...t.medidas.map((m, i) => h(suspeita(i) ? 'button.ruim' : 'button', { onclick: () => folhaMedida(m, false) },
      `${m.nome}: ${m.valor == null ? 'só o prumo' : `${n(m.valor)}${NBSP}m`}`)));
    desf.setAttribute('aria-disabled', String(!t.medidas.length && !t.novo));
    botoes.replaceChildren(...(t.novo
      ? [h('button.b.dois', { onclick: () => { t.novo = null; mudou(false); } }, 'Cancelar')]
      : [h(t.medidas.length > 1 ? 'button.b.dois' : 'button.b', { onclick: folhaOpcoes }, 'Adicionar medida'),
        t.medidas.length > 0 && h(t.medidas.length > 1 ? 'button.b' : 'button.b.dois', { onclick: () => { t.modo = 'quero'; mudou(false); } }, 'Medir áreas')].filter(Boolean)));
  }

  function telaQuero() {
    const a = area();
    const quantos = a.pontos.length;
    const r = medir(a);
    titulo.textContent = !quantos ? `Contorne a ${a.nome}` : a.nome;
    texto.textContent = !vista ? (problema || 'Pode contornar já. Os metros aparecem quando você marcar uma medida em "O que eu sei".')
      : r === null && quantos > 2 ? 'Há um ponto longe demais para medir. Traga-o para o piso.'
        : incerta(r) ? `Margem de erro grande. ${falta()}${t.focal35 ? '' : ' Esta foto também não diz qual lente foi usada; a original da câmera diz.'}`
          : quantos < 3 ? 'Toque nos cantos do piso, em ordem. Só o que você quer medir.'
            : 'Toque no próximo canto, arraste para acertar ou conclua.';
    let frase = '';
    if (r) frase = `${a.nome}: ${m2(r.valor)}, pode errar uns ${m2(Math.max(0.1, r.erro))}`;
    else if (vista && quantos === 2) { const l = vista.distancia(...a.pontos); if (l) frase = `Distância: ${n(l.valor)}${NBSP}m, pode errar uns ${cm(Math.max(0.01, l.erro))}`; }
    const soma = contadas().map(medir);
    const total = soma.length && !soma.includes(null) ? somar1(soma.map((x) => x.valor)) : null;
    if (soma.length > 1 && total != null) frase += `. Total: ${m2(total)}`;
    leitura.textContent = frase;
    itens.replaceChildren(...(t.areas.length > 1 || quantos > 2 ? t.areas : []).map((x, i) => {
      const v = medir(x);
      return h(x.conta ? 'button' : 'button.fora', {
        'aria-pressed': String(i === t.atual),
        'aria-label': `${x.nome}${v ? `, ${m2(v.valor)}` : ''}. ${i === t.atual ? 'Opções' : 'Selecionar'}`,
        onclick: () => { if (i === t.atual) folhaArea(x); else { t.atual = i; mudou(false); } },
      }, `${x.nome}${v ? ` ${m2(v.valor)}` : ''}${i === t.atual ? ' ⋯' : ''}`);
    }));
    desf.setAttribute('aria-disabled', String(!quantos));
    const pode = Boolean(vista) && total != null;
    botoes.replaceChildren(h('button.b.dois', { 'aria-disabled': String(quantos < 3), onclick: outraArea }, 'Outra área'));
    while (leitura.nextSibling) leitura.nextSibling.remove();
    fita.hidden = false;
    fita.classList.toggle('enrolada', !pode);
    const conta = pode ? valorDaFita(n(total, 1), 'm²', soma.some(incerta) ? 'Estimativa. Ponha mais uma medida.' : `de piso, pode errar uns ${m2(Math.max(0.1, soma.reduce((s, x) => s + x.erro, 0)))}`)
      : h('p.falta', null, vista ? 'Nenhuma área fechada' : 'Falta uma medida', h('span', null, 'Os m² aparecem aqui.'));
    conta.setAttribute('aria-hidden', 'true');
    fita.append(conta, h('button.b', { 'aria-disabled': String(!pode), onclick: concluir }, 'Concluir'));
  }

  function outraArea() {
    if (area().pontos.length < 3) return;
    const vazia = t.areas.findIndex((a) => !a.pontos.length);
    if (vazia >= 0) t.atual = vazia;
    else {
      let i = t.areas.length + 1;
      while (t.areas.some((a) => a.nome === `Área ${i}`)) i += 1;
      t.areas.push(novaArea(i));
      t.atual = t.areas.length - 1;
    }
    mudou(false);
  }

  // ---------- folhas ----------
  function folhaOpcoes() {
    const op = ([tipo, nome], fechar) => h('button', { onclick: () => { fechar(); t.novo = { tipo, nome, a: null, b: null, valor: null }; mudou(false); } }, nome);
    abrirFolha((fechar) => [
      h('h2', null, 'O que você sabe?'),
      h('h3', null, 'Em pé'), h('div.fichas', null, OPCOES.filter(([k]) => k === 'altura').map((o) => op(o, fechar))),
      h('h3', null, 'No piso'), h('div.fichas', null, OPCOES.filter(([k]) => k === 'piso').map((o) => op(o, fechar))),
      h('p.apoio', null, 'As duas pontas precisam aparecer na foto. O pé da altura e as larguras são sempre rentes ao piso.'),
    ]);
  }

  function folhaMedida(m, nova) {
    let resolvido = false;
    abrirFolha((fechar) => {
      const valor = campoDeMedida('Medida real (m)', m.valor ? digitado(m.valor) : '', { placeholder: m.tipo === 'altura' ? '2,80' : '3,00' });
      const erro = linhaDeErro();
      const gravar = (v) => {
        resolvido = true;
        m.valor = v;
        if (nova) { t.medidas.push(m); t.novo = null; }
        fechar();
        mudou(false);
      };
      const ok = (e) => {
        e.preventDefault();
        const v = num(valor.entrada.value);
        if (!v) erro.dizer(`Digite a medida em metros. Ex.: ${valor.entrada.placeholder}`, valor.entrada);
        else if (v > 50) erro.dizer(`${valor.entrada.value} m é grande demais. Confira a vírgula.`, valor.entrada);
        else gravar(v);
      };
      return [
        h('h2', null, m.nome),
        h('form.pilha', { onsubmit: ok, novalidate: true }, valor, erro, h('button.b', { type: 'submit' }, 'Usar esta medida')),
        m.tipo === 'altura' && h('button.b.txt', { onclick: () => gravar(null) }, 'Não sei quanto mede, usar só como prumo'),
        !nova && h('button.b.txt', { onclick: () => { t.medidas.splice(t.medidas.indexOf(m), 1); fechar(); mudou(false); } }, 'Tirar esta medida'),
      ];
    }, { aoFechar: () => { if (nova && !resolvido && t.novo === m) { m.b = null; mudou(false); } } });
  }

  function folhaArea(a) {
    abrirFolha((fechar) => {
      const nome = campo('Nome', a.nome, { inputmode: 'text', maxlength: '60', autocapitalize: 'sentences' });
      const conta = h('input', { type: 'checkbox', role: 'switch', checked: a.conta });
      const reto = h('input', { type: 'checkbox', role: 'switch', checked: a.reto });
      const ok = (e) => {
        e?.preventDefault();
        a.nome = nome.entrada.value.trim() || a.nome;
        a.conta = conta.checked;
        a.reto = reto.checked;
        fechar();
        mudou(false);
      };
      return [
        h('h2', null, a.nome),
        h('form.pilha', { onsubmit: ok, novalidate: true }, nome,
          h('div.fichas', null, ['Concreto', 'Intertravado', 'Garagem', 'Calçada', 'Quintal'].map((s) => h('button', { onclick: () => { nome.entrada.value = s; } }, s))),
          h('label.marca', null, h('span', null, 'Contar e salvar esta área', h('small', null, 'Desligada, ela sai do total.')), conta),
          a.pontos.length === 4 && h('label.marca', null, h('span', null, 'Os 4 cantos são de 90°', h('small', null, 'Ajuda no cálculo.')), reto),
          h('button.b', { type: 'submit' }, 'Salvar')),
        h('button.b.txt', { onclick: () => {
          t.areas.splice(t.areas.indexOf(a), 1);
          if (!t.areas.length) t.areas.push(novaArea(1));
          t.atual = Math.min(t.atual, t.areas.length - 1);
          fechar(); mudou(false);
        } }, 'Apagar esta área'),
      ];
    });
  }

  async function concluir(e) {
    if (e.currentTarget.getAttribute('aria-disabled') === 'true' || salvando) return;
    const lista = contadas();
    let prontas;
    try { prontas = lista.map((a) => ({ a, r: contornoDaFoto(vista, a.pontos) })); } catch (erro) { torrada(recado(erro)); return; }
    const gravar = async () => {
      salvando = true;
      pronto();
      for (const { a, r } of prontas) {
        a.id = await guardarMedicao({ metodo: 'foto', tipo: 'area', cantos: r.cantos, peDireito: null, margem: Math.max(0.01, r.margem), nome: /^Área \d+$/.test(a.nome) ? null : a.nome, id: a.id, seguir: prontas.length === 1 });
      }
      if (prontas.length > 1) { location.replace('#/'); torrada(`${prontas.length} áreas salvas.`); }
    };
    if (lista.some((a) => incerta(medir(a)))) {
      confirmar({ titulo: 'Salvar mesmo assim?', texto: `A margem de erro está grande. ${falta()}`, sim: 'Salvar mesmo assim', fazer: gravar });
    } else await gravar();
  }
  const sair = () => {
    if (!t.medidas.length && !cheias().length) { largar(); return; }
    confirmar({ titulo: 'Trocar de foto?', texto: 'O que você marcou nesta foto será perdido.', sim: 'Trocar de foto', fazer: largar });
  };

  const el = h('section.tela.marcar-foto.sobre-imagem', null,
    h('div.cama', { 'aria-hidden': 'true' }, miniatura(img)),
    h('header.controles', null, botaoIcone('v', 'Voltar e trocar de foto', sair),
      h('div.modos.etapas', { role: 'group', 'aria-label': 'Etapas' }, abaSei, abaQuero), desf),
    h('h1.so-leitor', { tabindex: '-1' }, 'Medir por foto'),
    h('div.guia', { role: 'status' }, titulo, texto), q.el,
    h('div.pe.sobre', null, itens, botoes), fita);
  el.aoMostrar = () => { mudou(false); q.iniciar(); };
  el.aoSair = q.parar;
  return el;
}

const meio = (ps) => ({ x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length });
