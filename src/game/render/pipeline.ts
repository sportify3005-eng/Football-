import * as THREE from 'three';
import { shared } from './materials';

/** MRT (colour + normal/depth) scene pass, then ink + anime screen effects. */
export class Pipeline {
  renderer: THREE.WebGLRenderer;
  rt: THREE.WebGLRenderTarget;
  post: THREE.ShaderMaterial;
  private qScene = new THREE.Scene();
  private qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  pixelRatio: number;
  maxPR: number;
  private frameAvg = 16.7;
  private adaptTimer = 0;
  adaptive = true;
  w = 1;
  h = 1;
  fx = { speed: 0, speedCenter: new THREE.Vector2(0.5, 0.5), flash: 0, impact: 0, tint: new THREE.Color(1, 1, 1), dim: 0, letterbox: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.maxPR = Math.min(window.devicePixelRatio || 1, 2);
    this.pixelRatio = this.maxPR;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { count: 2, samples: this.maxPR >= 1.75 ? 2 : 4, stencilBuffer: true, depthBuffer: true });
    this.rt.textures.forEach((t, i) => {
      if (i === 1) t.type = THREE.HalfFloatType; // depth precision for ink lines
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
    });
    this.post = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: this.rt.textures[0] },
        tNormal: { value: this.rt.textures[1] },
        uRes: shared.uRes,
        uPR: shared.uPR,
        uTime: shared.uTime,
        uSpeed: { value: 0 },
        uCenter: { value: this.fx.speedCenter },
        uFlash: { value: 0 },
        uImpact: { value: 0 },
        uTint: { value: this.fx.tint },
        uDim: { value: 0 },
        uBox: { value: 0 },
      },
      vertexShader: `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor, tNormal;
        uniform vec2 uRes, uCenter;
        uniform float uPR, uTime, uSpeed, uFlash, uImpact, uDim, uBox;
        uniform vec3 uTint;
        in vec2 vUv;
        out vec4 fragColor;
        float hash(float n){ return fract(sin(n*127.1)*43758.5453); }
        void main() {
          vec2 px = max(uPR * 0.65, 0.8) / uRes;
          vec3 col = texture(tColor, vUv).rgb;
          vec4 c = texture(tNormal, vUv);
          vec4 a = texture(tNormal, vUv + vec2(px.x, px.y));
          vec4 b = texture(tNormal, vUv + vec2(-px.x, -px.y));
          vec4 d = texture(tNormal, vUv + vec2(-px.x, px.y));
          vec4 e = texture(tNormal, vUv + vec2(px.x, -px.y));
          float ok = step(0.98, min(min(a.a, b.a), min(min(d.a, e.a), c.a)));
          if (ok > 0.0) {
            float dn = length(a.xy - b.xy) + length(d.xy - e.xy);
            float z = max(c.z, 0.0005);
            float dz = (abs(a.z + b.z - 2.0*c.z) + abs(d.z + e.z - 2.0*c.z)) / z;
            float edge = max(smoothstep(0.55, 0.85, dn), smoothstep(0.012, 0.022, dz));
            col = mix(col, col * vec3(0.22, 0.14, 0.34), edge * 0.9);
          }
          // cinematic dim (keeps centre bright)
          vec2 q = vUv - uCenter;
          q.x *= uRes.x / uRes.y;
          float r = length(q);
          col = mix(col, col * vec3(0.25, 0.18, 0.45), uDim * smoothstep(0.18, 0.75, r));
          // speed lines: radial ink wedges, kept off the focal area
          if (uSpeed > 0.01) {
            float ang = atan(q.y, q.x);
            float cell = floor(ang * 42.0);
            float t = floor(uTime * 18.0);
            float h = hash(cell + t * 13.0);
            float wedge = 1.0 - abs(fract(ang * 42.0) - 0.5) * 2.0;
            float start = 0.34 + hash(cell * 3.1 + t) * 0.35;
            float line = step(0.62, h) * smoothstep(start, start + 0.3, r) * step(1.0 - smoothstep(start, start + 0.6, r) * 0.75, wedge);
            col = mix(col, mix(vec3(1.0), uTint, hash(cell) * 0.8), line * uSpeed);
          }
          // impact frame: two-tone posterise
          if (uImpact > 0.01) {
            float lum = dot(col, vec3(0.3, 0.55, 0.15));
            vec3 two = mix(vec3(0.09, 0.02, 0.2), mix(vec3(1.0), uTint, 0.35), step(0.48, lum));
            col = mix(col, two, uImpact);
          }
          col = mix(col, uTint, uFlash);
          // gentle grade + vignette
          float l = dot(col, vec3(0.3, 0.55, 0.15));
          col = mix(vec3(l), col, 1.08);
          vec2 v = vUv - 0.5;
          col *= 1.0 - dot(v, v) * 0.28;
          float bar = uBox * 0.1;
          if (vUv.y < bar || vUv.y > 1.0 - bar) col = vec3(0.05, 0.02, 0.1);
          fragColor = vec4(col, 1.0);
        }
      `,
    });
    this.qScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post));
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    const W = Math.max(2, Math.floor(w * this.pixelRatio));
    const H = Math.max(2, Math.floor(h * this.pixelRatio));
    this.rt.setSize(W, H);
    shared.uRes.value.set(W, H);
    shared.uPR.value = this.pixelRatio;
  }

  /** Adaptive pixel ratio from a smoothed frame time. */
  adapt(dtMs: number) {
    if (!this.adaptive) return;
    this.frameAvg += (Math.min(dtMs, 100) - this.frameAvg) * 0.05;
    this.adaptTimer += dtMs;
    if (this.adaptTimer < 1200) return;
    this.adaptTimer = 0;
    let pr = this.pixelRatio;
    if (this.frameAvg > 19) pr = Math.max(0.75, pr - 0.2);
    else if (this.frameAvg < 17.2) pr = Math.min(this.maxPR, pr + 0.1);
    if (Math.abs(pr - this.pixelRatio) > 0.01) {
      this.pixelRatio = pr;
      this.resize(this.w, this.h);
    }
  }

  render(scene: THREE.Scene, camera: THREE.Camera) {
    const u = this.post.uniforms;
    u.uSpeed.value = this.fx.speed;
    u.uFlash.value = this.fx.flash;
    u.uImpact.value = this.fx.impact;
    u.uDim.value = this.fx.dim;
    u.uBox.value = this.fx.letterbox;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.setClearColor(0x2a1a5e, 1);
    this.renderer.clear();
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.qScene, this.qCam);
  }
}
