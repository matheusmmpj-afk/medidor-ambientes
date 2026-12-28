# Contrato técnico: Medidor de Ambientes

PWA estático, módulos ES nativos, sem etapa de build.
Os dados ficam só no aparelho (IndexedDB). As imagens da câmera nunca são gravadas nem enviadas.

## Divisão

| Pasta | Conteúdo | Regra |
|---|---|---|
| `nucleo/` | geometria, medição, materiais, dados, exportação ("back-end") | não toca no DOM |
| `app/` | telas, câmera, sensores, WebXR, planta ("front-end") | não faz conta de medida: chama o núcleo |
| `testes/` | testes do núcleo (`node --test`) e de ponta a ponta (Playwright) | |

## Unidades e eixos

- Comprimento em metros, área em m², ângulo em radianos. Formatação em pt-BR só na tela.
- Planta: `x` para a direita, `y` para a frente da pessoa, vista de cima. Origem livre.
- Mundo do sensor: `x` leste, `y` norte, `z` para cima.

## Modelo

```js
Ambiente = {
  id, projetoId, nome, criadoEm, alteradoEm,        // datas ISO
  metodo: 'mira' | 'ar' | 'manual' | 'foto',
  margem: 0.04 | null,                               // só na foto: erro típico do pior lado, em metros
  tipo: 'comodo' | 'area' | 'parede' | 'canteiro',   // 'comodo' se faltar; canteiro é área que não conta como piso; na parede os cantos são a vista de frente (y = altura)
  cantos: [{ x, y }],                                // na ordem, sem repetir o primeiro
  peDireito: number | null,
  aberturas: [{ id, tipo: 'porta' | 'janela', parede, posicao, largura, altura, peitoril }],
  calibrado: boolean,
  trena: { parede, medida } | null,                  // parede conferida com a trena ("Conferir" na tela) e medida real; exige calibrado: true
  fecho: number | null,                              // erro de fechamento, em metros (erroDeFechamento().distancia)
  observacao: string,                                // vistoria; '' por padrão, até 5000 letras
  moveis: [{ id, nome, x, y, largura, profundidade, rotacao }]  // x, y no centro; rotacao anti-horária
}
Projeto = { id, nome, criadoEm, alteradoEm }
```

`parede` i liga `cantos[i]` a `cantos[(i + 1) % n]`. `posicao` é a distância, em metros, do início da parede ao início da abertura.

`trena`, `fecho`, `observacao` e `moveis` podem faltar (ambiente antigo): ao salvar ou importar viram `null`, `null`, `''` e `[]`.
Só os campos do modelo são gravados; qualquer outro é descartado. `calibrado: true` sem `trena` é válido.

## API do núcleo

```js
// nucleo/geometria.js
area(cantos); perimetro(cantos); paredes(cantos)      // paredes -> [{ i, a, b, comprimento, angulo }]
autoIntersecta(cantos); esquadrejar(cantos, tolerancia) // aproxima cantos de 90 graus
escalar(cantos, fator); retangulo(largura, comprimento)
calibrarParede(cantos, i, medidaReal)                 // escala uniforme, a forma não muda
paredeDeFrente(largura, altura); extensao(cantos)      // cantos da vista de frente; { x0, x1, y0, y1, largura, altura }
deAR(pontos)                                          // [{x,y,z}] do WebXR -> cantos {x, y: -z}, sem espelhar; mínimo 3
cantoPorParedes(a1, a2, b1, b2)                       // {x,y}: canto escondido, 2 pontos por parede (20 cm ou mais entre eles, paredes a 10° ou mais)
erroDeFechamento(cantos, primeiroRemarcado)           // { distancia, percentual } (1 = 1% do perímetro); só informa
resumo(ambiente)  // { areaPiso, perimetro, areaParedeBruta, areaAberturas, areaParedeLiquida, volume, rodape }

// nucleo/moveis.js
cantosDoMovel(movel)                                  // 4 cantos {x,y}, sentido anti-horário
verificarMoveis(ambiente)                             // [{ id, dentro, colideCom: [ids] }]; encostar (até 1 mm) não é colisão

// nucleo/foto.js — pontos em pixels, y para baixo
criarRegua(cantos, largura, altura, imprecisao, imagem) // uma das medidas pode ser null: sai da perspectiva
//   -> { referencia, largura, altura, ponto(p), distancia(a, b) -> { valor, erro } | null }
//   imagem: { largura, altura, focal35 }, só exigida quando falta uma medida
contornoDaFoto(regua, pontos)   // { cantos, margem }
lerFocal35(buffer)              // lente do EXIF em mm, ou null

// nucleo/contorno.js e nucleo/cenario.js — o que dá para medir, a partir das redes (app/ia/redes.js)
proporMedidas(classificar(lerFoto({ w, h, mascaras, prof, focal35 })))
//   -> { orientacao, regioes: [{ tipo: 'piso' | 'parede' | 'vao', pontos, base? }],
//        vaos: [{ tipo: 'altura' | 'piso' | 'parede', a, b, regiao, base? }] }, em pixels da malha w x h
// app/ia/leitor.js roda num trabalhador. Mudou um arquivo de ia/? Troque o número de CACHE nele.

// nucleo/juntar.js — fotos do mesmo lugar, encaixadas aos pares num desenho comum
juntar(a, b, pontos?) // -> { a, b, T, pares, erro, nota } ou null; T leva o piso da foto b para o da foto a
camera(t, { largura, altura }) // -> { foto, piso, parede, projetar }, em alturas de câmera
agruparPisos(lista); somarPiso(partes) // o mesmo piso nas duas vira um contorno só

// nucleo/endireitar.js — do contorno serrilhado ao desenho limpo, em metros
completar(pontos, olho, borda, outros); recortes(pontos); endireitar(pontos); encostar(contornos); apoiar(paredes, contornos)

// nucleo/escondido.js — o piso atrás dos objetos, em alturas de câmera
esconder({ w, h, ponto(i), chao(i), pisos, verde }) // -> uma máscara (ou null) por piso; vegetacao(rgba) -> onde há planta
// região de piso com parte escondida: { pontos: tudo, vistos: só o visto, escondido: contornos }; grupo.soVisto tira da conta

// Cadeado: todo ambiente abre trancado e tranca ao sair (app/telas/ambiente.js). Não é gravado.

// app/leitura.js, app/fila.js, app/conjunto.js e app/relevo.js: ler e encaixar fotos; grupos e contas; vista 3D
// app/base.js: somar1(valores), total das áreas já arredondadas a 1 casa, só para mostrar; app/exemplo.js: a casa inventada do início

// nucleo/vista.js — piso a partir de medidas soltas na foto
criarVista(medidas, imagem, { retos, imprecisao, anterior, orientacao })
//   medidas: [{ tipo: 'altura' | 'piso' | 'parede', a, b, valor, base? }]; na altura a é o pé e valor pode ser null (prumo)
//   -> { ponto, distancia, area(pontos) -> { valor, erro }, medir(medida), parede(base) -> régua,
//        medidas: [{ valor, combina }] }; serve em contornoDaFoto

// nucleo/ar.js — coordenadas do WebXR, y para cima
raioNoPlano(origem, direcao, alturaDoPiso, opcoes)    // {x,y,z} ou null; opcoes: { distanciaMaxima: 10 m, descidaMinima: 8° em rad }

alturaNaParede(origem, direcao, a, b, alturaDoPiso)   // { altura, fora } ou null; a e b são { x, z } no piso

// nucleo/mira.js
direcaoDaCamera(alpha, beta, gamma)                   // graus do DeviceOrientation -> vetor unitário no mundo
pontoNoPiso(direcao, alturaCamera)                    // { x, y, distancia, erroEstimado } ou null
alturaNaVertical(direcao, alturaCamera, distancia)    // pé-direito
criarEstabilizador(opcoes)                            // { adicionar(direcao, t), leitura() -> { direcao, estavel, desvio } }

// nucleo/materiais.js
piso({ area, perdaPct, m2PorCaixa }); tinta({ area, demaos, rendimento, litrosPorLata })
rodape({ comprimento, perdaPct, comprimentoBarra })

// nucleo/dados.js — assíncrono
abrir(); listarProjetos(); salvarProjeto(p); excluirProjeto(id)
listarAmbientes(projetoId); obterAmbiente(id); salvarAmbiente(a); excluirAmbiente(id)
exportarCopia(); importarCopia(json)                  // valida antes de gravar

// nucleo/exportar.js
paraCSV(ambientes); paraSVG(ambiente, opcoes)         // devolvem texto, com escape do que a pessoa digitou
```

Entrada inválida (NaN, negativa, menos de 3 cantos) gera `ErroDeMedida` com mensagem em português. Nunca devolve número errado em silêncio.

## Detalhes da API

- **Esquadrejar** é opcional e nenhuma função o aplica sozinha. `tolerancia` em radianos, padrão 8°, menos de 45°. Paredes mais inclinadas que isso mantêm a direção. Se não houver ajuste seguro, devolve uma cópia dos cantos recebidos.
- **`calibrarParede`** devolve só os cantos, escalados em torno da origem. Quem chama decide se `aberturas`, `moveis` e `peDireito`, medidos antes, também mudam de escala.
- **`resumo`**: sem pé-direito, `areaParedeBruta`, `areaParedeLiquida` e `volume` são `null`. `rodape` desconta as aberturas que chegam ao piso (`peitoril` 0).
- **Aberturas**: não passam da parede nem do teto, nem ocupam o mesmo lugar (folga de 1 mm). `peitoril` é obrigatório na janela e vale 0 na porta se faltar.
- **`pontoNoPiso`**: `null` se a câmera desce menos de 8°. A origem é o piso abaixo da câmera. `erroEstimado` é um desvio padrão, em metros. Supõe que o celular gira sem sair do lugar.
- **`alturaNaVertical`**: devolve um número em metros, ou `null` se a mira sobe ou desce mais de 80° ou bate no piso antes da parede.
- **`criarEstabilizador`**: `t` em milissegundos, sempre do mesmo relógio; `desvio` em radianos. Sem leitura: `{ direcao: null, estavel: false, desvio: null }`. Extras: `leitura(agora)`, para quando o sensor silencia com o celular imóvel, e `reiniciar()`, para a volta de segundo plano.
- **Materiais**: `piso` -> `{ areaComPerda, caixas, areaComprada, sobra }`; `tinta` -> `{ areaTotal, litros, latas, litrosComprados, sobra }`; `rodape` -> `{ comprimentoComPerda, barras, comprimentoComprado, sobra }`. `perdaPct` padrão 10, de 0 a 100; `demaos` padrão 2; `rendimento` em m² por litro e por demão.
- **Dados**: `salvar*` completa `id` e datas, inclusive os `id` de aberturas e móveis, e devolve o que foi gravado. `obterAmbiente` devolve `null` se não achar. `id`: até 64 letras, números, `_` ou `-`. Nomes: até 120 letras.
- **Cópia**: `exportarCopia` devolve texto JSON. `importarCopia` aceita esse texto, substitui o que tem o mesmo `id`, mantém o resto e devolve `{ projetos, ambientes, substituidos }`. Avise a pessoa antes, porque a versão da cópia vence mesmo que seja mais antiga.
- **`paraSVG`**: opções `{ largura: 800, cotas: true, fundo: '#ffffff' | null }`.
