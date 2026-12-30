// Versão pública: ver, girar e chegar perto. Sem pedidos, equipe ou links.
const $ = i => document.getElementById(i), TITULO = $('nome').textContent;
let atual = null;
$('rots').innerHTML = SALAS.map(s => `<button id="r-${s.id}" data-id="${s.id}" style="--c:${s.cor}">${s.nome}</button>`).join('');
const rotulos = () => { for (const s of SALAS) { const [x, y] = Cena.ponto(s); $('r-' + s.id).style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; } };
function vai(id) {
  atual = id && id !== atual ? id : null; // tocar de novo na mesma sala volta ao prédio
  if (atual) Cena.foca(atual); else Cena.geral();
  $('nome').textContent = atual ? SALAS.find(s => s.id === atual).nome : TITULO;
  for (const s of SALAS) $('r-' + s.id).setAttribute('aria-current', s.id === atual);
}
try {
  Cena.inicia({ canvas: $('cv'), aoTocar: vai, aoMover: rotulos }); $('espera').remove(); rotulos();
  $('rots').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) vai(b.dataset.id); });
  let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => Cena.mede(), 60); }).observe($('palco'));
  $('z-mais').onclick = () => Cena.zoom(1.35); $('z-menos').onclick = () => Cena.zoom(1 / 1.35); $('z-gira').onclick = () => Cena.gira(); $('z-tudo').onclick = () => vai(null);
  $('z-luz').onclick = () => { const v = $('z-luz').getAttribute('aria-pressed') !== 'true'; $('z-luz').setAttribute('aria-pressed', v); Cena.noite(!v); };
  addEventListener('keydown', ev => { if (ev.key === 'Escape') vai(null); });
} catch (x) { console.error(x); $('espera').textContent = 'O 3D não abriu neste navegador.'; $('cv').remove(); $('rots').remove(); $('fer').remove(); }
