// Uma casa inventada, para mostrar no início e na escolha da foto o que o app faz.
import { relevo } from './relevo.js';

const p = (...ps) => ps.map(([x, y]) => ({ x, y }));
const dentro = { x: 3, y: 2.5 };
const parede = (a, b, alto) => ({ a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, alto, dentro });
const area = (nome, tipo, m2, ...ps) => ({ g: { nome, tipo, conta: true, m2 }, pontos: p(...ps) });
const CENA = {
  pisos: [
    area('Sala', 'piso', 16.72, [0, 1.2], [4.4, 1.2], [4.4, 5], [0, 5]),
    area('Varanda', 'piso', 8, [4.4, 0], [6, 0], [6, 5], [4.4, 5]),
    area('Jardim', 'canteiro', 5.28, [0, 0], [4.4, 0], [4.4, 1.2], [0, 1.2]),
  ],
  paredes: [parede([0, 5], [4.4, 5], 2.6), parede([6, 0], [6, 5], 2.6)],
};

/** O resultado: a maquete com nomes, áreas e lados. */
export const exemplo = (folga) => relevo({ cena: () => CENA, area: (g) => g.m2, olhar: { alto: 0.95, volta: -0.3, perto: 1 }, folga, parado: true, rotulo: 'Exemplo: uma sala, uma varanda e um jardim medidos, com a área e os lados de cada um' });

/** Como enquadrar: a mesma casa vista de um canto, com a altura que a pessoa precisa saber. */
export const enquadramento = () => {
  let alto = 0;
  const r = relevo({
    cena: () => CENA, olhar: { alto: 0.46, volta: -0.22, perto: 1 }, longe: 1.25, parado: true,
    rotulo: 'Desenho: a foto pega o piso e o pé das paredes, e uma altura conhecida',
    folga: () => { alto = r.el.clientHeight; return { topo: alto * 0.13, base: alto * 0.13, lados: 32 }; },
    depois({ g, naTela, W, H }) {
      const [m, c] = [18, 26];
      g.beginPath();
      for (const [x, y, u, v] of [[m, m, 1, 1], [W - m, m, -1, 1], [W - m, H - m, -1, -1], [m, H - m, 1, -1]]) { g.moveTo(x + u * c, y); g.lineTo(x, y); g.lineTo(x, y + v * c); }
      g.strokeStyle = '#15181a'; g.lineWidth = 3; g.lineJoin = 'miter'; g.stroke();
      const [a, b] = [0, 2.6].map((z) => naTela({ x: 2.2, y: 5, z }));
      g.beginPath();
      g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
      for (const q of [a, b]) { g.moveTo(q.x - 6, q.y); g.lineTo(q.x + 6, q.y); }
      g.strokeStyle = '#1746c7'; g.stroke();
      const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      g.fillStyle = '#1746c7'; g.fillRect(x - 29, y - 13, 58, 26);
      g.fillStyle = '#fff'; g.font = '600 17px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillText('altura ?', x, y + 6);
    },
  });
  return r;
};
