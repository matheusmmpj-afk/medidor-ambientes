// Medir por foto, com fotos geradas por uma câmera calculada: o tamanho certo é conhecido.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { abaDe, abrir, banco, caso, chromium, destrancar, espera, fim, servir } from './base.js';
import { pintar } from '../nucleo/cena.js';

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
  return { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: comLente(u) };
}
function comLente(u) {
  const jpg = Buffer.from(u, 'base64');
  const exif = Buffer.from('ffe10034457869660000' + '49492a0008000000' + '01006987040001000000' + '1a000000' + '00000000' + '010005a4030001000000' + '0d000000' + '00000000', 'hex');
  return Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]);
}
async function aMao(p, qual) {
  await p.getByText('Prefere marcar à mão?').click();
  await p.locator('.formas label', { hasText: qual }).click();
}
async function comecar(p) {
  await p.getByRole('button', { name: 'Medir por foto' }).click();
  await aMao(p, 'Parede à mão');
  await p.waitForSelector('text=O que você já sabe o tamanho?');
}
async function enviar(p, botao = 'Escolher da galeria', desenho = gerar) {
  const arquivo = await desenho(p);
  const [escolha] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: botao }).click()]);
  await escolha.setFiles(arquivo);
  await p.waitForSelector('#tela-foto');
}
async function lugar(p, [x, y]) {
  const c = await p.locator('#tela-foto').boundingBox();
  const k = Math.min(c.width / W, c.height / H);
  return [c.x + (c.width - W * k) / 2 + x * k, c.y + (c.height - H * k) / 2 + y * k];
}
const tocar = async (p, ponto) => p.touchscreen.tap(...await lugar(p, ponto));
const leitura = (p) => p.locator('.leitura').innerText();
const guia = (p) => p.locator('.guia').innerText();

await caso('foto: só o pé-direito basta para achar a largura', async () => {
  const p = await abrir(b, s.url);
  await foto(p, 'foto-inicio');
  await comecar(p);
  await foto(p, 'foto-escolha');
  await p.getByRole('button', { name: 'Tirar foto' }).click();
  assert.match(await p.locator('.erro').first().innerText(), /pelo menos uma medida/);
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
  for (const f of FOLHA) await p.touchscreen.tap(meio[0] + (f[0] - m[0]) * k, meio[1] + (f[1] - m[1]) * k);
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

// ---------- piso: garagem com portão no fundo, calçada à esquerda e concreto à direita ----------
/** Câmera a 2,3 m do piso, girada: (x, y) no piso, z para cima. */
const chao = (x, y, z = 0) => {
  const [i, g] = [0.75, 0.35];
  const [dx, dy, dz] = [x - 2.2, y + 0.6, z - 2.3];
  const [b, w] = [-(dz * Math.cos(i) + dy * Math.sin(i)), dy * Math.cos(i) - dz * Math.sin(i)];
  return [W / 2 + (FOCO * (dx * Math.cos(g) - b * Math.sin(g))) / w, H / 2 + (FOCO * (dx * Math.sin(g) + b * Math.cos(g))) / w];
};
const CONCRETO = [[1.5, 1], [4.5, 1], [4.5, 5], [1.5, 5]].map((c) => chao(...c));
const CALCADA = [[0.4, 1], [1.5, 1], [1.5, 5], [0.4, 5]].map((c) => chao(...c));
const MURO = [chao(4.5, 5), chao(4.5, 5, 2.2)];
const PORTAO = [chao(1.7, 5), chao(4.2, 5)];
/** Troca só as duas redes por máscaras e profundidade calculadas; o resto do caminho é o de verdade. */
async function semRedes(texto = '') {
  const cena = await readFile(new URL('../nucleo/cena.js', import.meta.url), 'utf8');
  s.trocas.set('app/ia/redes.js', `${cena}
    const pronta = fabricar();
    export const contornar = async () => { ${texto} return pronta; };
    export const profundidade = async () => pronta.prof;`);
}
const centroDe = (q) => [0, 1].map((k) => q.reduce((t, c) => t + c[k], 0) / 4);
const pronto = (p) => p.waitForSelector('.guia:has-text("Toque numa medida que você sabe")', { timeout: 40000 });

await caso('automático: reconhece, um toque e um valor dão todas as áreas; tira, ajusta, salva e volta', async () => {
  await semRedes();
  const p = await abrir(b, s.url);
  await p.getByRole('button', { name: 'Medir por foto' }).click();
  await foto(p, 'auto-inicio');
  await enviar(p, 'Escolher da galeria', gerarGaragem);
  await pronto(p);
  await foto(p, 'auto-achou');
  // sem valor a fita fica enrolada e não deixa salvar
  const salvar = p.getByRole('button', { name: 'Salvar' });
  assert.match(await p.locator('.fita').innerText(), /Falta uma medida/);
  assert.equal(await salvar.getAttribute('aria-disabled'), 'true');
  await salvar.click({ force: true });
  assert.equal(await p.locator('#tela-foto').count(), 1, 'sem valor não salva');
  const meio = ([a, c]) => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  await tocar(p, meio(PORTAO));
  await p.waitForSelector('#folha[open] h2:has-text("Largura")');
  await p.getByRole('button', { name: 'Usar esta medida' }).click();
  assert.match(await p.locator('#folha .erro').innerText(), /em metros/);
  await p.getByLabel('Valor real (m)').fill('2,5');
  await p.getByRole('button', { name: 'Usar esta medida' }).click();
  await foto(p, 'auto-areas');
  assert.match(await leitura(p), /^Total: 16,[2-7]\sm², pode errar/);
  // com valor, o número grande é a soma do que está escrito na lista
  const numero = (t) => Number(t.replace(',', '.').match(/[\d.]+/)[0]);
  const partes = (await p.locator('.itens [aria-pressed="true"] .vl').allInnerTexts()).map(numero);
  assert.equal(partes.length, 2);
  perto(numero(await p.locator('.fita .valor').innerText()), partes[0] + partes[1], 1e-9, 'a conta à vista fecha');
  assert.match(await p.locator('.fita .margem').innerText(), /^de piso, pode errar uns/);
  assert.equal(await salvar.getAttribute('aria-disabled'), null);
  // tocar na área: nome e fora da conta
  await tocar(p, centroDe(CALCADA)); // a placa da área
  assert.match(await p.locator('#folha').innerText(), /Lados: \d,\d\d\sm(, \d,\d\d\sm){3,}/, 'a folha lista os lados');
  await p.getByLabel('Contar e salvar esta área').uncheck();
  await p.getByRole('button', { name: 'Pronto' }).click();
  assert.match(await leitura(p), /^Piso 1: (12,\d|11,[89])\sm²/);
  // valor errado noutra medida é percebido, e tirar conserta
  await tocar(p, chao(4.5, 5, 1.1));
  assert.match(await p.locator('#folha').innerText(), /Pela foto: 2,[12]\d\sm/);
  await p.getByLabel('Valor real (m)').fill('4');
  await p.getByRole('button', { name: 'Usar esta medida' }).click();
  assert.match(await guia(p), /não combinam/);
  await tocar(p, chao(4.5, 5, 1.1));
  await p.getByRole('button', { name: 'Tirar este valor' }).click();
  assert.match(await guia(p), /Áreas calculadas/);
  // acertar o contorno arrastando um canto
  await tocar(p, centroDe(CONCRETO));
  await p.getByLabel('Nome').fill('Concreto');
  await p.getByRole('button', { name: 'Pronto' }).click();
  await tocar(p, centroDe(CONCRETO));
  await p.getByRole('button', { name: 'Acertar o contorno' }).click();
  const [x, y] = await lugar(p, chao(4.5, 1));
  const [x2, y2] = await lugar(p, chao(4.5, 2));
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x2, y2, { steps: 5 });
  await foto(p, 'auto-ajuste');
  await p.mouse.up();
  await p.getByRole('button', { name: 'Pronto' }).click();
  assert.match(await leitura(p), /^Concreto: 10,\d\sm²/);
  await p.getByRole('button', { name: 'Salvar' }).click();
  await p.waitForSelector('#desenho svg');
  let r = (await banco(p)).ambientes;
  assert.deepEqual(r.map((a) => [a.nome, a.tipo, a.metodo]), [['Concreto', 'area', 'foto']]);
  // muda de ideia: volta à mesma foto, sem reler, e conta a calçada e o muro também
  await p.evaluate(() => { location.hash = '#/'; });
  await p.getByRole('button', { name: 'Medir por foto' }).click();
  await p.getByRole('button', { name: 'Voltar a ela' }).click();
  await p.locator('.itens button', { hasText: 'Piso 2' }).click();
  await p.locator('.itens button', { hasText: 'Parede' }).first().click();
  await p.getByRole('button', { name: 'Salvar' }).click();
  await p.waitForSelector('text=3 áreas salvas');
  await p.waitForSelector('.prancha a >> nth=2');
  r = (await banco(p)).ambientes;
  assert.deepEqual(r.map((a) => a.tipo).sort(), ['area', 'area', 'parede']);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('automático: marcar à mão aproveita o que foi achado; nada reconhecido, falha e rede avisam', async () => {
  await semRedes();
  const p = await abrir(b, s.url, { viewport: { width: 360, height: 640 } });
  await p.getByRole('button', { name: 'Medir por foto' }).click();
  await enviar(p, 'Tirar foto', gerarGaragem);
  await pronto(p);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
  await tocar(p, [(PORTAO[0][0] + PORTAO[1][0]) / 2, (PORTAO[0][1] + PORTAO[1][1]) / 2]);
  await p.getByLabel('Valor real (m)').fill('2,5');
  await p.getByRole('button', { name: 'Usar esta medida' }).click();
  await foto(p, 'auto-360');
  await p.getByRole('button', { name: 'Mais opções' }).click();
  await p.getByRole('button', { name: 'Marcar à mão' }).click();
  await p.getByRole('button', { name: 'Medir áreas' }).click();
  assert.match(await leitura(p), /Total: 16,\d\sm²/);
  assert.deepEqual(p.erros, []);
  await p.context().close();

  for (const [texto, recado] of [['return { ...pronta, mascaras: [] };', /Não achei o que medir/], ["throw new Error('memória');", /Não consegui ler esta foto/]]) {
    await semRedes(texto);
    const o = await abrir(b, s.url);
    await o.getByRole('button', { name: 'Medir por foto' }).click();
    await enviar(o, 'Tirar foto', gerarGaragem);
    await o.waitForSelector('.guia b:has-text("Não")', { timeout: 40000 });
    assert.match(await guia(o), recado);
    await o.context().close();
  }
  s.trocas.set('ia/sam-ver.onnx', 'cortado');
  const o = await abrir(b, s.url);
  await o.getByRole('button', { name: 'Medir por foto' }).click();
  await enviar(o, 'Tirar foto', gerarGaragem);
  await o.waitForSelector('.guia:has-text("Não consegui baixar")', { timeout: 40000 });
  s.trocas.delete('ia/sam-ver.onnx');
  await semRedes();
  await o.getByRole('button', { name: 'Marcar à mão' }).waitFor();
  await o.getByRole('button', { name: 'Voltar e trocar de foto' }).click();
  await o.waitForSelector('text=Prefere marcar à mão?');
  assert.deepEqual(o.erros, []);
  await o.context().close();
});
async function gerarGaragem(p) {
  const u = await p.evaluate(([w, h, areas]) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = c.getContext('2d');
    g.fillStyle = '#d9d2c4'; g.fillRect(0, 0, w, h);
    areas.forEach((q, i) => { g.beginPath(); q.forEach((v) => g.lineTo(...v)); g.closePath(); g.fillStyle = ['#8a8d92', '#6b625c', '#b9c0c4'][i]; g.fill(); });
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  }, [W, H, [CONCRETO, CALCADA, [chao(1.7, 5), chao(4.2, 5), chao(4.2, 5, 2), chao(1.7, 5, 2)]]]);
  return { name: 'g.jpg', mimeType: 'image/jpeg', buffer: comLente(u) };
}
async function medida(p, nome, [a, c], valor) {
  await p.getByRole('button', { name: 'Adicionar medida' }).click();
  await p.locator('#folha').getByRole('button', { name: nome }).click();
  await tocar(p, a); await tocar(p, c);
  if (valor == null) await p.getByRole('button', { name: /usar só como prumo/ }).click();
  else { await p.getByLabel('Medida real (m)').fill(valor); await p.getByRole('button', { name: 'Usar esta medida' }).click(); }
}

/** A mesma garagem com o piso manchado: tem o que encaixar. */
async function gerarManchada(p) {
  const { luz, largura, altura } = pintar(0);
  const u = await p.evaluate(([b64, l, a, w, h]) => {
    const dados = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const [m, c] = [0, 0].map(() => document.createElement('canvas'));
    m.width = l; m.height = a; c.width = w; c.height = h;
    const i = m.getContext('2d').createImageData(l, a);
    dados.forEach((v, k) => i.data.set([v, v, v, 255], k * 4));
    m.getContext('2d').putImageData(i, 0, 0);
    c.getContext('2d').drawImage(m, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  }, [Buffer.from(luz).toString('base64'), largura, altura, W, H]);
  return { name: 'm.jpg', mimeType: 'image/jpeg', buffer: comLente(u) };
}
async function primeira(p) {
  await p.getByRole('button', { name: 'Medir por foto' }).click();
  await enviar(p, 'Escolher da galeria', gerarManchada);
  await pronto(p);
}
async function outra(p, ...desenhos) {
  await p.getByRole('button', { name: 'Pôr mais fotos' }).click();
  const arquivo = await Promise.all(desenhos.map((d) => d(p)));
  const [e] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#folha').getByRole('button', { name: 'Escolher da galeria' }).click()]);
  await e.setFiles(arquivo);
}
const juntas = (p, quantas = 2) => p.waitForSelector(`#torrada:has-text("${quantas} fotos juntas.")`, { timeout: 40000 });
const verFoto = (p, i) => p.getByRole('button', { name: new RegExp(`^Foto ${i} de`) }).click();

await caso('duas fotos: juntam sozinhas, um valor vale para as duas, 3D e salvar', async () => {
  await semRedes();
  const p = await abrir(b, s.url);
  await primeira(p);
  await outra(p, gerarManchada);
  await juntas(p);
  await p.getByRole('button', { name: '3D', exact: true }).click();
  assert.match(await guia(p), /Vale para todas/);
  await p.getByRole('button', { name: 'Fotos', exact: true }).click();
  await verFoto(p, 2);
  await tocar(p, [(PORTAO[0][0] + PORTAO[1][0]) / 2, (PORTAO[0][1] + PORTAO[1][1]) / 2]);
  await p.getByLabel('Valor real (m)').fill('2,5');
  await p.getByRole('button', { name: 'Usar esta medida' }).click();
  const total = await leitura(p);
  assert.match(total, /^Total: 16,[2-7]\sm²/); // o mesmo piso não conta duas vezes
  await verFoto(p, 1);
  assert.equal(await leitura(p), total);
  await tocar(p, centroDe(CALCADA));
  await p.getByLabel('Contar e salvar esta área').uncheck();
  await p.getByRole('button', { name: 'Pronto' }).click();
  await p.getByRole('button', { name: '3D', exact: true }).click();
  // a lista fica recolhida no 3D e abre no puxador
  const puxador = p.locator('.puxador');
  assert.equal(await puxador.getAttribute('aria-expanded'), 'false');
  assert.equal(await p.locator('.itens').isVisible(), false);
  await puxador.click();
  assert.equal(await puxador.getAttribute('aria-expanded'), 'true');
  assert.equal(await p.locator('.itens').isVisible(), true);
  await puxador.click();
  const antes = await p.locator('#tela-3d').screenshot();
  const c = await p.locator('#tela-3d').boundingBox();
  await p.mouse.move(c.x + 60, c.y + 60); await p.mouse.down(); await p.mouse.move(c.x + 200, c.y + 40, { steps: 4 }); await p.mouse.up();
  assert.ok(!antes.equals(await p.locator('#tela-3d').screenshot()), 'arrastar gira');
  assert.equal(await p.locator('#folha[open]').count(), 0, 'girar não abre nada');
  await foto(p, 'duas-3d');
  await p.locator('#tela-3d').focus();
  await p.keyboard.press('ArrowLeft');
  await p.getByRole('button', { name: 'Salvar' }).click();
  await p.waitForSelector('#desenho svg');
  const r = (await banco(p)).ambientes;
  assert.equal(r.length, 1);
  const xs = r[0].cantos.map((q) => q.x); const ys = r[0].cantos.map((q) => q.y);
  assert.ok(r[0].cantos.length >= 4 && Math.max(...xs) > 2.5 && Math.max(...ys) > 2.5);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('dedo: a folha aberta pelo toque continua aberta, na foto, no 3D e na planta; tocar fora fecha', async () => {
  await semRedes();
  const p = await abrir(b, s.url);
  await primeira(p);
  const folha = p.locator('#folha[open]');
  // o clique do próprio toque chega depois do pointerup: espera por ele antes de olhar
  const abre = async (x, y, qual) => {
    await p.touchscreen.tap(x, y);
    await espera(400);
    assert.equal(await folha.count(), 1, `${qual}: a folha fechou sozinha`);
  };
  const fora = async (qual) => {
    await p.touchscreen.tap(195, 20);
    await espera(400);
    assert.equal(await folha.count(), 0, `${qual}: tocar fora fecha`);
  };
  await abre(...await lugar(p, chao(4.5, 5, 1.1)), 'altura do muro');
  await fora('foto');
  await abre(...await lugar(p, [(PORTAO[0][0] + PORTAO[1][0]) / 2, (PORTAO[0][1] + PORTAO[1][1]) / 2]), 'largura do portão');
  await p.getByLabel('Valor real (m)').fill('2,5');
  await p.getByRole('button', { name: 'Usar esta medida' }).tap();
  await p.getByRole('button', { name: '3D', exact: true }).tap();
  const c = await p.locator('#tela-3d').boundingBox();
  await abre(c.x + c.width / 2, c.y + c.height / 2, 'área no 3D');
  await fora('3D');
  await p.getByRole('button', { name: 'Salvar' }).tap();
  const cantos = p.locator('#desenho [data-canto]');
  await p.locator('.prancha a').first().tap(); // duas áreas salvas: vai para o início
  await p.waitForSelector('#desenho svg');
  await espera(400); // a planta se redesenha ao acertar o tamanho
  await destrancar(p);
  const q = await cantos.first().boundingBox();
  await abre(q.x + q.width / 2, q.y + q.height / 2, 'canto da planta');
  await fora('planta');
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('várias fotos de uma vez: junta sozinho, avisa a que não encaixou, e tirar qualquer uma mantém as outras', async () => {
  await semRedes();
  const p = await abrir(b, s.url, { viewport: { width: 360, height: 640 } });
  await p.getByRole('button', { name: 'Medir por foto' }).tap();
  const arquivos = [await gerarGaragem(p), await gerarManchada(p), await gerarManchada(p), { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nada') }, await gerarManchada(p)];
  const [e] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Escolher da galeria' }).tap()]);
  assert.equal(e.isMultiple(), true);
  await e.setFiles(arquivos);
  await p.waitForSelector('.guia b:has-text("Reconhecendo a foto 2 de 4")', { timeout: 40000 });
  await foto(p, 'varias-lendo-360');
  // a primeira é a lisa, que não combina com nenhuma: as outras se juntam sem ela
  await p.waitForSelector('#torrada:has-text("3 de 4 fotos juntas")', { timeout: 40000 });
  const fotos = p.locator('.tira button');
  assert.equal(await fotos.count(), 4);
  assert.match(await fotos.first().getAttribute('aria-label'), /ficou de fora/);
  assert.equal(await p.locator('.tira .fora').count(), 1);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
  await foto(p, 'varias-360');
  await tocar(p, [(PORTAO[0][0] + PORTAO[1][0]) / 2, (PORTAO[0][1] + PORTAO[1][1]) / 2]);
  await p.getByLabel('Valor real (m)').fill('2,5');
  await p.getByRole('button', { name: 'Usar esta medida' }).tap();
  const total = await leitura(p);
  assert.match(total, /^Total: 16,[2-7]\sm²/, 'o mesmo piso em três fotos conta uma vez');
  await verFoto(p, 4);
  assert.equal(await leitura(p), total, 'o valor vale em todas');
  // tirar a que segurava o desenho comum não desmancha as outras
  const tirar = async (i) => {
    await verFoto(p, i);
    if (await p.getByRole('button', { name: 'Remover foto' }).isVisible()) { await p.getByRole('button', { name: 'Remover foto' }).tap(); return; }
    await p.getByRole('button', { name: 'Mais opções' }).tap();
    await p.getByRole('button', { name: 'Remover esta foto' }).tap();
    await p.locator('#folha').getByRole('button', { name: 'Remover foto' }).tap();
  };
  await tirar(1);
  await p.waitForFunction(() => document.querySelectorAll('.tira button').length === 3);
  assert.equal(await p.locator('.tira .fora').count(), 0);
  await verFoto(p, 3);
  await tocar(p, chao(4.5, 5, 1.1));
  await p.getByLabel('Valor real (m)').fill('2,2');
  await p.getByRole('button', { name: 'Usar esta medida' }).tap();
  await tirar(1); // leva embora o 2,5; o 2,2 da outra foto continua valendo
  await p.waitForFunction(() => document.querySelectorAll('.tira button').length === 2);
  assert.match(await leitura(p), /^Total: 1[567],\d\sm²/);
  await p.getByRole('button', { name: 'Salvar' }).tap();
  await p.waitForSelector('.prancha a >> nth=1');
  assert.equal((await banco(p)).ambientes.length, 2);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('camadas: esconder tira da foto e do 3D, não recebe toque e não muda a conta', async () => {
  await semRedes();
  const p = await abrir(b, s.url, { viewport: { width: 360, height: 640 } });
  await primeira(p);
  const chave = async (nome) => {
    await p.getByRole('button', { name: /^Camadas/ }).tap();
    await p.locator('#folha').getByRole('switch', { name: nome }).tap();
    await p.locator('#folha').getByRole('button', { name: 'Pronto' }).tap();
    await espera(400);
  };
  const muro = await lugar(p, chao(4.5, 5, 1.1));
  await chave('Medidas');
  assert.match(await guia(p), /Medidas escondidas/, 'sem valor e sem medida à vista, diz o que fazer');
  await chave('Medidas');
  assert.match(await guia(p), /Toque numa medida/);
  await tocar(p, [(PORTAO[0][0] + PORTAO[1][0]) / 2, (PORTAO[0][1] + PORTAO[1][1]) / 2]);
  await p.getByLabel('Valor real (m)').fill('2,5');
  await p.getByRole('button', { name: 'Usar esta medida' }).tap();
  const total = await leitura(p);
  const ver = async (id) => { await espera(300); return p.locator(id).screenshot(); };
  const comParede = await ver('#tela-foto');
  await chave('Paredes');
  assert.ok(!comParede.equals(await ver('#tela-foto')), 'a foto muda');
  assert.equal(await p.getByRole('button', { name: 'Camadas, 1 escondida' }).count(), 1);
  await p.touchscreen.tap(...muro);
  await espera(400);
  assert.equal(await p.locator('#folha[open]').count(), 0, 'parede escondida não recebe toque');
  assert.equal(await leitura(p), total);
  // vale também no 3D, e religar devolve o desenho de antes
  await p.getByRole('button', { name: '3D', exact: true }).tap();
  const sem = await ver('#tela-3d');
  await chave('Paredes');
  const com = await ver('#tela-3d');
  assert.ok(!sem.equals(com), 'o 3D muda');
  await chave('Medidas');
  assert.ok(!com.equals(await ver('#tela-3d')), 'as medidas somem do 3D');
  await chave('Medidas');
  assert.ok(com.equals(await ver('#tela-3d')), 'religar devolve o mesmo desenho');
  await chave('Pisos');
  await chave('Paredes');
  assert.equal(await leitura(p), total);
  // contar uma parede escondida mostra as paredes de novo
  await p.getByRole('button', { name: 'Foto', exact: true }).tap();
  await p.locator('.itens button', { hasText: 'Parede' }).first().tap();
  assert.equal(await p.getByRole('button', { name: 'Camadas, 1 escondida' }).count(), 1);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('duas fotos: sem marcas para encaixar, a pessoa mostra dois pontos; dá para desistir', async () => {
  await semRedes();
  const p = await abrir(b, s.url, { viewport: { width: 360, height: 640 } });
  await primeira(p);
  await outra(p, gerarGaragem);
  await p.waitForSelector('.guia b:has-text("Esta foto não encaixou")', { timeout: 40000 });
  await foto(p, 'duas-fora-360');
  await p.getByRole('button', { name: 'Mostrar pontos' }).click();
  await foto(p, 'duas-ponto-360');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
  const seguir = p.getByRole('button', { name: 'Próximo' });
  assert.equal(await seguir.getAttribute('aria-disabled'), 'true');
  for (const ponto of [chao(1.5, 1.5), chao(4.2, 4)]) for (const qual of [1, 2]) {
    await p.waitForSelector(`.guia b:has-text("${qual === 1 ? 'Ponto' : 'na outra foto'}")`);
    await tocar(p, ponto);
    await seguir.click();
  }
  await juntas(p);
  await verFoto(p, 2);
  await p.getByRole('button', { name: 'Mais opções' }).click();
  await p.getByRole('button', { name: 'Remover esta foto' }).click();
  await p.locator('#folha').getByRole('button', { name: 'Remover foto' }).click();
  await pronto(p);
  assert.equal(await p.locator('.tira').isVisible(), false, 'sozinha de novo');
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('piso: altura do muro e largura do portão medem só o concreto; depois tudo', async () => {
  const p = await abrir(b, s.url);
  await p.getByRole('button', { name: 'Medir por foto' }).click();
  await aMao(p, 'Piso à mão');
  await foto(p, 'piso-escolha');
  await enviar(p, 'Escolher da galeria', gerarGaragem);
  await tocar(p, MURO[0]); // sem escolher o quê: orienta em vez de marcar
  await p.waitForSelector('text=Toque primeiro em Adicionar medida');
  await p.getByRole('button', { name: 'Adicionar medida' }).click();
  await foto(p, 'piso-opcoes');
  await p.getByRole('button', { name: 'Cancelar' }).click();
  await medida(p, 'Altura do muro', MURO, '2,20');
  assert.match(await guia(p), /Marque também uma medida no piso/);
  await medida(p, 'Largura do portão', PORTAO, '2,5');
  assert.match(await guia(p), /Pronto para medir/);
  await foto(p, 'piso-sei');
  await p.getByRole('button', { name: 'Medir áreas' }).click();
  for (const c of CONCRETO) await tocar(p, c);
  assert.match(await leitura(p), /^Área 1: 1[12],\d\sm², pode errar uns/);
  // nome e segunda área
  await p.locator('.itens button').first().click();
  await p.getByRole('button', { name: 'Concreto' }).click();
  await p.getByRole('button', { name: 'Salvar' }).click();
  await p.getByRole('button', { name: 'Outra área' }).click();
  for (const c of CALCADA) await tocar(p, c);
  assert.match(await leitura(p), /Área 2: 4,\d\sm².*Total: 16,\d\sm²/);
  await foto(p, 'piso-areas');
  // muda de ideia: a calçada não entra
  await p.locator('.itens button').nth(1).click();
  await p.getByLabel('Contar e salvar esta área').uncheck();
  await p.getByRole('button', { name: 'Salvar' }).click();
  assert.doesNotMatch(await leitura(p), /Total/);
  await p.getByRole('button', { name: 'Concluir' }).click();
  await p.waitForSelector('#desenho svg');
  let r = (await banco(p)).ambientes;
  assert.deepEqual(r.map((a) => [a.nome, a.tipo, a.metodo]), [['Concreto', 'area', 'foto']]);
  perto(r[0].cantos[1].x, 3, 0.06, 'largura'); perto(r[0].cantos[2].y, 4, 0.08, 'comprimento');
  // muda de novo: volta à foto e inclui a calçada, sem duplicar o concreto
  await p.evaluate(() => { location.hash = '#/'; });
  await p.getByRole('button', { name: 'Medir por foto' }).click();
  await p.getByRole('button', { name: 'Voltar a ela' }).click();
  await p.getByRole('button', { name: '1. O que eu sei' }).click();
  await medida(p, 'Largura da calçada', [CALCADA[0], CALCADA[1]], '1,1');
  await p.getByRole('button', { name: 'Medir áreas' }).click();
  await p.locator('.itens button').nth(1).click();
  await p.getByLabel('Contar e salvar esta área').check();
  await p.getByRole('button', { name: 'Salvar' }).click();
  await p.getByRole('button', { name: 'Concluir' }).click();
  await p.waitForSelector('text=2 áreas salvas');
  await p.waitForSelector('.prancha a >> nth=1');
  r = (await banco(p)).ambientes;
  assert.equal(r.length, 2);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('piso: medida errada é apontada, editar conserta, desfazer e margem grande avisa', async () => {
  const p = await abrir(b, s.url, { viewport: { width: 360, height: 640 } });
  await p.getByRole('button', { name: 'Medir por foto' }).click();
  await aMao(p, 'Piso à mão');
  await enviar(p, 'Tirar foto', gerarGaragem);
  await medida(p, 'Largura do portão', PORTAO, '2,5');
  assert.match(await guia(p), /Marque também uma altura/);
  await p.getByRole('button', { name: 'Medir áreas' }).click();
  for (const c of CONCRETO) await tocar(p, c);
  assert.match(await guia(p), /Margem de erro grande/);
  await p.getByRole('button', { name: 'Concluir' }).click();
  await p.waitForSelector('text=Salvar mesmo assim?');
  await p.getByRole('button', { name: 'Cancelar' }).click();
  await p.getByRole('button', { name: '1. O que eu sei' }).click();
  await medida(p, 'Altura do muro', MURO, '2,2');
  await medida(p, 'Largura da calçada', [CALCADA[0], CALCADA[1]], '2,1');
  assert.match(await guia(p), /não combinam/);
  assert.equal(await p.locator('.itens .ruim').count(), 0, 'com três medidas não acusa nenhuma');
  await foto(p, 'piso-ruim-360');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
  await p.locator('.itens button', { hasText: 'calçada' }).click();
  await p.getByLabel('Medida real (m)').fill('1,1');
  await p.getByRole('button', { name: 'Usar esta medida' }).click();
  assert.match(await guia(p), /Pronto para medir/);
  await p.getByRole('button', { name: 'Desfazer ponto' }).click();
  assert.equal(await p.locator('.itens button').count(), 2);
  await medida(p, 'Outra altura', [chao(1.7, 5), chao(1.7, 5, 1.8)], null);
  assert.match(await p.locator('.itens').innerText(), /só o prumo/);
  await p.getByRole('button', { name: 'Medir áreas' }).click();
  await p.locator('.itens button').first().click();
  await p.getByLabel(/4 cantos são de 90/).check();
  await p.getByRole('button', { name: 'Salvar' }).click();
  assert.match(await leitura(p), /Área 1: 12,\d|Área 1: 11,[89]/);
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await b.close();
await s.fechar();
fim();
