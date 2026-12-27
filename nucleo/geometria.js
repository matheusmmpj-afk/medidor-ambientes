// Geometria da planta. Metros, m² e radianos. Nenhuma função altera o que recebe.
import { ErroDeMedida, exigirNaoNegativo, exigirNumero, exigirPositivo } from './erros.js';

const PAREDE_MINIMA = 0.001; // 1 mm: abaixo disso é canto repetido
const ENCOSTO = 1e-6; // distância que conta como "encostou"
const FOLGA = 0.001; // 1 mm de folga ao conferir aberturas, para não brigar com arredondamento
export const TOLERANCIA_ESQUADRO = (8 * Math.PI) / 180;
/** cantoPorParedes: distância mínima entre os dois pontos de uma parede e ângulo mínimo entre elas. */
export const PONTOS_DISTANTES = 0.2;
export const ANGULO_ENTRE_PAREDES = (10 * Math.PI) / 180;

function validarPonto(p, nome) {
  return { x: exigirNumero(p?.x, nome), y: exigirNumero(p?.y, nome) };
}

/** Confere os cantos e devolve uma cópia limpa. */
export function validarCantos(cantos) {
  if (!Array.isArray(cantos) || cantos.length < 3) {
    throw new ErroDeMedida('O ambiente precisa de pelo menos 3 cantos.');
  }
  const limpos = Array.from(cantos, (c, i) => validarPonto(c, `Canto ${i + 1}`));
  limpos.forEach((a, i) => {
    const j = (i + 1) % limpos.length;
    if (Math.hypot(limpos[j].x - a.x, limpos[j].y - a.y) < PAREDE_MINIMA) {
      throw new ErroDeMedida(`Os cantos ${i + 1} e ${j + 1} estão no mesmo lugar.`);
    }
  });
  return limpos;
}

/**
 * Pontos do WebXR (x para a direita, y para cima, z para trás) viram cantos da planta vista de
 * cima. Como a frente é -z, y da planta = -z; usar +z espelharia o cômodo.
 */
export function deAR(pontos) {
  if (!Array.isArray(pontos)) throw new ErroDeMedida('A lista de pontos da câmera é inválida.');
  return validarCantos(Array.from(pontos, (p, i) => {
    exigirNumero(p?.y, `Ponto ${i + 1}`);
    return { x: exigirNumero(p.x, `Ponto ${i + 1}`), y: 0 - exigirNumero(p.z, `Ponto ${i + 1}`) };
  }));
}

/** Área com sinal: positiva em sentido anti-horário, negativa em sentido horário. */
export function areaComSinal(cantos) {
  const { x: ox, y: oy } = cantos[0]; // conta relativa ao 1º canto: não perde precisão longe da origem
  let soma = 0;
  for (let i = 0; i < cantos.length; i++) {
    const a = cantos[i];
    const b = cantos[(i + 1) % cantos.length];
    soma += (a.x - ox) * (b.y - oy) - (b.x - ox) * (a.y - oy);
  }
  return soma / 2;
}

/** Área do piso. Recusa contorno que se cruza, porque a fórmula daria um número errado. */
export function area(cantos) {
  const c = validarCantos(cantos);
  if (cruza(c)) {
    throw new ErroDeMedida('As paredes se cruzam. Confira a ordem dos cantos.');
  }
  return Math.abs(areaComSinal(c));
}

export function perimetro(cantos) {
  return paredes(cantos).reduce((s, p) => s + p.comprimento, 0);
}

/** `angulo` é a direção de a para b, em radianos, de -π a π, medida a partir do eixo x. */
export function paredes(cantos) {
  const c = validarCantos(cantos);
  return c.map((a, i) => {
    const b = c[(i + 1) % c.length];
    return {
      i,
      a,
      b,
      comprimento: Math.hypot(b.x - a.x, b.y - a.y),
      angulo: Math.atan2(b.y - a.y, b.x - a.x),
    };
  });
}

/** Distância de um ponto ao segmento ab. */
export function distanciaAoSegmento(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
  const u = Math.min(1, Math.max(0, t));
  return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
}

function seTocam(a, b, c, d) {
  const lado = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  if (lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0) return true;
  return Math.min(
    distanciaAoSegmento(a, c, d), distanciaAoSegmento(b, c, d),
    distanciaAoSegmento(c, a, b), distanciaAoSegmento(d, a, b),
  ) < ENCOSTO;
}

function cruza(c) {
  const n = c.length;
  for (let i = 0; i < n; i++) {
    const a = c[i];
    const b = c[(i + 1) % n];
    // A parede seguinte divide um canto com esta: só há problema se voltar por cima dela.
    const depois = c[(i + 2) % n];
    if (distanciaAoSegmento(depois, a, b) < ENCOSTO || distanciaAoSegmento(a, b, depois) < ENCOSTO) {
      return true;
    }
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // também são vizinhas
      if (seTocam(a, b, c[j], c[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** true quando duas paredes se cruzam, se encostam fora de um canto ou se sobrepõem. */
export function autoIntersecta(cantos) {
  return cruza(validarCantos(cantos));
}

/**
 * Canto escondido (por um móvel, por exemplo): encontro das retas de duas paredes, cada uma dada
 * por dois pontos marcados no piso, rente a ela.
 */
export function cantoPorParedes(a1, a2, b1, b2) {
  const [p, p2, q, q2] = [a1, a2, b1, b2].map((v, i) => validarPonto(v, `Ponto ${i + 1}`));
  const reta = (de, ate, nome) => {
    const x = ate.x - de.x;
    const y = ate.y - de.y;
    const tam = Math.hypot(x, y);
    if (tam < PONTOS_DISTANTES) {
      throw new ErroDeMedida(`Os dois pontos da ${nome} parede estão próximos demais. Marque-os com pelo menos 20 cm de distância.`);
    }
    return { x: x / tam, y: y / tam };
  };
  const u = reta(p, p2, 'primeira');
  const v = reta(q, q2, 'segunda');
  const seno = u.x * v.y - u.y * v.x;
  if (Math.abs(seno) < Math.sin(ANGULO_ENTRE_PAREDES)) {
    throw new ErroDeMedida('As duas paredes são quase paralelas: não dá para achar o canto entre elas.');
  }
  const t = ((q.x - p.x) * v.y - (q.y - p.y) * v.x) / seno;
  return { x: p.x + t * u.x, y: p.y + t * u.y };
}

/**
 * Depois da volta completa, a pessoa marca de novo o primeiro canto: a diferença mostra quanto a
 * medição escorregou. Só informa, não corrige. `percentual` é em relação ao perímetro (1 = 1%).
 */
export function erroDeFechamento(cantos, primeiroRemarcado) {
  const contorno = perimetro(cantos);
  const p = validarPonto(primeiroRemarcado, 'Primeiro canto remarcado');
  const distancia = Math.hypot(p.x - cantos[0].x, p.y - cantos[0].y);
  return { distancia, percentual: (100 * distancia) / contorno };
}

/** Diferença entre a direção e o múltiplo de 90° mais próximo do eixo (de -45° a 45°). */
function desvioDoEixo(angulo, eixo) {
  const quarto = Math.PI / 2;
  const d = angulo - eixo;
  return d - Math.round(d / quarto) * quarto;
}

/**
 * Deixa em esquadro as paredes que já estão quase em esquadro. É opcional: nenhuma outra função
 * do núcleo chama esta.
 *
 * 1. Acha o eixo do cômodo: a direção que reúne mais metros de parede dentro da tolerância.
 * 2. Paredes a até `tolerancia` (radianos) do eixo, ou da perpendicular, ganham a direção exata.
 *    As demais são inclinadas de verdade e mantêm a direção que tinham.
 * 3. Move os cantos o mínimo possível (mínimos quadrados) respeitando essas direções.
 *    Como as incógnitas são os próprios cantos, o contorno sempre fecha.
 *
 * Se o resultado inverter uma parede, criar cruzamento ou mover demais um canto, devolve uma
 * cópia dos cantos originais.
 */
export function esquadrejar(cantos, tolerancia = TOLERANCIA_ESQUADRO) {
  const c = validarCantos(cantos);
  exigirNaoNegativo(tolerancia, 'Tolerância');
  if (tolerancia >= Math.PI / 4) {
    throw new ErroDeMedida('Tolerância: use menos de 45 graus.');
  }
  if (cruza(c)) return c;
  const ps = paredes(c);

  let eixo = 0;
  let melhor = -1;
  for (const candidata of ps) {
    let peso = 0;
    let soma = 0;
    for (const p of ps) {
      const d = desvioDoEixo(p.angulo, candidata.angulo);
      if (Math.abs(d) <= tolerancia) {
        peso += p.comprimento;
        soma += p.comprimento * d;
      }
    }
    if (peso > melhor + 1e-9) {
      melhor = peso;
      eixo = candidata.angulo + soma / peso;
    }
  }

  const regras = ps.map((p) => {
    const d = desvioDoEixo(p.angulo, eixo);
    const reta = Math.abs(d) <= tolerancia;
    return { i: p.i, reta, angulo: reta ? p.angulo - d : p.angulo };
  });

  const tamanho = Math.max(
    Math.max(...c.map((p) => p.x)) - Math.min(...c.map((p) => p.x)),
    Math.max(...c.map((p) => p.y)) - Math.min(...c.map((p) => p.y)),
  );
  const limite = Math.sin(tolerancia) * tamanho + 1e-9;
  const mudanca = (novo) => Math.max(...novo.map((p, i) => Math.hypot(p.x - c[i].x, p.y - c[i].y)));
  const serve = (novo) => mudanca(novo) <= limite
    && novo.every((a, i) => {
      const b = novo[(i + 1) % novo.length];
      const { a: a0, b: b0, comprimento } = ps[i];
      const avanco = ((b.x - a.x) * (b0.x - a0.x) + (b.y - a.y) * (b0.y - a0.y)) / comprimento;
      return avanco >= Math.max(PAREDE_MINIMA, comprimento * 0.5);
    })
    && !cruza(novo);

  // Prender também a direção das inclinadas pode exigir movimento grande quando duas paredes
  // são quase paralelas. Nesse caso, elas podem girar um pouco para acompanhar as vizinhas.
  const livre = ajustarDirecoes(c, regras.filter((r) => r.reta));
  const presa = ajustarDirecoes(c, regras);
  if (serve(presa) && mudanca(presa) <= 2 * mudanca(livre) + 0.01) return presa;
  return serve(livre) ? livre : c;
}

/** Projeção: os cantos mais próximos dos originais em que cada parede listada tem a direção pedida. */
function ajustarDirecoes(c, regras) {
  const n = c.length;
  const base = []; // regras em forma ortonormal (Gram-Schmidt)
  for (const { i, angulo } of regras) {
    const linha = new Float64Array(2 * n);
    const j = (i + 1) % n;
    linha[2 * i] = Math.sin(angulo);
    linha[2 * i + 1] = -Math.cos(angulo);
    linha[2 * j] = -Math.sin(angulo);
    linha[2 * j + 1] = Math.cos(angulo);
    for (let volta = 0; volta < 2; volta++) { // a 2ª volta limpa o erro de arredondamento
      for (const q of base) {
        const s = produto(q, linha);
        for (let k = 0; k < linha.length; k++) linha[k] -= s * q[k];
      }
    }
    const norma = Math.sqrt(produto(linha, linha));
    if (norma < 1e-7) continue; // já é consequência das outras regras
    base.push(linha.map((v) => v / norma));
  }
  // Relativo ao 1º canto: não perde precisão longe da origem.
  const { x: ox, y: oy } = c[0];
  const p = Float64Array.from(c.flatMap((q) => [q.x - ox, q.y - oy]));
  for (const q of base) {
    const s = produto(q, p);
    for (let k = 0; k < p.length; k++) p[k] -= s * q[k];
  }
  return c.map((_, i) => ({ x: p[2 * i] + ox, y: p[2 * i + 1] + oy }));
}

function produto(u, v) {
  let s = 0;
  for (let k = 0; k < u.length; k++) s += u[k] * v[k];
  return s;
}

/** Multiplica todas as coordenadas pelo fator, em torno da origem (0, 0). */
export function escalar(cantos, fator) {
  const c = validarCantos(cantos);
  exigirPositivo(fator, 'Fator de escala');
  return validarCantos(c.map((p) => ({ x: p.x * fator, y: p.y * fator })));
}

/** Largura em x, comprimento em y. A parede 0 é a de baixo; sentido anti-horário. */
export function retangulo(largura, comprimento) {
  exigirPositivo(largura, 'Largura');
  exigirPositivo(comprimento, 'Comprimento');
  return validarCantos([
    { x: 0, y: 0 },
    { x: largura, y: 0 },
    { x: largura, y: comprimento },
    { x: 0, y: comprimento },
  ]);
}

/** Corrige a escala do cômodo inteiro a partir de uma parede medida com trena. */
export function calibrarParede(cantos, i, medidaReal) {
  const ps = paredes(cantos);
  if (!Number.isInteger(i) || !ps[i]) throw new ErroDeMedida('Essa parede não existe no ambiente.');
  exigirPositivo(medidaReal, 'Medida da parede');
  return escalar(cantos, medidaReal / ps[i].comprimento);
}

/**
 * Confere as aberturas e devolve cópias limpas. Não podem passar da parede, passar do teto
 * (quando o pé-direito é conhecido) nem ocupar o mesmo lugar que outra na mesma parede.
 * Bandeira acima da porta é aceita, porque as alturas não se misturam.
 */
export function validarAberturas(aberturas, cantos, peDireito = null) {
  if (aberturas == null) return [];
  if (!Array.isArray(aberturas)) throw new ErroDeMedida('A lista de aberturas é inválida.');
  const ps = paredes(cantos);
  const limpas = Array.from(aberturas, (ab, k) => {
    if (ab?.tipo !== 'porta' && ab?.tipo !== 'janela') {
      throw new ErroDeMedida(`Abertura ${k + 1}: o tipo precisa ser porta ou janela.`);
    }
    const nome = `${ab.tipo === 'porta' ? 'Porta' : 'Janela'} (abertura ${k + 1})`;
    if (!Number.isInteger(ab.parede) || !ps[ab.parede]) {
      throw new ErroDeMedida(`${nome}: a parede indicada não existe.`);
    }
    const limpa = {
      id: ab.id,
      tipo: ab.tipo,
      parede: ab.parede,
      posicao: exigirNaoNegativo(ab.posicao, `${nome}, posição`),
      largura: exigirPositivo(ab.largura, `${nome}, largura`),
      altura: exigirPositivo(ab.altura, `${nome}, altura`),
      // Porta sem peitoril informado começa no piso. Na janela o valor é obrigatório.
      peitoril: ab.tipo === 'porta' && ab.peitoril == null
        ? 0
        : exigirNaoNegativo(ab.peitoril, `${nome}, peitoril`),
    };
    if (limpa.posicao + limpa.largura > ps[ab.parede].comprimento + FOLGA) {
      throw new ErroDeMedida(`${nome}: passa do fim da parede.`);
    }
    if (peDireito != null && limpa.peitoril + limpa.altura > peDireito + FOLGA) {
      throw new ErroDeMedida(`${nome}: passa da altura do teto.`);
    }
    return limpa;
  });
  const misturam = (ini1, tam1, ini2, tam2) => Math.min(ini1 + tam1, ini2 + tam2) - Math.max(ini1, ini2) > FOLGA;
  limpas.forEach((p, i) => limpas.slice(i + 1).forEach((q, k) => {
    if (p.parede === q.parede
      && misturam(p.posicao, p.largura, q.posicao, q.largura)
      && misturam(p.peitoril, p.altura, q.peitoril, q.altura)) {
      throw new ErroDeMedida(`As aberturas ${i + 1} e ${i + k + 2} ocupam o mesmo lugar na parede.`);
    }
  }));
  return limpas;
}

/** Cantos de uma parede vista de frente: x ao longo dela, y para cima, com o piso em y = 0. */
export const paredeDeFrente = (largura, altura) => retangulo(largura, altura);

/** Tamanho do retângulo em volta dos cantos. Na parede: largura e altura. */
export function extensao(cantos) {
  const xs = validarCantos(cantos).map((c) => c.x);
  const ys = cantos.map((c) => c.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { x0, x1, y0, y1, largura: x1 - x0, altura: y1 - y0 };
}

/**
 * Sem pé-direito, áreas de parede e volume são null (desconhecidos), nunca zero.
 * `area` é sempre a área do desenho. Tipo 'area' (garagem, quintal) não tem parede, volume nem rodapé;
 * tipo 'canteiro' é igual, mas também não conta como piso; tipo 'parede' não tem piso, e a área do desenho é a da própria parede.
 */
export function resumo(ambiente) {
  const cantos = validarCantos(ambiente?.cantos);
  const peDireito = ambiente.peDireito ?? null;
  if (peDireito !== null) exigirPositivo(peDireito, 'Pé-direito');
  const aberturas = validarAberturas(ambiente.aberturas, cantos, peDireito);

  const total = area(cantos);
  const contorno = perimetro(cantos);
  if (['area', 'parede', 'canteiro'].includes(ambiente.tipo)) {
    const parede = ambiente.tipo === 'parede' ? total : null;
    return {
      area: total, areaPiso: ambiente.tipo === 'area' ? total : null, perimetro: contorno,
      areaParedeBruta: parede, areaAberturas: 0, areaParedeLiquida: parede, volume: null, rodape: null,
    };
  }
  const areaPiso = total;
  const areaAberturas = aberturas.reduce((s, a) => s + a.largura * a.altura, 0);
  const bruta = peDireito === null ? null : contorno * peDireito;
  // Não vai rodapé onde a abertura chega ao piso.
  const vaos = aberturas.filter((a) => a.peitoril === 0).reduce((s, a) => s + a.largura, 0);
  return {
    area: total,
    areaPiso,
    perimetro: contorno,
    areaParedeBruta: bruta,
    areaAberturas,
    areaParedeLiquida: bruta === null ? null : Math.max(0, bruta - areaAberturas),
    volume: peDireito === null ? null : areaPiso * peDireito,
    rodape: Math.max(0, contorno - vaos),
  };
}
