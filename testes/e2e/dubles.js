// Só para teste. Uma sala de mentira para a câmera (sensor) e um dublê de WebXR.

/** Ângulos do deviceorientation para quem olha na direção (x, y, z) do mundo, sem girar o pulso. */
export function angulosPara({ x, y, z }) {
  const n = Math.hypot(x, y, z);
  const g = 180 / Math.PI;
  // gamma = 0: direção = (-sen a · sen b, cos a · sen b, -cos b)
  return { alpha: ((Math.atan2(-x, y) * g) + 360) % 360, beta: Math.acos(-z / n) * g, gamma: 0 };
}

/**
 * Entra na página antes do app (addInitScript). O mundo do WebXR tem y para cima e a frente em -z.
 * O teste comanda por window.__xr: olhar(camera, alvo), perder(bool), superficies, sistemaEncerra().
 */
export function dubleXR(opcoes) {
  const X = {
    piso: 0.37, // o zero do WebXR não é o piso
    superficies: [], // { y, x0, x1, z0, z1 }: mesa, cama
    camera: { x: 0, y: 1.8, z: 0 }, dir: { x: 0, y: -0.8, z: -0.6 }, perdido: false, sessao: null, pedidos: [], ancoras: [], deriva: { x: 0, z: 0 },
    olhar(c, a) { X.camera = c; const d = { x: a.x - c.x, y: a.y - c.y, z: a.z - c.z }; const n = Math.hypot(d.x, d.y, d.z); X.dir = { x: d.x / n, y: d.y / n, z: d.z / n }; },
    sistemaEncerra() { X.sessao?.encerrar(); },
    reset(transform) { X.espaco.dispatchEvent(Object.assign(new Event('reset'), { transform })); },
  };
  window.__xr = X;

  class XRRigidTransformFalso {
    constructor(p = {}, matrix = null) {
      this.matrix = matrix ?? new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p.x ?? 0, p.y ?? 0, p.z ?? 0, 1]);
      this.position = { x: this.matrix[12], y: this.matrix[13], z: this.matrix[14] };
    }
    get inverse() { // rotação ortonormal: transposta
      const m = this.matrix;
      const r = new Float32Array(16);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 4 + j] = m[j * 4 + i];
      for (let j = 0; j < 3; j++) r[12 + j] = -(r[j] * m[12] + r[4 + j] * m[13] + r[8 + j] * m[14]);
      r[15] = 1;
      return new XRRigidTransformFalso({}, r);
    }
  }
  window.XRRigidTransform = XRRigidTransformFalso;
  const poseDaCamera = () => {
    const f = X.dir;
    const n = Math.hypot(f.x, f.z) || 1;
    const dir = { x: -f.z / n, y: 0, z: f.x / n };
    const c = { x: dir.y * f.z - dir.z * f.y, y: dir.z * f.x - dir.x * f.z, z: dir.x * f.y - dir.y * f.x };
    return new XRRigidTransformFalso({}, new Float32Array([dir.x, dir.y, dir.z, 0, c.x, c.y, c.z, 0, -f.x, -f.y, -f.z, 0, X.camera.x, X.camera.y, X.camera.z, 1]));
  };
  class Espaco extends EventTarget {}
  class Sessao extends EventTarget {
    constructor(init) {
      super();
      this.vivo = true;
      this.visibilityState = 'visible';
      this.renderState = {};
      if (opcoes.camada !== false) this.domOverlayState = { type: 'screen' };
      this.enabledFeatures = [...init.requiredFeatures, ...init.optionalFeatures];
    }
    updateRenderState(s) { Object.assign(this.renderState, s); }
    async requestReferenceSpace(t) { const e = new Espaco(); if (t === 'local') X.espaco = e; return e; }
    async requestHitTestSource() { return { cancel() {} }; }
    requestAnimationFrame(f) { return requestAnimationFrame((t) => { if (this.vivo) f(t, new Quadro()); }); }
    encerrar() { if (!this.vivo) return; this.vivo = false; this.dispatchEvent(new Event('end')); }
    async end() { if (!this.vivo) throw new Error('já acabou'); this.encerrar(); }
  }
  class Quadro {
    constructor() { this.trackedAnchors = new Set(X.ancoras); }
    getViewerPose() {
      if (X.perdido) return null;
      const transform = poseDaCamera();
      const h = innerHeight / innerWidth;
      const P = new Float32Array(16);
      P[0] = 2.2; P[5] = 2.2 / h; P[10] = -1; P[11] = -1; P[14] = -0.02;
      return { transform, emulatedPosition: false, views: [{ transform, projectionMatrix: P }] };
    }
    getHitTestResults() {
      const { camera: c, dir: d } = X;
      if (d.y >= 0) return [];
      const em = (y) => { const t = (y - c.y) / d.y; return { x: c.x + d.x * t, y, z: c.z + d.z * t, t }; };
      const hits = X.superficies.map((s) => ({ s, p: em(s.y) })).filter(({ s, p }) => p.t > 0 && p.x > s.x0 && p.x < s.x1 && p.z > s.z0 && p.z < s.z1).map(({ p }) => p);
      if (!X.semPiso) hits.push(em(X.piso));
      return hits.sort((a, b) => a.t - b.t).map((p) => ({ getPose: () => ({ transform: new XRRigidTransformFalso(p) }) }));
    }
    async createAnchor(t) {
      const a = { t, anchorSpace: {}, delete() { X.ancoras = X.ancoras.filter((x) => x !== a); } };
      a.anchorSpace.ancora = a;
      X.ancoras.push(a);
      return a;
    }
    getPose(espaco) { const p = espaco.ancora.t.position; return { transform: new XRRigidTransformFalso({ x: p.x + X.deriva.x, y: p.y, z: p.z + X.deriva.z }) }; }
  }
  window.XRWebGLLayer = class { constructor(s, gl) { // o desenho aparece na página, atrás dos botões, para poder ser conferido
      this.framebuffer = null;
      gl.canvas.width = innerWidth; gl.canvas.height = innerHeight;
      gl.canvas.id = 'gl-do-teste';
      gl.canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:#8a8f8c';
      document.body.append(gl.canvas);
    }
    getViewport() { return { x: 0, y: 0, width: innerWidth, height: innerHeight }; } };
  Object.defineProperty(navigator, 'xr', { configurable: true, value: {
    isSessionSupported: async () => opcoes.suportado !== false,
    requestSession: async (modo, init) => {
      X.pedidos.push({ modo, requiredFeatures: init.requiredFeatures, optionalFeatures: init.optionalFeatures, gesto: navigator.userActivation.isActive });
      if (opcoes.rejeitar) throw new DOMException('recusada no teste', opcoes.rejeitar);
      X.sessao = new Sessao(init);
      return X.sessao;
    },
  } });
}
