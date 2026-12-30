const Luz = (() => {
  const T = window.THREE, NADA = new T.DataTexture(new Uint8Array(4), 1, 1, T.RGBAFormat); NADA.needsUpdate = true;
  const PC = [null, { dpr: 1.25, ms: 2, refl: 0, vol: 5, passos: 9, ini: 4 }, { dpr: 1.6, ms: 2, refl: .4, cada: 2, vol: 5, passos: 13, ini: 4 }, { dpr: 2, ms: 4, refl: .5, cada: 1, vol: 3, passos: 22, ini: 2 }];
  const BOLSO = [null, { dpr: 1, ms: 2, fixo: 1, passos: 10, ini: 4, bloom: 3 }, { dpr: 1.5, ms: 2, fixo: 1, passos: 13, ini: 4, bloom: 4 }];
  let NIVEIS = PC;
  const U = { tReflexo: { value: NADA }, mReflexo: { value: new T.Matrix4() }, uReflexo: { value: 0 }, uEspelho: { value: 0 }, tNuvem: { value: NADA }, uHdr: { value: 0 }, uTempo: { value: 0 } };
  let movel = [], ren, cena, cam, sol, gl, nivel = 0, W = 1, H = 1, quadro = 0, noite = 1, tinta = new T.Color('#fff'), tintaAlvo = new T.Color('#fff'), rt = {}, conferido = false;
  function veste(m, { liso = 0, esp = 0, poca = 0, vento = 0, hdr = 0 } = {}) {
    m.customProgramCacheKey = () => `luz${liso}|${esp}|${poca}|${vento}|${hdr}`;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = 'varying vec3 vMundo; varying float vCima; uniform float uTempo;\n' + s.vertexShader.replace('#include <project_vertex>', `
        vec4 oMundo = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          oMundo = instanceMatrix * oMundo;
          ${vento ? 'float bal = sin(uTempo * 1.7 + oMundo.x * .8 + oMundo.z * .5) * .6 + sin(uTempo * 3.1 + oMundo.x * 2.3) * .25; transformed.x += bal * position.y * position.y * ' + vento.toFixed(2) + ';' : ''}
        #endif
        vMundo = (modelMatrix * oMundo).xyz; vCima = ${hdr ? '0.' : '(modelMatrix * vec4(objectNormal, 0.)).y'};
        #include <project_vertex>`);
      let f = 'varying vec3 vMundo; varying float vCima; uniform sampler2D tReflexo, tNuvem; uniform mat4 mReflexo; uniform float uReflexo, uEspelho, uHdr;\n' + s.fragmentShader;
      f = f.replace('#include <clipping_planes_fragment>', 'if (uEspelho > .5 && vMundo.y < .06) discard;\n#include <clipping_planes_fragment>');
      if (hdr) f = f.replace('#include <tonemapping_fragment>', 'float forte = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)); if (uHdr > 0.) { gl_FragColor.rgb = pow(gl_FragColor.rgb, vec3(1.18)) * (.62 + uHdr * forte * forte); }\n#include <tonemapping_fragment>');
      else {
        f = f.replace('#include <map_fragment>', `#include <map_fragment>
          float mancha = texture2D(tNuvem, vMundo.xz * .061 + vMundo.y * .11).r; diffuseColor.rgb *= .84 + mancha * .32;
          float agua = ${poca ? 'smoothstep(.56, .64, texture2D(tNuvem, vMundo.xz * .043 + .31).r) * step(.05, vMundo.y) * step(vMundo.y, .1) * step(.95, vCima)' : '0.'}; diffuseColor.rgb *= 1. - agua * .55;`);
        f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .07, agua);');
        if (esp || poca) f = f.replace('#include <tonemapping_fragment>', `
          if (uReflexo > 0. && vCima > .95 && vMundo.y > -.05 && vMundo.y < .1) {
            float gasto = texture2D(tNuvem, vMundo.xz * .19 + .5).r, k = max(agua * .75, ${esp.toFixed(2)} * (.72 + .5 * gasto)) * uReflexo;
            vec2 uvR = (mReflexo * vec4(vMundo, 1.)).xy ${liso ? '' : '+ (texture2D(normalMap, vUv).xy - .5) * .012'};
            vec4 re = texture2D(tReflexo, uvR, mix(2.6 - gasto * 1.6, .3, agua));
            gl_FragColor.rgb = gl_FragColor.rgb * (1. - k * re.a) + re.rgb * k;
          }
          #include <tonemapping_fragment>`);
      }
      s.fragmentShader = f;
    };
    return m;
  }
  const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const tela = new T.Mesh(tri), palco = new T.Scene(), olho = new T.Camera(); tela.frustumCulled = false; palco.add(tela);
  const passe = (frag, uniforms, soma) => new T.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: soma ? T.CustomBlending : T.NoBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 vUv;\n' + frag });
  const v = x => ({ value: x }), limpo = x => { const a = ren.autoClear; ren.autoClear = false; x(); ren.autoClear = a; };
  function pinta(m, alvo) { tela.material = m; ren.setRenderTarget(alvo); limpo(() => ren.render(palco, olho)); }
  const desce = passe(`uniform sampler2D t; uniform vec2 px; uniform float corte;
    vec3 L(vec2 d) { vec3 c = min(texture2D(t, vUv + d * px).rgb, vec3(24.)); if (corte > 0.) { float m = max(c.r, max(c.g, c.b)), s = clamp(m - corte + .35, 0., .7); c *= max(s * s / 1.4, m - corte) / max(m, 1e-4); c /= 1. + max(c.r, max(c.g, c.b)) * .12; } return c; }
    void main() { vec3 c = L(vec2(0.)) * .125 + (L(vec2(-1., -1.)) + L(vec2(1., -1.)) + L(vec2(-1., 1.)) + L(vec2(1., 1.))) * .125 + (L(vec2(-2., -2.)) + L(vec2(2., -2.)) + L(vec2(-2., 2.)) + L(vec2(2., 2.))) * .03125 + (L(vec2(0., -2.)) + L(vec2(-2., 0.)) + L(vec2(2., 0.)) + L(vec2(0., 2.))) * .0625; gl_FragColor = vec4(c, 1.); }`, { t: v(null), px: v(new T.Vector2()), corte: v(0) });
  const sobe = passe(`uniform sampler2D t; uniform vec2 px; uniform float f;
    void main() { vec3 c = vec3(0.); for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) c += texture2D(t, vUv + vec2(float(i), float(j)) * px).rgb * (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); gl_FragColor = vec4(c / 16. * f, 0.); }`, { t: v(null), px: v(new T.Vector2()), f: v(1) }, true);
  const NC = 9, ar = passe(`#include <packing>
    uniform sampler2D tProf, tSombra, tNuvem; uniform mat4 inv, mSombra; uniform vec3 dir, corSol; uniform vec4 cone[${NC}], bola[2]; uniform vec3 corCone[${NC}], corBola[2]; uniform float passos, tempo, temSombra, fCone; const float TETO = 5.6;
    void main() {
      float z = texture2D(tProf, vUv).r; vec3 fim = (inv * vec4(vUv * 2. - 1., z * 2. - 1., 1.)).xyz; if (fim.y < -.6) fim -= dir * ((fim.y + .6) / dir.y);
      float t = max(0., (TETO - fim.y) / -dir.y); vec3 ini = fim - dir * t, soma = vec3(0.);
      float ruido = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      for (int i = 0; i < 22; i++) {
        if (float(i) >= passos) break;
        vec3 p = mix(ini, fim, (float(i) + ruido) / passos), luz = vec3(0.); float cai = clamp((TETO - p.y) / TETO, 0., 1.);
        for (int k = 0; k < ${NC}; k++) { vec2 q = (p.xz - cone[k].xy) / (cone[k].zw * mix(.1, 1., cai)); float d = max(0., 1. - dot(q, q)); luz += corCone[k] * d * d / (.22 + cai * 1.5); }
        luz *= fCone;
        for (int k = 0; k < 2; k++) { vec3 q = p - bola[k].xyz; float d = dot(q, q) / (bola[k].w * bola[k].w); luz += corBola[k] * exp(-d * 3.); }
        if (temSombra > .5) { vec4 s = mSombra * vec4(p, 1.); s.xyz /= s.w; float claro = step(s.z - .0025, unpackRGBAToDepth(texture2D(tSombra, s.xy))); vec2 fora = smoothstep(vec2(23., 19.), vec2(17., 13.), abs(p.xz)); luz += corSol * claro * exp(-max(p.y, 0.) * .5) * fora.x * fora.y; }
        float poeira = .45 + 1.1 * texture2D(tNuvem, p.xz * .07 + vec2(tempo * .006, p.y * .09 - tempo * .009)).r;
        soma += luz * poeira;
      }
      gl_FragColor = vec4(soma * t / passos, z);
    }`, { tProf: v(null), tSombra: v(NADA), tNuvem: U.tNuvem, inv: v(new T.Matrix4()), mSombra: v(null), dir: v(new T.Vector3()), corSol: v(new T.Color()), cone: v([]), corCone: v([]), bola: v([]), corBola: v([]), passos: v(16), tempo: v(0), temSombra: v(0), fCone: v(1) });
  const borra = passe(`uniform sampler2D t; uniform vec2 px;
    void main() { vec4 c = texture2D(t, vUv); vec3 s = c.rgb * .3; float w = .3; for (int i = 1; i < 4; i++) for (int l = 0; l < 2; l++) { vec4 q = texture2D(t, vUv + px * float(i) * (l == 0 ? 1. : -1.)); float k = (i == 1 ? .22 : i == 2 ? .12 : .05) * exp(-abs(q.a - c.a) * 180.); s += q.rgb * k; w += k; } gl_FragColor = vec4(s / w, c.a); }`, { t: v(null), px: v(new T.Vector2()) });
  const FINAL = `uniform sampler2D tCena, tProf, tBloom, tAr; uniform vec2 pxAr; uniform vec3 inclina, soma, potencia, sombra, alta, tinta; uniform vec4 mapaAr; uniform float vivo, expo, fBloom, contraste, satura, vinheta, tempo, prop;
    vec3 aces(vec3 c) { c = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .432951) + .238081); return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.); }
    void main() {
      vec4 c = texture2D(tCena, vUv); vec3 a = vec3(0.); float w = 1.;
      #ifdef FIXO
      a = texture2D(tAr, vUv * mapaAr.xy + mapaAr.zw).rgb * vivo;
      #else
      float z = texture2D(tProf, vUv).r; w = 0.;
      vec2 g = vUv / pxAr - .5, b = floor(g), f = g - b;
      for (int i = 0; i < 2; i++) for (int j = 0; j < 2; j++) { vec2 o = vec2(float(i), float(j)); vec4 q = texture2D(tAr, (b + o + .5) * pxAr); float k = ((i == 0 ? 1. - f.x : f.x) * (j == 0 ? 1. - f.y : f.y) + .001) * (exp(-abs(q.a - z) * 220.) + .0005); a += q.rgb * k; w += k; }
      #endif
      vec2 d = (vUv - vec2(.5, .45)) * vec2(prop, 1.) / max(1., prop * .8); float r = length(d);
      vec3 fundo = mix(vec3(.062, .076, .082), vec3(.019, .023, .025), smoothstep(0., .75, r));
      vec3 h = fundo * (1. - c.a) + c.rgb + a / w + texture2D(tBloom, vUv).rgb * fBloom;
      h = aces(h * expo / .6); h = mix(h * 12.92, 1.055 * pow(max(h, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, h));
      h = pow(max(h * inclina + soma, 0.), potencia);
      float l = dot(h, vec3(.2126, .7152, .0722)); h += sombra * (1. - smoothstep(0., .5, l)) * smoothstep(0., .12, l) + alta * smoothstep(.4, 1., l);
      h = mix(h, h * h * (3. - 2. * h), contraste); l = dot(h, vec3(.2126, .7152, .0722)); h = mix(vec3(l), h, satura + .12 * (1. - l)); h *= mix(vec3(1.), tinta, .1);
      h *= 1. - vinheta * smoothstep(.35, 1.05, r);
      float n = fract(sin(dot(gl_FragCoord.xy + fract(tempo) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5; h += n * mix(.02, .006, l);
      gl_FragColor = vec4(clamp(h, 0., 1.), 1.);
    }`, UF = { mapaAr: v(new T.Vector4(1, 1, 0, 0)), vivo: v(0), tCena: v(null), tProf: v(null), tBloom: v(null), tAr: v(null), pxAr: v(new T.Vector2()), inclina: v(new T.Vector3()), soma: v(new T.Vector3()), potencia: v(new T.Vector3()), sombra: v(new T.Vector3()), alta: v(new T.Vector3()), tinta: v(new T.Color('#fff')), expo: v(1), fBloom: v(.5), contraste: v(.2), satura: v(1), vinheta: v(.3), tempo: v(0), prop: v(1) }, final = passe(FINAL, UF), finalFixo = passe('#define FIXO\n' + FINAL, UF);
  const CORES = {
    noite: { inclina: [1.05, 1.0, .97], soma: [-.012, -.006, .004], potencia: [1.02, 1, .97], sombra: [-.016, .006, .026], alta: [.026, .01, -.014], contraste: .38, satura: 1.22, vinheta: .4, expo: .8, bloom: .6 },
    dia: { inclina: [1.03, 1.01, .98], soma: [0, 0, .004], potencia: [1, 1, 1], sombra: [-.006, .002, .014], alta: [.02, .01, -.016], contraste: .2, satura: 1.16, vinheta: .2, expo: .68, bloom: .22 }
  };
  function solta() { for (const r of Object.values(rt).flat()) { r.depthTexture?.dispose(); r.dispose(); } rt = {}; }
  const alvo = (w, h, o = {}) => new T.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, stencilBuffer: false, ...o });
  function prepara() {
    solta(); if (!nivel) return; const n = NIVEIS[nivel], w = W * ren.getPixelRatio() | 0, h = H * ren.getPixelRatio() | 0;
    const o = { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, stencilBuffer: false };
    if (n.ms && !semMs) { rt.cena = new T.WebGLMultisampleRenderTarget(w, h, o); rt.cena.samples = Math.min(n.ms, w * h > 2.4e6 ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES)); } else rt.cena = new T.WebGLRenderTarget(w, h, o);
    if (!n.fixo) rt.cena.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType);
    if (n.refl) rt.reflexo = alvo(w * n.refl, h * n.refl, { depthBuffer: true, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
    if (n.fixo) { rt.reflexo = alvo(1024, 704, { depthBuffer: true, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }); rt.fundo = alvo(640, 440, { depthBuffer: true }); rt.fundo.depthTexture = new T.DepthTexture(640, 440, T.UnsignedIntType); guardado = null; }
    rt.bloom = []; for (let i = 0, k = n.ini; i < (n.bloom || 6) && Math.min(w, h) / k > 8; i++, k *= 2) rt.bloom.push(alvo(w / k, h / k));
    rt.ar = [0, 1].map(() => n.fixo ? alvo(640, 440) : alvo(w / n.vol, h / n.vol));
    U.uReflexo.value = n.refl ? 1 : 0;
  }
  let semMs = false;
  const espelho = new T.OrthographicCamera(), VIRA = new T.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), P = new T.Vector3(), D = new T.Vector3();
  function reflete(cam) {
    for (const k of ['left', 'right', 'top', 'bottom', 'near', 'far']) espelho[k] = cam[k]; espelho.updateProjectionMatrix();
    cam.getWorldDirection(D); P.copy(cam.position); espelho.position.set(P.x, -P.y, P.z); espelho.up.set(0, 1, 0); espelho.lookAt(P.x + D.x, -P.y - D.y, P.z + D.z); espelho.updateMatrixWorld();
    U.tReflexo.value = NADA; U.uEspelho.value = 1; const r = U.uReflexo.value; U.uReflexo.value = 0;
    ren.setRenderTarget(rt.reflexo); ren.clear(); ren.render(cena, espelho);
    U.uEspelho.value = 0; U.uReflexo.value = r; U.tReflexo.value = rt.reflexo.texture; U.mReflexo.value.copy(VIRA).multiply(espelho.projectionMatrix).multiply(espelho.matrixWorldInverse);
  }
  function areja(cam, prof, n, t) { // passe da luz volumétrica, visto por `cam`
    const a = ar.uniforms; a.tProf.value = prof; a.inv.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse).invert(); cam.getWorldDirection(a.dir.value); a.passos.value = n.passos; a.tempo.value = t;
    a.temSombra.value = sol.shadow.map ? 1 : 0; if (sol.shadow.map) a.tSombra.value = sol.shadow.map.texture; a.mSombra.value = sol.shadow.matrix; pinta(ar, rt.ar[0]);
    for (const [i, x, y] of [[0, 1, 0], [1, 0, 1]]) { borra.uniforms.t.value = rt.ar[i].texture; borra.uniforms.px.value.set(x / rt.ar[0].width, y / rt.ar[0].height); pinta(borra, rt.ar[1 - i]); }
  }
  const ampla = new T.OrthographicCamera(-25, 25, 17.2, -17.2, 1, 140), A0 = new T.Vector3(), A1 = new T.Vector3(), antes = new T.Vector3(); let guardado = null, vivo = 0;
  function reusa(n, t) {
    cam.getWorldDirection(D); const parada = D.distanceToSquared(antes) < 1e-8; antes.copy(D);
    if (!guardado || D.distanceToSquared(guardado) > 1e-8) {
      vivo = 0;
      if (parada) {
        guardado = D.clone(); ampla.position.copy(D).multiplyScalar(-60); ampla.quaternion.copy(cam.quaternion); ampla.updateMatrixWorld();
        movel.forEach(g => { g.visible = false; }); reflete(ampla); ren.setRenderTarget(rt.fundo); ren.clear(); ren.render(cena, ampla); movel.forEach(g => { g.visible = true; });
        areja(ampla, rt.fundo.depthTexture, n, t);
      }
    } else vivo = Math.min(1, vivo + .12);
    A0.set(0, 0, 0).unproject(cam).project(ampla).multiplyScalar(.5).addScalar(.5); A1.set(1, 1, 0).unproject(cam).project(ampla).multiplyScalar(.5).addScalar(.5);
    const x = (A1.x - A0.x) * 2, y = (A1.y - A0.y) * 2; UF.mapaAr.value.set(x, y, A0.x - x / 2, A0.y - y / 2); UF.vivo.value = U.uReflexo.value = vivo;
  }
  function desenha(tempo) {
    if (tempo !== undefined) U.uTempo.value = tempo; const t = U.uTempo.value;
    if (!nivel) { ren.setRenderTarget(null); ren.render(cena, cam); return; }
    const n = NIVEIS[nivel];
    if (rt.reflexo && quadro % (n.cada || 1) === 0 && !n.fixo) reflete(cam); quadro++; if (n.fixo) reusa(n, t);
    if (!conferido) for (let i = 0; i < 8 && gl.getError(); i++);
    ren.setRenderTarget(rt.cena); ren.clear(); ren.render(cena, cam);
    if (!conferido) {
      conferido = true; ren.setRenderTarget(rt.cena); const ruim = gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE || gl.getError() !== 0;
      if (ruim) { ren.setRenderTarget(null); if (!semMs) { semMs = true; conferido = false; prepara(); } else muda(0); return desenha(); }
    }
    const bl = rt.bloom; let de = rt.cena;
    bl.forEach((b, i) => { desce.uniforms.t.value = de.texture; desce.uniforms.px.value.set(1 / de.width, 1 / de.height); desce.uniforms.corte.value = i ? 0 : 1.15; pinta(desce, b); de = b; });
    for (let i = bl.length - 1; i > 0; i--) { sobe.uniforms.t.value = bl[i].texture; sobe.uniforms.px.value.set(1 / bl[i].width, 1 / bl[i].height); sobe.uniforms.f.value = .92; pinta(sobe, bl[i - 1]); }
    if (!n.fixo) areja(cam, rt.cena.depthTexture, n, t);
    const f = UF, c = CORES[noite ? 'noite' : 'dia']; f.tCena.value = rt.cena.texture; f.tProf.value = rt.cena.depthTexture || null; f.tBloom.value = bl[0].texture; f.tAr.value = rt.ar[0].texture; f.pxAr.value.set(1 / rt.ar[0].width, 1 / rt.ar[0].height);
    for (const k of ['inclina', 'soma', 'potencia', 'sombra', 'alta']) f[k].value.fromArray(c[k]); for (const k of ['contraste', 'satura', 'vinheta', 'expo']) f[k].value = c[k];
    f.fBloom.value = c.bloom * (n.ini > 2 ? 1.1 : 1) * .5; tinta.lerp(tintaAlvo, .12); f.tinta.value.copy(tinta); f.tempo.value = t; f.prop.value = W / H; pinta(n.fixo ? finalFixo : final, null);
  }
  function muda(k) { nivel = k; const direto = !k; ren.toneMapping = direto ? T.ACESFilmicToneMapping : T.NoToneMapping; U.uHdr.value = direto ? 0 : .8; U.uReflexo.value = 0; U.tReflexo.value = NADA; cena.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
  return {
    veste, desenha, prepara,
    inicia(o) {
      ({ ren, cena, cam, sol, movel } = o); if (o.leve) NIVEIS = BOLSO; gl = ren.getContext(); U.tNuvem.value = o.nuvem; const a = ar.uniforms, cor = q => new T.Color(q.cor).convertSRGBToLinear().multiplyScalar(q.f);
      const C = o.cones.slice(0, NC); while (C.length < NC) C.push({ x: 999, z: 999, rx: 1, rz: 1, cor: '#000', f: 0 });
      a.cone.value = C.map(q => new T.Vector4(q.x, q.z, q.rx, q.rz)); a.corCone.value = C.map(cor); a.bola.value = o.bolas.map(q => new T.Vector4(q.x, q.y, q.z, q.r)); a.corBola.value = o.bolas.map(cor);
      const pode = ren.capabilities.isWebGL2 && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); muda(pode ? Math.min(o.teto ?? 9, NIVEIS.length - 1) : 0);
    },
    nitidez: () => nivel ? NIVEIS[nivel].dpr : NIVEIS === BOLSO ? 1 : 1.4,
    tamanho(w, h) { W = w; H = h; prepara(); },
    nivel(k) { if (k === undefined) return nivel; muda(Math.min(k, NIVEIS.length - 1)); },
    noite(x) { if (x !== noite) guardado = null; noite = x; const a = ar.uniforms; a.corSol.value.set(x ? '#7fa8d8' : '#ffdca8').multiplyScalar(x ? .005 : .02); a.fCone.value = x ? .024 : .008; },
    foco(cor) { tintaAlvo.set(cor || '#ffffff'); if (cor) { const m = Math.max(tintaAlvo.r, tintaAlvo.g, tintaAlvo.b); tintaAlvo.multiplyScalar(1 / m); } }
  };
})();
