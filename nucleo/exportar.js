// Exportação em texto: planilha (CSV) e planta (SVG).
import { ErroDeMedida, exigirPositivo } from './erros.js';
import { areaComSinal, distanciaAoSegmento, extensao, paredes, resumo, validarAberturas } from './geometria.js';
import { cantosDoMovel, validarMoveis } from './moveis.js';

const TIPOS = { comodo: 'Cômodo', area: 'Área de piso', parede: 'Parede', canteiro: 'Canteiro' };
const METODOS = { mira: 'Mira', ar: 'Realidade aumentada', manual: 'Manual', foto: 'Foto' };

/** 2 casas e vírgula decimal. Desconhecido (null) vira vazio, nunca zero. */
const decimal = (v) => (v == null ? '' : v.toFixed(2).replace('.', ','));

/**
 * Texto do usuário na planilha. Um texto que começa com = + - @ seria executado como fórmula;
 * o apóstrofo na frente faz o Excel tratar como texto.
 */
function celula(valor) {
  let s = String(valor ?? '');
  if (/^\s*[=+\-@＝＋－＠]/.test(s) || /^[\t\r\n]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Uma linha por ambiente, no formato do Excel brasileiro: BOM, ponto e vírgula e CRLF. */
export function paraCSV(ambientes) {
  if (!Array.isArray(ambientes)) throw new ErroDeMedida('Informe a lista de ambientes a exportar.');
  const linhas = [[
    'Ambiente', 'Método', 'Calibrado', 'Área do piso (m²)', 'Perímetro (m)', 'Pé-direito (m)',
    'Parede bruta (m²)', 'Aberturas (m²)', 'Parede líquida (m²)', 'Volume (m³)', 'Rodapé (m)',
    'Portas', 'Janelas', 'Observação', 'Tipo', 'Largura da parede (m)', 'Altura da parede (m)', 'Área do canteiro (m²)',
  ].map(celula)];
  for (const a of ambientes) {
    const r = resumo(a);
    const contar = (tipo) => String((a.aberturas ?? []).filter((x) => x.tipo === tipo).length);
    linhas.push([
      celula(a.nome), celula(METODOS[a.metodo] ?? a.metodo), celula(a.calibrado ? 'Sim' : 'Não'),
      decimal(r.areaPiso), decimal(r.perimetro), decimal(a.tipo === 'parede' ? null : a.peDireito), decimal(r.areaParedeBruta),
      decimal(r.areaAberturas), decimal(r.areaParedeLiquida), decimal(r.volume), decimal(r.rodape),
      contar('porta'), contar('janela'), celula(a.observacao), celula(TIPOS[a.tipo ?? 'comodo']),
      ...(a.tipo === 'parede' ? [decimal(extensao(a.cantos).largura), decimal(extensao(a.cantos).altura)] : ['', '']),
      decimal(a.tipo === 'canteiro' ? r.area : null),
    ]);
  }
  return `\uFEFF${linhas.map((l) => l.join(';')).join('\r\n')}\r\n`;
}

/** Escapa texto para XML e tira caracteres que o XML proíbe. */
function xml(valor) {
  return String(valor ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|\p{Cs}/gu, '')
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
}

const larguraDoTexto = (s, fonte) => [...s].length * fonte * 0.58; // estimativa folgada
const px = (v) => String(Math.round(v * 100) / 100 || 0); // sem casas demais e sem -0
const umaLinha = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Diminui a fonte até o mínimo e, se ainda não couber, corta com reticências. */
function ajustarTexto(texto, espaco, maior, menor) {
  const fonte = Math.max(menor, Math.min(maior, (maior * espaco) / Math.max(1, larguraDoTexto(texto, maior))));
  const letras = [...texto];
  const cabem = Math.max(2, Math.floor(espaco / (fonte * 0.58) + 1e-6));
  return { fonte, texto: letras.length > cabem ? `${letras.slice(0, cabem - 1).join('')}…` : texto };
}

/** Ângulo em graus para o texto acompanhar o eixo sem ficar de cabeça para baixo. */
function grausLegiveis(eixo) {
  let g = (Math.atan2(eixo.y, eixo.x) * 180) / Math.PI;
  if (g > 90 - 1e-6) g -= 180;
  if (g < -90 - 1e-6) g += 180;
  return g;
}

/**
 * Planta em SVG, vista de cima, com y para o alto da folha.
 * Opções: `largura` em px (padrão 800, mínimo 200), `cotas` (padrão true) e `fundo` (cor de
 * fundo, padrão '#ffffff'; null deixa transparente).
 */
export function paraSVG(ambiente, opcoes = {}) {
  const { largura = 800, cotas = true, fundo = '#ffffff' } = opcoes;
  exigirPositivo(largura, 'Largura do desenho');
  if (largura < 200) throw new ErroDeMedida('Largura do desenho: use pelo menos 200.');
  const { area: areaPiso } = resumo(ambiente); // também confere o ambiente inteiro
  const metros = paredes(ambiente.cantos);
  const aberturas = validarAberturas(ambiente.aberturas, ambiente.cantos, ambiente.peDireito);
  const moveis = validarMoveis(ambiente.moveis);

  const xs = metros.map((p) => p.a.x);
  const ys = metros.map((p) => p.a.y);
  const minX = Math.min(...xs);
  const maxY = Math.max(...ys);
  const util = largura - (cotas ? 140 : 40);
  const escala = util / Math.max(Math.max(...xs) - minX, maxY - Math.min(...ys));
  const naFolha = (p) => ({ x: (p.x - minX) * escala, y: (maxY - p.y) * escala });
  // O lado de fora depende do sentido em que os cantos foram marcados.
  const sentido = areaComSinal(ambiente.cantos) > 0 ? 1 : -1;
  const lados = metros.map((p) => {
    const a = naFolha(p.a);
    const b = naFolha(p.b);
    const tam = Math.hypot(b.x - a.x, b.y - a.y);
    const u = { x: (b.x - a.x) / tam, y: (b.y - a.y) / tam };
    return { a, b, tam, u, fora: { x: -u.y * sentido, y: u.x * sentido }, metros: p.comprimento };
  });

  // Limites do desenho, para nada sair cortado.
  const lim = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const incluir = (p, folga = 0) => {
    lim.x0 = Math.min(lim.x0, p.x - folga);
    lim.y0 = Math.min(lim.y0, p.y - folga);
    lim.x1 = Math.max(lim.x1, p.x + folga);
    lim.y1 = Math.max(lim.y1, p.y + folga);
  };
  const andar = (p, v, d) => ({ x: p.x + v.x * d, y: p.y + v.y * d });
  const linha = (p, q, classe) => {
    incluir(p, 4);
    incluir(q, 4);
    return `<line class="${classe}" x1="${px(p.x)}" y1="${px(p.y)}" x2="${px(q.x)}" y2="${px(q.y)}"/>`;
  };
  const poligono = (pontos, classe) => {
    pontos.forEach((p) => incluir(p, 6));
    return `<polygon class="${classe}" points="${pontos.map((p) => `${px(p.x)},${px(p.y)}`).join(' ')}"/>`;
  };

  const partes = [poligono(lados.map((l) => l.a), 'parede')];

  // Móveis: contorno e nome, acompanhando o lado maior.
  const contornosDosMoveis = moveis.map((m) => cantosDoMovel(m).map(naFolha));
  moveis.forEach((m, k) => {
    const [a, b, , d] = contornosDosMoveis[k];
    const deitado = m.largura >= m.profundidade;
    const fim = deitado ? b : d;
    const comprido = Math.hypot(fim.x - a.x, fim.y - a.y);
    const curto = Math.min(m.largura, m.profundidade) * escala;
    const nome = umaLinha(m.nome);
    const centro = naFolha(m);
    const t = ajustarTexto(nome, comprido - 6, 13, 9);
    const rotulo = curto >= 11 && comprido >= 24
      ? `<text class="movel-nome" font-size="${px(t.fonte)}" transform="translate(${px(centro.x)} ${px(centro.y)}) rotate(${px(grausLegiveis({ x: fim.x - a.x, y: fim.y - a.y }))})">${xml(t.texto)}</text>`
      : '';
    partes.push(`<g class="movel"><title>${xml(nome)}: ${decimal(m.largura)} × ${decimal(m.profundidade)} m</title>${poligono(contornosDosMoveis[k], 'movel-forma')}${rotulo}</g>`);
  });

  // Portas e janelas, com um código que a legenda explica.
  const legenda = [];
  const contagem = { porta: 0, janela: 0 };
  for (const ab of aberturas) {
    const { a, u, fora } = lados[ab.parede];
    const ini = andar(a, u, ab.posicao * escala);
    const vao = ab.largura * escala;
    const fim = andar(ini, u, vao);
    const codigo = `${ab.tipo === 'porta' ? 'P' : 'J'}${++contagem[ab.tipo]}`;
    legenda.push(`${codigo}: ${ab.tipo} ${decimal(ab.largura)} × ${decimal(ab.altura)} m${ab.peitoril > 0 ? `, peitoril ${decimal(ab.peitoril)} m` : ''}`);
    let marca;
    if (ab.tipo === 'porta') {
      // O modelo não guarda o lado da dobradiça: o desenho abre para dentro, a partir do início.
      const folha = andar(ini, fora, -vao);
      partes.push(
        `<g class="porta">${linha(ini, fim, 'vao')}${linha(ini, folha, 'folha')}`
        + `<path class="arco" d="M${px(folha.x)} ${px(folha.y)}A${px(vao)} ${px(vao)} 0 0 ${sentido > 0 ? 1 : 0} ${px(fim.x)} ${px(fim.y)}"/></g>`,
      );
      marca = andar(andar(ini, u, Math.max(12, vao * 0.4)), fora, -Math.max(14, vao * 0.4));
    } else {
      const canto = (p, lado) => andar(p, fora, 3 * lado);
      partes.push(
        `<g class="janela">${linha(ini, fim, 'vao')}`
        + [[ini, 1, fim, 1], [ini, -1, fim, -1], [ini, 1, ini, -1], [fim, 1, fim, -1]]
          .map(([p, i, q, j]) => linha(canto(p, i), canto(q, j), 'vidro')).join('')
        + '</g>',
      );
      marca = andar(andar(ini, u, vao / 2), fora, -16);
    }
    partes.push(`<text class="codigo" x="${px(marca.x)}" y="${px(marca.y)}">${codigo}</text>`);
  }

  if (cotas) {
    const recuo = 26;
    for (const { a, b, tam, u, fora, metros: m } of lados) {
      const p = andar(a, fora, recuo);
      const q = andar(b, fora, recuo);
      const diagonal = { x: u.x + fora.x, y: u.y + fora.y };
      const risco = (c) => linha(andar(c, diagonal, -4), andar(c, diagonal, 4), 'cota');
      const rotulo = `${decimal(m)} m`;
      const larg = larguraDoTexto(rotulo, 14);
      const cabe = larg + 8 <= tam;
      // Parede curta: o texto sai na perpendicular, para não invadir a cota vizinha.
      const eixo = cabe ? u : fora;
      const centro = andar(andar(p, u, tam / 2), fora, cabe ? 12 : 8 + larg / 2);
      incluir(andar(centro, eixo, larg / 2), 9);
      incluir(andar(centro, eixo, -larg / 2), 9);
      partes.push(
        `<g class="medida">${linha(andar(a, fora, 8), andar(a, fora, recuo + 5), 'cota')}`
        + `${linha(andar(b, fora, 8), andar(b, fora, recuo + 5), 'cota')}${linha(p, q, 'cota')}${risco(p)}${risco(q)}`
        + `<text class="valor" transform="translate(${px(centro.x)} ${px(centro.y)}) rotate(${px(grausLegiveis(eixo))})">${rotulo}</text></g>`,
      );
    }
  }

  // Nome e área no ponto mais folgado; o centro de um L pode cair fora dele. Tenta fugir dos
  // móveis e, se o cômodo estiver cheio, considera só as paredes.
  const ladosDosMoveis = contornosDosMoveis.flatMap((c) => c.map((a, i) => ({ a, b: c[(i + 1) % c.length] })));
  let lugar = lugarDoNome(lados, ladosDosMoveis);
  if (lugar.folga < 24 || lugar.espaco < 70) lugar = lugarDoNome(lados, []);
  const nome = umaLinha(ambiente.nome);
  const { x, y } = lugar.ponto;
  const t = ajustarTexto(nome, lugar.espaco, 20, 11);
  partes.push(
    `<text class="nome" font-size="${px(t.fonte)}" x="${px(x)}" y="${px(y - 10)}">${xml(t.texto)}</text>`,
    `<text class="area" x="${px(x)}" y="${px(y + 12)}">${decimal(areaPiso)} m²</text>`,
  );

  const margem = 12;
  let base = lim.y1;
  if (legenda.length) {
    base += 10;
    for (const item of legenda) {
      base += 18;
      partes.push(`<text class="legenda" x="${px(lim.x0)}" y="${px(base)}">${item}</text>`);
      lim.x1 = Math.max(lim.x1, lim.x0 + larguraDoTexto(item, 13));
    }
    base += 4;
  }
  const w = lim.x1 - lim.x0 + 2 * margem;
  const h = base - lim.y0 + 2 * margem;
  const caixa = [lim.x0 - margem, lim.y0 - margem, w, h].map(px);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px(largura)}" height="${px((h * largura) / w)}" viewBox="${caixa.join(' ')}" role="img" font-family="Arial, Helvetica, sans-serif">`
    + `<title>${xml(nome || 'Ambiente')}: ${decimal(areaPiso)} m²</title>`
    + (fundo === null ? '' : `<rect x="${caixa[0]}" y="${caixa[1]}" width="${caixa[2]}" height="${caixa[3]}" fill="${xml(fundo)}"/>`)
    + `<g>${aplicarEstilo(partes.join(''))}</g></svg>`;
}

// Atributos no próprio elemento, e não uma folha <style>: assim as cores do desenho não vazam
// para a página quando o SVG é colocado direto no HTML.
const ESTILO = {
  parede: 'fill="#f5f7fa" stroke="#1f2937" stroke-width="6"',
  'movel-forma': 'fill="#e5e7eb" stroke="#6b7280" stroke-width="1.5"',
  'movel-nome': 'fill="#374151" text-anchor="middle" dominant-baseline="central"',
  vao: 'stroke="#ffffff" stroke-width="8"',
  folha: 'stroke="#1f2937" stroke-width="2"',
  arco: 'fill="none" stroke="#6b7280" stroke-width="1" stroke-dasharray="4 3"',
  vidro: 'stroke="#2563eb" stroke-width="1.5"',
  cota: 'stroke="#4b5563" stroke-width="1"',
  valor: 'font-size="14" fill="#111827" text-anchor="middle" dominant-baseline="central" paint-order="stroke" stroke="#ffffff" stroke-width="3"',
  codigo: 'font-size="12" fill="#374151" text-anchor="middle" dominant-baseline="central"',
  nome: 'font-weight="bold" fill="#111827" text-anchor="middle" dominant-baseline="central"',
  area: 'font-size="16" fill="#111827" text-anchor="middle" dominant-baseline="central"',
  legenda: 'font-size="13" fill="#111827"',
};

// Só alcança as classes escritas aqui: aspas em texto do usuário já viraram &quot;.
const aplicarEstilo = (s) => s.replace(/class="([\w-]+)"/g, (tudo, c) => (ESTILO[c] ? `${tudo} ${ESTILO[c]}` : tudo));

/** Procura numa grade o ponto livre mais longe das bordas e mede o espaço horizontal nele. */
function lugarDoNome(paredesNaFolha, obstaculos) {
  const lados = [...paredesNaFolha, ...obstaculos];
  const ys = paredesNaFolha.map((l) => l.a.y);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  let melhor = { ponto: paredesNaFolha[0].a, espaco: 0, folga: -1, meio: 1 };
  const N = 40;
  for (let j = 0; j < N; j++) {
    const y = y0 + ((j + 0.5) / N) * (y1 - y0);
    // Onde a horizontal corta as bordas; os trechos livres ficam entre cortes aos pares.
    const c = lados
      .filter(({ a, b }) => (a.y > y) !== (b.y > y))
      .map(({ a, b }) => a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x))
      .sort((p, q) => p - q);
    for (let k = 0; k + 1 < c.length; k += 2) {
      for (let i = 1; i < N; i++) {
        const ponto = { x: c[k] + (i / N) * (c[k + 1] - c[k]), y };
        const folga = Math.min(...lados.map((l) => distanciaAoSegmento(ponto, l.a, l.b)));
        const meio = Math.abs(i / N - 0.5); // no empate, prefere o meio do trecho
        if (folga > melhor.folga + 1e-6 || (folga > melhor.folga - 1e-6 && meio < melhor.meio - 1e-9)) {
          const lado = Math.min(ponto.x - c[k], c[k + 1] - ponto.x);
          melhor = { ponto, folga, meio, espaco: Math.max(0, 2 * lado - 16) };
        }
      }
    }
  }
  return melhor;
}
