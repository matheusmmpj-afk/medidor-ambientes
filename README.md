# Medidor de Ambientes

App instalável (PWA) que mede cômodos pela câmera do celular e calcula piso, tinta e rodapé.

**Abrir:** https://matheusmmpj-afk.github.io/medidor-ambientes/

As medidas ficam só no aparelho. Nenhuma imagem da câmera é gravada ou enviada.

- **Realidade aumentada:** Chrome no Android, com Google Play Services para RA.
- **Mira:** usa a inclinação do celular, quando não há realidade aumentada.
- **Digitar:** para quem já tem as medidas da trena.

Mede cômodo, área de piso (garagem, quintal) ou uma parede só, para ver se o armário cabe.

Medir por foto: o app reconhece piso, paredes, portão e vãos e põe as medidas em cima deles. Toque numa que você sabe, digite o valor, e as outras medidas e as áreas aparecem. O reconhecimento roda no celular (66 MB, baixados na primeira vez); licenças em `ia/LEIA-ME.txt`.

Várias fotos: até seis do mesmo lugar, escolhidas de uma vez ou aos poucos, são lidas em fila e encaixadas umas nas outras pelas marcas do piso. A que não encaixa fica de fora, com aviso, até a pessoa mostrar dois pontos iguais ou removê-la. O mesmo piso visto em mais de uma conta uma vez só, e um valor digitado vale para todas. Piso atrás de objetos: quando a parede aparece por cima de um botijão ou de uma caixa, ela é levada até o chão e o piso vai até o pé dela; essa parte aparece tracejada e dá para tirar da conta. O contorno do piso é passado a limpo, com lados retos no esquadro das paredes, e a aba 3D mostra essa área em cores lisas, com a medida de cada lado que couber; girar ou ampliar mostra as outras, e a folha de cada área lista todas. Recorte do piso com plantas vira canteiro: tem área própria e não entra na conta de piso. O botão Camadas esconde paredes, pisos, canteiro ou medidas da foto e do 3D, sem mexer na conta.

Piso por foto, à mão: marque o que já sabe (altura do muro, largura do portão) e contorne só as áreas que quer medir.

Parede por foto: marque os 4 cantos da parede e informe um lado; o outro sai da perspectiva. A foto não é gravada nem enviada.

O total é a soma das áreas como aparecem na tela, com 1 casa, para a conta fechar; o que fica gravado é o valor exato. "Conferir com a trena" acerta a escala da planta por uma parede medida.

As medidas pela câmera são estimativas, ainda sem validação com trena. Para móvel planejado e esquadria, use trena.

## Código

- `nucleo/`: contas, dados e exportação. `app/`: telas e câmera. Sem etapa de build.
- `CONTRATO.md`, `PESQUISA.md` e `design/`: decisões do projeto.
- Testes: `npm test`, `node testes/dados.e2e.js` e `npm run test:e2e` (precisa do Playwright).

O GitHub Pages serve a branch `main`: o que entra nela vai ao ar. Arquivo novo do app precisa entrar na lista de `sw.js`.
