# Design: Medidor de Ambientes

O visual de hoje, "a fita", está em `../app/tokens.css` e `../app/app.css`. `prototipo.html` e o `tokens.css` desta pasta são a primeira versão: valem pelo fluxo e pela regra das cotas, não pelas cores, fontes e botões. Dados e contas: `../CONTRATO.md`.

## 1. Ideias que não podem se perder

1. **O traço diz de onde veio a medida.** Tracejado = estimativa. Cheio = conferido com a trena (no modelo, `calibrado`). Etiqueta amarela = a parede medida com a trena. Vale na planta, no início e no arquivo exportado.
2. **A precisão aparece no número.** Estimativa, comprimento com 1 casa (`4,0 m`). Conferida, 2 casas (`4,10 m`). Área sempre com 1 casa. O CSV leva o valor completo e uma coluna com o método e outra com "calibrado: sim/não".
3. **Nenhuma faixa de erro é garantia.** O erro da AR ainda não foi testado com trena. O app mostra o que mediu de fato (diferença ao fechar os cantos) e, na mira, o `erroEstimado` do núcleo, sempre como "pode errar uns X cm".
4. **Uma mão.** Ação principal embaixo, largura total. No topo só voltar, exportar e desfazer.
5. **A fita amarela é o resultado**, ou o botão que começa a medição: uma por tela, embaixo. Enrolada, falta uma medida ou a leitura está em andamento. **Azul é o que se toca** e a medida que a pessoa sabe. **Verde é canteiro.** Sobre a câmera, amarelo é canto marcado.
6. **Canto reto é medida, canto redondo é toque.**
7. **A conta à vista fecha:** o total soma as áreas já arredondadas a 1 casa. O que é gravado continua exato.

## 2. Fluxo

```
Início -> Preparo -> AR (ou Mira) -> Planta <-> Medidas <-> Materiais
             |-> Digitar --------------^
```

Escolha do método, sem perguntar:

| Situação | O app faz |
|---|---|
| `isSessionSupported('immersive-ar')` verdadeiro | Preparo de AR |
| Falso, com câmera e sensor | Preparo da Mira (tela `semar` só se a pessoa pediu AR) |
| `requestSession` rejeitado | Tela `arfalhou`; se for permissão negada, `negada` |
| Sem leitura de orientação em 2 s | Tela `semsensor` |
| Computador, sem câmera traseira | Tela `computador` |

"Medir de outro jeito" abre a folha com os três métodos. Uma medição não mistura AR e Mira: as origens são diferentes. Trocar de método recomeça os cantos.

**Permissão:** só ao tocar em "Abrir a câmera", depois da explicação. AR: `requestSession` direto no toque, sem `getUserMedia` antes. Mira: no mesmo toque, `DeviceOrientationEvent.requestPermission()` (se existir) e depois `getUserMedia` com `facingMode: environment`.

## 3. Telas

### Início
- Título, projeto atual com exportar, e a **prancha**: todos os ambientes desenhados na mesma escala, em fileiras. Cada forma é um botão, na cor do material. Borda cheia e pedaço de fita = conferido; tracejada = estimativa. O total do projeto soma só piso. Legenda embaixo.
- Forma com menos de 88 px de largura: nome e área fora dela, embaixo. Alvo de toque mínimo de 44 px mesmo que o desenho seja menor.
- Mais de um projeto: blocos em sequência, o mais recente primeiro. Toque no nome do projeto para renomear ou excluir (com confirmação).
- **Vazio:** maquete de exemplo, convite e as três formas de medir. **Carregando:** nada por 300 ms, depois "Abrindo seus ambientes". **Erro de leitura:** "Não consegui abrir os dados salvos" + "Tentar de novo".

### Preparo
- AR: três orientações e "Abrir a câmera". Não pede altura.
- Mira: altura do celular até o piso, passos de 5 cm, de 0,80 a 1,90 m, inicial 1,40 m. Guardar a última usada.

### Câmera: AR e Mira
Um painel só para os dois. Topo: sair, aviso de estado, lanterna (só na Mira e só se `torch` estiver em `getCapabilities()`). Base: miniatura da planta, leitura, desfazer, botão grande.

| Fase | Aviso | Botão grande | Botões de texto |
|---|---|---|---|
| `procura` (só AR) | Procurando o piso | Marcar canto 1, desligado | Não acha o piso? Medir pela mira (após 8 s) |
| `cantos`, nenhum marcado | Piso encontrado / Comece por um canto | Marcar canto 1 | Canto escondido |
| `cantos` | Canto N. Siga pela parede até o próximo canto, no piso. | Marcar canto N | Canto escondido; Fechar cômodo (a partir de 3) |
| `esc` | Canto N escondido | Marcar ponto 1 a 4 | O canto está visível |
| `volta` | Volte ao canto 1. Mire de novo no mesmo ponto. | Fechar no canto 1 | |
| `teto` | Agora o pé-direito | Marcar o teto | Pular o pé-direito |
| `perdido` (só AR) | Perdi a posição | Aguardando a posição, desligado | Recomeçar este ambiente |

Regras:
- **Retículo:** AR usa anel deitado no piso (13 cm de raio, some fora do piso). Mira usa cruz no centro, amarela quando firme.
- **Medida ao vivo:** linha tracejada do último canto ao retículo, com placa no trecho visível, a pelo menos 50 px do centro. A leitura da base repete o valor, porque a placa pode sair da tela.
- **AR, piso:** aceitar só plano horizontal, o mais baixo e amplo. Depois de estável, fixar a altura e intersectar o raio da câmera com o plano infinito.
- **Mira, marcação:** libera quando `estavel` for verdadeiro ("Segure firme" até lá). Acima de 3 m, aviso de precisão baixa, sem bloquear. Acima de 8 m ou perto do horizonte, bloqueia.
- **Canto escondido:** dois pontos em cada uma das duas paredes; o canto é o encontro das retas. Se o ângulo entre elas for menor que 15 graus, folha "Não deu para achar o canto". Pontos auxiliares são quadrados brancos, para não confundir com cantos.
- **Fechamento:** remarcar o canto 1 dá `fecho`, a distância entre as duas marcas. A planta fecha no canto 1 original. Até 10 cm, só informa. Acima de 10 cm, folha "Os cantos não fecharam bem" com "Refazer os cantos" e "Usar mesmo assim". Limite inicial, a ajustar em teste. "Fechar cômodo" leva a esta fase, não a pula.
- **Pé-direito:** subir pela vertical do canto 1. Aceitar de 1,80 a 6 m. Se pular, `peDireito` fica `null` e Medidas mostra "Informe o pé-direito" no lugar da área de parede e da tinta.
- **Rastreamento perdido:** guardar os cantos, congelar o painel e voltar à fase anterior quando a posição retornar. Vibrar uma vez ao perder.
- **Desfazer:** volta uma marca, inclusive nas fases `esc`, `volta` e `teto`.
- **Sair:** pede confirmação se houver canto marcado. O botão voltar do Android encerra a sessão de AR: tratar o evento `end` com 3 ou mais cantos oferecendo "Usar os cantos marcados" ou "Recomeçar".
- Marcar vibra 30 ms. Aviso com `role="status"`, escrito só quando muda.

**dom-overlay:** a raiz é só o painel, com fundo transparente em `html`, `body` e raiz. Folhas da câmera precisam ficar dentro da raiz. Nos controles, `beforexrselect` com `preventDefault()`, para o toque no botão não marcar canto.

### Planta
- Arrastar canto (setas movem 1 cm). Durante o arraste, mostrar lupa de 96 px acima do dedo com o canto e as duas cotas.
- Tocar na parede abre "Quanto deu na trena?". "Conferir a planta toda" escala tudo por igual: **corrige tamanho, não formato**. Diferença acima de 30% pede segundo toque para confirmar. Segunda parede conferida substitui a primeira; se a diferença entre as escalas passar de 3%, avisar: "As duas medidas não combinam. Algum canto pode estar fora do lugar."
- Arrastar um canto da parede da trena retira a etiqueta e volta a planta para estimativa.
- Ferramentas: Porta, Janela, Móvel, Endireitar. Porta e janela entram no meio da parede escolhida e podem ser arrastadas ao longo dela.
- **Móvel:** nome, largura e profundidade; arrastar, girar 90 graus com um toque. Contorno vermelho e texto "Não cabe" quando passa da parede. Serve para estudar posição, não para fabricar.
- **Endireitar** é opcional e nunca automático: esconde parede torta.
- Cruzamento de paredes: não aceitar a posição, devolver o canto e dizer "As paredes não podem se cruzar."

#### Cotas: regra de posição
Implementada em `cotas()` no protótipo; pode ser portada como está. Medidas em px de tela.

1. Montar todas as cotas da **parede mais comprida para a mais curta**.
2. Cada parede testa posições em ordem e fica com a primeira livre:

| Parede | Ordem |
|---|---|
| Comum | fora a 30, dentro a 22, fora a 58 |
| **Toca um canto côncavo** (ângulo interno acima de 180 graus) | **dentro a 22**, fora a 30, fora a 58 |
| Curta (comprimento na tela menor que o texto + 14) | texto horizontal com linha de chamada saindo do meio, em leque: distâncias 34, 52 e 70; em cada uma, ângulos 0, 35, -35, 65 e -65 graus em relação à perpendicular; primeiro fora, depois dentro |

3. Posição livre = o texto (com 2 px de folga por lado) não encosta em outro texto, linha de cota, parede, alça de canto (11 px) ou borda do desenho, e a linha de cota não cruza parede nem outra cota.
4. Cota por dentro recua 9 px em cada ponta, para não tocar na parede vizinha.
5. Nada livre: círculo numerado, com a mesma busca em leque, e a medida na legenda embaixo ("1: 0,3 m"). Texto nunca é cortado, encolhido ou sobreposto.
6. Texto acompanha a parede e nunca fica de cabeça para baixo (entre -90 e 90 graus). A placa de fundo tem a cor do que está atrás.
7. A área do toque (48 px) fica do mesmo lado da cota.
8. A área total vai no ponto interno mais distante de paredes, cotas e móveis.

Por que "dentro" no côncavo: as faces externas das duas paredes dividem o mesmo recorte, então as duas cotas se cruzam; as faces internas olham para lados diferentes. Recalcular ao soltar o canto; durante o arraste, manter o lado escolhido para a cota não pular.
Formas de teste no protótipo: `?forma=u#planta`, `?forma=nicho#planta`, `?forma=torto#planta`.

### Medidas
Área do piso em destaque, diferença de fechamento, faixa provável, lados, convite a conferir, perímetro, pé-direito, parede para pintar (com a conta), volume. No fim, **Observação** (texto livre, para vistoria): salva ao sair do campo e vai para o PDF.

### Materiais
Piso, tinta e rodapé. O que comprar em destaque (caixas, latas, barras, sempre arredondado para cima), a conta em texto e os campos embaixo. Recalcula ao digitar. Padrões: perda 10%, 2 demãos, 10 m² por litro, lata de 3,6 L, barra de 2,40 m. Se é estimativa, o convite aparece antes da lista.

### Exportar
PDF ou impressão, imagem, CSV. Com estimativa, o arquivo leva "Medidas estimadas, sem conferência com trena". PDF: planta com cotas, medidas, materiais, observação e método.

## 4. Mensagens de erro e saída

| Estado | Texto | Saída |
|---|---|---|
| `negada` | A câmera está bloqueada. Toque no ícone ao lado do endereço do site, abra Permissões e libere a câmera. | Tentar de novo / Digitar as medidas |
| `arfalhou` | A realidade aumentada não abriu. Pode faltar o app gratuito Google Play Services para RA, ou ele precisa de atualização. Se a loja não mostrar o app, meça pela mira. | Medir pela mira / Ver na Play Store / Digitar as medidas |
| `semar` | Este aparelho não abre realidade aumentada. Sem problema: dá para medir pela mira. | Medir pela mira / Digitar as medidas |
| `semsensor` | Sem sensor de direção. A mira depende dele. | Digitar as medidas |
| `computador` | Para usar a câmera, abra no celular. | Digitar as medidas |
| Piso não encontrado | Piso liso ou escuro demora. Um jornal no chão ajuda. | Medir pela mira |
| Falha ao salvar | Não consegui salvar. A medição continua aberta nesta tela. | Tentar de novo / Exportar |
| Número inválido | Digite a medida em metros. Ex.: 4,10 | no próprio campo |

Link da loja: `https://play.google.com/store/apps/details?id=com.google.ar.core`.

Escrita: "você", frase curta, sem ponto de exclamação. Dizer "canto", "piso", "parede", "trena", "pé-direito". Não dizer "vértice", "sessão", "hit-test". Botão com verbo.

## 5. Componentes

| Componente | Regra |
|---|---|
| Fita | resultado à esquerda, ação preta à direita; `button.fita` quando ela mesma é a ação |
| Botão principal | 56 px, amarelo; preto dentro da fita |
| Secundário / texto | fundo `--superficie-2` / só texto azul, 48 px |
| Marcar | amarelo; desligado escuro com texto branco e `aria-disabled`, ainda focável |
| Campo | 52 px, `inputmode="decimal"`, aceita vírgula e ponto, rótulo sempre visível; medida única, número grande |
| Folha inferior | `<dialog>` com `showModal()`, título e X no alto |
| Abas | Planta, Medidas, Materiais; `aria-current="page"` |
| Foto e 3D | controles redondos por cima da imagem, lista de áreas entre ela e a fita (recolhida no 3D) |

Rótulo que não cabe na foto ou no 3D some, sem encostar em outro: a lista e a folha da área têm todos os valores.

Tipografia: Barlow 400, 500 e 600 e Barlow Condensed 600 para medidas, ambas OFL-1.1, subconjunto latin, servidas de `../app/fontes` com a licença.

## 6. Acessibilidade

- Texto AA (4,5:1) e controle 3:1 nos dois temas. Sobre a câmera, texto só em `--cam-fundo`; todo traço claro tem contorno escuro de 2 px por lado.
- Cor nunca sozinha: traço, texto e ícone repetem a informação.
- Foco visível; ao trocar de tela, foco no `h1`. Cantos, paredes e móveis são focáveis e têm nome.
- `prefers-reduced-motion`: sem subida de folha.
- Texto digitado pela pessoa entra com `textContent`, também no SVG.
- Conferir em 360 px de largura e com fonte do sistema em 130%.

## 7. Campos que faltam no CONTRATO.md

O protótipo usa quatro dados que o modelo atual não tem:

```js
trena: { parede, medida } | null     // qual parede recebe a etiqueta amarela
fecho: number | null                 // erro de fechamento, em metros
moveis: [{ id, nome, x, y, largura, profundidade, rotacao }]
observacao: string
```

E três funções no núcleo: encontro de duas retas (canto escondido), móvel dentro do polígono e erro de fechamento.
