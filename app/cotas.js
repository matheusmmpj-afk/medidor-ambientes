// Lugar de cada cota na planta, sem encostar em nada. Regra em design/DESIGN.md, "Cotas".
// Aqui tudo é pixel de tela: nenhuma medida sai deste arquivo.

const ALTO = 28;
const ALCA = 11;
const GRAU = Math.PI / 180;

const lado = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cruzam = (a, b, c, d) => lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0;
const arestas = (q) => q.map((p, i) => [p, q[(i + 1) % q.length]]);
const andar = (p, v, d) => [p[0] + v[0] * d, p[1] + v[1] * d];

function caixa(c, u, w, h) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [
    c[0] + (u[0] * x * w) / 2 - (u[1] * y * h) / 2,
    c[1] + (u[1] * x * w) / 2 + (u[0] * y * h) / 2,
  ]);
}

function ateSegmento(p, [a, b]) {
  const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l));
  return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]));
}

const naCaixa = (p, q) => Math.abs(arestas(q).reduce((r, [a, b]) => r + (lado(a, b, p) > 0 ? 1 : -1), 0)) === q.length;
const caixasSeTocam = (p, q) => p.some((v) => naCaixa(v, q)) || q.some((v) => naCaixa(v, p))
  || arestas(p).some((a) => arestas(q).some((b) => cruzam(...a, ...b)));
const linhaNaCaixa = (l, q) => naCaixa(l[0], q) || naCaixa(l[1], q) || arestas(q).some((b) => cruzam(...l, ...b));

/**
 * `cantos` em px, `fora` 1 ou -1 (lado de fora de cada parede), `textos` na ordem das paredes.
 * `obstaculos` são polígonos que o texto não pode cobrir (porta aberta, móvel).
 * `antes` é o resultado anterior: durante o arraste a cota tenta ficar onde estava.
 */
export function cotas(cantos, fora, textos, W, H, { antes = [], obstaculos = [] } = {}) {
  const N = cantos.length;
  const ps = arestas(cantos);
  const concavo = (i) => lado(cantos[(i + N - 1) % N], cantos[i], cantos[(i + 1) % N]) * fora > 0; // y cresce para baixo
  const prontas = [];
  const saida = [];

  const livre = (t, l) => !(
    t.some((p) => p[0] < 2 || p[0] > W - 2 || p[1] < 2 || p[1] > H - 2)
    || ps.some((p) => linhaNaCaixa(p, t) || cruzam(...p, ...l))
    || cantos.some((p) => naCaixa(p, t) || arestas(t).some((a) => ateSegmento(p, a) < ALCA))
    || obstaculos.some((q) => caixasSeTocam(t, q))
    || prontas.some((g) => caixasSeTocam(t, g.t) || linhaNaCaixa(l, g.t) || linhaNaCaixa(g.l, t) || cruzam(...l, ...g.l))
  );

  const infos = ps.map(([a, b], i) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    let angulo = Math.atan2(u[1], u[0]) / GRAU;
    if (angulo > 89.5) angulo -= 180; // em pé, lê-se de baixo para cima
    if (angulo <= -90.5) angulo += 180;
    return {
      i, a, b, L, u, angulo, normal: [-u[1] * fora, u[0] * fora], texto: textos[i],
      largura: textos[i].length * 8 + 10, meio: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    };
  });

  for (const f of [...infos].sort((p, q) => q.L - p.L)) {
    const ops = [];
    if (f.L >= f.largura + 14) {
      const conc = concavo(f.i) || concavo((f.i + 1) % N);
      for (const d of conc ? [-22, 30, 58] : [30, -22, 58]) {
        const recuo = d < 0 ? 9 : 0;
        ops.push({
          chave: `r${d}`, centro: andar(f.meio, f.normal, d), dir: f.u, w: f.largura + 4, angulo: f.angulo, lado: Math.sign(d),
          linha: [andar(andar(f.a, f.normal, d), f.u, recuo), andar(andar(f.b, f.normal, d), f.u, -recuo)],
        });
      }
    } else {
      for (const numerada of [false, true]) {
        for (const l of [1, -1]) {
          for (const R of [34, 52, 70]) {
            for (const g of [0, 35, -35, 65, -65]) {
              const z = g * GRAU;
              const v = [
                (f.normal[0] * Math.cos(z) - f.normal[1] * Math.sin(z)) * l,
                (f.normal[0] * Math.sin(z) + f.normal[1] * Math.cos(z)) * l,
              ];
              const centro = andar(f.meio, v, R);
              ops.push({
                chave: `c${numerada}${l}${R}${g}`, centro, dir: [1, 0], w: numerada ? 26 : f.largura + 4, angulo: 0, lado: l,
                linha: [andar(f.meio, v, 4), centro], chamada: true, numerada,
              });
            }
          }
        }
      }
    }
    const anterior = antes[f.i]?.chave;
    if (anterior) ops.sort((p, q) => (q.chave === anterior) - (p.chave === anterior));
    const achada = ops.find((o) => {
      o.t = caixa(o.centro, o.dir, o.w, ALTO);
      return livre(o.t, o.linha);
    });
    // Sem lugar para nada, a medida fica só na legenda: melhor que um texto por cima do outro.
    if (achada) prontas.push({ t: achada.t, l: achada.linha });
    saida[f.i] = { ...f, ...(achada ?? { chave: null, lado: 1, numerada: true, centro: null }) };
  }
  return saida;
}
