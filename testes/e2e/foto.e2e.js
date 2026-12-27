// Medir por foto, com fotos geradas por uma câmera calculada: o tamanho certo é conhecido.
import assert from 'node:assert/strict';
import { abaDe, abrir, banco, caso, chromium, espera, fim, servir } from './base.js';

const s = await servir();
const b = await chromium.launch();
const [W, H, FOCO] = [1500, 2000, 750]; // equivale a uma lente de 13 mm (0,5x)
const foto = async (p, nome) => { if (process.env.PRINTS) await p.screenshot({ path: `${process.env.PRINTS}/${nome}.png` }); };
const perto = (a, c, tol, que) => assert.ok(Math.abs(a - c) <= tol, `${que}: ${a}, esperado ${c}`);

/** Parede vista de lado: gira em torno da vertical. (x, y) em metros, y para cima. */
const G = 0.35;
const naFoto = (x, y) => {
  const [dx, dy] = [x - 1.5, y - 1.3];
  const z = 2.6 + dx * Math.sin(G);
  return [W / 2 + (FOCO * dx * Math.cos(G)) / z, H / 2 - (FOCO * dy) / z];
};
const caixa = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map((c) => naFoto(...c));
const PAREDE = caixa(0, 0, 3.2, 2.6);
const FOLHA = caixa(1.2, 1.2, 0.297, 0.21);

/** JPEG com a lente gravada, como o celular faz. */
async function gerar(p) {
  const u = await p.evaluate(([w, h, parede, folha]) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = c.getContext('2d');
    g.fillStyle = '#6d6a63'; g.fillRect(0, 0, w, h);
    for (const [q, cor] of [[parede, '#d9d2c4'], [folha, '#ffffff']]) {
      g.beginPath(); q.forEach((v) => g.lineTo(...v)); g.closePath(); g.fillStyle = cor; g.fill(); g.stroke();
    }
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  }, [W, H, PAREDE, FOLHA]);
  const jpg = Buffer.from(u, 'base64');
  const exif = Buffer.from('ffe10034457869660000' + '49492a0008000000' + '01006987040001000000' + '1a000000' + '00000000' + '010005a4030001000000' + '0d000000' + '00000000', 'hex');
  return { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]) };
}
async function comecar(p) {
  await p.getByRole('button', { name: 'Medir por foto' }).click();
  await p.waitForSelector('text=O que você já sabe o tamanho?');
}
async function enviar(p, botao = 'Escolher da galeria') {
  const arquivo = await gerar(p);
  const [escolha] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: botao }).click()]);
  await escolha.setFiles(arquivo);
  await p.waitForSelector('#tela-foto');
}
async function lugar(p, [x, y]) {
  const c = await p.locator('#tela-foto').boundingBox();
  const k = Math.min(c.width / W, c.height / H);
  return [c.x + (c.width - W * k) / 2 + x * k, c.y + (c.height - H * k) / 2 + y * k];
}
const tocar = async (p, ponto) => p.mouse.click(...await lugar(p, ponto));
const guia = (p) => p.locator('.guia').innerText();

await caso('foto: só o pé-direito basta para achar a largura', async () => {
  const p = await abrir(b, s.url);
  await foto(p, 'foto-inicio');
  await comecar(p);
  await foto(p, 'foto-escolha');
  await p.getByRole('button', { name: 'Tirar foto' }).click();
  assert.match(await p.locator('.erro').innerText(), /pelo menos uma medida/);
  await p.getByLabel('Altura, pé-direito (m)').fill('2,60');
  await enviar(p);
  for (const c of [PAREDE[2], PAREDE[0], PAREDE[3], PAREDE[1]]) await tocar(p, c); // em qualquer ordem
  assert.match(await guia(p), /Pronto/);
  await foto(p, 'foto-lado');
  assert.match(await p.locator('.leitura').innerText(), /^Largura: 3,[12]\d\sm\. Pode errar uns \d+\scm/);
  await p.getByRole('button', { name: 'Concluir' }).click();
  await p.waitForSelector('#desenho svg');
  const [a] = (await banco(p)).ambientes;
  assert.equal(a.metodo, 'foto'); assert.equal(a.tipo, 'parede'); assert.ok(a.margem > 0);
  perto(a.cantos[1].x, 3.2, 0.05, 'largura'); perto(a.cantos[2].y, 2.6, 0.001, 'altura');
  await p.getByLabel('Nome').fill('Parede');
  await p.getByRole('button', { name: 'Salvar' }).click();
  await abaDe(p, 'Medidas');
  assert.match(await p.locator('#faixa').innerText(), /Faixa provável/);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('foto: folha A4, segurar com lupa, arrastar, desfazer e contorno', async () => {
  const p = await abrir(b, s.url);
  await comecar(p);
  await p.locator('.formas label', { hasText: 'Folha A4' }).click();
  await enviar(p, 'Tirar foto');
  // segurar mostra a lupa; arrastar leva o ponto; soltar marca
  const [x, y] = await lugar(p, FOLHA[0]);
  await p.mouse.move(x + 25, y + 15);
  await p.mouse.down();
  await espera(300);
  await p.mouse.move(x, y, { steps: 4 });
  await foto(p, 'foto-lupa');
  await p.mouse.up();
  assert.match(await guia(p), /Canto 2 de 4/);
  await p.getByRole('button', { name: 'Desfazer ponto' }).click();
  assert.match(await guia(p), /Canto 1 de 4/);
  // a folha é pequena demais para tocar os 4 cantos sem ampliar: amplia em volta dela
  const d = await p.context().newCDPSession(p);
  const meio = await lugar(p, [(FOLHA[0][0] + FOLHA[2][0]) / 2, (FOLHA[0][1] + FOLHA[2][1]) / 2]);
  const dedos = (r) => [{ x: meio[0] - r, y: meio[1], id: 0 }, { x: meio[0] + r, y: meio[1], id: 1 }];
  await d.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: dedos(20) });
  for (const r of [40, 70, 100]) await d.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: dedos(r) });
  await d.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.match(await guia(p), /Canto 1 de 4/, 'pinça não marca ponto');
  const c = await p.locator('#tela-foto').boundingBox();
  const k = Math.min(c.width / W, c.height / H) * 5;
  const m = [(FOLHA[0][0] + FOLHA[2][0]) / 2, (FOLHA[0][1] + FOLHA[2][1]) / 2];
  for (const f of FOLHA) await p.mouse.click(meio[0] + (f[0] - m[0]) * k, meio[1] + (f[1] - m[1]) * k);
  assert.match(await guia(p), /Os lados estão certos/);
  await foto(p, 'foto-folha');
  await p.getByRole('button', { name: 'Usar esta referência' }).click();
  await d.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: dedos(150) });
  for (const r of [100, 50, 15]) await d.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: dedos(r) });
  await d.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  for (const q of PAREDE) await tocar(p, q);
  await foto(p, 'foto-contorno');
  await p.getByRole('button', { name: 'Concluir' }).click();
  await p.waitForSelector('#desenho svg');
  const [a] = (await banco(p)).ambientes;
  perto(a.cantos[1].x, 3.2, Math.max(0.1, a.margem * 2), 'largura');
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('foto: arquivo ruim avisa; sair com pontos confirma; 360 px sem passar da largura', async () => {
  const p = await abrir(b, s.url, { viewport: { width: 360, height: 640 } });
  await comecar(p);
  await foto(p, 'foto-escolha-360');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
  await p.getByLabel('Largura (m)').fill('3,2');
  const [e] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Escolher da galeria' }).click()]);
  await e.setFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nada') });
  await p.waitForSelector('.erro:has-text("Não consegui abrir")');
  await enviar(p);
  await tocar(p, PAREDE[0]);
  await p.getByRole('button', { name: 'Voltar e trocar de foto' }).click();
  await p.getByRole('button', { name: 'Trocar de foto', exact: true }).click();
  await p.waitForSelector('text=O que você já sabe o tamanho?');
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await b.close();
await s.fechar();
fim();
