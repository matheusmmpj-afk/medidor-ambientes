// Tudo que sai do app: planilha, imagem, impressão, compartilhamento e cópia de segurança.
import { paraCSV, paraSVG } from '../nucleo/exportar.js';
import * as materiais from '../nucleo/materiais.js';
import { extensao, resumo } from '../nucleo/geometria.js';
import { $, NOME_DA_AREA, cm, h, ic, m2, metros, n, plural, recado, torrada } from './base.js';
import { abrirFolha, botaoFechar } from './folha.js';
import { doProjeto, textoDaCopia } from './estado.js';
import { faixaDaArea } from './faixa.js';
import { parametros } from './telas/materiais.js';

export const AVISO_ESTIMATIVA = 'Medidas estimadas, sem conferência com trena';
const METODO = { ar: 'Medido por realidade aumentada', mira: 'Medido pela mira', manual: 'Medidas digitadas', foto: 'Medido numa foto' };

const nomeDeArquivo = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-')
  .replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60) || 'ambiente';

export function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nome });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * O desenho nasce com 520 px, tamanho em que as letras do núcleo ficam proporcionais à planta, e só
 * depois é ampliado. O arquivo com estimativa leva o aviso no próprio desenho.
 */
export function svgDe(amb, largura = 1200) {
  const texto = paraSVG(amb, { largura: 520 });
  const doc = new DOMParser().parseFromString(texto, 'image/svg+xml');
  const svg = doc.documentElement;
  const [x, y, w, alt] = svg.getAttribute('viewBox').split(' ').map(Number);
  const tamanho = (a) => { svg.setAttribute('width', largura); svg.setAttribute('height', Math.round((largura * a) / w)); };
  if (amb.calibrado) {
    tamanho(alt);
    return new XMLSerializer().serializeToString(doc);
  }
  const corpo = Math.min(15, w / 26);
  const faixa = corpo * 2.2;
  const fundo = svg.querySelector('rect');
  fundo?.setAttribute('height', alt + faixa);
  const t = doc.createElementNS('http://www.w3.org/2000/svg', 'text');
  for (const [k, v] of Object.entries({
    x: x + w / 2, y: y + alt + corpo * 0.6, 'font-size': corpo, 'text-anchor': 'middle', fill: '#111827',
  })) t.setAttribute(k, v);
  t.textContent = AVISO_ESTIMATIVA;
  svg.append(t);
  svg.setAttribute('viewBox', [x, y, w, alt + faixa].join(' '));
  tamanho(alt + faixa);
  return new XMLSerializer().serializeToString(doc);
}

async function imagemDe(amb, largura) {
  const url = URL.createObjectURL(new Blob([svgDe(amb, largura)], { type: 'image/svg+xml' }));
  const img = h('img', { src: url, alt: `Planta: ${amb.nome}` });
  await img.decode();
  return { img, soltar: () => URL.revokeObjectURL(url) };
}

export async function pngDe(amb) {
  const { img, soltar } = await imagemDe(amb, 1600);
  const tela = h('canvas');
  tela.width = img.naturalWidth;
  tela.height = img.naturalHeight;
  const g = tela.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, tela.width, tela.height);
  g.drawImage(img, 0, 0, tela.width, tela.height);
  soltar();
  return new Promise((ok, falha) => tela.toBlob((b) => (b ? ok(b) : falha(new Error('imagem'))), 'image/png'));
}

const csvDe = (ambientes) => new Blob([paraCSV(ambientes)], { type: 'text/csv;charset=utf-8' });

// ---------- impressão ----------
function linhas(pares) {
  return h('table', null, h('tbody', null, pares.filter(Boolean).map(([a, b]) => h('tr', null, h('th', { scope: 'row' }, a), h('td', null, b)))));
}

/** Um material com valor inválido nos campos não pode impedir a impressão do resto. */
const tentar = (f) => { try { return f(); } catch { return null; } };

async function folhaImpressa(amb, projeto) {
  const r = resumo(amb);
  const p = parametros();
  const faixa = faixaDaArea(amb);
  const { img, soltar } = await imagemDe(amb, 1200);
  const cal = amb.calibrado;
  const comodo = (amb.tipo ?? 'comodo') === 'comodo';
  const el = h('section', null,
    h('h1', null, amb.nome),
    h('p', null, `${projeto}. ${METODO[amb.metodo]} em ${new Date(amb.criadoEm).toLocaleDateString('pt-BR')}. `,
      cal ? 'Calibrado com trena.' : h('b', null, `${AVISO_ESTIMATIVA}.`)),
    img,
    h('h2', null, 'Medidas'),
    linhas([
      amb.tipo === 'parede' && ['Largura × altura', `${metros(extensao(amb.cantos).largura, cal)} × ${metros(extensao(amb.cantos).altura, cal)}`],
      [NOME_DA_AREA[amb.tipo] ?? 'Área do piso', m2(r.area) + (faixa ? ` (provável: de ${m2(faixa.menor)} a ${m2(faixa.maior)})` : '')],
      ['Perímetro', metros(r.perimetro, cal)],
      comodo && ['Pé-direito', amb.peDireito == null ? 'Não informado' : metros(amb.peDireito, cal)],
      comodo && r.areaParedeLiquida != null && ['Parede para pintar', m2(r.areaParedeLiquida) + (r.areaAberturas ? ` (${m2(r.areaParedeBruta)} menos ${m2(r.areaAberturas)} de porta e janela)` : '')],
      r.volume != null && ['Volume de ar', `${n(r.volume, 0)} m³`],
      amb.fecho != null && ['Diferença ao fechar os cantos', cm(amb.fecho)],
    ]),
    amb.tipo !== 'canteiro' && [h('h2', null, 'Materiais'),
    linhas([
      tentar(() => { const x = materiais.piso({ area: r.area, perdaPct: p.perda, m2PorCaixa: p.caixa }); return [amb.tipo === 'parede' ? 'Revestimento' : 'Piso', `${plural(x.caixas, 'caixa', 'caixas')} de ${n(p.caixa, 2)} m² (${n(p.perda, 0)}% de perda)`]; }),
      r.areaParedeLiquida != null && tentar(() => { const x = materiais.tinta({ area: r.areaParedeLiquida, demaos: p.demaos, rendimento: p.rendimento, litrosPorLata: p.lata }); return ['Tinta', `${plural(x.latas, 'lata', 'latas')} de ${n(p.lata, 1)} L (${n(p.demaos, 0)} demãos)`]; }),
      r.rodape != null && tentar(() => { const x = materiais.rodape({ comprimento: r.rodape, perdaPct: p.perdaRodape, comprimentoBarra: p.barra }); return ['Rodapé', `${plural(x.barras, 'barra', 'barras')} de ${n(p.barra, 2)} m (${n(p.perdaRodape, 0)}% de perda)`]; }),
    ])],
    amb.observacao && [h('h2', null, 'Observação'), h('p.obs', null, amb.observacao)]);
  return { el, soltar };
}

export async function imprimir(ambientes, projeto) {
  const area = $('#impressao');
  const folhas = [];
  for (const a of ambientes) folhas.push(await folhaImpressa(a, projeto));
  area.replaceChildren(...folhas.map((f) => f.el));
  const titulo = document.title;
  document.title = ambientes.length === 1 ? ambientes[0].nome : projeto; // vira o nome do PDF
  addEventListener('afterprint', () => { document.title = titulo; }, { once: true });
  window.print();
}

// ---------- folhas ----------
const opcao = (icone, titulo, texto, fazer) => h('button.op', { onclick: fazer }, ic(icone),
  h('span', null, h('b', null, titulo), h('span.apoio', null, texto)));

async function seguro(fazer) {
  try { await fazer(); } catch (erro) {
    if (erro?.name !== 'AbortError') torrada(erro?.name === 'ErroDeMedida' ? recado(erro) : 'Não consegui gerar o arquivo. Tente de novo.');
  }
}

const podeCompartilhar = (arquivos) => { try { return Boolean(navigator.canShare?.({ files: arquivos })); } catch { return false; } };

export function folhaExportar(amb) {
  const { projeto, ambientes } = doProjeto(amb.projetoId);
  const lista = ambientes.map((a) => (a.id === amb.id ? amb : a));
  const nome = nomeDeArquivo(amb.nome);
  const prova = [new File(['x'], 'planta.png', { type: 'image/png' })];
  abrirFolha((fechar) => {
    const faz = (f) => () => { fechar(); seguro(f); };
    return [
      h('h2', null, 'Exportar'),
      !amb.calibrado && h('p', null, 'O arquivo sai marcado como “medidas estimadas”.'),
      h('div', null,
        podeCompartilhar(prova) && opcao('comp', 'Compartilhar', 'Envia a imagem da planta por mensagem ou e-mail', faz(async () => {
          const r = resumo(amb);
          await navigator.share({
            files: [new File([await pngDe(amb)], `${nome}.png`, { type: 'image/png' })],
            title: amb.nome,
            text: `${amb.nome}: ${m2(r.area)} de ${{ parede: 'parede', canteiro: 'canteiro' }[amb.tipo] ?? 'piso'}${amb.calibrado ? '' : `. ${AVISO_ESTIMATIVA}`}.`,
          });
        })),
        opcao('exp', 'PDF ou impressão', 'Planta com cotas, medidas, materiais e observação', faz(() => imprimir([amb], projeto.nome))),
        opcao('janela', 'Imagem da planta (PNG)', 'Para mandar por mensagem', faz(async () => baixar(await pngDe(amb), `${nome}.png`))),
        opcao('editar', 'Desenho da planta (SVG)', 'Para abrir em programa de desenho', faz(() => baixar(new Blob([svgDe(amb)], { type: 'image/svg+xml' }), `${nome}.svg`))),
        opcao('trena', 'Planilha CSV', 'Uma linha por ambiente do projeto', faz(() => baixar(csvDe(lista), `${nomeDeArquivo(projeto.nome)}.csv`)))),
      botaoFechar(fechar),
    ].filter(Boolean);
  });
}

export function folhaExportarProjeto({ projeto, ambientes }) {
  abrirFolha((fechar) => {
    const faz = (f) => () => { fechar(); seguro(f); };
    return [
      h('h2', null, `Exportar ${projeto.nome}`),
      h('div', null,
        opcao('exp', 'PDF ou impressão', 'Uma página por ambiente', faz(() => imprimir(ambientes, projeto.nome))),
        opcao('trena', 'Planilha CSV', 'Uma linha por ambiente', faz(() => baixar(csvDe(ambientes), `${nomeDeArquivo(projeto.nome)}.csv`)))),
      botaoFechar(fechar),
    ];
  });
}

export async function baixarCopia() {
  await seguro(async () => {
    const dia = new Date().toLocaleDateString('sv-SE'); // aaaa-mm-dd, no fuso da pessoa
    baixar(new Blob([await textoDaCopia()], { type: 'application/json' }), `medidor-copia-${dia}.json`);
  });
}
document.addEventListener('baixar-copia', baixarCopia);
