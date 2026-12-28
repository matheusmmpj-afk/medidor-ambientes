// O lugar visto por uma ou várias fotos: áreas que são a mesma coisa viram uma só, e um valor digitado
// em qualquer foto vale para todas. Não mexe na tela.
// Cada foto encaixada tem `T`, que leva o piso dela ao desenho comum; a que não encaixou fica fora das contas.
import { ErroDeMedida } from '../nucleo/erros.js';
import { acertarBeira, apoiar, completar, encostar, endireitar, recortes } from '../nucleo/endireitar.js';
import { contornoDaFoto } from '../nucleo/foto.js';
import { agruparPisos, camera, IGUAL, inverter, levar, somarPiso } from '../nucleo/juntar.js';
import { criarVista } from '../nucleo/vista.js';

export const sabidas = (f) => f.vaos.filter((v) => v.valor);
const dela = (f) => ({ largura: f.foto.width, altura: f.foto.height });
const camDe = (f, vista) => {
  const L = Math.max(f.foto.width, f.foto.height);
  return camera(vista ? [vista.x[0], vista.x[1], f.t[2], vista.x[3] - Math.log(L)] : f.t, dela(f));
};
export const encaixadas = (t) => t.fotos.filter((f) => f.T);
const comum = (f, q) => (f.T === IGUAL ? q : levar(f.T, q));

function dentro(p, ps) {
  let d = false;
  ps.forEach((a, i) => { const b = ps[(i + 1) % ps.length]; if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y)) d = !d; });
  return d;
}

// ---------- grupos ----------
/** Refaz os grupos a partir das fotos, guardando nome e escolha do que já existia. */
export function agrupar(t) {
  const antes = t.grupos ?? [];
  const fotos = encaixadas(t);
  if (!fotos.length) { t.grupos = []; return; }
  const pisos = [];
  const paredes = [];
  for (const foto of fotos) {
    const cam = camDe(foto);
    for (const r of foto.regioes) {
      if (r.tipo === 'piso') pisos.push({ foto, r, pontos: r.pontos.map((p) => cam.piso(p)).filter(Boolean).map((q) => comum(foto, q)) });
      if (r.tipo === 'parede') paredes.push({ foto, r, a: comum(foto, cam.piso(r.base.a)), b: comum(foto, cam.piso(r.base.b)) });
    }
  }
  const listas = agruparPisos(pisos).map((g) => ({ tipo: 'piso', membros: g.map((i) => ({ foto: pisos[i].foto, r: pisos[i].r })) }));
  const tam = (p) => Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
  const juntas = [];
  for (const p of paredes) {
    const [ux, uy] = [(p.b.x - p.a.x) / tam(p), (p.b.y - p.a.y) / tam(p)];
    const mesma = juntas.find((g) => g.every((o) => o.foto !== p.foto) && g.some((o) => {
      const s = [o.a, o.b].map((q) => ({ ao: (q.x - p.a.x) * ux + (q.y - p.a.y) * uy, fora: Math.abs((q.x - p.a.x) * uy - (q.y - p.a.y) * ux) }));
      const [x0, x1] = [Math.min(s[0].ao, s[1].ao), Math.max(s[0].ao, s[1].ao)];
      return Math.max(s[0].fora, s[1].fora) < 0.12 && Math.min(x1, tam(p)) - Math.max(x0, 0) > 0.5 * Math.min(tam(p), tam(o));
    }));
    if (mesma) mesma.push(p); else juntas.push([p]);
  }
  // A parede vale pela foto que mostra mais dela.
  listas.push(...juntas.map((g) => ({ tipo: 'parede', membros: [...g].sort((a, b) => tam(b) - tam(a)).map(({ foto, r }) => ({ foto, r })) })));
  const usados = new Set();
  for (const g of listas) {
    const velho = antes.find((o) => !usados.has(o) && o.membros.some((m) => g.membros.some((n) => n.r === m.r)));
    if (velho) usados.add(velho);
    Object.assign(g, { nome: velho?.nome ?? null, conta: velho?.conta ?? g.tipo === 'piso', id: velho?.id ?? null, soVisto: velho?.soVisto ?? false });
  }
  const nomes = new Set(listas.map((g) => g.nome));
  for (const g of listas) {
    if (g.nome) continue;
    let i = 1;
    const base = g.tipo === 'piso' ? 'Piso' : 'Parede';
    while (nomes.has(`${base} ${i}`)) i += 1;
    g.nome = `${base} ${i}`;
    nomes.add(g.nome);
  }
  t.grupos = listas;
  let q = 0;
  for (const c of calcular(t).canteiros()) {
    const velho = antes.find((o) => o.tipo === 'canteiro' && Math.hypot(o.meio.x - c.meio.x, o.meio.y - c.meio.y) < 0.4);
    q += 1;
    listas.push({ tipo: 'canteiro', membros: [], ...c, nome: velho?.nome ?? (q === 1 ? 'Canteiro' : `Canteiro ${q}`), conta: velho?.conta ?? true, id: velho?.id ?? null });
  }
  const ordem = { piso: 0, canteiro: 1, parede: 2 };
  listas.sort((a, b) => ordem[a.tipo] - ordem[b.tipo]);
}
export const donoDe = (t, r) => t.grupos.find((g) => g.membros.some((m) => m.r === r)) ?? null;

// ---------- contas ----------
/** Precisa de uma foto encaixada. Devolve { tem (há valor digitado), vistaDe(f), problema, area(g), contorno(g), combina(f, v), gravavel(g), naFoto(f, g), cena() }. */
export function calcular(t) {
  const fotos = encaixadas(t);
  const vistas = fotos.map(() => null);
  let problema = '';
  const criar = (f, escalas = []) => {
    const imprecisao = Math.max(1, (0.3 * Math.max(f.foto.width, f.foto.height)) / 256); // a borda vem de uma malha de 256
    return criarVista(sabidas(f), { ...dela(f), focal35: f.focal35 }, { orientacao: [f.t[0], f.t[1], f.t[3]], imprecisao, escalas });
  };
  try {
    const sos = fotos.map((f) => (sabidas(f).length ? criar(f) : null));
    fotos.forEach((f, i) => {
      const outras = sos.flatMap((v, j) => (v && j !== i ? [{ altura: (Math.exp(v.x[2]) * f.T.escala) / fotos[j].T.escala, folga: 0.015 }] : []));
      vistas[i] = outras.length ? criar(f, outras) : sos[i];
    });
  } catch (erro) {
    if (!(erro instanceof ErroDeMedida)) throw erro;
    vistas.fill(null);
    problema = erro.message;
  }
  const tem = Boolean(vistas[0]);
  const cams = new Map(fotos.map((f, i) => [f, camDe(f, vistas[i])]));
  const vistaDe = (f) => vistas[fotos.indexOf(f)] ?? null;
  const alto = tem ? Math.exp(vistaDe(fotos.find((f) => f.T === IGUAL)).x[2]) : 1.6; // sem valor nenhum serve só para desenhar
  const metros = (q) => ({ x: q.x * alto, y: q.y * alto });
  const pontosDe = (m, soVisto) => (soVisto && !m.r.aMao && m.r.vistos) || m.r.pontos;
  const noChao = (m, soVisto = donoDe(t, m.r)?.soVisto) => pontosDe(m, soVisto).map((p) => cams.get(m.foto).piso(p)).filter(Boolean).map((q) => metros(comum(m.foto, q)));
  const completados = new Set();
  const visto = (g, m, soVisto) => {
    let ps = noChao(m, soVisto);
    const { width, height } = m.foto.foto;
    const borda = pontosDe(m, soVisto).map((p) => (p.x < 6 ? 'e' : p.x > width - 6 ? 'd' : p.y < 6 ? 'c' : p.y > height - 6 ? 'b' : ''));
    if (m.r.aMao || ps.length !== borda.length) return ps;
    ps = acertarBeira(ps, borda);
    const outros = t.grupos.filter((o) => o !== g && o.tipo === 'piso').flatMap((o) => o.membros).map((o) => noChao(o));
    const inteiro = completar(ps, metros(comum(m.foto, { x: 0, y: 0 })), borda, outros);
    if (inteiro !== ps) completados.add(g);
    return inteiro;
  };
  const cru = (g, soVisto = g.soVisto) => {
    const partes = g.membros.map((m) => ({ m, foto: m.foto, pontos: visto(g, m, soVisto) }));
    const aMao = partes.find((p) => p.m.r.aMao); // o que a pessoa acertou vale como está
    if (!aMao) return endireitar(somarPiso(partes));
    return aMao.m.r.cortada ? somarPiso(partes.map((p) => (p === aMao ? p : { ...p, pontos: endireitar(p.pontos) }))) : aMao.pontos;
  };
  let prontos = null;
  const contorno = (g) => {
    if (!prontos) {
      const pisos = t.grupos.filter((o) => o.tipo === 'piso');
      const limpos = encostar(pisos.map((o) => cru(o)));
      prontos = new Map(pisos.map((o, i) => [o, limpos[i]]));
      for (const o of t.grupos) {
        if (o.tipo !== 'canteiro') continue;
        const meio = metros(o.meio);
        const r = recortes(prontos.get(o.vizinho)).find((c) => Math.hypot(c.meio.x - meio.x, c.meio.y - meio.y) < 0.6);
        prontos.set(o, r ? r.pontos : o.pontos.map(metros));
      }
    }
    return prontos.get(g);
  };
  const tamanho = (ps) => Math.abs(ps.reduce((s, a, i) => { const b = ps[(i + 1) % ps.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
  const temEscondido = (g) => g.tipo === 'piso' && !g.membros.some((m) => m.r.aMao) && g.membros.some((m) => m.r.escondido);
  const atras = new Map();
  /** Quanto deste piso está atrás de objetos, em m². O que outra foto mostra não conta como escondido. */
  const escondida = (g) => {
    if (!temEscondido(g)) return 0;
    if (!atras.has(g)) { const s = tamanho(cru(g, false)) - tamanho(cru(g, true)); atras.set(g, s > 0.05 ? s : 0); }
    return atras.get(g);
  };
  const regua = (m) => (m.r.tipo === 'piso' ? vistaDe(m.foto) : vistaDe(m.foto).parede(m.r.base));
  const area = (g) => {
    if (!tem) return null;
    if (g.tipo === 'parede') return regua(g.membros[0]).area(g.membros[0].r.pontos);
    const ps = contorno(g);
    const valor = tamanho(ps);
    const partes = (g.vizinho ?? g).membros.map((m) => regua(m).area(m.r.pontos)).filter(Boolean);
    const folhas = g.vizinho ? 0.05 * Math.max(...ps.map((a, i) => { const b = ps[(i + 1) % ps.length]; return Math.hypot(a.x - b.x, a.y - b.y); })) : 0; // a planta esconde a beira
    return { valor, erro: valor * Math.min(...partes.map((p) => p.erro / p.valor)) + folhas + (g.soVisto ? 0 : 0.2 * escondida(g)) }; // o escondido foi deduzido, não visto
  };
  /** Ponto do desenho comum, em metros -> coordenadas homogêneas na foto. */
  const projetar = (f, p, z = 0) => {
    const V = f.T !== IGUAL && inverter(f.T);
    const q = { x: p.x / alto, y: p.y / alto };
    const k = V ? levar(V, q) : q;
    return cams.get(f).projetar(k.x, k.y, (z / alto) * (V ? V.escala : 1));
  };
  /** Parte do retângulo em que a foto mostra planta. */
  const mato = (f, [a, b, , d]) => {
    let [n, verdes] = [0, 0];
    for (let u = 0.05; f.verde && u < 1; u += 0.1) for (let v = 0.05; v < 1; v += 0.1) {
      const [x, y, w] = projetar(f, { x: a.x + (b.x - a.x) * u + (d.x - a.x) * v, y: a.y + (b.y - a.y) * u + (d.y - a.y) * v }, 0.2);
      if (w <= 0 || x < 0 || y < 0 || x >= w || y >= w) continue;
      n += 1;
      verdes += f.verde[Math.floor((y / w) * f.altura) * f.largura + Math.floor((x / w) * f.largura)];
    }
    return n < 25 ? 0 : verdes / n;
  };
  return {
    tem, vistaDe, problema, area, contorno,
    escondida,
    /** Um pedaço deste piso estava escondido e foi completado em linha reta. */
    completado: (g) => { contorno(g); return completados.has(g); },
    /** Só acusa uma medida quando há outra para desconfiar dela. */
    combina(f, v) {
      const i = sabidas(f).indexOf(v);
      return i < 0 || !tem || vistaDe(f).medidas[i].combina;
    },
    /** Contorno em metros, pronto para gravar: { cantos, margem }. */
    gravavel(g) {
      if (g.tipo === 'parede') return contornoDaFoto(regua(g.membros[0]), g.membros[0].r.pontos);
      const a = area(g);
      const distancia = (p, q) => { const valor = Math.hypot(p.x - q.x, p.y - q.y); return { valor, erro: 0.02 + (valor * a.erro) / a.valor / 2 }; };
      return contornoDaFoto({ ponto: (p) => p, distancia }, contorno(g));
    },
    /** O contorno limpo do piso, em pixels da foto, cortado no quadro dela. */
    naFoto(f, g) {
      let ps = contorno(g).map((p) => projetar(f, p));
      // Corta antes de dividir: o que está atrás da câmera não tem lugar na foto.
      for (const folga of [(p) => p[2] - 1e-3, (p) => p[0], (p) => p[2] - p[0], (p) => p[1], (p) => p[2] - p[1]]) {
        ps = ps.flatMap((a, k) => {
          const b = ps[(k + 1) % ps.length];
          const [u, v] = [folga(a), folga(b)];
          const meio = () => a.map((c, n) => c + ((b[n] - c) * u) / (u - v));
          return [...(u >= 0 ? [a] : []), ...((u >= 0) !== (v >= 0) ? [meio()] : [])];
        });
      }
      return ps.map(([x, y, w]) => ({ x: (x / w) * f.foto.width, y: (y / w) * f.foto.height }));
    },
    /** Recortes do piso com planta: [{ vizinho, meio, pontos }], em alturas de câmera. */
    canteiros() {
      const pisos = t.grupos.filter((g) => g.tipo === 'piso');
      return pisos.flatMap((g) => recortes(contorno(g)).filter(({ pontos: ps, meio }) => {
        const [l, c] = [Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y), Math.hypot(ps[1].x - ps[2].x, ps[1].y - ps[2].y)];
        return Math.min(l, c) > 0.15 && l * c > 0.25 && !pisos.some((o) => o !== g && dentro(meio, contorno(o))) && fotos.some((f) => mato(f, ps) > 0.3);
      }).map(({ pontos: ps, meio }) => ({ vizinho: g, meio: { x: meio.x / alto, y: meio.y / alto }, pontos: ps.map((p) => ({ x: p.x / alto, y: p.y / alto })) })));
    },
    /** Tudo em metros no mesmo desenho, para a vista em 3D: { pisos: [{ g, pontos }], paredes: [{ a, b, alto, dentro }] }. */
    cena() {
      const pisos = t.grupos.filter((g) => g.tipo !== 'parede').map((g) => ({ g, pontos: contorno(g) }));
      const vistasNaFoto = t.grupos.filter((g) => g.tipo === 'parede').flatMap((g) => g.membros).map((m) => {
        const [A, B] = [m.r.base.a, m.r.base.b].map((p) => cams.get(m.foto).piso(p));
        const k = alto * m.foto.T.escala;
        const zs = m.r.pontos.map((p) => cams.get(m.foto).parede(A, B, p)?.z ?? 0);
        const [a, b] = [A, B].map((q) => metros(comum(m.foto, q)));
        return { a, b, alto: Math.max(...zs) * k };
      }).filter((p) => p.alto > 0.3);
      const todos = pisos.flatMap((p) => p.pontos);
      const dentro = { x: todos.reduce((n, p) => n + p.x, 0) / todos.length, y: todos.reduce((n, p) => n + p.y, 0) / todos.length };
      return { pisos, paredes: apoiar(vistasNaFoto, pisos.map((p) => p.pontos)).map((p) => ({ ...p, dentro })) };
    },
  };
}
