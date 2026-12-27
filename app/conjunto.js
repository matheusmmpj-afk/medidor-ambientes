// O lugar visto por uma ou duas fotos: áreas que são a mesma coisa viram uma só, e um valor digitado
// em qualquer foto vale para as duas. Não mexe na tela.
import { ErroDeMedida } from '../nucleo/erros.js';
import { contornoDaFoto } from '../nucleo/foto.js';
import { agruparPisos, camera, inverter, levar, somarPiso } from '../nucleo/juntar.js';
import { criarVista } from '../nucleo/vista.js';

export const sabidas = (f) => f.vaos.filter((v) => v.valor);
const dela = (f) => ({ largura: f.foto.width, altura: f.foto.height });
const camDe = (f, vista) => {
  const L = Math.max(f.foto.width, f.foto.height);
  return camera(vista ? [vista.x[0], vista.x[1], f.t[2], vista.x[3] - Math.log(L)] : f.t, dela(f));
};
/** Desenho comum: o piso da primeira foto. A segunda chega nele pelo encaixe. */
const comum = (t, i, q) => (i === 0 ? q : levar(t.junta.T, q));

// ---------- grupos ----------
/** Refaz os grupos a partir das fotos, guardando nome e escolha do que já existia. */
export function agrupar(t) {
  const antes = t.grupos ?? [];
  const fotos = t.junta ? t.fotos : t.fotos.slice(0, 1);
  const cams = fotos.map((f) => camDe(f));
  const pisos = [];
  const paredes = [];
  fotos.forEach((f, foto) => f.regioes.forEach((r) => {
    if (r.tipo === 'piso') pisos.push({ foto, r, pontos: r.pontos.map((p) => cams[foto].piso(p)).filter(Boolean).map((q) => comum(t, foto, q)) });
    if (r.tipo === 'parede') paredes.push({ foto, r, a: comum(t, foto, cams[foto].piso(r.base.a)), b: comum(t, foto, cams[foto].piso(r.base.b)) });
  }));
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
    Object.assign(g, { nome: velho?.nome ?? null, conta: velho?.conta ?? g.tipo === 'piso', id: velho?.id ?? null });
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
  t.grupos = listas.sort((a, b) => (a.tipo === 'piso' ? 0 : 1) - (b.tipo === 'piso' ? 0 : 1));
}
export const donoDe = (t, r) => t.grupos.find((g) => g.membros.some((m) => m.r === r)) ?? null;

// ---------- contas ----------
/** Devolve { vistas, problema, area(g), contorno(g), combina(v), cena(...) }. Sem nenhum valor, vistas é [null, null]. */
export function calcular(t) {
  const fotos = t.junta ? t.fotos : t.fotos.slice(0, 1);
  const vistas = fotos.map(() => null);
  let problema = '';
  const criar = (f, escalas = []) => {
    const imprecisao = Math.max(1, (0.3 * Math.max(f.foto.width, f.foto.height)) / 256); // a borda vem de uma malha de 256
    return criarVista(sabidas(f), { ...dela(f), focal35: f.focal35 }, { orientacao: [f.t[0], f.t[1], f.t[3]], imprecisao, escalas });
  };
  try {
    const sos = fotos.map((f) => (sabidas(f).length ? criar(f) : null));
    fotos.forEach((f, i) => {
      const outra = sos[1 - i];
      if (!outra) { vistas[i] = sos[i]; return; }
      const razao = i === 0 ? 1 / t.junta.T.escala : t.junta.T.escala;
      vistas[i] = criar(f, [{ altura: Math.exp(outra.x[2]) * razao, folga: 0.015 }]);
    });
  } catch (erro) {
    if (!(erro instanceof ErroDeMedida)) throw erro;
    vistas.fill(null);
    problema = erro.message;
  }
  const tem = Boolean(vistas[0]);
  const cams = fotos.map((f, i) => camDe(f, vistas[i]));
  const alto = tem ? Math.exp(vistas[0].x[2]) : 1.6; // sem valor nenhum serve só para desenhar
  const metros = (q) => ({ x: q.x * alto, y: q.y * alto });
  const noChao = (m) => m.r.pontos.map((p) => cams[m.foto].piso(p)).filter(Boolean).map((q) => metros(comum(t, m.foto, q)));
  const prontos = new Map();
  const contorno = (g) => {
    if (!prontos.has(g)) prontos.set(g, somarPiso(g.membros.map((m) => ({ foto: m.foto, pontos: noChao(m) }))));
    return prontos.get(g);
  };
  const regua = (m) => (m.r.tipo === 'piso' ? vistas[m.foto] : vistas[m.foto].parede(m.r.base));
  const somada = (g) => g.tipo === 'piso' && g.membros.length > 1;
  const area = (g) => {
    if (!tem) return null;
    if (!somada(g)) return regua(g.membros[0]).area(g.membros[0].r.pontos);
    const ps = contorno(g);
    const valor = Math.abs(ps.reduce((s, a, i) => { const b = ps[(i + 1) % ps.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
    const partes = g.membros.map((m) => regua(m).area(m.r.pontos)).filter(Boolean);
    return { valor, erro: valor * Math.min(...partes.map((p) => p.erro / p.valor)) };
  };
  return {
    vistas, problema, area, contorno,
    /** Só acusa uma medida quando há outra para desconfiar dela. */
    combina(f, v) {
      const i = sabidas(f).indexOf(v);
      return i < 0 || !tem || vistas[fotos.indexOf(f)].medidas[i].combina;
    },
    /** Contorno em metros, pronto para gravar: { cantos, margem }. */
    gravavel(g) {
      if (!somada(g)) return contornoDaFoto(regua(g.membros[0]), g.membros[0].r.pontos);
      const a = area(g);
      const distancia = (p, q) => { const valor = Math.hypot(p.x - q.x, p.y - q.y); return { valor, erro: 0.02 + (valor * a.erro) / a.valor / 2 }; };
      return contornoDaFoto({ ponto: (p) => p, distancia }, contorno(g));
    },
    /** Tudo em metros no mesmo desenho, para a vista em 3D. */
    cena() {
      const V = t.junta && inverter(t.junta.T);
      const fotos3d = fotos.map((f, i) => {
        const em = (x, y, z) => { const q = i === 0 ? { x, y } : levar(V, { x, y }); return cams[i].projetar(q.x, q.y, i === 0 ? z : z * V.escala); };
        const o = em(0, 0, 0);
        const eixo = (v) => em(...v).map((q, k) => (q - o[k]) / alto);
        const c = i === 0 ? { x: 0, y: 0 } : levar(t.junta.T, { x: 0, y: 0 });
        return { imagem: f.foto, matriz: [eixo([1, 0, 0]), eixo([0, 1, 0]), eixo([0, 0, 1]), o], de: metros(c) };
      });
      const faces = [];
      for (const g of t.grupos) {
        if (g.tipo === 'piso') {
          const ps = contorno(g);
          faces.push({ g, foto: null, pontos: ps.map((p) => ({ ...p, z: 0 })), plano: ps });
          [...g.membros].sort((a, b) => b.foto - a.foto).forEach((m) => { const q = noChao(m); faces.push({ g, foto: m.foto, pontos: q.map((p) => ({ ...p, z: 0 })), plano: q }); });
          continue;
        }
        const m = g.membros[0];
        const [A, B] = [cams[m.foto].piso(m.r.base.a), cams[m.foto].piso(m.r.base.b)];
        const k = m.foto === 0 ? alto : alto * t.junta.T.escala;
        const ps = m.r.pontos.map((p) => cams[m.foto].parede(A, B, p)).filter(Boolean).map((q) => ({ ...metros(comum(t, m.foto, q)), z: q.z * k }));
        const [a, b] = [A, B].map((q) => metros(comum(t, m.foto, q)));
        const l = Math.hypot(b.x - a.x, b.y - a.y);
        faces.push({ g, foto: m.foto, pontos: ps, plano: ps.map((p) => ({ x: ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l, y: p.z })), parede: { a, b } });
      }
      return { fotos: fotos3d, faces };
    },
  };
}
