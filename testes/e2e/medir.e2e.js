// Câmera: mira com câmera falsa do Chromium e sensor simulado; AR com dublê de WebXR.
import assert from 'node:assert/strict';
import { abaDe, abrir, banco, caso, chromium, destrancar, espera, fim, servir } from './base.js';
import { angulosPara, dubleXR } from './dubles.js';

const PRINTS = process.env.PRINTS;
const s = await servir();
const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const foto = (p, n) => (PRINTS ? p.screenshot({ path: `${PRINTS}/${n}.png` }) : null);
const perto = (a, e, tol, o) => assert.ok(Math.abs(a - e) <= tol, `${o}: ${a}, esperado ${e} ± ${tol}`);
const lados = (c) => c.map((p, i) => { const q = c[(i + 1) % c.length]; return Math.hypot(p.x - q.x, p.y - q.y); });
const areaDe = (c) => Math.abs(c.reduce((t, p, i) => { const q = c[(i + 1) % c.length]; return t + p.x * q.y - q.x * p.y; }, 0) / 2);
const titulo = (p, t) => p.waitForFunction((x) => document.querySelector('.aviso b')?.textContent === x, t);
const pronto = (p) => p.waitForFunction(() => document.querySelector('#mar')?.getAttribute('aria-disabled') === 'false');
const marcar = async (p) => { await pronto(p); await p.locator('#mar').click(); };

// ---------- mira ----------
const ALTURA = 1.4;
const SENSORES = ['camera', 'accelerometer', 'gyroscope'];
async function abrirMira(opcoes = {}) {
  const p = await abrir(b, s.url, { permissions: SENSORES, ...opcoes });
  p.cdp = await p.context().newCDPSession(p);
  p.mirar = async (x, y, z = 0) => {
    p.angulos = angulosPara({ x, y, z: z - ALTURA });
    // O sensor de verdade manda leituras seguidas: a segunda confirma um giro brusco.
    await p.cdp.send('DeviceOrientation.setDeviceOrientationOverride', p.angulos);
    await espera(50);
    await p.cdp.send('DeviceOrientation.setDeviceOrientationOverride', { ...p.angulos, beta: p.angulos.beta + 0.01 });
  };
  await p.getByRole('button', { name: 'Medir com a câmera' }).click();
  return p;
}
const SALA = [[-1.7, -1.2], [1.5, -1.2], [1.5, 1.4], [-1.7, 1.4]]; // 3,20 x 2,60 m

await caso('mira: cômodo de 3,20 x 2,60 m com fechamento e pé-direito de 2,60', async () => {
  const p = await abrirMira();
  assert.match(await p.locator('.preparo').innerText(), /Nenhuma imagem é gravada ou enviada/);
  await p.mirar(...SALA[0]);
  await p.getByRole('button', { name: 'Abrir a câmera' }).click();
  await titulo(p, 'Comece por um canto');
  assert.ok(await p.evaluate(() => document.querySelector('#camera video').videoWidth > 0), 'a câmera falsa aparece');
  assert.match(await p.locator('#lei').innerText(), /Pode errar uns \d+/);
  for (const [i, c] of SALA.entries()) {
    await p.mirar(...c);
    await espera(120);
    if (i === 2) await foto(p, 'mira-canto3');
    await marcar(p);
  }
  await p.getByRole('button', { name: 'Fechar cômodo' }).click();
  await p.mirar(SALA[0][0] + 0.03, SALA[0][1]);
  await espera(120);
  await titulo(p, 'Volte ao canto 1');
  await marcar(p);
  await p.mirar(...SALA[0], 2.6);
  await espera(120);
  await titulo(p, 'Agora o pé-direito');
  await pronto(p);
  await foto(p, 'mira-teto');
  await marcar(p);
  await p.waitForSelector('#desenho svg');
  const [a] = (await banco(p)).ambientes;
  const l = lados(a.cantos);
  perto(l[0], 3.2, 0.01, 'parede 1');
  perto(l[1], 2.6, 0.01, 'parede 2');
  perto(areaDe(a.cantos), 8.32, 0.03, 'área');
  perto(a.peDireito, 2.6, 0.02, 'pé-direito');
  perto(a.fecho, 0.03, 0.005, 'fechamento');
  assert.equal(a.metodo, 'mira');
  assert.equal(a.calibrado, false);
  assert.ok(await p.locator('#camera').isHidden(), 'a câmera sai da tela');
  assert.equal(await p.locator('video').count(), 0);
  await p.getByLabel('Nome').fill('Quarto');
  await p.getByRole('button', { name: 'Salvar' }).click();
  await foto(p, 'mira-planta');
  await abaDe(p, 'Medidas');
  assert.match(await p.locator('#faixa').innerText(), /Faixa provável: de [\d,]+\s?m² a [\d,]+\s?m²/);
  await foto(p, 'mira-medidas');
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('mira: não libera com a mão em movimento, avisa acima de 3 m e bloqueia no horizonte', async () => {
  const p = await abrirMira();
  await p.mirar(0, 2);
  await p.getByRole('button', { name: 'Abrir a câmera' }).click();
  await pronto(p);
  for (let i = 0; i < 6; i++) { await p.mirar(0.2 * i, 2); await espera(60); }
  assert.equal(await p.locator('#mar').getAttribute('aria-disabled'), 'true');
  await p.mirar(0, 4);
  await pronto(p);
  assert.match(await p.locator('.aviso').innerText(), /Acima de 3 m/);
  await p.mirar(0, 30);
  await titulo(p, 'Aponte para o piso');
  assert.equal(await p.locator('#mar').getAttribute('aria-disabled'), 'true');
  await p.context().close();
});

await caso('mira: desfazer, canto escondido por quatro pontos e sair guardando', async () => {
  const p = await abrirMira();
  await p.mirar(...SALA[0]);
  await p.getByRole('button', { name: 'Abrir a câmera' }).click();
  for (const c of [SALA[0], SALA[1], [1, 1]]) { await p.mirar(...c); await espera(120); await marcar(p); }
  await p.locator('#des').click();
  assert.match(await p.locator('#mar').innerText(), /Marcar canto 3/);
  await p.getByRole('button', { name: 'Canto escondido' }).click();
  for (const c of [[1.5, 0.2], [1.5, 0.9], [0.9, 1.4], [0.1, 1.4]]) { await p.mirar(...c); await espera(120); await marcar(p); }
  await p.waitForFunction(() => /Marcar canto 4/.test(document.querySelector('#mar').textContent));
  const r = await p.evaluate(() => JSON.parse(localStorage.getItem('medidor-rascunho')));
  perto(r.cantos[2].x, 1.5, 0.01, 'x do canto escondido');
  perto(r.cantos[2].y, 1.4, 0.01, 'y do canto escondido');
  await p.getByRole('button', { name: 'Sair da medição' }).click();
  await p.getByRole('button', { name: 'Sair e guardar os cantos' }).click();
  await p.waitForSelector('text=3 cantos guardados');
  await p.context().close();
});

await caso('mira: botão voltar guarda os cantos e dá para continuar de outro lugar', async () => {
  const p = await abrirMira();
  await p.mirar(...SALA[0]);
  await p.getByRole('button', { name: 'Abrir a câmera' }).click();
  for (const c of SALA.slice(0, 3)) { await p.mirar(...c); await espera(120); await marcar(p); }
  await p.goBack();
  await p.waitForSelector('text=Medição interrompida');
  assert.ok(await p.locator('#camera').isHidden());
  await p.getByRole('link', { name: 'Ver' }).click();
  await foto(p, 'interrompida');
  await p.getByRole('button', { name: 'Continuar de onde parei' }).click();
  // Outra posição e outro norte: tudo girado 40 graus e deslocado.
  const outro = ([x, y]) => { const t = 0.7; return [x * Math.cos(t) - y * Math.sin(t) + 0.3, x * Math.sin(t) + y * Math.cos(t) - 0.2]; };
  await p.mirar(...outro(SALA[0]));
  await p.getByRole('button', { name: 'Abrir a câmera' }).click();
  await titulo(p, 'Volte ao canto 1');
  for (const c of [SALA[0], SALA[1]]) { await p.mirar(...outro(c)); await espera(120); await marcar(p); }
  await p.mirar(...outro(SALA[3]));
  await titulo(p, 'Canto 4');
  await marcar(p);
  await p.getByRole('button', { name: 'Fechar cômodo' }).click();
  await p.getByRole('button', { name: 'Fechar sem conferir' }).click();
  await p.getByRole('button', { name: 'Pular o pé-direito' }).click();
  await p.waitForSelector('#desenho svg');
  const [a] = (await banco(p)).ambientes;
  perto(areaDe(a.cantos), 8.32, 0.05, 'área depois de continuar');
  assert.equal(a.peDireito, null);
  assert.equal(a.fecho, null);
  await p.context().close();
});

await caso('mira: recarregar no meio não perde os cantos', async () => {
  const p = await abrirMira();
  await p.mirar(...SALA[0]);
  await p.getByRole('button', { name: 'Abrir a câmera' }).click();
  for (const c of SALA) { await p.mirar(...c); await espera(120); await marcar(p); }
  await p.reload();
  await p.waitForSelector('#app h1');
  await p.evaluate(() => { location.hash = '#/interrompida'; });
  await p.getByRole('button', { name: 'Usar os cantos marcados' }).click();
  await p.waitForSelector('#desenho svg');
  perto(areaDe((await banco(p)).ambientes[0].cantos), 8.32, 0.03, 'área');
  await p.context().close();
});

for (const [nome, permissions, tela] of [['sem sensor de direção', SENSORES, 'semsensor'], ['sensor bloqueado', ['camera'], 'sensornegado']]) {
  await caso(`mira: ${nome} explica e desliga a câmera`, async () => {
    const p = await abrir(b, s.url, { permissions });
    await p.evaluate(() => {
      const pedir = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (o) => { window.fluxo = await pedir(o); return window.fluxo; };
    });
    await p.getByRole('button', { name: 'Medir com a câmera' }).click();
    await p.getByRole('button', { name: 'Abrir a câmera' }).click();
    await p.waitForSelector(`[data-estado="${tela}"]`);
    assert.equal(await p.evaluate(() => window.fluxo.getTracks()[0].readyState), 'ended');
    assert.ok(await p.locator('#camera').isHidden());
    await p.context().close();
  });
}

await caso('câmera negada explica como liberar', async () => {
  const c = await chromium.launch({ channel: 'chromium', args: ['--use-fake-device-for-media-stream', '--deny-permission-prompts'] });
  const p = await abrir(c, s.url);
  await p.getByRole('button', { name: 'Medir com a câmera' }).click();
  await p.getByRole('button', { name: 'Abrir a câmera' }).click();
  await p.waitForSelector('[data-estado="negada"]');
  await foto(p, 'negada');
  await p.getByRole('button', { name: 'Digitar as medidas' }).click();
  await p.waitForSelector('text=O que você vai medir?');
  await c.close();
});

// ---------- realidade aumentada ----------
const comXR = (opcoes) => (p) => p.addInitScript(dubleXR, opcoes);
const L = [[-1, -1.5], [2.2, -1.5], [2.2, 1.1], [0.8, 1.1], [0.8, 2.3], [-1, 2.3]]; // planta; z do WebXR = -y
async function abrirAR(opcoes = {}) {
  const p = await abrir(b, s.url, {}, comXR(opcoes));
  await p.getByRole('button', { name: 'Medir com a câmera' }).click();
  await p.getByRole('button', { name: 'Abrir a câmera' }).click();
  p.olhar = (x, y, z = 0, de = [x * 0.4, y * 0.4]) => p.evaluate(([a, c]) => {
    const X = window.__xr;
    X.olhar({ x: c[0], y: X.piso + 1.45, z: -c[1] }, { x: a[0], y: X.piso + a[2], z: -a[1] });
  }, [[x, y, z], de]);
  return p;
}
const visto = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('medidor-rascunho'))?.cantos ?? []);

await caso('AR: planta em L, desfazer, fechamento, pé-direito e pedido só do necessário', async () => {
  const p = await abrirAR();
  await titulo(p, 'Procurando o piso');
  await titulo(p, 'Piso encontrado');
  const [pedido] = await p.evaluate(() => window.__xr.pedidos);
  assert.deepEqual(pedido, { modo: 'immersive-ar', requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'anchors'], gesto: true });
  for (const [i, c] of L.entries()) {
    await p.olhar(...c);
    await espera(80);
    if (i === 3) {
      await espera(400); // o círculo fica amarelo quando firma
      await foto(p, 'ar-canto4');
      // O retículo amarelo (firme) está desenhado em volta do centro da tela.
      const amarelos = await p.evaluate(() => new Promise((ok) => {
        requestAnimationFrame(() => {
          const c = document.createElement('canvas');
          c.width = 160; c.height = 160;
          const g = c.getContext('2d');
          g.drawImage(document.querySelector('#gl-do-teste'), innerWidth / 2 - 80, innerHeight / 2 - 80, 160, 160, 0, 0, 160, 160);
          const d = g.getImageData(0, 0, 160, 160).data;
          let q = 0;
          for (let k = 0; k < d.length; k += 4) if (d[k] > 240 && d[k + 1] > 180 && d[k + 2] < 90) q += 1;
          ok(q);
        });
      }));
      assert.ok(amarelos > 200, `retículo com ${amarelos} px`);
    }
    await marcar(p);
    if (i === 2) {
      await p.locator('#des').click();
      assert.equal((await visto(p)).length, 2);
      await marcar(p);
    }
  }
  await p.getByRole('button', { name: 'Fechar cômodo' }).click();
  await p.olhar(L[0][0], L[0][1] + 0.05);
  await titulo(p, 'Volte ao canto 1');
  await marcar(p);
  await p.olhar(...L[0], 2.7);
  await titulo(p, 'Agora o pé-direito');
  await foto(p, 'ar-teto');
  await marcar(p);
  await p.waitForSelector('#desenho svg');
  assert.equal(await p.evaluate(() => window.__xr.sessao.vivo), false, 'a sessão encerra');
  const [a] = (await banco(p)).ambientes;
  const esperado = lados(L.map(([x, y]) => ({ x, y })));
  lados(a.cantos).forEach((v, i) => perto(v, esperado[i], 0.01, `parede ${i + 1}`));
  perto(areaDe(a.cantos), 3.2 * 2.6 + 1.8 * 1.2, 0.03, 'área');
  // Não espelhou: o sentido dos cantos continua o mesmo.
  const sinal = a.cantos.reduce((t, q, i) => { const r = a.cantos[(i + 1) % 6]; return t + q.x * r.y - r.x * q.y; }, 0);
  assert.ok(sinal > 0);
  perto(a.peDireito, 2.7, 0.02, 'pé-direito');
  perto(a.fecho, 0.05, 0.005, 'fechamento');
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('AR: o botão usa o ponto firme de antes do balanço, ou o atual se a mira já saiu dali', async () => {
  const p = await abrirAR();
  await p.olhar(...SALA[0]);
  await titulo(p, 'Piso encontrado');
  await pronto(p);
  const toque = (dx) => p.evaluate(async (d) => {
    const quadros = (n) => new Promise((ok) => { const f = () => (n-- ? requestAnimationFrame(f) : ok()); f(); });
    const { camera: c, dir } = window.__xr;
    window.__xr.dir = { ...dir, x: dir.x + d };
    await quadros(3);
    document.querySelector('#mar').click();
    return { cantos: JSON.parse(localStorage.getItem('medidor-rascunho') ?? 'null')?.cantos ?? [] };
  }, dx);
  const varrida = await toque(0.5);
  assert.equal(varrida.cantos.length, 1);
  assert.ok(varrida.cantos[0].x > SALA[0][0] + 0.3, 'longe do ponto firme vale onde o círculo está');
  await p.locator('#des').click();
  await p.olhar(...SALA[0]);
  await espera(400);
  await pronto(p);
  const balanco = await toque(0.05);
  assert.equal(balanco.cantos.length, 1, 'vale o ponto firme de antes do toque');
  perto(balanco.cantos[0].x, SALA[0][0], 0.01, 'x do canto');
  perto(balanco.cantos[0].y, SALA[0][1], 0.01, 'y do canto');
  await p.context().close();
});

/** Onde um ponto da planta (z acima do piso) aparece na tela, pela câmera do dublê. */
const naTela = (p, x, y, z = 0) => p.evaluate(([px, py, pz]) => {
  const X = window.__xr;
  const { camera: c, dir: f } = X;
  const n = Math.hypot(f.x, f.z);
  const d = [-f.z / n, 0, f.x / n];
  const u = [d[1] * f.z - d[2] * f.y, d[2] * f.x - d[0] * f.z, d[0] * f.y - d[1] * f.x];
  const v = [px - c.x, X.piso + pz - c.y, -py - c.z];
  const e = (a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
  const frente = e([f.x, f.y, f.z]);
  const h = innerHeight / innerWidth;
  return [((2.2 * e(d)) / frente + 1) / 2 * innerWidth, (1 - (2.2 / h) * e(u) / frente) / 2 * innerHeight];
}, [x, y, z]);

await caso('AR: tocar no canto marca fora do centro, em qualquer ponto da imagem', async () => {
  const p = await abrirAR();
  await titulo(p, 'Piso encontrado');
  const fora = [[0.25, 0.1], [-0.2, 0.15], [0.2, -0.2], [-0.25, 0], [0.1, 0.25], [0, -0.25]];
  const tocarEm = async (x, y, z = 0) => { const q = await naTela(p, x, y, z); await p.touchscreen.tap(...q); return q; };
  for (const [i, c] of L.entries()) {
    await p.olhar(c[0] + fora[i][0], c[1] + fora[i][1], 0, [c[0] * 0.4, c[1] * 0.4]);
    await espera(80);
    const q = await tocarEm(...c);
    assert.ok(Math.hypot(q[0] - 195, q[1] - 422) > 20, `toque ${i} longe do centro: ${q}`);
    assert.equal((await visto(p)).length, i + 1, `canto ${i + 1}`);
    if (i === 3) {
      await foto(p, 'toque-canto4');
      const { height } = await p.locator('.cb').boundingBox();
      assert.ok(height <= 160, `painel com ${height} px cobre a câmera`);
    }
  }
  (await visto(p)).forEach((c, i) => { perto(c.x, L[i][0], 0.02, `x ${i + 1}`); perto(c.y, L[i][1], 0.02, `y ${i + 1}`); });
  await p.olhar(L[0][0] + 0.2, L[0][1] + 0.1);
  await espera(80);
  await tocarEm(...L[0]); // tocar no canto 1 fecha
  await titulo(p, 'Volte ao canto 1');
  await foto(p, 'toque-volta');
  await tocarEm(L[0][0], L[0][1] + 0.04);
  await titulo(p, 'Agora o pé-direito');
  await p.olhar(L[0][0], L[0][1], 2.5);
  await espera(80);
  await tocarEm(...L[0], 2.7);
  await p.waitForSelector('#desenho svg');
  const [a] = (await banco(p)).ambientes;
  perto(a.peDireito, 2.7, 0.02, 'pé-direito');
  perto(a.fecho, 0.04, 0.01, 'fechamento');
  perto(areaDe(a.cantos), 3.2 * 2.6 + 1.8 * 1.2, 0.1, 'área');
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('AR: segurar põe o alvo acima do dedo; canto marcado pode ser arrastado; toque ruim explica', async () => {
  const p = await abrirAR();
  await titulo(p, 'Piso encontrado');
  await p.olhar(-0.8, -1.3);
  await espera(80);
  const q = await naTela(p, -1, -1.5);
  await p.mouse.move(q[0], q[1] + 72); // o alvo fica 72 px acima
  await p.mouse.down();
  await espera(450);
  assert.match(await p.locator('.aviso').innerText(), /acima do dedo/);
  await foto(p, 'toque-segurando');
  assert.equal(await visto(p).catch(() => []).then((v) => v.length), 0, 'só marca ao soltar');
  await p.mouse.up();
  let [c] = await visto(p);
  perto(c.x, -1, 0.02, 'x'); perto(c.y, -1.5, 0.02, 'y');
  await p.waitForFunction(() => window.__xr.ancoras.length === 1);
  // arrastar o canto 1 para 20 cm ao lado
  const de = await naTela(p, -1, -1.5);
  const ate = await naTela(p, -0.8, -1.5);
  await p.mouse.move(...de);
  await p.mouse.down();
  await p.mouse.move(ate[0], ate[1] + 72, { steps: 5 });
  await espera(250);
  assert.match(await p.locator('.aviso').innerText(), /Ajustando o canto 1/);
  await p.mouse.up();
  const v = await visto(p);
  assert.equal(v.length, 1, 'arrastar não cria canto');
  perto(v[0].x, -0.8, 0.02, 'x novo'); perto(v[0].y, -1.5, 0.02, 'y novo');
  await p.waitForFunction(() => window.__xr.ancoras.length === 1);
  await espera(100);
  // toque colado no canto anterior e toque acima do horizonte
  await p.touchscreen.tap(ate[0] + 3, ate[1] + 3);
  await titulo(p, 'Ainda está no canto 1');
  await p.olhar(-1, 8, 0, [-1, 0]);
  await espera(80);
  await p.touchscreen.tap(195, 160);
  await titulo(p, 'Toque no piso');
  assert.equal((await visto(p)).length, 1);
  // perder a posição com o dedo na tela não marca nem estraga
  await p.olhar(0.5, -1.4);
  await espera(80);
  await p.mouse.move(195, 420);
  await p.mouse.down();
  await p.evaluate(() => { window.__xr.perdido = true; });
  await titulo(p, 'Perdi a posição');
  await p.mouse.up();
  assert.equal((await visto(p)).length, 1);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

/** Abre a AR medindo outra coisa que não um cômodo. */
async function abrirTipo(nome) {
  const p = await abrir(b, s.url, {}, comXR({}));
  await p.getByRole('button', { name: 'Medir com a câmera' }).click();
  await p.locator('.tres label', { hasText: nome }).click();
  await foto(p, `tipo-${nome.slice(0, 4)}`);
  await p.getByRole('button', { name: 'Abrir a câmera' }).click();
  p.olhar = (x, y, z, de) => p.evaluate(([a, c]) => {
    const X = window.__xr;
    X.olhar({ x: c[0], y: X.piso + 1.45, z: -c[1] }, { x: a[0], y: X.piso + a[2], z: -a[1] });
  }, [[x, y, z], de]);
  p.tocar = async (x, y, z = 0) => p.touchscreen.tap(...await naTela(p, x, y, z));
  return p;
}

await caso('AR: parede em três toques, desfazer, e o armário que cabe ou não', async () => {
  const p = await abrirTipo('Parede');
  await titulo(p, 'Uma ponta da parede');
  await p.olhar(0, 2.2, 0.3, [0, -0.5]);
  await espera(80);
  await p.tocar(-0.6, 2.2);
  await titulo(p, 'Outra ponta da parede');
  await p.tocar(0.7, 2.2);
  await titulo(p, 'Agora a altura');
  await p.locator('#des').click();
  await titulo(p, 'Outra ponta da parede');
  await p.tocar(0.6, 2.2);
  await p.olhar(0, 2.2, 2.2, [0, -0.5]);
  await espera(80);
  await foto(p, 'parede-altura');
  await p.tocar(0.2, 2.2, 2.5); // em qualquer lugar do alto
  await p.waitForSelector('#desenho svg');
  const [a] = (await banco(p)).ambientes;
  assert.equal(a.tipo, 'parede');
  perto(a.cantos[2].x, 1.2, 0.02, 'largura'); perto(a.cantos[2].y, 2.5, 0.02, 'altura');
  await p.getByLabel('Nome').fill('Parede do quarto');
  await p.getByRole('button', { name: 'Salvar' }).click();
  await destrancar(p);
  await p.getByRole('button', { name: 'Armário' }).click();
  await p.getByLabel('Largura (m)').fill('0,8');
  await p.getByLabel('Altura (m)').fill('2,2');
  await p.getByRole('button', { name: 'Colocar na parede' }).click();
  assert.match(await p.locator('#faixa').innerText(), /esquerda 20\s?cm, direita 20\s?cm, em cima 30\s?cm, embaixo 0\s?cm/);
  assert.equal(await p.locator('.movel.ruim').count(), 0);
  assert.doesNotMatch(await p.locator('body').innerText(), /false|undefined|NaN/);
  await foto(p, 'parede-armario');
  await p.locator('#faixa').getByRole('button', { name: 'Editar' }).click();
  await p.getByLabel('Largura (m)').fill('1,4');
  await p.getByRole('button', { name: 'Salvar' }).click();
  assert.equal(await p.locator('.movel.ruim').count(), 1);
  assert.match(await p.locator('#faixa').innerText(), /-10\s?cm/);
  await abaDe(p, 'Medidas');
  await foto(p, 'parede-medidas');
  const t = await p.locator('.rola').innerText();
  assert.match(t, /Área da parede/); assert.match(t, /Altura/); assert.doesNotMatch(t, /Pé-direito|Rodapé|Área do piso/);
  await abaDe(p, 'Materiais');
  const m = await p.locator('.rola').innerText();
  assert.match(m, /Revestimento/); assert.match(m, /Tinta/); assert.doesNotMatch(m, /Rodapé/);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('AR: garagem fecha sem pedir teto e só calcula piso', async () => {
  const p = await abrirTipo('Área de piso');
  await titulo(p, 'Piso encontrado');
  const G = [[-1.2, 1], [1.2, 1], [1.2, 3], [-1.2, 3]];
  for (const c of G) { await p.olhar(c[0] * 0.8, c[1], 0, [0, -0.5]); await espera(80); await p.tocar(...c); }
  await p.getByRole('button', { name: 'Fechar' }).click();
  await p.olhar(-1, 1, 0, [0, -0.5]);
  await espera(80);
  await p.tocar(...G[0]);
  await p.waitForSelector('#desenho svg');
  const [a] = (await banco(p)).ambientes;
  assert.equal(a.tipo, 'area'); assert.equal(a.peDireito, null);
  perto(areaDe(a.cantos), 4.8, 0.05, 'área');
  await p.getByLabel('Nome').fill('Garagem');
  await p.getByRole('button', { name: 'Salvar' }).click();
  await destrancar(p);
  assert.equal(await p.getByRole('button', { name: 'Porta', exact: true }).count(), 0);
  await abaDe(p, 'Materiais');
  const m = await p.locator('.rola').innerText();
  assert.match(m, /Piso/); assert.doesNotMatch(m, /Tinta|Rodapé/);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('digitar: parede pede largura e altura', async () => {
  const p = await abrir(b, s.url);
  await p.evaluate(() => { location.hash = '#/manual'; });
  await p.locator('.tres label', { hasText: 'Parede' }).click();
  await foto(p, 'manual-parede');
  assert.equal(await p.getByLabel('Pé-direito (m), opcional').isVisible(), false);
  await p.getByLabel('Largura (m)', { exact: true }).fill('3');
  await p.getByLabel('Altura (m)', { exact: true }).fill('2,6');
  await p.getByRole('button', { name: 'Criar planta' }).click();
  await p.waitForSelector('#desenho svg');
  assert.equal((await banco(p)).ambientes[0].tipo, 'parede');
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('AR: perder a posição guarda os cantos e a medição continua', async () => {
  const p = await abrirAR();
  await titulo(p, 'Piso encontrado');
  for (const c of L.slice(0, 2)) { await p.olhar(...c); await espera(80); await marcar(p); }
  await p.evaluate(() => { window.__xr.perdido = true; });
  await titulo(p, 'Perdi a posição');
  await foto(p, 'ar-perdido');
  assert.equal(await p.locator('#mar').getAttribute('aria-disabled'), 'true');
  assert.match(await p.locator('#lei').innerText(), /2 cantos guardados/);
  await p.evaluate(() => { window.__xr.perdido = false; });
  await p.olhar(...L[2]);
  await titulo(p, 'Canto 3');
  await marcar(p);
  assert.equal((await visto(p)).length, 3);
  await p.context().close();
});

await caso('AR: mesa não vira piso, antes nem depois do primeiro canto', async () => {
  const p = await abrirAR();
  await p.evaluate(() => { const X = window.__xr; X.superficies = [{ y: X.piso + 0.75, x0: -0.5, x1: 0.5, z0: -3, z1: 0.5 }]; });
  await titulo(p, 'Piso encontrado'); // achou o tampo ou o piso, conforme o instante
  await p.olhar(-1, -1.5);
  await espera(400);
  await marcar(p);
  await p.olhar(0, 1, 0, [0, 0]);
  await titulo(p, 'Isto não é o piso');
  assert.match(await p.locator('.aviso').innerText(), /75\s?cm acima do piso/);
  assert.equal(await p.locator('#mar').getAttribute('aria-disabled'), 'true');
  const [c] = await visto(p);
  perto(c.x, -1, 0.01, 'canto 1 no piso de verdade');
  await p.context().close();
});

await caso('AR: âncora corrige a deriva dos cantos já marcados', async () => {
  const p = await abrirAR();
  await titulo(p, 'Piso encontrado');
  for (const c of L.slice(0, 2)) { await p.olhar(...c); await espera(80); await marcar(p); }
  await p.waitForFunction(() => window.__xr.ancoras.length === 2);
  await p.evaluate(() => { window.__xr.deriva = { x: 0.2, z: 0 }; });
  await espera(100);
  await p.olhar(...L[2]);
  await titulo(p, 'Canto 3');
  await marcar(p);
  const v = await visto(p);
  perto(v[0].x, -0.8, 0.01, 'canto 1 acompanhou a âncora');
  await p.locator('#des').click();
  await p.locator('#des').click();
  await p.waitForFunction(() => window.__xr.ancoras.length === 1);
  await p.context().close();
});

await caso('AR: origem trocada pelo sistema leva os cantos junto', async () => {
  const p = await abrirAR();
  await titulo(p, 'Piso encontrado');
  await p.evaluate(() => { window.__xr.semAncora = true; });
  for (const c of L.slice(0, 3)) { await p.olhar(...c); await espera(80); await marcar(p); }
  await p.evaluate(() => { window.__xr.reset(null); });
  await titulo(p, 'Volte ao canto 1');
  for (const c of L.slice(0, 2)) { await p.olhar(c[0] + 1, c[1]); await espera(80); await marcar(p); }
  await p.waitForFunction(() => /canto 4/.test(document.querySelector('#mar').textContent));
  const v = await visto(p);
  assert.equal(v.length, 3);
  perto(v[2].x, L[2][0] + 1, 0.02, 'canto 3 recolocado');
  await p.context().close();
});

await caso('AR: o sistema encerra no meio (botão voltar) e os cantos continuam aproveitáveis', async () => {
  const p = await abrirAR();
  await titulo(p, 'Piso encontrado');
  for (const c of L.slice(0, 4)) { await p.olhar(...c); await espera(80); await marcar(p); }
  await p.evaluate(() => window.__xr.sistemaEncerra());
  await p.waitForSelector('text=A medição foi interrompida');
  assert.ok(await p.locator('#camera').isHidden());
  await p.getByRole('button', { name: 'Usar os cantos marcados' }).click();
  await p.waitForSelector('#desenho svg');
  assert.equal((await banco(p)).ambientes[0].cantos.length, 4);
  await p.context().close();
});

await caso('AR: fechamento ruim pergunta antes de seguir; toque no botão não vaza para a cena', async () => {
  const p = await abrirAR();
  await titulo(p, 'Piso encontrado');
  for (const c of L) { await p.olhar(...c); await espera(80); await marcar(p); }
  assert.equal(await p.locator('#mar').evaluate((e) => !e.dispatchEvent(new Event('beforexrselect', { bubbles: true, cancelable: true }))), true);
  await p.getByRole('button', { name: 'Fechar cômodo' }).click();
  await p.olhar(L[0][0] + 0.3, L[0][1]);
  await titulo(p, 'Volte ao canto 1');
  await marcar(p);
  await p.waitForSelector('text=Os cantos não fecharam bem');
  await foto(p, 'ar-fecho');
  await p.getByRole('button', { name: 'Refazer os cantos' }).click();
  await titulo(p, 'Piso encontrado');
  await p.context().close();
});

for (const [nome, erro, tela] of [['falta o serviço de RA', 'NotSupportedError', 'arfalhou'], ['permissão negada', 'NotAllowedError', 'negada']]) {
  await caso(`AR suportada mas recusada: ${nome}`, async () => {
    const p = await abrirAR({ rejeitar: erro });
    await p.waitForSelector(`[data-estado="${tela}"]`);
    if (tela === 'arfalhou') {
      await foto(p, 'arfalhou');
      assert.equal(await p.getByRole('link', { name: 'Ver na Play Store' }).getAttribute('href'), 'https://play.google.com/store/apps/details?id=com.google.ar.core');
      await p.getByRole('button', { name: 'Medir pela mira' }).click();
      await p.waitForSelector('text=Altura do celular até o piso');
    }
    assert.ok(await p.locator('#camera').isHidden());
    await p.context().close();
  });
}

await caso('AR sem dom-overlay encerra a sessão e oferece a mira', async () => {
  const p = await abrirAR({ camada: false });
  await p.waitForSelector('[data-estado="semcamada"]');
  assert.equal(await p.evaluate(() => window.__xr.sessao.vivo), false);
  await p.getByRole('button', { name: 'Medir pela mira' }).click();
  await p.waitForSelector('text=Altura do celular até o piso');
  await p.context().close();
});

await caso('preparo em 360 x 640 mostra privacidade e botão sem rolar', async () => {
  for (const suportado of [true, false]) {
    const p = await abrir(b, s.url, { viewport: { width: 360, height: 640 } }, comXR({ suportado }));
    await p.getByRole('button', { name: 'Medir com a câmera' }).click();
    for (const alvo of [p.locator('.privado'), p.locator('#abrir')]) {
      const r = await alvo.boundingBox();
      assert.ok(r.y >= 0 && r.y + r.height <= 640, JSON.stringify(r));
    }
    await foto(p, `preparo-360-${suportado ? 'ar' : 'mira'}`);
    await p.context().close();
  }
});

await b.close();
await s.fechar();
fim();
