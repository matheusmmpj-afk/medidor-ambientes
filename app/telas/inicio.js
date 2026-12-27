// Início: projetos em blocos, cada um com os ambientes desenhados na mesma escala.
import { area } from '../../nucleo/geometria.js';
import { lerCopia } from '../../nucleo/modelo.js';
import { h, ic, m2, n, plural, prefs, recado, s, torrada } from '../base.js';
import { baixarCopia, folhaExportarProjeto } from '../arquivos.js';
import { carregar, dados, doProjeto, estado, gravarAgora } from '../estado.js';
import { abrirFolha, botaoFechar, confirmar } from '../folha.js';
import { botaoIcone, folhaNome, topo } from './comum.js';
import { metodoPreferido } from './medir.js';
import { novaFoto } from './foto.js';

const redesenhar = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

export function inicio() {
  const menu = botaoIcone('menu', 'Mais opções', folhaMenu);
  const cabeca = topo('Medidor de Ambientes', null, menu);
  if (!estado.projetos.length) {
    return h('section.tela', null, cabeca, retomar(),
      h('div.estado', null,
        s('svg.g', { viewBox: '0 0 200 150', 'aria-hidden': 'true' },
          s('path.traco', { d: 'M20 20h160v70h-70v45H20z' }), s('circle.ponto', { cx: 20, cy: 20, r: 8 })),
        h('h2.titulo', null, 'Meça o primeiro ambiente'),
        h('p', null, 'Um cômodo, uma garagem ou só uma parede para o armário. Tire uma foto, toque nos cantos e o app calcula medidas e material. Basta saber uma medida.')),
      h('div.pe.col', null, h('button.b', { onclick: () => fotoEm(null) }, 'Medir por foto'),
        h('button.b.dois', { onclick: () => medirEm(null) }, 'Medir com a câmera'),
        h('a.b.txt', { href: '#/manual' }, 'Digitar as medidas')));
  }
  const varios = estado.projetos.length > 1;
  const destino = doProjeto(prefs.ler('projeto')) ?? estado.projetos[0];
  const el = h('section.tela', null, cabeca, retomar(),
    h('div.rola', null, estado.projetos.map(bloco),
      h('p.legenda', null, h('span', null, h('i.c'), 'Calibrado com trena'), h('span', null, h('i'), 'Só estimativa')),
      h('p.apoio.curto', null, 'Todos na mesma escala. Toque para abrir.')),
    h('div.pe.col', null,
      varios && h('p.apoio.centro', null, 'Vai para ', h('b', null, destino.projeto.nome)),
      h('button.b', { onclick: () => fotoEm(destino.projeto.id) }, 'Medir por foto'),
      h('button.b.dois', { onclick: () => medirEm(destino.projeto.id) }, ic('mais'), 'Medir ambiente')));
  el.aoMostrar = () => desenharPranchas(el);
  return el;
}

function medirEm(projetoId) {
  if (projetoId) prefs.gravar('projeto', projetoId);
  metodoPreferido();
  location.hash = '#/medir';
}

function fotoEm(projetoId) {
  if (projetoId) prefs.gravar('projeto', projetoId);
  novaFoto();
}

function retomar() {
  const r = prefs.ler('rascunho');
  if (!r?.cantos?.length) return null;
  return h('div.faixa.solta', null,
    h('p', null, h('b', null, 'Medição interrompida.'), ` ${plural(r.cantos.length, 'canto guardado', 'cantos guardados')}.`),
    h('a.b.dois', { href: '#/interrompida' }, 'Ver'));
}

function bloco(item) {
  const { projeto, ambientes } = item;
  const total = ambientes.reduce((t, a) => t + (a.tipo === 'parede' || a.tipo === 'canteiro' ? 0 : area(a.cantos)), 0);
  const semPiso = ambientes.every((a) => a.tipo === 'parede') ? 'só paredes' : ambientes.every((a) => a.tipo === 'canteiro') ? 'só canteiro' : total ? '' : 'só paredes e canteiros';
  const cerca = ambientes.some((a) => !a.calibrado) ? 'cerca de ' : '';
  return h('section.bloco', { 'data-projeto': projeto.id },
    h('div.projeto', null,
      h('button.nome', { onclick: () => folhaProjeto(item), 'aria-label': `${projeto.nome}. Renomear ou excluir` },
        h('h2', null, projeto.nome),
        h('span.apoio', null, ambientes.length ? `${plural(ambientes.length, 'ambiente', 'ambientes')}, ${semPiso || `${cerca}${n(total, 0)} m² de piso`}` : 'Nenhum ambiente ainda')),
      ambientes.length > 0 && botaoIcone('exp', `Exportar ${projeto.nome}`, () => folhaExportarProjeto(item))),
    ambientes.length > 0 && h('div.prancha', { 'data-id': projeto.id }));
}

/** Uma escala só para tudo que está na tela. Encaixa em fileiras, na ordem em que foram criados. */
function desenharPranchas(raiz) {
  const areas = [...raiz.querySelectorAll('.prancha')];
  if (!areas.length) return;
  const caixa = (a) => {
    const xs = a.cantos.map((c) => c.x);
    const ys = a.cantos.map((c) => c.y);
    return { x: Math.min(...xs), y: Math.max(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  const W = areas[0].clientWidth;
  const VAO = 16;
  const todos = estado.projetos.flatMap((p) => p.ambientes);
  const maior = Math.max(...todos.map((a) => Math.max(caixa(a).w, caixa(a).h * 0.9)), 1);
  // Cabe a maior forma com folga ao lado; cômodo pequeno sozinho não vira um bloco gigante.
  const k = Math.min((W * 0.58) / maior, 60);
  for (const div of areas) {
    const { ambientes } = doProjeto(div.dataset.id);
    const partes = [];
    let x = 2;
    let y = 2;
    let alto = 0;
    for (const amb of ambientes) {
      const b = caixa(amb);
      const w = b.w * k;
      const alt = b.h * k;
      const fora = w < 104 || alt < 60;
      const texto = m2(area(amb.cantos));
      const largo = fora ? Math.max(w, 96) : w;
      const altura = Math.max(alt + (fora ? 44 : 0), 44);
      if (x > 2 && x + largo > W - 2) { x = 2; y += alto + VAO; alto = 0; }
      const pontos = amb.cantos.map((c) => `${x + (c.x - b.x) * k},${y + (b.y - c.y) * k}`).join(' ');
      const nome = amb.nome;
      const cabem = Math.max(4, Math.floor((largo - (fora ? 0 : 18)) / 8.6));
      const curto = nome.length > cabem ? `${nome.slice(0, cabem - 1)}…` : nome;
      // Dentro da forma o texto fica junto da base; num L ela pode ser a parte estreita.
      const [tx, ty] = fora ? [x, y + alt + 20] : lugarDoTexto(amb, b, k, x, y, Math.max(texto.length * 13, curto.length * 9));
      partes.push(s(amb.calibrado ? 'a.cal' : 'a', {
        href: `#/a/${amb.id}/planta`,
        class: [amb.calibrado && 'cal', fora && 'fora'].filter(Boolean).join(' ') || null,
        'aria-label': `${nome}, ${texto.replace('m²', 'metros quadrados')}, ${amb.calibrado ? 'calibrado' : 'estimativa'}`,
      },
      s('rect.alvo', { x, y, width: largo, height: altura }),
      s('polygon', { points: pontos }),
      s('text', { x: tx, y: ty }, curto),
      s('text.v', { x: tx, y: ty + (fora ? 19 : 28) }, texto)));
      x += largo + VAO;
      alto = Math.max(alto, altura);
    }
    const H = y + alto + 4;
    div.replaceChildren(s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'group', 'aria-label': 'Ambientes' }, partes));
  }
}

function lugarDoTexto(amb, b, k, x, y, largura) {
  const P = amb.cantos.map((c) => ({ x: x + (c.x - b.x) * k, y: y + (b.y - c.y) * k }));
  const dentro = (px, py) => {
    let r = false;
    P.forEach((a, i) => {
      const q = P[(i + 1) % P.length];
      if ((a.y > py) !== (q.y > py) && px < ((q.x - a.x) * (py - a.y)) / (q.y - a.y) + a.x) r = !r;
    });
    return r;
  };
  for (let ty = y + b.h * k - 40; ty > y + 18; ty -= 8) {
    for (let tx = x + 10; tx + largura < x + b.w * k; tx += 8) {
      if ([[0, -16], [largura, -16], [0, 32], [largura, 32], [largura / 2, -16], [largura / 2, 32]].every(([dx, dy]) => dentro(tx + dx, ty + dy))) return [tx, ty];
    }
  }
  return [x + 10, y + b.h * k - 40];
}

// ---------- folhas ----------
const opcao = (icone, titulo, texto, fazer) => h('button.op', { onclick: fazer }, ic(icone),
  h('span', null, h('b', null, titulo), texto && h('span.apoio', null, texto)));

function novoProjeto() {
  folhaNome({
    titulo: 'Novo projeto',
    botao: 'Criar projeto',
    salvar: async (nome) => {
      const p = await dados.salvarProjeto({ nome });
      prefs.gravar('projeto', p.id);
      await carregar();
      redesenhar();
    },
  });
}

function folhaProjeto({ projeto, ambientes }) {
  abrirFolha((fechar) => [
    h('h2', null, projeto.nome),
    h('div', null,
      opcao('mais', 'Medir por foto aqui', '', () => { fechar(); fotoEm(projeto.id); }),
      opcao('mais', 'Medir ambiente aqui', '', () => { fechar(); medirEm(projeto.id); }),
      opcao('editar', 'Renomear', '', () => folhaNome({
        titulo: 'Renomear projeto',
        valor: projeto.nome,
        salvar: async (nome) => { await dados.salvarProjeto({ ...projeto, nome }); await carregar(); redesenhar(); },
      })),
      opcao('lixo', 'Excluir', '', () => confirmar({
        titulo: `Excluir ${projeto.nome}?`,
        texto: ambientes.length ? `${plural(ambientes.length, 'ambiente será apagado', 'ambientes serão apagados')} deste aparelho. Não dá para desfazer.` : 'Não dá para desfazer.',
        sim: 'Excluir projeto',
        fazer: async () => {
          try { await gravarAgora(); await dados.excluirProjeto(projeto.id); await carregar(); redesenhar(); } catch (erro) { torrada(recado(erro)); }
        },
      }))),
    botaoFechar(fechar, 'Fechar'),
  ]);
}

function folhaMenu() {
  abrirFolha((fechar) => [
    h('h2', null, 'Opções'),
    h('div', null,
      opcao('pasta', 'Novo projeto', 'Separa os ambientes de outra casa ou obra', novoProjeto),
      opcao('baixar', 'Fazer cópia de segurança', 'Baixa um arquivo com todos os projetos', () => { fechar(); baixarCopia(); }),
      opcao('exp', 'Restaurar cópia', 'Junta o arquivo ao que já está no aparelho', () => { fechar(); escolherCopia(); }),
      opcao('lua', 'Trocar tema claro ou escuro', '', () => {
        const r = document.documentElement;
        const escuro = r.dataset.tema ? r.dataset.tema === 'escuro' : matchMedia('(prefers-color-scheme:dark)').matches;
        r.dataset.tema = escuro ? 'claro' : 'escuro';
        try { localStorage.setItem('medidor-tema', r.dataset.tema); } catch { /* vale só agora */ }
        fechar();
      })),
    h('p.apoio', null, 'Os dados ficam só neste aparelho. Limpar os dados do navegador apaga tudo: guarde uma cópia. Fonte Barlow, licença ',
      h('a', { href: 'app/fontes/LICENCA-OFL.txt' }, 'OFL 1.1'), '.'),
    botaoFechar(fechar, 'Fechar'),
  ]);
}

function escolherCopia() {
  const entrada = h('input', { type: 'file', accept: '.json,application/json' });
  entrada.onchange = async () => {
    const arquivo = entrada.files[0];
    if (!arquivo) return;
    try {
      const texto = await arquivo.text();
      const copia = lerCopia(texto);
      const existentes = new Set(estado.projetos.flatMap((p) => p.ambientes).map((a) => a.id));
      const trocados = copia.ambientes.filter((a) => existentes.has(a.id)).length;
      const projetos = copia.projetos.filter((p) => estado.projetos.some((q) => q.id === p.id)).length;
      const restaurar = async () => {
        try {
          await gravarAgora();
          const r = await dados.importarCopia(texto);
          await carregar();
          redesenhar();
          torrada(`Cópia restaurada: ${plural(r.projetos, 'projeto', 'projetos')} e ${plural(r.ambientes, 'ambiente', 'ambientes')}.`);
        } catch (erro) { torrada(recado(erro)); }
      };
      confirmar({
        titulo: trocados || projetos ? 'Restaurar por cima?' : 'Restaurar esta cópia?',
        texto: `A cópia tem ${plural(copia.projetos.length, 'projeto', 'projetos')} e ${plural(copia.ambientes.length, 'ambiente', 'ambientes')}. ${trocados || projetos
          ? `Voltam ao que está nela, por cima do que há neste aparelho: ${plural(projetos, 'projeto', 'projetos')} e ${plural(trocados, 'ambiente', 'ambientes')}. O resto fica como está.`
          : 'Nada do que já está neste aparelho muda.'}`,
        sim: 'Restaurar',
        fazer: restaurar,
      });
    } catch (erro) { torrada(recado(erro)); }
  };
  entrada.click();
}
