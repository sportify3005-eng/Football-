import * as THREE from 'three';
import { G_OUT, outlineMaterial, rampTex, shared, G_COMMON, toonMaterial } from '../render/materials';
import { BR } from '../sim/ball';

/* shapes: 0 disc, 1 star spark, 2 ink splat, 3 flame tongue, 4 blade, 5 ring */
interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; drag: number; life: number; max: number; size: number; rot: number; vr: number; shape: number; color: THREE.Color }
const CAP = 900;

export class VFX {
  group = new THREE.Group();
  private parts: P[] = [];
  private geo: THREE.InstancedBufferGeometry;
  private aPos = new Float32Array(CAP * 4);
  private aCol = new Float32Array(CAP * 4);
  private aRot = new Float32Array(CAP * 2);
  private rings: { mesh: THREE.Mesh; t: number; dur: number; r: number }[] = [];
  private trail: THREE.Vector3[] = [];
  private trailMesh: THREE.Mesh;
  trailColor = new THREE.Color(0xffffff);
  trailColor2 = new THREE.Color(0x9fe8ff);
  trailPower = 0;
  private camX = 0;
  private camZ = 30;

  constructor() {
    const q = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = q.index;
    this.geo.setAttribute('position', q.getAttribute('position'));
    this.geo.setAttribute('uv', q.getAttribute('uv'));
    const attr = (a: Float32Array, n: number) => new THREE.InstancedBufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aPos', attr(this.aPos, 4));
    this.geo.setAttribute('aCol', attr(this.aCol, 4));
    this.geo.setAttribute('aRot', attr(this.aRot, 2));
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aPos, aCol; attribute vec2 aRot;
        varying vec2 vUv; varying vec4 vC; varying float vShape, vZ;
        void main() {
          vUv = uv * 2.0 - 1.0; vC = aCol; vShape = aCol.a;
          vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
          float c = cos(aRot.x), s = sin(aRot.x);
          vec2 q = position.xy * aPos.w;
          q.y *= aRot.y;
          mv.xy += mat2(c, s, -s, c) * q;
          vZ = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${G_OUT}
        varying vec2 vUv; varying vec4 vC; varying float vShape, vZ;
        void main() {
          vec2 p = vUv; float r = length(p); float a = atan(p.y, p.x);
          int s = int(vShape + 0.5);
          vec3 col = vC.rgb;
          if (s == 0) { if (r > 1.0) discard; if (r < 0.55) col = mix(col, vec3(1.0), 0.6); }
          else if (s == 1) { float d = pow(abs(p.x), 0.55) + pow(abs(p.y), 0.55); if (d > 1.0) discard; if (d < 0.7) col = vec3(1.0); }
          else if (s == 2) { float edge = 0.55 + 0.28 * sin(a * 7.0) * sin(a * 3.0 + 1.0) + 0.14 * sin(a * 13.0); if (r > edge) discard; }
          else if (s == 6) { float edge = 0.62 + 0.26 * sin(a * 7.0) * sin(a * 3.0 + 1.0) + 0.12 * sin(a * 13.0); if (r > edge || r < 0.44 + 0.08 * sin(a * 5.0)) discard; }
          else if (s == 3) { float w = (1.0 - p.y) * 0.42 * (1.0 - smoothstep(-1.0, -0.6, -p.y) * 0.0); w *= smoothstep(-1.0, -0.45, p.y) ; float x = p.x + sin(p.y * 4.0) * 0.18 * (p.y + 1.0); if (abs(x) > w) discard; if (abs(x) < w * 0.45 && p.y < 0.2) col = mix(col, vec3(1.0), 0.65); }
          else if (s == 4) { if (abs(p.x) > 0.22 * (1.0 - abs(p.y))) discard; }
          else { if (r > 1.0 || r < 0.8) discard; }
          outColor = vec4(col, 1.0);
          outNormal = vec4(0.5, 0.5, vZ / 250.0, 0.0);
        }`,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.geo.instanceCount = 0;

    // ball trail ribbon
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(30 * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(30 * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < 29; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    tg.setIndex(idx);
    const tm = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: { uA: { value: this.trailColor }, uB: { value: this.trailColor2 }, uTime: shared.uTime },
      vertexShader: `attribute vec2 aT; varying vec2 vT; varying float vZ; void main(){ vT = aT; vec4 mv = modelViewMatrix * vec4(position,1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        ${G_OUT}
        uniform vec3 uA, uB; uniform float uTime; varying vec2 vT; varying float vZ;
        void main() {
          float e = abs(vT.y);
          if (vT.x > 0.45 && fract(vT.y * 2.5 + vT.x * 3.0 - uTime * 9.0) < (vT.x - 0.45) * 1.8) discard;
          vec3 c = e < 0.3 ? vec3(1.0) : e < 0.68 ? uB : uA;
          outColor = vec4(c, 1.0);
          outNormal = vec4(0.5, 0.5, vZ / 250.0, 0.0);
        }`,
    });
    this.trailMesh = new THREE.Mesh(tg, tm);
    this.trailMesh.frustumCulled = false;
    this.group.add(this.trailMesh);
  }

  private add(p: Partial<P> & { x: number; y: number; z: number; color: THREE.Color }) {
    if (this.parts.length >= CAP) this.parts.shift();
    const life = p.life ?? 0.5;
    this.parts.push({ vx: 0, vy: 0, vz: 0, g: 0, drag: 2, size: 0.2, rot: Math.random() * 6.28, vr: 0, shape: 0, ...p, life, max: life });
  }

  burst(pos: THREE.Vector3, color: number, n: number, speed: number, shape = 1, size = 0.3, life = 0.4) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, b = Math.random() * 1.4 - 0.2, s = speed * (0.4 + Math.random() * 0.8);
      this.add({ x: pos.x, y: pos.y, z: pos.z, vx: Math.cos(a) * Math.cos(b) * s, vy: Math.sin(b) * s, vz: Math.sin(a) * Math.cos(b) * s, drag: 5, size: size * (0.5 + Math.random()), color: c, shape, life: life * (0.6 + Math.random() * 0.7) });
    }
  }

  ink(pos: THREE.Vector3, color: number, scale = 1) {
    this.add({ x: pos.x, y: pos.y, z: pos.z, size: 1.05 * scale, color: new THREE.Color(0x1a0b2e), shape: 6, life: 0.14 });
    this.burst(pos, color, Math.round(9 * scale), 7 * scale, 1, 0.34 * scale);
    this.burst(pos, 0x1a0b2e, Math.round(6 * scale), 6 * scale, 2, 0.14 * scale, 0.26);
  }

  grass(pos: THREE.Vector3, n: number) {
    const cols = [new THREE.Color(0x3fe05a), new THREE.Color(0x14a04a), new THREE.Color(0xb6f06a)];
    for (let i = 0; i < n; i++) this.add({ x: pos.x + (Math.random() - 0.5) * 0.5, y: 0.08, z: pos.z + (Math.random() - 0.5) * 0.5, vx: (Math.random() - 0.5) * 3.5, vy: 1.5 + Math.random() * 3.5, vz: (Math.random() - 0.5) * 3.5, g: 12, size: 0.14 + Math.random() * 0.14, vr: (Math.random() - 0.5) * 14, color: cols[i % 3], shape: 4, life: 0.55 });
  }

  dust(pos: THREE.Vector3) {
    this.add({ x: pos.x, y: 0.08, z: pos.z, vy: 0.5, size: 0.22, color: new THREE.Color(0xd8f7c8), shape: 0, life: 0.22 });
  }

  /** flames lick up behind the hero (away from the camera) and around the feet */
  aura(pos: THREE.Vector3, c1: number, c2: number, strength = 1) {
    let ax = pos.x - this.camX, az = pos.z - this.camZ;
    const l = Math.hypot(ax, az) || 1;
    ax /= l; az /= l;
    const col = () => new THREE.Color(Math.random() < 0.7 ? c1 : c2);
    const s = (Math.random() - 0.5) * 1.3;
    this.add({ x: pos.x + ax * 0.55 - az * s, y: 0.15 + Math.random() * 0.8, z: pos.z + az * 0.55 + ax * s, vy: 2 + Math.random() * 1.6, size: (0.14 + Math.random() * 0.2) * strength, rot: (Math.random() - 0.5) * 0.4, color: col(), shape: 3, life: 0.32 });
    const a = Math.random() * 6.283;
    this.add({ x: pos.x + Math.cos(a) * 0.6, y: 0.1, z: pos.z + Math.sin(a) * 0.6, vy: 1.2 + Math.random() * 2.4, size: 0.1 * strength, color: col(), shape: 1, life: 0.4 });
  }

  confetti(center: THREE.Vector3, colors: number[]) {
    const cs = colors.map((c) => new THREE.Color(c));
    for (let i = 0; i < 220; i++) this.add({ x: center.x + (Math.random() - 0.5) * 14, y: 5 + Math.random() * 6, z: center.z + (Math.random() - 0.5) * 12, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 1.5, vz: (Math.random() - 0.5) * 3, g: 1.6, drag: 1, size: 0.18 + Math.random() * 0.12, vr: (Math.random() - 0.5) * 12, color: cs[i % cs.length], shape: 4, life: 3.5 });
  }

  ring(pos: THREE.Vector3, color: number, r = 6, dur = 0.5) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64), toonMaterial({ color, emissive: 1, rim: 0, edge: 0, side: THREE.DoubleSide }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.06, pos.z);
    this.group.add(mesh);
    this.rings.push({ mesh, t: 0, dur, r });
  }

  clear() {
    this.parts.length = 0;
    this.trail.length = 0;
    this.trailPower = 0;
  }

  update(dt: number, camera: THREE.Camera, ball: THREE.Vector3, speed: number) {
    this.camX = camera.position.x;
    this.camZ = camera.position.z;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.g * dt;
      p.x += p.vx * dt; p.y = Math.max(0.03, p.y + p.vy * dt); p.z += p.vz * dt;
      p.rot += p.vr * dt;
    }
    // written in place: hundreds of particles must not allocate every frame
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      const t = p.life / p.max;
      const o = i * 4;
      this.aPos[o] = p.x; this.aPos[o + 1] = p.y; this.aPos[o + 2] = p.z;
      this.aPos[o + 3] = p.size * (p.shape === 2 || p.shape === 6 ? 1.3 - t * 0.3 : Math.min(1, t * 1.8));
      this.aCol[o] = p.color.r; this.aCol[o + 1] = p.color.g; this.aCol[o + 2] = p.color.b; this.aCol[o + 3] = p.shape;
      this.aRot[i * 2] = p.rot * (p.shape === 3 ? 0.3 : 1);
      this.aRot[i * 2 + 1] = p.shape === 3 ? 2 : 1;
    }
    this.geo.instanceCount = this.parts.length;
    for (const n of ['aPos', 'aCol', 'aRot']) this.geo.getAttribute(n).needsUpdate = true;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const u = r.t / r.dur;
      r.mesh.scale.setScalar(0.3 + (1 - (1 - u) ** 3) * r.r);
      if (u >= 1) {
        this.group.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      }
    }

    // trail: tapered, camera facing, starts just behind the ball so it never hides it
    this.trailPower = Math.max(0, this.trailPower - dt * 0.5);
    const show = speed > 13 || this.trailPower > 0.05;
    if (dt > 0) {
      this.trail.unshift(ball.clone());
      const len = this.trailPower > 0.05 ? 28 : 12;
      while (this.trail.length > (show ? len : 1)) this.trail.pop();
    }
    const pos = this.trailMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const at = this.trailMesh.geometry.getAttribute('aT') as THREE.BufferAttribute;
    const n = this.trail.length;
    const side = new THREE.Vector3(), dir = new THREE.Vector3(), view = new THREE.Vector3();
    const width = this.trailPower > 0.05 ? 0.42 * Math.min(1.2, this.trailPower) : 0.09;
    for (let i = 0; i < 30; i++) {
      const j = Math.min(i + 1, n - 1);
      const p = this.trail[Math.max(0, j)] ?? ball;
      dir.copy(this.trail[Math.max(0, j - 1)] ?? ball).sub(this.trail[Math.min(n - 1, j + 1)] ?? ball);
      view.copy(camera.position).sub(p);
      side.crossVectors(dir, view).normalize();
      const u = i / Math.max(1, n - 2);
      const w = i < n - 1 ? width * Math.max(0, 1 - u) : 0;
      pos.setXYZ(i * 2, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
      pos.setXYZ(i * 2 + 1, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w);
      at.setXY(i * 2, u, 1);
      at.setXY(i * 2 + 1, u, -1);
    }
    pos.needsUpdate = at.needsUpdate = true;
    this.trailMesh.visible = show && n > 2;
  }
}

/* ------------------------------------------------------------------ */
export function makeBall() {
  const group = new THREE.Group();
  const geo = new THREE.IcosahedronGeometry(BR, 4);
  const t = (1 + Math.sqrt(5)) / 2;
  const dirs = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((d) => new THREE.Vector3(...(d as [number, number, number])).normalize());
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uRamp: { value: rampTex }, uLightDir: shared.uLightDir, uTime: shared.uTime, uD: { value: dirs } },
    vertexShader: `varying vec3 vO, vN, vW; varying float vZ; void main(){ vO = normalize(position); vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vec4 mv = viewMatrix*w; vZ = -mv.z; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `
      ${G_OUT}
      ${G_COMMON}
      uniform vec3 uD[12]; varying vec3 vO, vN, vW; varying float vZ;
      void main() {
        float a = -1.0, b = -1.0;
        for (int i = 0; i < 12; i++) { float d = dot(vO, uD[i]); if (d > a) { b = a; a = d; } else if (d > b) b = d; }
        vec3 base = vec3(1.0);
        if (a > 0.945) base = vec3(0.13, 0.06, 0.28);
        else if (a > 0.92) base = vec3(1.0, 0.82, 0.2);
        else if (a - b < 0.012) base = vec3(0.45, 0.4, 0.66);
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vW);
        vec3 col = base * ramp(dot(N, uLightDir) * 0.5 + 0.62, 4.0);
        col = mix(col, vec3(1.0), step(0.94, dot(N, normalize(uLightDir + V))));
        outColor = vec4(col, 1.0);
        outNormal = gbuf(N, vZ, 1.0);
      }`,
  });
  group.add(new THREE.Mesh(geo, mat), new THREE.Mesh(geo, outlineMaterial(0x0d0420, 2.4)));
  return group;
}

/** ground ring + floating chevron for the controlled player / pass target */
export function makeMarker(color: number, arrow: boolean) {
  const g = new THREE.Group();
  const m = toonMaterial({ color, emissive: 1, rim: 0, edge: 0, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.74, 32, 1, 0, Math.PI * 1.6), m);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  g.add(ring);
  const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.36, 4), m);
  chevron.rotation.x = Math.PI;
  const ink = new THREE.Mesh(chevron.geometry, outlineMaterial(0x14062a, 2));
  chevron.add(ink);
  if (arrow) g.add(chevron);
  return { group: g, ring, chevron };
}
