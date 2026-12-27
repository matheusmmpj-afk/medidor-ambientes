# Pesquisa: medir ambientes pela câmera (foco Android)

Consulta em 27/12/2026. Alvo: PWA estático, JavaScript sem framework, custo zero, uso pessoal, celular Android (modelo não informado).
Marcas de confiança: **[F]** lido na fonte (código, licença, histórico de commits ou npm); **[B]** só em resumo de busca, página original não aberta; **[I]** cálculo ou inferência nossa.

## 1. Recomendação

1. **Método principal: WebXR no Chrome Android**, marcando os cantos do piso um a um. Chão pelo `hit-test`; `anchors` e `plane-detection` como opcionais.
2. **Alternativa sempre disponível: mira por inclinação** (altura do celular + ângulo), para aparelho sem ARCore ou quando o rastreamento falha. Serve para cômodo pequeno e estimativa.
3. **Entrada manual e calibração com trena em todos os modos.** Uma parede medida corrige a escala, mas não corrige canto marcado no lugar errado.
4. **Não adotar editor pronto.** Os vivos trazem framework e escopo demais. Planta em SVG próprio; copiar ideias, não a base.
5. **Fora da primeira versão:** foto com folha A4, IA de layout e `depth-sensing`.

Alerta de mercado: o magicplan, referência do setor, **retirou o escaneamento AR do Android** alegando limitações técnicas, e indica trena a laser [B: [ajuda](https://help.magicplan.app/scan-a-room-with-the-camera-of-your-mobile-device-android)]. AR no Android funciona, mas varia por aparelho: o app deve mostrar a medida como estimativa e pedir conferência.

## 2. Projetos

Data = último commit no ramo principal ou, onde indicado, última versão no npm. Licenças lidas no arquivo do repositório [F], salvo aviso.

| Projeto | Licença | Atividade | O que aproveitar | Veredito |
|---|---|---|---|---|
| [three.js](https://github.com/mrdoob/three.js) | MIT | npm 0.188.0, 21/12/2026 | `webxr_ar_hittest.html`: retículo e ciclo do hit-test | **Usar** (ou WebGL puro, se o peso incomodar) |
| [webxr-samples](https://github.com/immersive-web/webxr-samples) | MIT | 19/11/2026 | `hit-test-anchors.html`, `proposals/plane-detection.html`, `phone-ar-depth.html` | **Referência principal** |
| [Sizer](https://github.com/rtkCode/Sizer) | **sem licença** | 04/12/2020 | Fluxo de medir entre dois pontos | Só olhar; não copiar código |
| [ARTapeMeasure.js](https://github.com/cs-util-com/ARTapeMeasure.js) | **GPL-3.0** | 11/10/2025 | Ideias de interface | Não copiar código |
| [openPlan3D](https://github.com/laanlabs/openPlan3D) | MIT | 27/12/2026 | Portas/janelas, SVG/DXF/PDF, importação de RoomPlan | Melhor referência de planta; usa SvelteKit, não embutir |
| [Pascal Editor](https://github.com/pascalorg/editor) | MIT | 27/12/2026 | Modelagem 3D | Pesado (React/WebGPU); não usar |
| [Arcada](https://github.com/mehanix/arcada) | Apache-2.0 | 14/10/2026 | Encaixe de paredes, portas, ferramenta de medida | Referência; React + Pixi |
| [blueprint-js](https://github.com/aalavandhaann/blueprint-js) | MIT | 11/11/2026 | Fork vivo do blueprint3d | Referência para 3D futuro |
| [blueprint3d](https://github.com/furnishup/blueprint3d) | MIT | 10/07/2016 | Modelo canto/parede/cômodo | Parado; só estudar |
| [react-planner](https://github.com/cvdlab/react-planner) | MIT | 03/11/2019 | Catálogo de elementos | Parado; não usar |
| [Camera_Measure](https://github.com/baechirhoon/camera_measure) | **não encontrada** | não confirmada | Distância e altura por inclinação (app Android) | Só conceito |
| [@techstark/opencv-js](https://github.com/TechStark/opencv-js) | Apache-2.0 (npm) | npm 5.0.0-release.1, 24/06/2026 | Homografia | Pacote de 14,7 MB; homografia de 4 pontos cabe em JS próprio |
| [jscanify](https://github.com/puffinsoft/jscanify) | MIT | npm 1.4.3, 20/07/2026 | Achar a folha na foto | Futuro; depende de OpenCV |
| [js-aruco2](https://github.com/damianofalcioni/js-aruco2) | MIT | npm 2.0.0, 19/06/2025 | Marcador impresso como escala | Melhor que A4 se houver modo foto (0,4 MB) |
| [HorizonNet](https://github.com/sunset1995/HorizonNet) | MIT | 07/06/2026 | Layout a partir de panorama 360 | Futuro; Python, exige panorama |
| [LGT-Net](https://github.com/zhigangjiang/LGT-Net) | MIT | 25/07/2026 | Idem | Futuro |
| [LayoutNetv2](https://github.com/zouchuhang/LayoutNetv2) | MIT | 18/11/2021 | Idem | Parado |
| [Depth Anything V2](https://github.com/DepthAnything/Depth-Anything-V2) | Small Apache-2.0; **Base/Large CC-BY-NC** | 24/03/2026 | Profundidade por foto | Só o Small; escala não serve para medir obra [I] |

A licença do código não garante a dos pesos de IA nem a dos dados de treino; conferir caso a caso.
Não achamos app web aberto, vivo e de licença permissiva que faça o fluxo completo câmera → planta → material.

## 3. WebXR no Chrome Android

Versões nos [dados da MDN](https://github.com/mdn/browser-compat-data); estado padrão no ramo principal do [código do Chromium](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/platform/runtime_enabled_features.json5) [F].

| Recurso | Desde | Ativo por padrão | Observação |
|---|---|---|---|
| `immersive-ar` + `hit-test` | 81 | sim | Exige HTTPS e toque para abrir |
| `dom-overlay` | 83 | sim | HTML sobre a câmera |
| `anchors` | 85 | sim | Sem âncora persistente entre sessões |
| `depth-sensing` | 90 | sim, se o aparelho suportar | No ARCore: só `cpu-optimized`, com `luminance-alpha` ou `unsigned-short` |
| `plane-detection` | **147** (abril/2026) | sim | Polígonos e orientação; pedir como opcional |
| `entityTypes` no hit-test | n/d | **não** (experimental) | Sem a flag, o hit-test só acerta **planos**, não pontos |
| Malha e rastreamento de imagem | n/d | não | Não depender |

**Detectar suporte, em camadas**
1. `navigator.xr` existe e `await navigator.xr.isSessionSupported('immersive-ar')` é `true`.
2. Mesmo com `true`, `requestSession` pode falhar: o Chrome pode ainda precisar instalar ou atualizar o Google Play Services for AR, e mostra o próprio aviso [F: `arcore_install_helper.cc`]. Tratar a rejeição e oferecer a mira.
3. Pedir só `hit-test` em `requiredFeatures`; o resto em `optionalFeatures`. Depois, ler `session.enabledFeatures`.

**Aparelhos:** conferir o modelo na [lista oficial do ARCore](https://developers.google.com/ar/devices) (não conseguimos abri-la daqui). Regra geral: Android 7.0 ou superior, com exceções por modelo; mais de 85% dos aparelhos ativos têm Depth API [B]. Marca e faixa de preço não garantem suporte.

**iPhone (nota curta):** o Safari do iOS não tem WebXR até a 27.3, segundo o [caniuse](https://caniuse.com/webxr) [F]. Restam mira e manual. O sensor exige `DeviceOrientationEvent.requestPermission()` chamado dentro de um toque. A MDN passou a listar o mesmo método no Chrome 152: testar se a função existe, não o sistema.

## 4. Precisão por método

| Método | Aparelhos | Números publicados | Esperado em cômodo de 3 a 6 m [I] | Esforço |
|---|---|---|---|---|
| WebXR/ARCore | Android com ARCore | Deriva de ~1% do caminho andado e precisão local abaixo de 10 cm ([ISPRS 2019](https://isprs-archives.copernicus.org/articles/XLII-2-W17/135/2019/isprs-archives-XLII-2-W17-135-2019.pdf)) [B]; acerto médio ARCore 89,4% e ARKit 99,4% em 10 a 100 cm (ITU 2022) [B] | 3 a 10 cm por parede; pior com canto escondido | Médio |
| AR marcando cômodo (iPhone) | referência | Erro de 3 a 20 cm por parede, média 8,5 cm; pior com armário no rodapé ([Nomtek](https://www.nomtek.com/blog/getting-a-room-plan-with-arkit)) [B] | n/d | n/d |
| Mira por inclinação | Qualquer um com sensor | Erro sistemático do sensor, corrigível por regressão ([Silva Fennica 2014](https://silvafennica.fi/article/1114), árvores) [B] | Ver tabela abaixo | Baixo |
| Foto + referência | Todos | ±5 mm em objetos ([arXiv 1609.07597](https://arxiv.org/pdf/1609.07597.pdf)) [B] | Só vale no plano da folha; extrapolar de 30 cm para 4 m amplia o erro | Médio/alto |
| RoomPlan (nativo) | iPhone/iPad com LiDAR | Sem estudo com erro por parede; relato de ~15 cm em fórum [B] | n/d | Alto |
| Trena a laser | Todos | Referência | Milímetros | Mínimo |

Não encontramos estudo de WebXR/ARCore medindo paredes de 3 a 6 m. A faixa de 3 a 10 cm é hipótese e **precisa de teste com trena no aparelho real**.

**Mira: erro de distância com o celular a 1,50 m do chão** [I]

| Distância | Erro de 0,5° | Erro de 1° | Altura errada em 5 cm |
|---|---|---|---|
| 2 m | 4 cm | 7 cm | 7 cm |
| 3 m | 7 cm | 14 cm | 10 cm |
| 4 m | 11 cm | 22 cm | 13 cm |
| 6 m | 23 cm | 48 cm | 20 cm |

Acima de 3 m, avisar que a medida é grosseira. O ângulo horizontal vem da bússola/giroscópio e também desvia perto de metal.

**Adequação ao uso:** AR calibrada atende compra de piso e tinta (com perda) e estudo de layout. Vistoria: registrar método e margem. Móvel planejado, bancada, vidro e esquadria: **sempre trena**.

## 5. Como marcar cantos

- **Achar o chão primeiro.** Mover o celular de lado por alguns segundos antes de liberar a marcação; aceitar só plano horizontal, o mais baixo e amplo, para não medir mesa ou cama.
- **Fixar a altura do chão.** Depois de estável, calcular os cantos pela interseção do raio da câmera com esse plano infinito, em vez de depender do polígono já detectado. Reduz falhas em canto ainda não mapeado.
- **Canto escondido por móvel**, em ordem de preferência:
  1. marcar dois pontos visíveis no rodapé de cada parede e calcular o encontro das duas retas;
  2. usar o canto do teto na mesma vertical (exige pé-direito conhecido);
  3. mirar "através" do móvel com a grade do chão, como faz o magicplan [B].
- **Piso liso, parede branca, vidro, brilho e pouca luz** prejudicam o ARCore [B: [guia do Google](https://developers.google.com/ar/design/environment/definition)]. Acender a luz e pôr jornal, fita ou tapete estampado no chão ajuda [I]. Se o hit-test falhar por alguns segundos, dizer o motivo provável e oferecer a mira.
- **Reduzir a deriva.** Andar pouco, sem girar rápido, e chegar a 1 a 2 m de cada canto. Mediana de ~10 a 20 leituras com o celular parado.
- **Medir o próprio erro.** Marcar de novo o primeiro canto no fim: a distância entre as duas marcas é o erro de fechamento. Até ~5 cm, seguir; acima de ~10 cm, sugerir refazer (limites iniciais, a calibrar).
- **Esquadrejar é opção, não padrão.** Forçar 90° esconde parede torta, justamente o que importa em vistoria e móvel sob medida.
- **Altura da parede:** o teto liso raramente vira plano; pedir o pé-direito com trena ou mirar a quina.

## 6. Futuro

- **Android nativo (ARCore SDK):** mais controle (pontos, profundidade), mesmo motor de rastreamento; não promete precisão muito maior [I].
- **RoomPlan:** o melhor fluxo automático, mas só em iPhone/iPad com LiDAR. O openPlan3D mostra como importar.
- **IA no navegador:** `onnxruntime-web` (MIT) e `transformers.js` (Apache-2.0) rodam modelos no celular, mas download e bateria pesam. Uso razoável: sugerir cantos, nunca definir a medida.
- **`depth-sensing`:** o Chrome espera mapa de cerca de 160x120 pontos [F]; útil para esconder objetos atrás de móveis, fraco para milímetros [I].

## 7. O que não foi confirmado

- Páginas do Google (lista ARCore), WebKit Bugzilla, Silva Fennica e ITU estavam bloqueadas na rede: seus dados vêm de resumo de busca.
- Atividade do Camera_Measure e se cada repositório está arquivado (não vimos aviso de arquivamento nos que abrimos).
- O ramo principal do Chromium pode estar à frente do Chrome instalado; por isso, detectar recurso, nunca versão.
- Nenhum código foi executado e nada foi testado em celular.
