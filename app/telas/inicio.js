// Início: projetos em blocos, cada um com os ambientes desenhados na mesma escala.
import { area } from '../../nucleo/geometria.js';
import { lerCopia } from '../../nucleo/modelo.js';
import { h, ic, m2, n, plural, prefs, recado, s, somar1, torrada } from '../base.js';
import { baixarCopia, folhaExportarProjeto } from '../arquivos.js';
import { carregar, dados, doProjeto, estado, gravarAgora } from '../estado.js';
import { exemplo } from '../exemplo.js';
import { abrirFolha, confirmar } from '../folha.js';
import { botaoIcone, corDoAmbiente, folhaNome, opcao, topo } from './comum.js';
import { metodoPreferido } from './medir.js';
import { novaFoto } from './foto.js';

const redesenhar = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

export function inicio() {
  const menu = botaoIcone('menu', 'Mais opções', folhaMenu);
  const cabeca = topo('Medidor de Ambientes', null, menu);
  const fita = (id) => h('button.fita', { onclick: () => fotoEm(id) }, ic('cam'), 'Medir por foto');
  if (!estado.projetos.length) {
    const maquete = exemplo(() => (maquete.el.clientHeight > 400 ? { topo: 64, base: 46, lados: 36 } : { topo: 60, base: 34, lados: 36 }));
    const vazia = h('section.tela.vazio', null, cabeca,
      h('div.cena', null, maquete.el, h('p.exemplo', null, 'Exemplo')), retomar(),
      h('div.fala', null, h('h2', null, 'Tire uma foto, saiba os m²'),
        h('p', null, 'Garagem, quarto, quintal ou uma parede. Você só precisa saber uma medida, como a altura do muro.')),
      h('div.pe-inicio', null, h('div.outros-jeitos', null, h('button.b.txt', { onclick: () => medirEm(null) }, 'Medir com a câmera'),
        h('a.b.txt', { href: '#/manual' }, 'Digitar as medidas'))), fita(null));
    vazia.aoMostrar = maquete.iniciar;
    vazia.aoSair = maquete.parar;
    return vazia;
  }
  const destino = doProjeto(prefs.ler('projeto')) ?? estado.projetos[0];
  const el = h('section.tela', null, cabeca, retomar(),
    h('div.rola', null, estado.projetos.map(bloco),
      h('p.legenda', null, h('span', null, h('i.c'), 'Conferido com trena'), h('span', null, h('i'), 'Estimativa'), h('span', null, h('i.q'), '1 m'))),
    h('div.pe-inicio', null,
      estado.projetos.length > 1 && h('p.apoio.centro', null, 'Vai para ', h('b', null, destino.projeto.nome)),
      h('div.outros-jeitos', null, h('button.b.txt', { onclick: () => folhaOutroJeito(destino.projeto.id) }, 'Medir de outro jeito'))),
    fita(destino.projeto.id));
  el.aoMostrar = () => desenharPranchas(el);
  return el;
}

function folhaOutroJeito(projetoId) {
  abrirFolha((fechar) => [
    h('h2', null, 'Medir de outro jeito'),
    h('div', null,
      opcao('cam', 'Medir com a câmera', 'Ande pelo lugar e marque cada canto', () => { fechar(); medirEm(projetoId); }),
      opcao('trena', 'Digitar as medidas', 'Você já mediu com a trena', () => { fechar(); prefs.gravar('projeto', projetoId); location.hash = '#/manual'; })),
  ]);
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
  const pisos = ambientes.filter((a) => a.tipo !== 'parede' && a.tipo !== 'canteiro');
  const conferidos = ambientes.filter((a) => a.calibrado).length;
  const situacao = [plural(ambientes.length, 'ambiente', 'ambientes'), !pisos.length && (ambientes.every((a) => a.tipo === 'parede') ? 'só paredes' : ambientes.every((a) => a.tipo === 'canteiro') ? 'só canteiro' : 'só paredes e canteiros'),
    !conferidos ? 'estimativa' : conferidos === ambientes.length ? plural(conferidos, 'conferido', 'conferidos').replace(/^\d+ /, '') : plural(conferidos, 'conferido', 'conferidos')];
  return h('section.bloco', { 'data-projeto': projeto.id },
    h('div.projeto', null,
      h('button.nome', { onclick: () => folhaProjeto(item), 'aria-label': `${projeto.nome}. Renomear, exportar ou excluir` },
        h('h2', null, projeto.nome, ic('dir')),
        h('span.apoio', null, ambientes.length ? situacao.filter(Boolean).join(', ') : 'Nenhum ambiente ainda')),
      pisos.length > 0 && h('p.soma', null, h('span.so-leitor', null, 'Piso: '), n(somar1(pisos.map((a) => area(a.cantos))), 1), h('small', null, ' m²'))),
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
  const W = areas[0].clientWidth - 2 * parseFloat(getComputedStyle(areas[0]).paddingLeft);
  const VAO = 16;
  const todos = estado.projetos.flatMap((p) => p.ambientes);
  const maior = Math.max(...todos.map((a) => Math.max(caixa(a).w, caixa(a).h * 0.9)), 1);
  // Cabe a maior forma com folga ao lado; cômodo pequeno sozinho não vira um bloco gigante.
  const k = Math.min((W * 0.44) / maior, 60);
  for (const div of areas) {
    const { ambientes } = doProjeto(div.dataset.id);
    const partes = [];
    let x = 0;
    let y = 0;
    let alto = 0;
    for (const amb of ambientes) {
      const b = caixa(amb);
      const w = b.w * k;
      const alt = b.h * k;
      const fora = w < 104 || alt < 60;
      const texto = m2(area(amb.cantos));
      const nome = amb.nome;
      const selo = amb.calibrado ? 34 : 0; // a fita de quem já foi conferido, ao lado do número
      const largo = fora ? Math.max(w, Math.min(120, Math.max(nome.length * 8, texto.length * 10 + selo))) : w;
      const altura = Math.max(alt + (fora ? 50 : 0), 44);
      if (x > 0 && x + largo > W) { x = 0; y += alto + VAO; alto = 0; }
      const pontos = amb.cantos.map((c) => `${x + (c.x - b.x) * k},${y + (b.y - c.y) * k}`).join(' ');
      const cabem = Math.max(4, Math.floor((largo - (fora ? 0 : 18)) / 8));
      const curto = nome.length > cabem ? `${nome.slice(0, cabem - 1)}…` : nome;
      // Dentro da forma o texto fica junto da base; num L ela pode ser a parte estreita.
      const [tx, ty] = fora ? [x, y + alt + 20] : lugarDoTexto(amb, b, k, x, y, Math.max(texto.length * 10 + selo, curto.length * 8));
      partes.push(s('a', {
        href: `#/a/${amb.id}/planta`,
        class: [!amb.calibrado && 'est', !fora && 'dentro'].filter(Boolean).join(' ') || null,
        'aria-label': `${nome}, ${texto.replace('m²', 'metros quadrados')}, ${amb.calibrado ? 'conferido com trena' : 'estimativa'}`,
      },
      s('rect.alvo', { x, y, width: largo, height: altura }),
      s('polygon', { points: pontos, fill: `var(${corDoAmbiente(amb)})` }),
      s('text', { x: tx, y: ty }, curto),
      s('text.v', { x: tx, y: ty + 24 }, texto),
      selo > 0 && s('g', { transform: `translate(${tx + texto.length * 9.5 + 4} ${ty + 10})` }, s('rect.fita-i', { width: 26, height: 14 }), s('path.trena-i', { d: 'M4 0v6M9 0v4M14 0v6M19 0v4' }))));
      x += largo + VAO;
      alto = Math.max(alto, altura);
    }
    const H = y + alto + 4;
    div.style.setProperty('--metro', `${k}px`);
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

function folhaProjeto(item) {
  const { projeto, ambientes } = item;
  abrirFolha((fechar) => [
    h('h2', null, projeto.nome),
    h('div', null,
      opcao('cam', 'Medir por foto aqui', '', () => { fechar(); fotoEm(projeto.id); }),
      opcao('mais', 'Medir de outro jeito aqui', '', () => folhaOutroJeito(projeto.id)),
      ambientes.length > 0 && opcao('exp', 'Exportar projeto', 'PDF ou planilha', () => folhaExportarProjeto(item)),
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
  ], { sair: 'Fechar' });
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
  ], { sair: 'Fechar' });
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
