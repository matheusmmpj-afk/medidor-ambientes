// Projetos, digitação, planta, medidas, materiais, exportação, cópia, falha de gravação e offline.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFile, readdir } from 'node:fs/promises';
import { abaDe, abrir, banco, caso, chromium, criarManual, destrancar, espera, fim, servir } from './base.js';

const PRINTS = process.env.PRINTS;
const s = await servir();
const b = await chromium.launch();
const foto = (p, n) => (PRINTS ? p.screenshot({ path: `${PRINTS}/${n}.png` }) : null);
const perto = (a, e, tol, o) => assert.ok(Math.abs(a - e) <= tol, `${o}: ${a}, esperado ${e} ± ${tol}`);
const texto = (p, sel) => p.locator(sel).innerText().then((t) => t.replace(/\s+/g, ' ').trim());
const gravado = async (p) => { await espera(400); return (await banco(p)).ambientes; };
const semErros = (p) => assert.deepEqual(p.erros, []);

async function arrastar(p, alvo, dx, dy, antesDeSoltar) {
  const r = await alvo.boundingBox();
  const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
  await p.mouse.move(x, y);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++) await p.mouse.move(x + (dx * i) / 6, y + (dy * i) / 6);
  await antesDeSoltar?.();
  await p.mouse.up();
}
/** Nenhum texto da planta encosta em outro, sai do desenho ou é cortado. */
async function semSobreposicao(p, nome) {
  const batidas = await p.evaluate(() => {
    const caixas = [...document.querySelectorAll('#desenho .etiqueta, #desenho .numero, #desenho .area, #desenho .legenda-cotas')].map((e) => ({ t: e.textContent, r: e.getBoundingClientRect() }));
    const d = document.querySelector('#desenho').getBoundingClientRect();
    const ruins = caixas.filter(({ r }) => r.left < d.left - 1 || r.right > d.right + 1 || r.top < d.top - 1 || r.bottom > d.bottom + 1).map((c) => `fora: ${c.t}`);
    caixas.forEach((a, i) => caixas.slice(i + 1).forEach((c) => {
      // Caixas giradas têm retângulo externo maior; só as paralelas aos eixos são comparáveis.
      if (Math.min(a.r.right, c.r.right) - Math.max(a.r.left, c.r.left) > 1 && Math.min(a.r.bottom, c.r.bottom) - Math.max(a.r.top, c.r.top) > 1) ruins.push(`${a.t} x ${c.t}`);
    }));
    return ruins;
  });
  assert.deepEqual(batidas, [], nome);
}

await caso('fluxo manual: criar, conferir medidas e recarregar', async () => {
  const p = await abrir(b, s.url);
  await foto(p, 'vazio');
  await criarManual(p, { largura: '3,5', comprimento: '4.20', alto: '2,60', nome: 'Quarto <b>1</b>' });
  assert.equal(await p.locator('h1').innerText(), 'Quarto <b>1</b>', 'o texto entra como texto');
  assert.equal(await p.locator('h1 b').count(), 0);
  await abaDe(p, 'Medidas');
  assert.equal(await texto(p, '#area'), '14,7 m²');
  const t = await texto(p, '.linhas');
  assert.match(t, /Perímetro 15,40 m/);
  assert.match(t, /Parede para pintar.*40,0 m²/);
  await p.locator('#obs').fill('mancha <script> abaixo da janela');
  await espera(400);
  await p.reload();
  await p.waitForSelector('#obs');
  assert.equal(await p.locator('#obs').inputValue(), 'mancha <script> abaixo da janela');
  assert.equal(await texto(p, '#area'), '14,7 m²');
  semErros(p);
  await p.context().close();
});

await caso('digitação recusa texto, zero e vírgula esquecida', async () => {
  const p = await abrir(b, s.url);
  await p.getByRole('link', { name: 'Digitar as medidas' }).click();
  const [l, c] = [p.getByLabel('Largura (m)', { exact: true }), p.getByLabel('Comprimento (m)', { exact: true })];
  const criar = p.getByRole('button', { name: 'Criar planta' });
  for (const [v, re] of [['', /Digite a largura/], ['abc', /Digite a largura/], ['0', /Digite a largura/], ['-3', /Digite a largura/], ['3,5,2', /Digite a largura/], ['350', /Confira a vírgula/]]) {
    await l.fill(v); await c.fill('4'); await criar.click();
    assert.match(await texto(p, '.erro'), re, `"${v}"`);
  }
  assert.equal((await gravado(p)).length, 0);
  await p.context().close();
});

await caso('planta em L: área certa e cotas sem sobreposição em L, U, nicho e torto', async () => {
  const p = await abrir(b, s.url);
  await criarManual(p, { largura: '4,10', comprimento: '4,30', recorte: ['1,60', '1,60'], nome: 'Sala' });
  const [a] = await gravado(p);
  assert.equal(a.cantos.length, 6);
  await abaDe(p, 'Medidas');
  assert.equal(await texto(p, '#area'), '15,1 m²'); // 4,10 x 4,30 - 1,60 x 1,60 = 15,07
  await abaDe(p, 'Planta');
  await semSobreposicao(p, 'L');
  const formas = {
    u: [[0, 0], [5, 0], [5, 3.6], [3.5, 3.6], [3.5, 1.5], [1.5, 1.5], [1.5, 3.6], [0, 3.6]],
    nicho: [[0, 0], [4, 0], [4, 3], [2.5, 3], [2.5, 3.35], [1.6, 3.35], [1.6, 3], [0.3, 3], [0.3, 2.7], [0, 2.7]],
    torto: [[0, 0], [3.6, 0.3], [4.1, 2.2], [2.7, 3.4], [-0.2, 3]],
    fino: [[0, 0], [6, 0], [6, 0.9], [0, 0.9]],
  };
  for (const [nome, cantos] of Object.entries(formas)) {
    for (const sentido of [1, -1]) { // marcado para a direita ou para a esquerda
      const id = `t-${nome}-${sentido > 0 ? 'a' : 'h'}`;
      await p.evaluate(async ([base, pts, i, n]) => {
        const d = await import(`${location.pathname}nucleo/dados.js`);
        await d.salvarAmbiente({ ...base, id: i, nome: n, metodo: 'ar', calibrado: false, trena: null, cantos: pts.map(([x, y]) => ({ x, y })) });
      }, [a, sentido > 0 ? cantos : [...cantos].reverse(), id, nome]);
      await p.goto('about:blank'); // endereço com # não recarrega sozinho
      await p.goto(`${s.url}#/a/${id}/planta`);
      await p.waitForSelector('#desenho svg');
      await espera(100);
      await semSobreposicao(p, id);
      await foto(p, `planta-${id}`);
    }
  }
  semErros(p);
  await p.context().close();
});

await caso('arrastar canto com lupa, desfazer, setas e campos', async () => {
  const p = await abrir(b, s.url);
  await criarManual(p, { largura: '4', comprimento: '3' });
  await destrancar(p);
  await arrastar(p, p.locator('[data-canto="2"]'), -40, 30, async () => {
    assert.ok(await p.locator('.lupa').isVisible());
    assert.match(await p.locator('.lupa span').innerText(), /m · .*m/);
    await foto(p, 'lupa');
  });
  assert.equal(await p.locator('.lupa').count(), 0);
  let [a] = await gravado(p);
  assert.ok(a.cantos[2].x < 3.9 && a.cantos[2].y < 2.9);
  assert.equal(a.calibrado, false, 'canto arrastado volta a ser estimativa');
  await p.getByRole('button', { name: 'Desfazer' }).click();
  [a] = await gravado(p);
  assert.deepEqual(a.cantos[2], { x: 4, y: 3 });
  assert.equal(a.calibrado, true);
  await p.locator('[data-canto="2"]').press('ArrowRight');
  await p.locator('[data-canto="2"]').press('ArrowRight');
  [a] = await gravado(p);
  perto(a.cantos[2].x, 4.02, 1e-6, 'seta');
  await p.locator('[data-canto="2"]').press('Enter');
  await p.getByLabel('Para a direita').fill('4,5');
  await p.getByLabel('Para cima').fill('3,25');
  await p.getByRole('button', { name: 'Mover canto' }).click();
  [a] = await gravado(p);
  perto(a.cantos[2].x, 4.5, 1e-6, 'campo x');
  perto(a.cantos[2].y, 3.25, 1e-6, 'campo y');
  semErros(p);
  await p.context().close();
});

await caso('cadeado: abre trancado, nada muda o desenho; destranca, muda de aba, e tranca ao sair', async () => {
  const p = await abrir(b, s.url, { viewport: { width: 360, height: 640 } });
  await criarManual(p, { largura: '4', comprimento: '3', nome: 'Sala de estar' });
  const antes = (await gravado(p))[0].cantos;
  assert.equal(await p.locator('[data-canto]').count(), 0, 'sem alças');
  assert.equal(await p.locator('.topo').getByRole('button', { name: 'Desfazer' }).count(), 0);
  assert.equal(await p.locator('.ferr button').count(), 1);
  await foto(p, 'cadeado-fechado-360');
  for (const i of [0, 1, 2, 3]) await arrastar(p, p.locator(`[data-parede="${i}"] .toque`), 50, 40);
  // onde ficaria a alça do canto
  const q = await p.locator('#desenho .piso').boundingBox();
  await p.mouse.move(q.x + q.width, q.y); await p.mouse.down(); await p.mouse.move(q.x + q.width - 60, q.y + 60, { steps: 5 }); await p.mouse.up();
  await p.locator('[data-parede="1"] .toque').dispatchEvent('keydown', { key: 'Enter' });
  assert.equal(await p.locator('#folha[open]').count(), 0);
  await p.waitForSelector('#torrada:has-text("Está trancado")');
  assert.deepEqual((await gravado(p))[0].cantos, antes);
  await abaDe(p, 'Medidas');
  await p.locator('.lados button').first().click();
  assert.equal(await p.locator('#folha[open]').count(), 0, 'a lista de lados também está trancada');
  await destrancar(p);
  await p.locator('.lados button').first().click();
  await p.waitForSelector('#folha[open]');
  await p.getByRole('button', { name: 'Cancelar' }).click();
  await abaDe(p, 'Planta');
  await espera(400); // a planta se redesenha ao acertar o tamanho
  assert.equal(await p.locator('[data-canto]').count(), 4, 'trocar de aba não tranca');
  await foto(p, 'cadeado-aberto-360');
  await arrastar(p, p.locator('[data-canto="2"]'), -40, 30);
  const mexido = (await gravado(p))[0].cantos;
  assert.notDeepEqual(mexido, antes);
  await p.getByRole('link', { name: 'Voltar' }).click();
  await p.locator('a', { hasText: 'Sala de estar' }).first().click();
  await p.waitForSelector('#desenho svg');
  assert.equal(await p.locator('[data-canto]').count(), 0, 'sair tranca');
  assert.deepEqual((await gravado(p))[0].cantos, mexido);
  // dá para desfazer depois de destrancar, e trancar pelo botão
  await destrancar(p);
  await p.getByRole('button', { name: 'Desfazer' }).click();
  assert.deepEqual((await gravado(p))[0].cantos, antes);
  await p.getByRole('button', { name: 'Trancar', exact: true }).click();
  assert.equal(await p.locator('[data-canto]').count(), 0);
  semErros(p);
  await p.context().close();
});

await caso('paredes não se cruzam: o canto volta e o app explica', async () => {
  const p = await abrir(b, s.url);
  await criarManual(p, { largura: '4', comprimento: '3' });
  await destrancar(p);
  const antes = (await gravado(p))[0].cantos;
  await arrastar(p, p.locator('[data-canto="2"]'), -320, 60);
  await p.waitForSelector('text=As paredes não podem se cruzar');
  assert.deepEqual((await gravado(p))[0].cantos, antes);
  await p.context().close();
});

await caso('calibrar: tudo num passo de desfazer, abertura mantém tamanho e altura não muda', async () => {
  const p = await abrir(b, s.url);
  await criarManual(p, { largura: '4', comprimento: '3', alto: '2,6' });
  await p.evaluate(async () => {
    const d = await import(`${location.pathname}nucleo/dados.js`);
    const [a] = JSON.parse(await d.exportarCopia()).ambientes;
    await d.salvarAmbiente({ ...a, metodo: 'ar', calibrado: false, fecho: 0.04,
      aberturas: [{ tipo: 'porta', parede: 0, posicao: 1, largura: 0.8, altura: 2.1 }],
      moveis: [{ nome: 'Mesa', x: 2, y: 1, largura: 1, profundidade: 0.6, rotacao: 0 }] });
  });
  await p.reload();
  await p.waitForSelector('#desenho svg');
  assert.match(await texto(p, '#faixa'), /Estimativa/);
  assert.ok(await p.locator('.estimada').count() > 0, 'tracejado');
  await foto(p, 'planta-estimativa');
  await p.getByRole('button', { name: 'Conferir com a trena' }).click();
  await p.getByLabel('Medida real').fill('8');
  await p.getByRole('button', { name: 'Conferir a planta toda' }).click();
  assert.match(await texto(p, '#folha .erro'), /Bem diferente/);
  await p.getByLabel('Medida real').fill('4,2');
  await p.getByRole('button', { name: 'Conferir a planta toda' }).click();
  let [a] = await gravado(p);
  assert.equal(a.calibrado, true);
  assert.deepEqual(a.trena, { parede: 0, medida: 4.2 });
  perto(a.cantos[1].x, 4.2, 1e-9, 'parede');
  perto(a.cantos[2].y, 3.15, 1e-9, 'forma mantida');
  perto(a.aberturas[0].posicao, 1.05, 1e-9, 'posição da porta');
  assert.equal(a.aberturas[0].largura, 0.8);
  perto(a.moveis[0].x, 2.1, 1e-9, 'centro do móvel');
  assert.equal(a.moveis[0].largura, 1);
  assert.equal(a.peDireito, 2.6);
  assert.match(await texto(p, '#torrada'), /pé-direito continua 2,60 m/);
  assert.equal(await p.locator('.etiqueta.trena').innerText().catch(() => p.locator('.etiqueta.trena').textContent()), '4,20\u00a0m');
  await foto(p, 'planta-calibrada');
  await destrancar(p);
  // Mexer na parede da trena derruba a calibração, com aviso.
  await p.locator('[data-canto="1"]').press('Enter');
  await p.getByLabel('Para a direita').fill('4,5');
  await p.getByRole('button', { name: 'Mover canto' }).click();
  await p.waitForSelector('text=voltou a ser estimativa');
  [a] = await gravado(p);
  assert.equal(a.trena, null);
  assert.equal(a.calibrado, false);
  await p.getByRole('button', { name: 'Desfazer' }).click();
  await p.getByRole('button', { name: 'Desfazer' }).click();
  [a] = await gravado(p);
  assert.equal(a.calibrado, false);
  assert.equal(a.cantos[1].x, 4);
  assert.equal(a.aberturas[0].posicao, 1);
  assert.equal(a.moveis[0].x, 2);
  semErros(p);
  await p.context().close();
});

await caso('porta: colocar, arrastar pela parede e decidir quando deixa de caber', async () => {
  const p = await abrir(b, s.url);
  await criarManual(p, { largura: '4', comprimento: '3', alto: '2,6' });
  await destrancar(p);
  await p.getByRole('button', { name: 'Porta', exact: true }).click();
  await p.locator('#folha select').selectOption('0');
  await p.getByRole('button', { name: 'Colocar porta' }).click();
  let [a] = await gravado(p);
  perto(a.aberturas[0].posicao, 1.6, 1e-9, 'no meio');
  await arrastar(p, p.locator('[data-abertura] .toque'), 500, 0);
  [a] = await gravado(p);
  perto(a.aberturas[0].posicao, 3.2, 1e-9, 'para na ponta da parede');
  await p.getByRole('button', { name: 'Janela', exact: true }).click();
  await p.locator('#folha select').selectOption('0');
  await p.getByLabel('Distância do começo').fill('2,5');
  await p.getByRole('button', { name: 'Colocar janela' }).click();
  assert.match(await texto(p, '#folha .erro'), /Já existe uma porta ou janela/);
  await p.getByRole('button', { name: 'Cancelar' }).click();
  // Encurtar a parede para menos que a porta.
  const encurtar = async () => {
    await p.locator('[data-parede="0"]').press('Enter');
    await p.getByLabel('Medida real').fill('0,7');
    await p.getByRole('button', { name: 'Mudar só esta parede' }).click();
    await p.waitForSelector('text=Uma abertura não cabe mais');
  };
  await encurtar();
  assert.equal((await gravado(p))[0].cantos[1].x, 4, 'nada muda antes da resposta');
  await foto(p, 'nao-cabe-porta');
  await p.getByRole('button', { name: 'Deixar como estava' }).click();
  assert.equal((await gravado(p))[0].aberturas.length, 1);
  await encurtar();
  await p.getByRole('button', { name: 'Tirar a abertura e mudar' }).click();
  [a] = await gravado(p);
  perto(a.cantos[1].x, 0.7, 1e-9, 'parede mudou');
  perto(a.cantos[2].x, 0.7, 1e-9, 'continua retângulo');
  assert.equal(a.aberturas.length, 0);
  await p.getByRole('button', { name: 'Desfazer' }).click();
  [a] = await gravado(p);
  assert.equal(a.aberturas.length, 1);
  assert.equal(a.cantos[1].x, 4);
  semErros(p);
  await p.context().close();
});

await caso('móvel: colocar, girar, avisar quando não cabe; pôr e tirar canto; endireitar', async () => {
  const p = await abrir(b, s.url);
  await criarManual(p, { largura: '2', comprimento: '4' });
  await destrancar(p);
  await p.getByRole('button', { name: 'Móvel', exact: true }).click();
  await p.getByLabel('Largura (m)').fill('2,2');
  await p.getByLabel('Profundidade').fill('0,9');
  await p.getByRole('button', { name: 'Colocar na planta' }).click();
  assert.equal(await p.locator('.movel.ruim').count(), 1);
  assert.match(await p.locator('.movel').getAttribute('aria-label'), /Não cabe/);
  await foto(p, 'movel-nao-cabe');
  await p.getByRole('button', { name: 'Girar' }).click();
  assert.equal(await p.locator('.movel.ruim').count(), 0, 'girado cabe');
  perto((await gravado(p))[0].moveis[0].rotacao, Math.PI / 2, 1e-9, 'giro');
  await arrastar(p, p.locator('[data-movel] polygon'), 0, 40);
  assert.ok((await gravado(p))[0].moveis[0].y < 2);
  await p.locator('[data-parede="1"]').press('Enter');
  await p.getByRole('button', { name: 'Pôr um canto' }).click();
  assert.equal((await gravado(p))[0].cantos.length, 5);
  await p.locator('[data-canto="2"]').press('Enter');
  await p.getByRole('button', { name: 'Tirar este canto' }).click();
  assert.equal((await gravado(p))[0].cantos.length, 4);
  for (let i = 0; i < 6; i++) await p.locator('[data-canto="2"]').press('ArrowRight');
  await p.getByRole('button', { name: 'Endireitar', exact: true }).click();
  assert.match(await texto(p, '#folha'), /esconde parede torta/);
  await p.locator('#folha .b', { hasText: 'Endireitar' }).click();
  const c = (await gravado(p))[0].cantos;
  perto((c[1].x - c[0].x) * (c[2].x - c[1].x) + (c[1].y - c[0].y) * (c[2].y - c[1].y), 0, 1e-9, 'ângulo reto');
  semErros(p);
  await p.context().close();
});

await caso('materiais: arredonda para cima, recalcula, guarda e pede o pé-direito', async () => {
  const p = await abrir(b, s.url);
  await criarManual(p, { largura: '3,5', comprimento: '4,2' });
  await abaDe(p, 'Materiais');
  assert.equal(await texto(p, '#q-piso'), '7 caixas'); // 14,7 x 1,1 / 2,4 = 6,74
  assert.equal(await texto(p, '#q-rodape'), '8 barras'); // 15,4 x 1,1 / 2,4 = 7,06
  assert.equal(await p.locator('#q-tinta').count(), 0);
  await p.getByRole('button', { name: 'Informar o pé-direito' }).click();
  await p.getByLabel('Pé-direito (m)').fill('2,6');
  await p.getByRole('button', { name: 'Salvar' }).click();
  assert.equal(await texto(p, '#q-tinta'), '3 latas'); // 40,04 x 2 / 10 / 3,6 = 2,22
  await p.locator('[data-k="caixa"]').fill('1,5');
  assert.equal(await texto(p, '#q-piso'), '11 caixas'); // 10,78
  await p.locator('[data-k="demaos"]').fill('0');
  assert.equal(await texto(p, '#q-tinta'), '', 'valor inválido não deixa o resultado antigo');
  assert.match(await texto(p, '#d-tinta'), /Demãos/);
  await p.locator('[data-k="demaos"]').fill('1');
  await p.reload();
  await p.waitForSelector('#q-piso');
  assert.equal(await texto(p, '#q-piso'), '11 caixas');
  semErros(p);
  await p.context().close();
});

await caso('exportar: CSV, SVG, PNG, impressão e compartilhar', async () => {
  const p = await abrir(b, s.url, {}, (x) => x.addInitScript(() => {
    window.print = () => { window.imprimiu = true; };
    navigator.canShare = () => true;
    navigator.share = async (d) => { window.compartilhado = { nome: d.files[0].name, tipo: d.files[0].type, tam: d.files[0].size, texto: d.text }; };
  }));
  await criarManual(p, { largura: '3,5', comprimento: '4,2', alto: '2,6', nome: '=Suíte & <closet>' });
  await destrancar(p);
  // Vira estimativa: os arquivos precisam dizer isso.
  await p.locator('[data-canto="2"]').press('ArrowRight');
  await abaDe(p, 'Medidas');
  await p.locator('#obs').fill('umidade');
  const baixar = async (nome) => {
    await p.getByRole('button', { name: 'Exportar' }).click();
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.op', { hasText: nome }).click()]);
    return { nome: d.suggestedFilename(), corpo: await readFile(await d.path()) };
  };
  const csv = await baixar('Planilha CSV');
  assert.equal(csv.nome, 'meu-projeto.csv');
  assert.match(csv.corpo.toString(), /'=Suíte & <closet>/);
  assert.match(csv.corpo.toString(), /"Não"/);
  const svg = await baixar('(SVG)');
  assert.equal(svg.nome, 'suite-closet.svg');
  assert.match(svg.corpo.toString(), /Medidas estimadas, sem conferência com trena/);
  assert.match(svg.corpo.toString(), /&amp; &lt;closet&gt;/);
  const png = await baixar('(PNG)');
  assert.equal(png.corpo.readUInt32BE(16), 1600, 'largura do PNG');
  assert.ok(png.corpo.length > 10000);
  if (PRINTS) await import('node:fs/promises').then((f) => f.writeFile(`${PRINTS}/exportado.png`, png.corpo));
  await p.getByRole('button', { name: 'Exportar' }).click();
  await p.locator('.op', { hasText: 'Compartilhar' }).click();
  await p.waitForFunction(() => window.compartilhado);
  const c = await p.evaluate(() => window.compartilhado);
  assert.equal(c.tipo, 'image/png');
  assert.match(c.texto, /Medidas estimadas/);
  await p.getByRole('button', { name: 'Exportar' }).click();
  await p.locator('.op', { hasText: 'PDF ou impressão' }).click();
  await p.waitForFunction(() => window.imprimiu);
  await p.emulateMedia({ media: 'print' });
  const papel = await texto(p, '#impressao');
  for (const re of [/=Suíte & <closet>/, /Medidas estimadas/, /14,7 m²/, /Piso/, /Tinta/, /umidade/]) assert.match(papel, re);
  assert.ok(await p.locator('#impressao img').evaluate((i) => i.naturalWidth > 0), 'a planta aparece no papel');
  if (PRINTS) await p.pdf({ path: `${PRINTS}/impresso.pdf`, format: 'A4' });
  semErros(p);
  await p.context().close();
});

await caso('início: o total soma as áreas como estão escritas; canteiro e parede ficam de fora', async () => {
  const p = await abrir(b, s.url);
  await criarManual(p, { largura: '2', comprimento: '2' });
  await p.evaluate(() => { location.hash = '#/'; });
  await p.waitForSelector('.prancha');
  await p.evaluate(async () => {
    const d = await import(`${location.pathname}nucleo/dados.js`);
    const [proj] = await d.listarProjetos();
    const [a] = await d.listarAmbientes(proj.id);
    const reto = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => ({ x, y }));
    // 26,18 + 4,96 = 31,14: arredondar só no fim daria 31,1 embaixo de 26,2 e 5,0
    const lista = [['Concreto', 'area', 5.95, 4.4], ['Tijolo', 'area', 1.24, 4], ['Verde', 'canteiro', 1, 1.4], ['Muro', 'parede', 3, 2.8]];
    for (const [nome, tipo, w, h] of lista) await d.salvarAmbiente({ ...a, id: crypto.randomUUID(), nome, tipo, peDireito: null, cantos: reto(w, h) });
    await d.excluirAmbiente(a.id);
  });
  await p.reload();
  await p.waitForSelector('.prancha a >> nth=3');
  assert.match(await texto(p, '.soma'), /31,2 m²/);
  assert.deepEqual((await p.locator('.prancha .v').allTextContents()).map((t) => t.replace(/\s/g, ' ')).sort(), ['1,4 m²', '26,2 m²', '5,0 m²', '8,4 m²']);
  await foto(p, 'inicio-total');
  assert.deepEqual(p.erros, []);
  await p.context().close();
});

await caso('projetos: criar, renomear, excluir com confirmação; cópia e restauração com aviso', async () => {
  const p = await abrir(b, s.url);
  await criarManual(p, { largura: '4', comprimento: '3', nome: 'Sala' });
  await p.goto(s.url);
  await p.waitForSelector('.prancha a');
  await p.getByRole('button', { name: 'Mais opções' }).click();
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.op', { hasText: 'Fazer cópia' }).click()]);
  const copia = await d.path();
  await p.getByRole('button', { name: 'Mais opções' }).click();
  await p.locator('.op', { hasText: 'Novo projeto' }).click();
  await p.getByRole('textbox', { name: 'Nome' }).fill('Casa da praia');
  await p.getByRole('button', { name: 'Criar projeto' }).click();
  await p.waitForSelector('text=Vai para Casa da praia');
  await foto(p, 'inicio-dois');
  await p.getByRole('button', { name: /^Meu projeto\. Renomear/ }).click();
  await p.locator('.op', { hasText: 'Renomear' }).click();
  await p.getByRole('textbox', { name: 'Nome' }).fill('Apartamento');
  await p.getByRole('button', { name: 'Salvar' }).click();
  await p.waitForSelector('h2:text-is("Apartamento")');
  const restaurar = async (arquivo) => {
    await p.getByRole('button', { name: 'Mais opções' }).click();
    const [f] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.op', { hasText: 'Restaurar cópia' }).click()]);
    await f.setFiles(arquivo);
  };
  await restaurar(copia);
  await p.waitForSelector('text=Restaurar por cima?');
  assert.ok(await p.locator('h2:text-is("Apartamento")').count(), 'nada muda antes de confirmar');
  await p.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await p.waitForSelector('h2:text-is("Meu projeto")');
  await restaurar({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await p.waitForSelector('text=não é uma cópia do Medidor');
  await p.getByRole('button', { name: /^Meu projeto\. Renomear/ }).click();
  await p.locator('.op', { hasText: 'Excluir' }).click();
  assert.equal((await gravado(p)).length, 1);
  await p.getByRole('button', { name: 'Excluir projeto' }).click();
  await p.waitForSelector('h2:text-is("Meu projeto")', { state: 'detached' });
  assert.equal((await gravado(p)).length, 0);
  // Mesmo sem nada para substituir, só grava depois do sim.
  await restaurar(copia);
  await p.waitForSelector('text=Restaurar esta cópia?');
  assert.equal((await gravado(p)).length, 0);
  await p.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await p.waitForSelector('h2:text-is("Meu projeto")');
  assert.equal((await gravado(p)).length, 1);
  semErros(p);
  await p.context().close();
});

await caso('falha de armazenamento aparece, a tela continua e dá para tentar de novo', async () => {
  const p = await abrir(b, s.url);
  await criarManual(p, { largura: '4', comprimento: '3' });
  await destrancar(p);
  await p.evaluate(() => {
    window.original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => { throw new DOMException('cheio', 'QuotaExceededError'); };
  });
  await p.locator('[data-canto="2"]').press('ArrowRight');
  await p.waitForSelector('#alerta:not([hidden])');
  assert.match(await texto(p, '#alerta'), /Não consegui salvar.*espaço/);
  await foto(p, 'falha-salvar');
  const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Baixar cópia' }).click()]);
  perto(JSON.parse(await readFile(await d.path(), 'utf8')).ambientes[0].cantos[2].x, 4.01, 1e-9, 'a cópia leva o que não foi gravado');
  await p.evaluate(() => { IDBObjectStore.prototype.put = window.original; });
  await p.getByRole('button', { name: 'Tentar de novo' }).click();
  await p.waitForSelector('#alerta', { state: 'hidden' });
  perto((await gravado(p))[0].cantos[2].x, 4.01, 1e-9, 'gravou depois');
  await p.context().close();
});

await caso('offline, sem tocar nos caches de outro app, e atualização que não fica presa', async () => {
  const p = await abrir(b, s.url);
  await p.evaluate(async () => {
    await (await caches.open('planner-v9')).put('x', new Response('do outro app'));
    localStorage.setItem('planner-dados', '1');
    await navigator.serviceWorker.ready;
  });
  const prontos = () => p.evaluate(async () => {
    const r = [];
    for (const n of await caches.keys()) if (n.startsWith('medidor-') && await (await caches.open(n)).match(new URL('pronto', location.href.split('#')[0]).href)) r.push(n);
    return r;
  });
  for (let i = 0; i < 50 && !(await prontos()).length; i++) await espera(100);
  await criarManual(p, { largura: '4', comprimento: '3', nome: 'Sala' });
  await p.context().setOffline(true);
  await p.reload();
  await p.waitForSelector('#desenho svg');
  assert.equal(await p.evaluate(() => document.fonts.ready.then(() => document.fonts.check('600 16px "Barlow Condensed"'))), true);
  // Todos os módulos usados estão na lista: nada foi buscado na rede.
  const usados = await p.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.name.startsWith('http')).map((r) => r.name));
  assert.ok(usados.length > 25);
  await p.context().setOffline(false);
  semErros(p);

  // Publicação nova: aparece o aviso e a abertura seguinte já vem com ela.
  const [antes] = await prontos();
  s.trocas.set('app/telas/inicio.js', (await readFile(new URL('../../app/telas/inicio.js', import.meta.url), 'utf8')).replace("topo('Medidor de Ambientes'", "topo('Versão nova'"));
  await p.goto(`${s.url}#/`);
  await p.reload();
  await p.waitForSelector('text=Há uma versão nova do app.');
  assert.equal(await p.locator('h1').innerText(), 'Medidor de Ambientes', 'não troca no meio do uso');
  await p.getByRole('button', { name: 'Atualizar' }).click();
  await p.waitForSelector('h1:text-is("Versão nova")');
  await espera(800);
  assert.ok(!(await prontos()).includes(antes), 'cache velho saiu');

  // Publicação pela metade: um arquivo falta, então tudo continua na versão anterior.
  s.trocas.set('app/telas/inicio.js', 'throw new Error("meia versão")');
  s.trocas.set('sw-falta', '');
  const { trocas } = s;
  const get = trocas.get.bind(trocas);
  trocas.get = (k) => { if (k === 'app/cotas.js') throw new Error('404'); return get(k); };
  await p.reload();
  await espera(1200);
  await p.reload();
  await p.waitForSelector('h1:text-is("Versão nova")');
  trocas.get = get;
  trocas.clear();

  assert.deepEqual(await p.evaluate(async () => [await (await (await caches.open('planner-v9')).match('x')).text(), localStorage.getItem('planner-dados')]), ['do outro app', '1']);
  await p.context().close();
});

await caso('todo arquivo do app está na lista do modo offline', async () => {
  const raiz = new URL('../../', import.meta.url);
  const lista = await readFile(new URL('sw.js', raiz), 'utf8');
  for (const pasta of ['app', 'nucleo']) {
    for (const f of await readdir(new URL(pasta, raiz), { recursive: true, withFileTypes: true })) {
      if (f.isFile()) { const nome = `${f.parentPath}/${f.name}`.replaceAll('//', '/').slice(fileURLToPath(raiz).length); assert.ok(lista.includes(`'${nome}'`), nome); }
    }
  }
});

await caso('alvos de toque de 44 px, nomes acessíveis e nada passando da largura em 360 px', async () => {
  const p = await abrir(b, s.url, { viewport: { width: 360, height: 640 } });
  await criarManual(p, { largura: '4', comprimento: '3', alto: '2,6' });
  const conferir = async (nome) => {
    const r = await p.evaluate(() => {
      const ruins = [];
      for (const e of document.querySelectorAll('#app button, #app a, #app input, #app textarea')) {
        const q = (e.closest('label') ?? e).getBoundingClientRect();
        if (!q.width) continue;
        if (q.width < 44 || q.height < 44) ruins.push(`${e.textContent || e.ariaLabel}: ${Math.round(q.width)}x${Math.round(q.height)}`);
        if (q.right > innerWidth + 1) ruins.push(`passa: ${e.textContent}`);
        if (!(e.textContent.trim() || e.ariaLabel || e.closest('label')?.textContent.trim())) ruins.push(`sem nome: ${e.outerHTML.slice(0, 80)}`);
      }
      if (document.documentElement.scrollWidth > innerWidth) ruins.push('rolagem lateral');
      return ruins;
    });
    assert.deepEqual(r, [], nome);
  };
  for (const aba of ['Planta', 'Medidas', 'Materiais']) { await abaDe(p, aba); await conferir(aba); await foto(p, `360-${aba}`); }
  for (const rota of ['', 'medir', 'manual', 'aviso/arfalhou']) { await p.evaluate((r) => { location.hash = `#/${r}`; }, rota); await espera(150); await conferir(rota); }
  await p.context().close();
});

await caso('computador sem toque oferece digitar', async () => {
  const p = await abrir(b, s.url, { hasTouch: false, isMobile: false, viewport: { width: 1200, height: 800 } });
  await p.getByRole('button', { name: 'Medir com a câmera' }).click();
  await p.waitForSelector('[data-estado="computador"]');
  await p.context().close();
});

await b.close();
await s.fechar();
fim();
