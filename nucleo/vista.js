// Medir o piso numa foto a partir de medidas soltas: alturas em pé (muro, portão) e comprimentos no
// piso (largura do portão, da calçada). Procura a posição da câmera que melhor explica todas elas.
// Pontos em pixels, y para baixo. Câmera: x para a direita, y para baixo, z para a frente.
import { ErroDeMedida, exigirNumero, exigirPositivo } from './erros.js';

const esc = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vet = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mais = (a, b, k = 1) => a.map((v, i) => v + k * b[i]);
const tam = (a) => Math.hypot(...a);
/** Erro típico da posição da câmera lida da própria foto: radianos e parte do foco. */
const VISTO = { angulo: 0.03, foco: 0.06 };
const RUIM = 1e4; // resíduo de quem cai além do horizonte
// O que se sabe antes de qualquer medida. Bem frouxo: só pesa quando faltam medidas.
const ANTES = { inclinacao: [0.6, 0.8], giro: [0, 0.8], altura: [Math.log(1.6), 1.5] };
/** Muro fora do prumo, piso com caimento, trena frouxa: 1% do que foi marcado. */
const FROUXO = 0.01;

/** Parâmetros: [inclinação para baixo, giro da foto, ln altura da câmera, ln foco]. */
function abrir([inclinacao, giro, lnAltura, lnFoco], c) {
  const cima = [Math.sin(giro) * Math.cos(inclinacao), -Math.cos(giro) * Math.cos(inclinacao), -Math.sin(inclinacao)];
  const altura = Math.exp(lnAltura);
  const foco = Math.exp(lnFoco);
  const raio = (p) => [p.x - c.x, p.y - c.y, foco];
  return {
    cima, foco, raio,
    piso(p) {
      const r = raio(p);
      const d = esc(cima, r) / tam(r);
      return d > -0.015 ? null : r.map((v) => (v * -altura) / esc(cima, r));
    },
    foto: (P) => (P[2] < 0.02 ? null : { x: c.x + (P[0] * foco) / P[2], y: c.y + (P[1] * foco) / P[2] }),
  };
}

/** Altura do ponto da foto na vertical que sobe do pé (pé no piso). */
function alturaEmPe(v, pe, alto) {
  const P = v.piso(pe);
  if (!P) return null;
  const r = v.raio(alto);
  const n = vet(r, v.cima);
  return esc(vet(P, r), n) / esc(n, n);
}
/**
 * Ponto da foto numa parede: `base` são dois pontos dela rentes ao piso. Devolve metros ao longo da
 * parede (x) e acima do piso (y), ou null se o ponto não bate nela.
 */
function naParede(v, base, p) {
  const [A, B] = [v.piso(base.a), v.piso(base.b)];
  if (!A || !B) return null;
  const u = mais(B, A, -1).map((k, _, t) => k / tam(t));
  const n = vet(u, v.cima);
  const r = v.raio(p);
  const k = esc(A, n) / esc(r, n);
  if (!(k > 0) || Math.abs(esc(r, n)) < 0.02 * tam(r)) return null;
  const d = mais(r.map((q) => q * k), A, -1);
  return { x: esc(d, u), y: esc(d, v.cima) };
}
const vao = (v, base, a, b) => { const [P, Q] = [naParede(v, base, a), naParede(v, base, b)]; return P && Q ? Math.hypot(P.x - Q.x, P.y - Q.y) : null; };
const comprimento = (v, a, b) => { const [P, Q] = [v.piso(a), v.piso(b)]; return P && Q ? tam(mais(P, Q, -1)) : null; };

function residuos(x, dados) {
  const v = abrir(x, dados.centro);
  const r = [
    (x[0] - dados.inclinacao[0]) / dados.inclinacao[1], (x[1] - dados.giro[0]) / dados.giro[1],
    (x[2] - ANTES.altura[0]) / ANTES.altura[1], (x[3] - dados.lnFoco) / dados.folgaFoco,
  ];
  for (const { tipo, a, b, valor, folga, base } of dados.medidas) {
    if (tipo === 'parede') {
      const L = vao(v, base, a, b);
      r.push(L ? (Math.log(L / valor) * Math.hypot(a.x - b.x, a.y - b.y)) / folga : RUIM);
      continue;
    }
    const P = v.piso(a);
    if (tipo === 'altura') {
      const q = P && v.foto(mais(P, v.cima, valor ?? 1));
      if (!q) r.push(RUIM, valor ? RUIM : 0);
      else if (valor) r.push((q.x - b.x) / folga, (q.y - b.y) / folga);
      else { // só a direção: distância do alto até a vertical que sai do pé
        const [dx, dy] = [q.x - a.x, q.y - a.y];
        const [ex, ey] = [b.x - a.x, b.y - a.y];
        const d = Math.hypot(dx, dy) || 1;
        r.push((dx * ey - dy * ex) / d / folga, dx * ex + dy * ey > 0 ? 0 : RUIM);
      }
    } else {
      const Q = v.piso(b);
      if (!P || !Q) { r.push(RUIM); continue; }
      const L = tam(mais(Q, P, -1));
      const q = v.foto(mais(P, mais(Q, P, -1), valor / L));
      r.push(q ? (Math.sign(L - valor) * Math.hypot(q.x - b.x, q.y - b.y)) / folga : RUIM);
    }
  }
  for (const { altura, folga } of dados.escalas) r.push((x[2] - Math.log(altura)) / folga);
  for (const { a, b, c, folga } of dados.retos) {
    const [A, B, C] = [v.piso(a), v.piso(b), v.piso(c)];
    if (!A || !B || !C) { r.push(RUIM); continue; }
    const [u, w] = [mais(A, B, -1), mais(C, B, -1)];
    r.push(esc(u, w) / (tam(u) * tam(w)) / folga);
  }
  return r;
}
const custo = (r) => r.reduce((s, v) => s + v * v, 0);

function resolver(A, b) {
  const m = A.map((l, i) => [...l, b[i]]);
  const n = m.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i;
    [m[c], m[p]] = [m[p], m[c]];
    for (let i = 0; i < n; i++) {
      if (i === c) continue;
      const f = m[i][c] / m[c][c];
      for (let j = c; j <= n; j++) m[i][j] -= f * m[c][j];
    }
  }
  return m.map((l, i) => l[n] / l[i]);
}
const PASSO = 1e-5;
const derivar = (f, x, base) => x.map((_, i) => { const y = [...x]; y[i] += PASSO; return f(y).map((v, k) => (v - base[k]) / PASSO); });
/** Matriz normal: JᵀJ. `J` tem uma linha por parâmetro. */
const normal = (J) => J.map((a) => J.map((b) => a.reduce((s, v, i) => s + v * b[i], 0)));

/** Mínimos quadrados com amortecimento (Levenberg-Marquardt). */
function ajustar(x0, dados, voltas) {
  const f = (x) => residuos(x, dados);
  let x = x0;
  let r = f(x);
  let c = custo(r);
  let amor = 1e-2;
  for (let i = 0; i < voltas; i++) {
    const J = derivar(f, x, r);
    const N = normal(J);
    const g = J.map((l) => -l.reduce((s, v, k) => s + v * r[k], 0));
    let andou = false;
    for (let t = 0; t < 8 && !andou; t++) {
      const d = resolver(N.map((l, a) => l.map((v, b) => (a === b ? v * (1 + amor) + 1e-9 : v))), g);
      const y = x.map((v, k) => v + Math.max(-0.4, Math.min(0.4, d[k])));
      const ry = f(y);
      const cy = custo(ry);
      if (cy < c) {
        const ganho = c - cy;
        [x, r, c, andou] = [y, ry, cy, true];
        amor = Math.max(1e-7, amor / 5);
        if (ganho < 1e-7 * (1 + c)) return { x, c };
      } else amor *= 6;
    }
    if (!andou) break;
  }
  return { x, c };
}

/**
 * `medidas`: [{ tipo: 'altura' | 'piso' | 'parede', a, b, valor }]. Na altura, `a` é o pé (no piso) e `b` o alto;
 * valor null quer dizer "está em pé, mas não sei quanto mede". No piso, a e b estão os dois no piso.
 * Na parede, `base` ({ a, b }) são dois pontos da parede rentes ao piso.
 * `retos`: [{ a, b, c }], cantos de 90° no piso, com o vértice em b.
 * `imagem`: { largura, altura, focal35 }. `anterior`: régua de antes, para refazer rápido no arrasto.
 *
 * `orientacao`: [inclinação, giro, ln foco em lados da foto], quando a própria foto já disse (cenario.js).
 * `escalas`: [{ altura, folga }], altura desta câmera (m) segundo outra foto do mesmo lugar; folga relativa.
 *
 * Devolve { ponto(p) -> { x, y } em metros ou null, distancia(a, b) -> { valor, erro } | null,
 * area(pontos) -> { valor, erro } | null, medidas: [{ valor, combina }] }.
 */
export function criarVista(medidas, imagem, { retos = [], imprecisao = 2, anterior = null, orientacao = null, escalas = [] } = {}) {
  exigirPositivo(imagem?.largura, 'Largura da foto');
  exigirPositivo(imagem?.altura, 'Altura da foto');
  if (!medidas.some((m) => m.valor != null) && !escalas.length) throw new ErroDeMedida('Marque pelo menos uma medida que você sabe.');
  const lado = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lista = medidas.map((m) => {
    for (const p of [m.a, m.b]) { exigirNumero(p?.x, 'Ponto da foto'); exigirNumero(p?.y, 'Ponto da foto'); }
    if (!['altura', 'piso', 'parede'].includes(m.tipo)) throw new ErroDeMedida('Tipo de medida desconhecido.');
    if (m.valor != null || m.tipo !== 'altura') exigirPositivo(m.valor, 'Medida');
    if (lado(m.a, m.b) < 3 * imprecisao) throw new ErroDeMedida('Os dois pontos da medida estão juntos demais.');
    return { ...m, folga: Math.hypot(1.4 * imprecisao, FROUXO * lado(m.a, m.b)) };
  });
  const maior = Math.max(imagem.largura, imagem.altura);
  const foco = (mm) => Math.log((mm / 34.6) * maior); // lente equivalente a 35 mm
  const sabe = Boolean(imagem.focal35);
  const dados = {
    centro: { x: imagem.largura / 2, y: imagem.altura / 2 },
    medidas: lista,
    retos: retos.map((q) => ({ ...q, folga: Math.hypot(0.015, (2 * imprecisao) / Math.min(lado(q.a, q.b), lado(q.b, q.c))) })),
    lnFoco: foco(imagem.focal35 ?? 19), folgaFoco: sabe ? 0.03 : 0.35,
    inclinacao: ANTES.inclinacao, giro: ANTES.giro, escalas,
  };
  if (orientacao) {
    const [inc, giro, ln] = orientacao;
    Object.assign(dados, { inclinacao: [inc, VISTO.angulo], giro: [giro, VISTO.angulo] });
    if (!sabe) Object.assign(dados, { lnFoco: ln + Math.log(maior), folgaFoco: VISTO.foco });
  }
  const partidas = [];
  if (anterior?.x) partidas.push(anterior.x);
  else if (orientacao) partidas.push([dados.inclinacao[0], dados.giro[0], ANTES.altura[0], dados.lnFoco]);
  else {
    for (const inc of [0.15, 0.5, 0.9, 1.3]) for (const giro of [-0.6, 0, 0.6]) for (const mm of sabe ? [imagem.focal35] : [13, 25]) {
      partidas.push([inc, giro, ANTES.altura[0], foco(mm)]);
    }
  }
  const procurar = (d) => partidas.map((x) => ajustar(x, d, 40)).sort((a, b) => a.c - b.c);
  const achadas = procurar(dados);
  const { x, c } = achadas[0];
  if (c > RUIM) throw new ErroDeMedida('As medidas não combinam com a foto. Confira se os pontos do piso estão mesmo no piso.');
  // Outra posição que explica as medidas quase tão bem: a diferença vira margem de erro.
  const outras = achadas.filter((o) => o.c < c + 3 && o.x.some((v, i) => Math.abs(v - x[i]) > 0.03)).slice(0, 3);
  const base = residuos(x, dados);
  const N = normal(derivar((y) => residuos(y, dados), x, base));
  const cov = N.map((_, i) => resolver(N, N.map((__, k) => (k === i ? 1 : 0))));

  /** Valor e erro típico de g(vista, pontos): o da câmera mais o de cada ponto marcado. */
  function medir(g, pontos) {
    const em = (y, ps = pontos) => g(abrir(y, dados.centro), ps);
    const valor = em(x);
    if (valor === null) return null;
    const d = x.map((_, i) => { const y = [...x]; y[i] += PASSO; const o = em(y); return o === null ? Infinity : (o - valor) / PASSO; });
    let v2 = d.reduce((s, a, i) => s + d.reduce((t, b, k) => t + a * b * cov[i][k], 0), 0);
    pontos.forEach((p, i) => ['x', 'y'].forEach((eixo) => {
      const o = em(x, pontos.map((q, k) => (k === i ? { ...q, [eixo]: q[eixo] + imprecisao } : q)));
      v2 += o === null ? Infinity : (o - valor) ** 2;
    }));
    let erro = Math.sqrt(Math.max(0, v2));
    for (const o of outras) { const w = em(o.x); erro = Math.max(erro, w === null ? valor : Math.abs(w - valor)); }
    return { valor, erro: Number.isFinite(erro) ? erro : valor };
  }
  const quanto = (v, m) => (m.tipo === 'altura' ? alturaEmPe(v, m.a, m.b) : m.tipo === 'parede' ? vao(v, m.base, m.a, m.b) : comprimento(v, m.a, m.b));
  // Uma medida errada pode ser "engolida" entortando a câmera. Refaz sem cada uma: se tirar uma só
  // resolve quase todo o desacordo, e as outras dariam para ela um valor bem diferente, é ela.
  let suspeita = null;
  if (!anterior && c > 3 && lista.length > 2) {
    lista.forEach((m, i) => {
      if (m.valor == null) return;
      const outrasMedidas = lista.filter((o) => o !== m);
      if (!outrasMedidas.some((o) => o.valor != null)) return;
      const sem = procurar({ ...dados, medidas: outrasMedidas })[0];
      const valor = quanto(abrir(sem.x, dados.centro), m);
      if (c - sem.c > 2.5 && valor && Math.abs(valor / m.valor - 1) > 0.15 && !(suspeita?.c <= sem.c)) suspeita = { i, valor, c: sem.c };
    });
  }
  const plano = (v) => {
    const direita = mais([1, 0, 0], v.cima, -v.cima[0]).map((k, _, t) => k / tam(t));
    const frente = vet(v.cima, direita);
    return (p) => { const P = v.piso(p); return P && { x: esc(P, direita), y: esc(P, frente) }; };
  };
  const poligono = (q) => (q.includes(null) ? null : Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2);
  const areaEm = (v, ps) => {
    return poligono(ps.map(plano(v)));
  };
  const v0 = abrir(x, dados.centro);
  return {
    x,
    ponto: plano(v0),
    distancia: (a, b) => medir((v, [p, q]) => comprimento(v, p, q), [a, b]),
    area: (pontos) => (pontos.length < 3 ? null : medir(areaEm, pontos)),
    /** Valor e erro de uma medida qualquer, no formato de `medidas`. */
    medir: (m) => medir((v, [a, b]) => quanto(v, { ...m, a, b }), [m.a, m.b]),
    /** A mesma régua, mas sobre uma parede: { ponto, distancia, area }. */
    parede: (base) => ({
      ponto: (p) => naParede(v0, base, p),
      distancia: (a, b) => medir((v, [p, q]) => vao(v, base, p, q), [a, b]),
      area: (pontos) => (pontos.length < 3 ? null : medir((v, ps) => poligono(ps.map((p) => naParede(v, base, p))), pontos)),
    }),
    /** Quanto cada medida daria nesta posição, e se ela combina com as outras. */
    medidas: lista.map((m, i) => {
      if (suspeita) return { valor: i === suspeita.i ? suspeita.valor : quanto(v0, m), combina: i !== suspeita.i };
      const valor = quanto(v0, m);
      return { valor, combina: m.valor == null || valor === null || Math.abs(valor - m.valor) <= 0.04 * m.valor + 0.01 };
    }),
  };
}
