// Medir por foto sem marcar nada: o app acha piso, paredes e vãos e mostra as medidas em cima deles.
// A pessoa toca numa medida que sabe, digita o valor, e todas as outras e as áreas aparecem.
import { ErroDeMedida } from '../../nucleo/erros.js';
import { contornoDaFoto } from '../../nucleo/foto.js';
import { criarVista } from '../../nucleo/vista.js';
import { cm, digitado, h, m2, n, NBSP, num, recado, torrada } from '../base.js';
import { abrirFolha, botaoFechar, campo, confirmar, linhaDeErro } from '../folha.js';
import { quadro } from '../quadro.js';
import { botaoIcone } from './comum.js';
import { guardarMedicao } from './medir.js';

const COR = { sei: '#6ea8ff', ruim: '#ff8a7a', conta: '#ffcb2e', outra: '#ffffff' };
const TITULO = { altura: 'Altura', piso: 'Largura', parede: 'Largura ou altura do vão' };
const MAX_VAOS = 12;
const PODE_ERRAR = 0.15;

export const trabalhoAutomatico = (base) => ({ ...base, tipo: 'auto', estado: 'lendo', etapa: 'baixar', parte: 0 });

// ---------- leitura ----------
function pixels(img, largura, altura) {
  const c = h('canvas');
  c.width = largura; c.height = altura;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, largura, altura);
  return g.getImageData(0, 0, largura, altura).data;
}
function ler(t) {
  const { foto: img } = t;
  const k = 1024 / Math.max(img.width, img.height);
  const [largura, altura] = [Math.round(img.width * k), Math.round(img.height * k)];
  Object.assign(t, { estado: 'lendo', etapa: 'baixar', parte: 0 });
  t.leitor = new Worker(new URL('../ia/leitor.js', import.meta.url), { type: 'module' });
  const fim = (estado) => { parar(t); t.estado = estado; t.avisar?.(); };
  t.leitor.onerror = () => fim('falhou');
  t.leitor.onmessage = ({ data }) => {
    if (data.etapa) { Object.assign(t, data); t.avisar?.(); return; }
    if (data.erro) { fim(data.erro === 'rede' ? 'rede' : 'falhou'); return; }
    if (!data.pronto?.vaos.length) { fim('nada'); return; }
    receber(t, data);
    fim('pronto');
  };
  const [grande, quadrada] = [pixels(img, largura, altura), pixels(img, 518, 518)];
  t.leitor.postMessage({ grande, largura, altura, quadrada, focal35: t.focal35 }, [grande.buffer, quadrada.buffer]);
}
export function parar(t) { t?.leitor?.terminate(); if (t) t.leitor = null; }

/** Passa o que foi lido para pixels da foto e escolhe onde fica cada rótulo. */
function receber(t, { pronto, w, h: alto }) {
  const [kx, ky] = [t.foto.width / w, t.foto.height / alto];
  const p = (q) => ({ x: Math.max(0, Math.min(t.foto.width, q.x * kx)), y: Math.max(0, Math.min(t.foto.height, q.y * ky)) });
  const base = (b) => b && { a: p(b.a), b: p(b.b) };
  t.orientacao = pronto.orientacao;
  let pisos = 0;
  let paredes = 0;
  t.regioes = pronto.regioes.map((r) => ({
    tipo: r.tipo, pontos: r.pontos.map(p), base: base(r.base), conta: r.tipo === 'piso', id: null,
    cortada: r.pontos.some((q) => q.x < 1.5 || q.y < 1.5 || q.x > w - 1.5 || q.y > alto - 1.5),
  }));
  t.vaos = pronto.vaos.slice(0, MAX_VAOS).map((v) => ({ tipo: v.tipo, regiao: t.regioes[v.regiao], a: p(v.a), b: p(v.b), base: base(v.base), valor: null }));
  // Pedaço de parede em que não dá para medir nada só atrapalha.
  t.regioes = t.regioes.filter((r) => r.tipo === 'piso' || t.vaos.some((v) => v.regiao === r));
  for (const r of t.regioes) r.nome = r.tipo === 'piso' ? `Piso ${pisos += 1}` : r.tipo === 'parede' ? `Parede ${paredes += 1}` : 'Vão';
  const ocupados = [];
  for (const v of t.vaos) {
    const nota = (s) => { const q = em(v, s); return Math.min(...ocupados.map((o) => Math.hypot(o.x - q.x, o.y - q.y)), t.foto.width / 6) - Math.abs(s - 0.5) * 10; };
    v.onde = [0.5, 0.35, 0.65, 0.2, 0.8].sort((a, b) => nota(b) - nota(a))[0];
    ocupados.push(em(v, v.onde));
  }
}
const em = (v, s) => ({ x: v.a.x + (v.b.x - v.a.x) * s, y: v.a.y + (v.b.y - v.a.y) * s });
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

// ---------- tela ----------
/** `largar`: outra foto. `pronto`: gravou. `aMao(t)`: segue marcando à mão a partir do que já há. */
export function medirSozinho(t, { largar, pronto, aMao }) {
  const { foto: img } = t;
  const imagem = { largura: img.width, altura: img.height, focal35: t.focal35 };
  const imprecisao = Math.max(1, (0.3 * Math.max(img.width, img.height)) / 256); // a borda vem de uma malha de 256
  let vista = null;
  let problema = '';
  let ajuste = null; // { alvo, pontos }: pontas ou contorno que a pessoa está arrastando
  let salvando = false;

  const lido = () => t.estado === 'pronto';
  const sabidas = () => t.vaos.filter((v) => v.valor);
  const areas = () => t.regioes.filter((r) => r.tipo !== 'vao');
  const contadas = () => areas().filter((r) => r.conta);
  const regua = (r) => (r.tipo === 'piso' ? vista : vista.parede(r.base));
  const medirArea = (r) => (vista ? regua(r).area(r.pontos) : null);
  const incerta = (r) => r && r.erro > PODE_ERRAR * r.valor;

  function calcular() {
    vista = null;
    problema = '';
    if (!lido() || !sabidas().length) return;
    try { vista = criarVista(sabidas(), imagem, { orientacao: t.orientacao, imprecisao }); } catch (erro) {
      if (!(erro instanceof ErroDeMedida)) throw erro;
      problema = erro.message;
    }
  }
  /** Só acusa uma medida quando há outras que bastem para desconfiar dela. */
  const combina = (v) => { const i = sabidas().indexOf(v); return i < 0 || !vista || vista.medidas[i].combina; };

  const titulo = h('b');
  const texto = h('span');
  const barra = h('progress', { max: '1', 'aria-label': 'Andamento' });
  const leitura = h('p.leitura', { role: 'status' });
  const itens = h('div.itens');
  const botoes = h('div.par.dupla');

  const q = quadro(img, {
    pontos: () => ajuste?.pontos ?? [],
    criar: () => null,
    tirar: () => {},
    aoMudar: () => mudou(),
    tocar(p, raio) {
      if (!lido() || ajuste) return;
      const perto = t.vaos.map((v) => {
        const o = v.visto && em(v, v.visto); // rótulo que não coube não recebe toque; a linha, sim
        return { v, d: Math.min(o ? Math.hypot(o.x - p.x, o.y - p.y) : Infinity, ateLinha(p, v) + raio * 0.7) };
      })
        .filter((o) => o.d < raio * 1.2).sort((a, b) => a.d - b.d)[0];
      const placa = areas().filter((r) => vista && r.visto).map((r) => ({ r, d: Math.hypot(r.visto.x - p.x, r.visto.y - p.y) }))
        .filter((o) => o.d < raio && !(perto?.d < o.d)).sort((a, b) => a.d - b.d)[0];
      if (placa) { folhaArea(placa.r); return; }
      if (perto) { folhaMedida(perto.v); return; }
      const r = areas().filter((o) => dentro(p, o.pontos)).sort((a, b) => (a.tipo === 'piso' ? 0 : 1) - (b.tipo === 'piso' ? 0 : 1))[0];
      if (r) folhaArea(r);
    },
    pintar,
  });

  function pintar(d) {
    if (!lido()) return;
    for (const r of t.regioes) r.visto = null;
    const mostrar = ajuste ? [ajuste.alvo] : null;
    for (const r of t.regioes) {
      if (mostrar && !mostrar.includes(r)) continue;
      const cor = r.conta ? COR.conta : COR.outra;
      d.contorno(r.pontos, cor, true, { larg: r.conta ? 2.5 : 1, fundo: r.conta ? 'rgba(255,203,46,.25)' : r.tipo === 'piso' ? null : 'rgba(110,168,255,.10)' });
    }
    for (const v of t.vaos) {
      if (mostrar && !mostrar.includes(v)) continue;
      d.contorno([v.a, v.b], !combina(v) ? COR.ruim : v.valor || !vista ? COR.sei : COR.outra, false, { larg: v.valor || !vista ? 3 : 1.5 });
    }
    if (ajuste) { ajuste.pontos.forEach((p) => d.alca(p, COR.conta)); return; }
    const rotulo = (v) => {
      const valor = v.valor ?? vista?.medir(v)?.valor;
      if (!valor && vista) return;
      const linhas = [valor ? `${n(valor)} m` : v.tipo === 'altura' ? 'altura ?' : 'largura ?'];
      v.visto = [v.onde, 0.5, 0.35, 0.65, 0.2, 0.8].find((s) => d.texto(em(v, s), linhas, v.valor ? COR.sei : null)) ?? null;
    };
    // O que a pessoa digitou, depois as áreas, e o resto onde couber. Ampliar a foto abre espaço.
    t.vaos.filter((v) => v.valor).forEach(rotulo);
    for (const r of vista ? areas() : []) {
      const a = medirArea(r);
      if (!a || (r.tipo !== 'piso' && !r.conta)) continue;
      const c = centro(r.pontos);
      // No meio; se já houver uma medida ali, um pouco para o lado de algum canto.
      const lugares = [c, ...[0.3, 0.5].flatMap((s) => r.pontos.map((p) => ({ x: c.x + (p.x - c.x) * s, y: c.y + (p.y - c.y) * s })))];
      r.visto = lugares.find((p, i) => (i === 0 || dentro(p, r.pontos)) && d.texto(p, [r.nome, m2(a.valor)]));
    }
    t.vaos.filter((v) => !v.valor).forEach(rotulo);
  }

  function mudou() {
    calcular();
    barra.hidden = t.estado !== 'lendo';
    itens.replaceChildren();
    leitura.textContent = '';
    if (ajuste) telaAjuste(); else if (lido()) telaPronta(); else telaLendo();
    q.desenhar();
  }

  function telaLendo() {
    const aMaoBotao = (classe) => h(classe, { onclick: () => { parar(t); aMao(t); } }, 'Marcar à mão');
    const TEXTOS = {
      rede: ['Não consegui baixar o reconhecimento', 'Ele é baixado uma vez só. Confira a internet e tente de novo, ou marque à mão.'],
      falhou: ['Não consegui ler esta foto', 'O celular pode estar sem memória livre. Feche outros aplicativos e tente de novo, ou marque à mão.'],
      nada: ['Não achei o que medir', 'O app precisa ver um pedaço do piso e o pé das paredes. Tire a foto mais de longe ou de um canto.'],
    };
    if (t.estado !== 'lendo') {
      [titulo.textContent, texto.textContent] = TEXTOS[t.estado];
      botoes.replaceChildren(aMaoBotao('button.b.dois'), t.estado === 'nada' ? h('button.b', { onclick: largar }, 'Outra foto') : h('button.b', { onclick: () => { ler(t); mudou(); } }, 'Tentar de novo'));
      return;
    }
    barra.value = t.parte;
    const baixando = t.etapa === 'baixar' && t.parte > 0;
    titulo.textContent = baixando ? `Baixando o reconhecimento: ${n(t.parte * 100, 0)}%` : 'Reconhecendo a foto';
    texto.textContent = baixando ? 'São 66 MB, só na primeira vez. Depois funciona sem internet.' : 'Procurando piso, paredes, portão e portas. A foto não sai do celular.';
    botoes.replaceChildren(aMaoBotao('button.b.dois'));
  }

  function telaPronta() {
    const ruim = sabidas().some((v) => !combina(v));
    if (problema) [titulo.textContent, texto.textContent] = ['Algo não bate', problema];
    else if (ruim) [titulo.textContent, texto.textContent] = ['As medidas não combinam', 'Alguma foi digitada errada ou está com as pontas fora do lugar. Toque nela para conferir.'];
    else if (!vista) [titulo.textContent, texto.textContent] = ['Toque numa medida que você sabe', 'Cada linha azul é uma altura ou largura. Digite o valor de uma e o app calcula o resto.'];
    else [titulo.textContent, texto.textContent] = ['Áreas calculadas', 'Toque em outra medida para pôr o valor real e errar menos. Toque numa área para incluir, tirar ou dar nome.'];
    const medidas = contadas().map(medirArea);
    if (vista && medidas.length && !medidas.includes(null)) {
      const valor = medidas.reduce((s, x) => s + x.valor, 0);
      const erro = medidas.reduce((s, x) => s + x.erro, 0);
      leitura.textContent = `${medidas.length > 1 ? 'Total' : contadas()[0].nome}: ${m2(valor)}${erro > PODE_ERRAR * valor ? '. Estimativa: ponha mais uma medida' : `, pode errar uns ${m2(Math.max(0.1, erro))}`}`;
    }
    itens.replaceChildren(...areas().map((r) => {
      const a = medirArea(r);
      return h('button', { 'aria-pressed': String(r.conta), 'aria-label': `${r.nome}${a ? `, ${m2(a.valor)}` : ''}. ${r.conta ? 'Tirar da conta' : 'Contar'}`, onclick: () => { r.conta = !r.conta; mudou(); } }, `${r.nome}${a ? `: ${m2(a.valor)}` : ''}`);
    }));
    const pode = Boolean(vista) && medidas.length > 0 && !medidas.includes(null);
    botoes.replaceChildren(
      h('button.b.dois', { onclick: () => aMao(t) }, 'Marcar à mão'),
      h('button.b', { 'aria-disabled': String(!pode), onclick: concluir }, 'Salvar'),
    );
  }
  function telaAjuste() {
    titulo.textContent = ajuste.pontos.length === 2 ? 'Arraste as pontas' : 'Arraste os cantos';
    texto.textContent = 'Dois dedos ampliam a foto. A lupa mostra o ponto exato.';
    botoes.replaceChildren(h('button.b', { onclick: () => { ajuste = null; mudou(); } }, 'Pronto'));
  }
  const ajustar = (alvo) => {
    // Coordenadas novas: a base da parede pode ser o mesmo objeto.
    ajuste = { alvo, pontos: alvo.pontos ?? [alvo.a, alvo.b] };
    mudou();
  };

  // ---------- folhas ----------
  function folhaMedida(v) {
    const m = v.valor ? null : vista?.medir(v);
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
  function folhaArea(r) {
    abrirFolha((fechar) => {
      const nome = campo('Nome', r.nome, { inputmode: 'text', maxlength: '60', autocapitalize: 'sentences' });
      const conta = h('input', { type: 'checkbox', checked: r.conta });
      const ok = (e) => { e.preventDefault(); r.nome = nome.entrada.value.trim() || r.nome; r.conta = conta.checked; fechar(); mudou(); };
      const a = medirArea(r);
      const sugestoes = r.tipo === 'piso' ? ['Concreto', 'Intertravado', 'Garagem', 'Calçada', 'Quintal'] : ['Parede', 'Muro', 'Portão', 'Porta'];
      return [
        h('h2', null, a ? `${r.nome}: ${m2(a.valor)}` : r.nome),
        r.cortada && h('p.apoio', null, 'A foto corta esta área. Só entra a parte que aparece.'),
        h('div.fichas', null, sugestoes.map((s) => h('button', { onclick: () => { nome.entrada.value = s; } }, s))),
        h('form.pilha', { onsubmit: ok, novalidate: true }, nome,
          h('label.marca', null, conta, h('span', null, 'Contar e salvar esta área')),
          h('button.b', { type: 'submit' }, 'Pronto')),
        h('button.b.txt', { onclick: () => { fechar(); ajustar(r); } }, 'Acertar o contorno'),
        botaoFechar(fechar),
      ].filter(Boolean);
    });
  }

  async function concluir(e) {
    if (e.currentTarget.getAttribute('aria-disabled') === 'true' || salvando) return;
    let prontas;
    try { prontas = contadas().map((r) => ({ r, c: contornoDaFoto(regua(r), r.pontos) })); } catch (erro) { torrada(recado(erro)); return; }
    const gravar = async () => {
      salvando = true;
      pronto();
      for (const { r, c } of prontas) {
        r.id = await guardarMedicao({ metodo: 'foto', tipo: r.tipo === 'piso' ? 'area' : 'parede', cantos: c.cantos, peDireito: null, margem: Math.max(0.01, c.margem), nome: /^(Piso|Parede) \d+$/.test(r.nome) ? null : r.nome, id: r.id, seguir: prontas.length === 1 });
      }
      if (prontas.length > 1) { location.replace('#/'); torrada(`${prontas.length} áreas salvas.`); }
    };
    if (contadas().some((r) => incerta(medirArea(r)))) {
      confirmar({ titulo: 'Salvar mesmo assim?', texto: 'A margem de erro está grande. Pôr mais uma medida que você sabe diminui o erro.', sim: 'Salvar mesmo assim', fazer: gravar });
    } else await gravar();
  }
  const sair = () => {
    if (ajuste) { ajuste = null; mudou(); return; }
    if (!lido() || !sabidas().length) { parar(t); largar(); return; }
    confirmar({ titulo: 'Trocar de foto?', texto: 'As medidas desta foto serão perdidas.', sim: 'Trocar de foto', fazer: largar });
  };

  const el = h('section.tela.marcar-foto', null,
    h('header.topo', null, botaoIcone('v', 'Voltar e trocar de foto', sair), h('h1', { tabindex: '-1' }, 'Medir por foto')),
    h('div.guia', { role: 'status' }, titulo, texto, barra), q.el,
    h('div.pe.col', null, itens, leitura, botoes));
  el.aoMostrar = () => {
    t.avisar = mudou;
    if (t.estado === 'lendo' && !t.leitor) ler(t);
    mudou();
    q.iniciar();
  };
  el.aoSair = () => { t.avisar = null; q.parar(); };
  return el;
}

/** O que já foi achado, no formato da tela de marcar à mão. */
export const paraMarcarAMao = (t) => (t.estado !== 'pronto' ? {} : {
  orientacao: t.orientacao,
  medidas: t.vaos.filter((v) => v.valor).map((v) => ({ tipo: v.tipo, nome: TITULO[v.tipo], a: v.a, b: v.b, base: v.base, valor: v.valor })),
  areas: t.regioes.filter((r) => r.tipo === 'piso').map((r) => ({ nome: r.nome, pontos: r.pontos, conta: r.conta, reto: false, id: r.id })),
});
