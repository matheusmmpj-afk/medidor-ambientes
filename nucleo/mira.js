// Medição por mira: a pessoa fica parada, com o celular a uma altura conhecida, e aponta a
// câmera traseira para o encontro do piso com a parede. Mundo: x leste, y norte, z para cima.
import { ErroDeMedida, exigirNumero, exigirPositivo } from './erros.js';

const GRAU = Math.PI / 180;

/** Abaixo disso o raio é quase paralelo ao piso e 1° de tremor vira mais de 1 m de erro. */
export const DESCIDA_MINIMA = 8 * GRAU;
/** Acima disso a mira sobe quase na vertical e a altura não é confiável. */
export const SUBIDA_MAXIMA = 80 * GRAU;
/** Incertezas típicas usadas em erroEstimado (um desvio padrão). */
export const INCERTEZA_ANGULO = 0.75 * GRAU;
export const INCERTEZA_ALTURA = 0.02;

/**
 * Para onde aponta a câmera traseira (eixo -z do aparelho), a partir dos ângulos em graus do
 * evento deviceorientation. Pela W3C, R = Rz(alpha) · Rx(beta) · Ry(gamma) leva do aparelho
 * para o mundo; a direção é R · (0, 0, -1), ou seja, a terceira coluna de R com sinal trocado.
 *
 * Vale para qualquer inclinação. Perto de beta = 90 os ângulos alpha e gamma podem saltar
 * (gimbal), mas juntos continuam descrevendo a mesma direção.
 *
 * Não se corrige screen.orientation: girar a tela roda a imagem em torno do eixo da câmera,
 * e os ângulos do evento são sempre do aparelho, não da tela.
 */
export function direcaoDaCamera(alpha, beta, gamma) {
  if (alpha == null || beta == null || gamma == null) {
    throw new ErroDeMedida('O sensor de orientação do celular não respondeu.');
  }
  const a = exigirNumero(alpha, 'Orientação (alpha)') * GRAU;
  const b = exigirNumero(beta, 'Orientação (beta)') * GRAU;
  const g = exigirNumero(gamma, 'Orientação (gamma)') * GRAU;
  return unitario({
    x: -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g)),
    y: -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g)),
    z: -(Math.cos(b) * Math.cos(g)),
  });
}

/** Confere o vetor e devolve com comprimento 1. */
export function unitario(v) {
  const x = exigirNumero(v?.x, 'Direção da câmera');
  const y = exigirNumero(v?.y, 'Direção da câmera');
  const z = exigirNumero(v?.z, 'Direção da câmera');
  const n = Math.hypot(x, y, z);
  if (!(n > 1e-6 && n < Infinity)) throw new ErroDeMedida('Direção da câmera: valor inválido.');
  return { x: x / n, y: y / n, z: z / n };
}

function exigirAlturaDaCamera(h) {
  exigirPositivo(h, 'Altura do celular');
  if (h > 10) throw new ErroDeMedida('Altura do celular: informe em metros, por exemplo 1,40.');
  return h;
}

/**
 * Ponto do piso na mira. A origem é o piso logo abaixo da câmera, e `distancia` é medida no piso.
 * Devolve null quando a câmera não aponta pelo menos DESCIDA_MINIMA para baixo.
 *
 * erroEstimado (metros, um desvio padrão) soma três efeitos independentes, sendo r = h / sen(θ)
 * o comprimento do raio e θ o quanto ele desce:
 *   para os lados, r·σ; para longe, r·σ / sen(θ); e altura errada, distancia·σh / h.
 * O segundo cresce com o quadrado da distância. Não inclui a pessoa sair do lugar.
 */
export function pontoNoPiso(direcao, alturaCamera) {
  const d = unitario(direcao);
  const h = exigirAlturaDaCamera(alturaCamera);
  const seno = -d.z;
  if (seno < Math.sin(DESCIDA_MINIMA)) return null;
  const raio = h / seno;
  const x = d.x * raio;
  const y = d.y * raio;
  const distancia = Math.hypot(x, y);
  const lados = raio * INCERTEZA_ANGULO;
  return {
    x,
    y,
    distancia,
    erroEstimado: Math.hypot(lados, lados / seno, (distancia * INCERTEZA_ALTURA) / h),
  };
}

/**
 * Altura, a partir do piso, do ponto mirado numa vertical que está a `distancia` (no piso) da
 * pessoa. Para o pé-direito: marque o canto no piso, guarde `distancia` e, sem sair do lugar,
 * mire o canto do teto logo acima. Devolve null se a mira for quase vertical ou bater no piso
 * antes de chegar à parede.
 */
export function alturaNaVertical(direcao, alturaCamera, distancia) {
  const d = unitario(direcao);
  const h = exigirAlturaDaCamera(alturaCamera);
  exigirPositivo(distancia, 'Distância até a parede');
  const horizontal = Math.hypot(d.x, d.y);
  if (horizontal < Math.cos(SUBIDA_MAXIMA)) return null;
  const altura = h + (distancia * d.z) / horizontal;
  return altura >= 0 ? altura : null;
}

const anguloEntre = (u, v) => 2 * Math.asin(Math.min(1, Math.hypot(u.x - v.x, u.y - v.y, u.z - v.z) / 2));

/**
 * Suaviza a mira e diz quando a mão parou. Trabalha com vetores (sem problema na volta 0/360)
 * e com tempo, não com número de leituras: o resultado independe da frequência do sensor.
 *
 * Opções: suavizacaoMs (constante do filtro), janelaMs (tempo parado exigido), desvioMaximo
 * (rad), velocidadeMaxima (rad/s, pega o giro lento e contínuo), saltoMinimo (rad) e
 * velocidadeImpossivel (rad/s): leitura que passa dos dois últimos é descartada como falha do
 * sensor. Se o salto for real, as leituras seguintes acabam aceitas, porque o tempo decorrido cresce.
 *
 * `t` é em milissegundos e sempre do mesmo relógio (event.timeStamp ou performance.now()).
 * O Chrome pode parar de enviar eventos com o celular imóvel; nesse caso, leitura(performance.now())
 * considera que a última direção continua valendo. Chame reiniciar() ao voltar de segundo plano.
 */
export function criarEstabilizador(opcoes = {}) {
  const {
    suavizacaoMs = 150,
    janelaMs = 600,
    desvioMaximo = 0.5 * GRAU,
    velocidadeMaxima = 1.5 * GRAU,
    saltoMinimo = 8 * GRAU,
    velocidadeImpossivel = 400 * GRAU,
  } = opcoes;
  for (const [nome, v] of Object.entries({
    suavizacaoMs, janelaMs, desvioMaximo, velocidadeMaxima, saltoMinimo, velocidadeImpossivel,
  })) exigirPositivo(v, `Opção ${nome}`);

  let amostras = []; // { d, t } dentro da janela, mais uma anterior a ela
  let suave = null;
  let saltoPendente = false;

  function reiniciar() {
    amostras = [];
    suave = null;
    saltoPendente = false;
  }

  function aproximar(de, para, dt) {
    const k = 1 - Math.exp(-dt / suavizacaoMs);
    const v = {
      x: de.x + (para.x - de.x) * k,
      y: de.y + (para.y - de.y) * k,
      z: de.z + (para.z - de.z) * k,
    };
    return Math.hypot(v.x, v.y, v.z) < 1e-3 ? para : unitario(v); // direções opostas se anulam
  }

  function adicionar(direcao, t) {
    const d = unitario(direcao);
    exigirNumero(t, 'Horário da leitura');
    if (amostras.length && t < amostras.at(-1).t - 1000) reiniciar(); // o relógio mudou
    const ultima = amostras.at(-1);
    if (ultima) {
      const dt = t - ultima.t;
      if (dt <= 0) return; // repetida ou fora de ordem
      const giro = anguloEntre(d, ultima.d);
      if (giro > saltoMinimo && giro / (dt / 1000) > velocidadeImpossivel) {
        saltoPendente = true;
        return;
      }
      suave = aproximar(suave, d, dt);
    } else {
      suave = d;
    }
    saltoPendente = false;
    amostras.push({ d, t });
    while (amostras.length > 2 && amostras[1].t <= t - janelaMs) amostras.shift();
  }

  /** desvio: raiz da média dos quadrados do afastamento na janela, em radianos (null sem leitura). */
  function leitura(agora) {
    const ultima = amostras.at(-1);
    if (!ultima) return { direcao: null, estavel: false, desvio: null };
    const fim = agora === undefined ? ultima.t : Math.max(ultima.t, exigirNumero(agora, 'Horário da leitura'));
    const inicio = fim - janelaMs;

    // Cada trecho entre duas leituras pesa o quanto durou, metade para cada ponta.
    const lista = fim > ultima.t ? [...amostras, { d: ultima.d, t: fim }] : amostras;
    const pesos = [];
    for (let i = 1; i < lista.length; i++) {
      const de = Math.max(lista[i - 1].t, inicio);
      const dur = lista[i].t - de;
      if (dur > 0) {
        pesos.push(
          { d: lista[i - 1].d, t: de - fim, w: dur / 2 },
          { d: lista[i].d, t: lista[i].t - fim, w: dur / 2 },
        );
      }
    }
    const direcao = aproximar(suave, ultima.d, fim - ultima.t);
    if (!pesos.length) return { direcao, estavel: false, desvio: 0 };

    const total = pesos.reduce((s, p) => s + p.w, 0);
    const media = (f) => pesos.reduce((s, p) => s + p.w * f(p), 0) / total;
    const m = { x: media((p) => p.d.x), y: media((p) => p.d.y), z: media((p) => p.d.z) };
    const tm = media((p) => p.t);
    const desvio = Math.sqrt(media((p) => (p.d.x - m.x) ** 2 + (p.d.y - m.y) ** 2 + (p.d.z - m.z) ** 2));
    // Velocidade média de giro: inclinação da reta que melhor acompanha as leituras.
    const varT = media((p) => (p.t - tm) ** 2);
    const inclinacao = (e) => media((p) => (p.t - tm) * (p.d[e] - m[e])) / varT;
    const velocidade = Math.hypot(inclinacao('x'), inclinacao('y'), inclinacao('z')) * 1000;

    const janelaCheia = amostras[0].t <= inicio;
    return {
      direcao,
      estavel: janelaCheia && !saltoPendente && desvio <= desvioMaximo && velocidade <= velocidadeMaxima,
      desvio,
    };
  }

  return { adicionar, leitura, reiniciar };
}
