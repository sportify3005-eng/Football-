import * as THREE from 'three';
import { GD, GH, GW, HL, HW } from '../sim/ball';
import { G_OUT, outlineMaterial, rampTex, ROW, shared, toonMaterial } from '../render/materials';

const rnd = (() => { let s = 12345; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

/** flat textured cel surface */
function texMat(map: THREE.Texture, side: THREE.Side = THREE.FrontSide, wave = false) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side,
    uniforms: { map: { value: map }, uTime: shared.uTime, uWave: { value: wave ? 1 : 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uWave; varying vec2 vUv; varying float vZ, vS;
      void main() {
        vUv = uv;
        vec3 p = position;
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z;
        #else
          float ph = 0.0;
        #endif
        float w = sin(uv.x * 7.0 - uTime * 7.0 + ph) * uv.x * uWave;
        p.z += w * 0.22; p.y += w * 0.06;
        vS = cos(uv.x * 7.0 - uTime * 7.0 + ph) * uv.x * uWave;
        #ifdef USE_INSTANCING
          p = (instanceMatrix * vec4(p, 1.0)).xyz;
        #endif
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vZ = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${G_OUT}
      uniform sampler2D map; varying vec2 vUv; varying float vZ, vS;
      void main() {
        vec3 c = texture(map, vUv).rgb;
        if (vS < -0.25) c *= vec3(0.7, 0.62, 0.86);
        outColor = vec4(c, 1.0);
        outNormal = vec4(0.5, 0.5, vZ / 250.0, 0.0);
      }`,
  });
}

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = 4;
  return t;
}

function board(text: string, bg: string, fg: string, accent: string, w = 512, h = 96) {
  return canvasTex(w, h, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.fillStyle = accent;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(h * 1.1, 0); c.lineTo(h * 0.45, h); c.lineTo(0, h); c.fill();
    c.fillRect(w - h * 0.3, 0, h * 0.3, h);
    c.font = `italic 900 ${h * 0.56}px "Arial Black", Impact, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = fg;
    c.fillText(text, w / 2 + h * 0.3, h * 0.54, w - h * 1.8);
  });
}

function pitchMaterial() {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uRamp: { value: rampTex }, uLightDir: shared.uLightDir, uTime: shared.uTime },
    vertexShader: /* glsl */ `
      varying vec3 vP; varying float vZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vP = wp.xyz;
        vec4 mv = viewMatrix * wp; vZ = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${G_OUT}
      varying vec3 vP; varying float vZ;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float line(float d, float aa){ return 1.0 - smoothstep(0.065, 0.065 + aa, abs(d)); }
      float box(vec2 p, vec2 c, vec2 h){ vec2 d = abs(p - c) - h; return length(max(d,0.0)) + min(max(d.x,d.y),0.0); }
      void main() {
        const float HL = ${HL.toFixed(1)}, HW = ${HW.toFixed(1)};
        vec2 p = vP.xz;
        vec2 a = abs(p);
        float aa = max(fwidth(p.x), fwidth(p.y)) * 1.2;
        float stripe = mod(floor((p.x + HL) / (HL / 7.0)), 2.0);
        vec3 col = mix(vec3(0.10, 0.63, 0.30), vec3(0.17, 0.75, 0.31), stripe);
        // painterly mottling
        float n = noise(p * 0.55) + noise(p * 2.1) * 0.5 + noise(p * 9.0) * 0.25;
        col = mix(col, col * vec3(0.86, 0.93, 0.95), step(1.05, n));
        col = mix(col, col * vec3(1.14, 1.09, 0.9), step(n, 0.55));
        // worn patches: goalmouths and centre spot
        float wear = max(1.0 - length((a - vec2(HL - 1.8, 0.0)) * vec2(0.55, 0.3)), 1.0 - length(p) / 2.6);
        float wn = wear + (noise(p * 3.0) - 0.5) * 0.7;
        col = mix(col, vec3(0.55, 0.66, 0.28), step(0.28, wn));
        col = mix(col, vec3(0.68, 0.56, 0.30), step(0.62, wn));
        // markings
        float inside = step(a.x, HL + 0.07) * step(a.y, HW + 0.07);
        float l = line(box(p, vec2(0.0), vec2(HL, HW)), aa);
        l = max(l, line(p.x, aa) * step(a.y, HW));
        l = max(l, line(length(p) - 4.8, aa));
        l = max(l, 1.0 - smoothstep(0.16, 0.16 + aa, length(p)));
        l = max(l, line(box(a, vec2(HL - 4.25, 0.0), vec2(4.25, 9.5)), aa));
        l = max(l, line(box(a, vec2(HL - 1.5, 0.0), vec2(1.5, 5.2)), aa));
        l = max(l, 1.0 - smoothstep(0.13, 0.13 + aa, length(a - vec2(HL - 5.8, 0.0))));
        l = max(l, line(length(a - vec2(HL - 5.8, 0.0)) - 4.2, aa) * step(a.x, HL - 8.5));
        l = max(l, line(length(a - vec2(HL, HW)) - 0.9, aa));
        col = mix(col, vec3(0.93, 1.0, 0.95), l * inside);
        if (a.x > HL + 1.4 || a.y > HW + 1.4) {
          col = mix(vec3(0.075, 0.36, 0.3), vec3(0.09, 0.41, 0.31), stripe);
          if (a.x > HL + 3.4 || a.y > HW + 3.2) col = vec3(0.2, 0.13, 0.4);
        }
        // pool of floodlight, hard banded
        float r = length(p / vec2(HL, HW));
        col *= r < 0.75 ? vec3(1.04) : r < 1.15 ? vec3(0.97, 0.97, 1.0) : vec3(0.82, 0.8, 0.98);
        outColor = vec4(col, 1.0);
        outNormal = vec4(0.5, 0.9, vZ / 250.0, 0.0);
      }`,
  });
}

function netMaterial() {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms: { uHit: { value: new THREE.Vector3() }, uAge: { value: 10 }, uStr: { value: 0 }, uSign: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform vec3 uHit; uniform float uAge, uStr, uSign;
      varying vec2 vUv; varying float vZ;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        float d = distance(wp.xyz, uHit);
        float w = exp(-d * d * 0.8) * uStr * exp(-uAge * 2.6) * cos(uAge * 17.0 - d * 3.0);
        vec3 out_ = vec3(uSign, 0.0, 0.0) * step(0.5, abs(n.x)) + vec3(0.0, step(0.5, abs(n.y)), 0.0) + vec3(0.0, 0.0, sign(wp.z) * step(0.5, abs(n.z)));
        wp.xyz += out_ * w * step(0.05, wp.y);
        vec4 mv = viewMatrix * wp; vZ = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${G_OUT}
      varying vec2 vUv; varying float vZ;
      void main() {
        vec2 g = abs(fract(vec2(vUv.x + vUv.y, vUv.x - vUv.y) * 0.5) - 0.5);
        vec2 fw = fwidth(vec2(vUv.x + vUv.y, vUv.x - vUv.y) * 0.5);
        float t = 0.055;
        if (min(g.x / max(fw.x, 1e-4), g.y / max(fw.y, 1e-4)) > 0.7 && min(g.x, g.y) > t * 0.5) discard;
        outColor = vec4(0.86, 0.92, 1.0, 1.0);
        outNormal = vec4(0.5, 0.5, vZ / 250.0, 0.0);
      }`,
  });
}

/** a tiny cel spectator: torso, head, two raisable arms */
function fanGeometry() {
  const parts: [THREE.BufferGeometry, number][] = [];
  const torso = new THREE.CylinderGeometry(0.2, 0.27, 0.6, 7);
  torso.translate(0, 0.3, 0);
  parts.push([torso, 0]);
  const head = new THREE.IcosahedronGeometry(0.17, 1);
  head.translate(0, 0.77, 0);
  parts.push([head, 1]);
  const hair = new THREE.ConeGeometry(0.19, 0.2, 7);
  hair.translate(0, 0.92, -0.02);
  parts.push([hair, 4]);
  for (const s of [1, -1]) {
    const arm = new THREE.BoxGeometry(0.09, 0.45, 0.09);
    arm.translate(s * 0.27, 0.32, 0);
    parts.push([arm, s > 0 ? 2 : 3]);
  }
  const pos: number[] = [], nrm: number[] = [], part: number[] = [], idx: number[] = [];
  for (const [g, p] of parts) {
    const gi = g.index;
    const off = pos.length / 3;
    const P = g.getAttribute('position'), N = g.getAttribute('normal');
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nrm.push(N.getX(i), N.getY(i), N.getZ(i));
      part.push(p);
    }
    if (gi) for (let i = 0; i < gi.count; i++) idx.push(gi.getX(i) + off);
    else for (let i = 0; i < P.count; i++) idx.push(i + off);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  return g;
}

export class Stadium {
  group = new THREE.Group();
  private nets: THREE.ShaderMaterial[] = [];
  private crowdMat: THREE.ShaderMaterial;
  private excite = 0.15;
  private target = 0.15;

  constructor() {
    const g = this.group;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 180), pitchMaterial());
    ground.rotation.x = -Math.PI / 2;
    ground.renderOrder = 1;
    g.add(ground);
    this.tufts();
    this.goals();
    this.crowdMat = this.crowdMaterial();
    this.stands();
    this.ads();
    this.lights();
    this.sky();
    this.corners();
  }

  private tufts() {
    const geo = new THREE.BufferGeometry();
    const v: number[] = [];
    for (const [ox, h, lean] of [[-0.06, 0.11, -0.04], [0, 0.17, 0.01], [0.06, 0.12, 0.05]]) v.push(ox - 0.028, 0, 0, ox + 0.028, 0, 0, ox + lean, h, 0);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const nrm: number[] = [];
    for (let i = 0; i < 9; i++) nrm.push(0, 0.85, 0.5);
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    const mat = toonMaterial({ color: 0xffffff, rim: 0, edge: 0, side: THREE.DoubleSide });
    const n = 2200;
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      // denser toward the touchlines where the camera is close
      let x = (rnd() * 2 - 1) * (HL + 2.5);
      let z = (rnd() * 2 - 1) * (HW + 2.2);
      if (i % 3 === 0) z = HW + (rnd() - 0.4) * 3;
      d.position.set(x, 0, z);
      d.scale.setScalar(0.6 + rnd() * 0.7);
      d.rotation.y = (rnd() - 0.5) * 0.9;
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      const stripe = Math.floor((x + HL) / (HL / 7)) % 2;
      mesh.setColorAt(i, c.set(stripe ? 0x3bd455 : 0x21b552).multiplyScalar(0.92 + rnd() * 0.22));
    }
    mesh.computeBoundingSphere();
    this.group.add(mesh);
  }

  private goals() {
    const white = toonMaterial({ color: 0xffffff, rim: 0.4 });
    const ink = outlineMaterial(0x1c0a30, 1.4);
    for (const s of [-1, 1]) {
      const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => {
        for (const m of [white, ink]) {
          const mesh = new THREE.Mesh(geo, m);
          mesh.position.set(x, y, z);
          mesh.rotation.x = rx;
          this.group.add(mesh);
        }
      };
      const post = new THREE.CylinderGeometry(0.085, 0.085, GH + 0.08, 12);
      add(post, s * HL, GH / 2, GW);
      add(post, s * HL, GH / 2, -GW);
      add(new THREE.CylinderGeometry(0.085, 0.085, GW * 2 + 0.17, 12), s * HL, GH, 0, Math.PI / 2);
      const back = new THREE.CylinderGeometry(0.035, 0.035, GH, 6);
      add(back, s * (HL + GD), GH / 2, GW);
      add(back, s * (HL + GD), GH / 2, -GW);
      const mat = netMaterial();
      mat.uniforms.uSign.value = s;
      this.nets.push(mat);
      const panel = (w: number, h: number, pos: THREE.Vector3, rot: THREE.Euler) => {
        const geo = new THREE.PlaneGeometry(w, h, Math.ceil(w * 7), Math.ceil(h * 7));
        const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 4.2, uv.getY(i) * h * 4.2);
        const m = new THREE.Mesh(geo, mat);
        m.position.copy(pos);
        m.rotation.copy(rot);
        this.group.add(m);
      };
      panel(GW * 2, GH, new THREE.Vector3(s * (HL + GD), GH / 2, 0), new THREE.Euler(0, Math.PI / 2, 0));
      panel(GD, GW * 2, new THREE.Vector3(s * (HL + GD / 2), GH, 0), new THREE.Euler(-Math.PI / 2, 0, 0));
      for (const z of [-GW, GW]) panel(GD, GH, new THREE.Vector3(s * (HL + GD / 2), GH / 2, z), new THREE.Euler(0, 0, 0));
    }
  }

  netHit(pos: THREE.Vector3, speed: number) {
    const m = this.nets[pos.x < 0 ? 0 : 1];
    m.uniforms.uHit.value.copy(pos);
    m.uniforms.uAge.value = 0;
    m.uniforms.uStr.value = Math.min(1.1, speed * 0.05);
  }

  private crowdMaterial() {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uTime: shared.uTime, uExcite: { value: 0.15 } },
      vertexShader: /* glsl */ `
        attribute float aPart; uniform float uTime, uExcite;
        varying vec3 vCol; varying float vL, vZ;
        void main() {
          vec3 p = position;
          float ph = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
          float ex = clamp(uExcite * 1.5 - ph * 0.5, 0.0, 1.0);
          if (aPart > 1.5 && aPart < 3.5) {
            float s = aPart < 2.5 ? 1.0 : -1.0;
            float ang = s * ex * (2.6 + 0.3 * sin(uTime * 9.0 + ph * 20.0));
            vec2 q = p.xy - vec2(s * 0.24, 0.53);
            p.xy = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * q + vec2(s * 0.24, 0.53);
          }
          p = (instanceMatrix * vec4(p, 1.0)).xyz;
          p.y += abs(sin(uTime * (4.0 + ph * 4.0) + ph * 6.28)) * (0.04 + ex * 0.42);
          vec3 shirt = instanceColor;
          vCol = shirt;
          if (aPart > 0.5 && aPart < 1.5) vCol = mix(vec3(1.0, 0.78, 0.62), vec3(0.55, 0.32, 0.22), step(0.7, ph));
          if (aPart > 3.5) vCol = ph < 0.3 ? vec3(0.12, 0.06, 0.2) : ph < 0.55 ? vec3(0.9, 0.6, 0.15) : ph < 0.75 ? shirt * 0.6 : vec3(0.35, 0.12, 0.1);
          vL = dot(normal, normalize(vec3(0.3, 0.7, 0.6)));
          vec4 mv = modelViewMatrix * vec4(p, 1.0); vZ = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${G_OUT}
        varying vec3 vCol; varying float vL, vZ;
        void main() {
          vec3 c = vCol * (vL > 0.55 ? vec3(1.0) : vL > 0.05 ? vec3(0.72, 0.64, 0.86) : vec3(0.45, 0.36, 0.68));
          // atmospheric push-back keeps players popping against the stands
          c = mix(c, vec3(0.22, 0.13, 0.48), 0.28);
          outColor = vec4(c, 1.0);
          outNormal = vec4(0.5, 0.5, vZ / 250.0, 0.0);
        }`,
    });
  }

  private stands() {
    const fan = fanGeometry();
    const colors = [0xf0284a, 0xf0284a, 0xffd23f, 0x1668ff, 0x19e0ff, 0xf4f6ff, 0x8a4fff, 0xff7ab8];
    const concrete = toonMaterial({ color: 0x33206a, rim: 0 });
    const trim = toonMaterial({ color: 0xff4fa0, emissive: 1, rim: 0 });
    const roof = toonMaterial({ color: 0x1d1248, rim: 0 });
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    // [centre x, z, yaw, width]
    const sides: [number, number, number, number][] = [
      [0, -(HW + 5.5), 0, HL * 2 + 6],
      [-(HL + 6), 0, Math.PI / 2, HW * 2 + 4],
      [HL + 6, 0, -Math.PI / 2, HW * 2 + 4],
      [0, HW + 17, Math.PI, HL * 2 + 6],
    ];
    const banners = ['GO COMETS!', 'TEMPEST RISE', 'BLAZE IT UP', 'STORM HAWKS', 'ONE MORE GOAL!', 'HEROES ASSEMBLE'];
    sides.forEach(([x, z, yaw, width], si) => {
      const s = new THREE.Group();
      s.position.set(x, 0, z);
      s.rotation.y = yaw;
      this.group.add(s);
      const rows = 11;
      const cols = Math.floor(width / 0.72);
      const crowd = new THREE.InstancedMesh(fan, this.crowdMat, rows * cols);
      let n = 0;
      for (let r = 0; r < rows; r++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(width, 0.62, 1.05), concrete);
        step.position.set(0, 0.5 + r * 0.62, -r * 1.0);
        s.add(step);
        for (let i = 0; i < cols; i++) {
          if (i % 14 === 7) continue; // aisles
          d.position.set(-width / 2 + 0.4 + i * 0.72 + (rnd() - 0.5) * 0.15, 0.78 + r * 0.62, -r * 1.0 + (rnd() - 0.5) * 0.2);
          d.scale.setScalar(0.82 + rnd() * 0.25);
          d.updateMatrix();
          crowd.setMatrixAt(n, d.matrix);
          const homeSide = x <= 0;
          const pick = rnd() < 0.55 ? (homeSide ? (rnd() < 0.7 ? 0xf0284a : 0xffd23f) : rnd() < 0.6 ? 0x1668ff : 0xf4f6ff) : colors[Math.floor(rnd() * colors.length)];
          crowd.setColorAt(n, c.set(pick));
          n++;
        }
      }
      crowd.count = n;
      crowd.computeBoundingSphere();
      s.add(crowd);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(width, 9, 0.6), roof);
      wall.position.set(0, 7, -rows - 0.3);
      s.add(wall);
      const cover = new THREE.Mesh(new THREE.BoxGeometry(width + 2, 0.45, 5), roof);
      cover.position.set(0, 11.6, -rows + 1.8);
      cover.rotation.x = 0.12;
      s.add(cover);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(width + 2, 0.16, 0.16), trim);
      edge.position.set(0, 11.15, -rows + 4.35);
      s.add(edge);
      const front = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, 0.1), trim);
      front.position.set(0, 0.84, 0.55);
      s.add(front);
      if (si < 3) {
        const count = si === 0 ? 4 : 2;
        for (let i = 0; i < count; i++) {
          const txt = banners[(si * 2 + i) % banners.length];
          const b = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.2), texMat(board(txt, i % 2 ? '#1668ff' : '#f0284a', '#ffffff', '#ffd23f')));
          b.position.set(((i + 0.5) / count - 0.5) * width * 0.9, 4.4 + (i % 2) * 1.9, -5.0 - (i % 2) * 3 + 1.0);
          s.add(b);
        }
      }
      // waving flags
      const flagGeo = new THREE.PlaneGeometry(1.7, 1.05, 10, 2);
      flagGeo.translate(0.85, 0, 0);
      const nf = Math.floor(width / 5);
      for (let t = 0; t < 2; t++) {
        const flagTex = canvasTex(128, 80, (cx) => {
          cx.fillStyle = t ? '#1668ff' : '#f0284a'; cx.fillRect(0, 0, 128, 80);
          cx.fillStyle = t ? '#ffffff' : '#ffd23f';
          cx.beginPath(); cx.moveTo(0, 56); cx.lineTo(128, 16); cx.lineTo(128, 36); cx.lineTo(0, 76); cx.fill();
          cx.beginPath(); cx.arc(56, 34, 18, 0, 7); cx.fill();
        });
        const flags = new THREE.InstancedMesh(flagGeo, texMat(flagTex, THREE.DoubleSide, true), nf);
        const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 1.8, 5), concrete, nf);
        for (let i = 0; i < nf; i++) {
          if (i % 2 !== t) { d.scale.setScalar(0); } else d.scale.setScalar(1);
          const r = 2 + Math.floor(rnd() * 8);
          d.position.set(-width / 2 + 2 + i * 5 + rnd(), 2.9 + r * 0.62, -r);
          d.updateMatrix();
          flags.setMatrixAt(i, d.matrix);
          d.position.y -= 0.75;
          d.updateMatrix();
          poles.setMatrixAt(i, d.matrix);
        }
        flags.computeBoundingSphere();
        poles.computeBoundingSphere();
        s.add(flags, poles);
      }
    });
    // near-side stand sits behind the broadcast camera; only seen in cinematics
  }

  private ads() {
    const brands: [string, string, string, string][] = [
      ['ZAPP! COLA', '#ffd23f', '#2b1450', '#f0284a'],
      ['NOVABOLT BOOTS', '#2b1450', '#19e0ff', '#ff4fa0'],
      ['KITSUNE AIR', '#f0284a', '#ffffff', '#ffd23f'],
      ['MECHA NOODLE', '#19e0ff', '#1a0b2e', '#ffffff'],
      ['ORBITRON', '#1668ff', '#ffffff', '#19e0ff'],
      ['YUME BANK', '#8a4fff', '#fff6c2', '#2b1450'],
    ];
    const mats = brands.map((b) => texMat(board(...b)));
    const geo = new THREE.PlaneGeometry(5.2, 0.95);
    const back = toonMaterial({ color: 0x1d1248, rim: 0 });
    const place = (x: number, z: number, yaw: number, i: number) => {
      const m = new THREE.Mesh(geo, mats[i % mats.length]);
      m.position.set(x, 0.5, z);
      m.rotation.y = yaw;
      const bk = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.95, 0.1), back);
      bk.position.copy(m.position);
      bk.rotation.y = yaw;
      bk.translateZ(-0.07);
      this.group.add(m, bk);
    };
    for (let i = 0; i < 10; i++) place(-HL + 2.6 + i * 5.2, -HW - 3, 0, i);
    for (let i = 0; i < 6; i++) {
      const z = -HW + 1.4 + i * 6.2;
      if (Math.abs(z) < GW + 1) continue;
      place(-HL - 3.2, z, Math.PI / 2, i + 2);
      place(HL + 3.2, z, -Math.PI / 2, i + 4);
    }
  }

  private lights() {
    const steel = toonMaterial({ color: 0x4a3a8a, rim: 0.6, rimColor: 0xff9ad0 });
    const lamp = toonMaterial({ color: 0xfffbe0, emissive: 1, rim: 0 });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = sx * (HL + 14), z = sz * (HW + 14);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.55, 24, 8), steel);
      pole.position.set(x, 12, z);
      this.group.add(pole);
      const head = new THREE.Group();
      head.position.set(x, 24.5, z);
      head.lookAt(0, 0, 0);
      head.add(new THREE.Mesh(new THREE.BoxGeometry(6, 3.2, 0.4), steel));
      const bulbs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.42, 10), lamp, 18);
      const d = new THREE.Object3D();
      for (let i = 0; i < 18; i++) {
        d.position.set(-2.4 + (i % 6) * 0.96, -0.95 + Math.floor(i / 6) * 0.95, 0.22);
        d.updateMatrix();
        bulbs.setMatrixAt(i, d.matrix);
      }
      head.add(bulbs);
      this.group.add(head);
    }
  }

  private sky() {
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.BackSide,
      uniforms: { uTime: shared.uTime },
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `
        ${G_OUT}
        uniform float uTime;
        varying vec3 vD;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
        void main() {
          vec3 d = normalize(vD);
          float h = d.y;
          vec3 col = mix(vec3(1.0, 0.55, 0.42), vec3(0.93, 0.28, 0.62), smoothstep(0.0, 0.14, h));
          col = mix(col, vec3(0.35, 0.16, 0.68), smoothstep(0.12, 0.32, h));
          col = mix(col, vec3(0.08, 0.05, 0.28), smoothstep(0.3, 0.75, h));
          vec2 uv = vec2(atan(d.x, d.z) * 3.0 + uTime * 0.012, h * 11.0);
          float n = noise(uv) * 0.6 + noise(uv * 2.3) * 0.28 + noise(uv * 5.1) * 0.12;
          float band = smoothstep(0.04, 0.1, h) * smoothstep(0.5, 0.2, h);
          if (n * band > 0.52) col = vec3(1.0, 0.66, 0.66);
          else if (n * band > 0.44) col = mix(col, vec3(0.75, 0.35, 0.82), 0.8);
          if (h > 0.3) {
            vec2 s = vec2(atan(d.x, d.z), d.y) * 90.0;
            if (hash(floor(s)) > 0.985 && length(fract(s) - 0.5) < 0.18) col = vec3(1.0, 0.96, 0.85);
          }
          outColor = vec4(col, 1.0);
          outNormal = vec4(0.5, 0.5, 1.0, 0.0);
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 20), mat);
    sky.frustumCulled = false;
    sky.renderOrder = 3;
    this.group.add(sky);
  }

  private corners() {
    const pole = toonMaterial({ color: 0xffffff, row: ROW.world });
    const flag = toonMaterial({ color: 0xffd23f, side: THREE.DoubleSide });
    for (const x of [-HL, HL])
      for (const z of [-HW, HW]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), pole);
        p.position.set(x, 0.75, z);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.5, 0, -Math.sign(x) * 0.5, 1.34, 0, 0, 1.15, 0], 3));
        g.computeVertexNormals();
        const f = new THREE.Mesh(g, flag);
        f.position.set(x, 0, z);
        this.group.add(p, f);
      }
  }

  cheer(level: number) {
    this.excite = Math.max(this.excite, level);
  }

  update(dt: number, base: number) {
    this.target = base;
    this.excite += (this.target - this.excite) * dt * 0.45;
    this.crowdMat.uniforms.uExcite.value = this.excite;
    for (const n of this.nets) n.uniforms.uAge.value += dt;
  }
}
