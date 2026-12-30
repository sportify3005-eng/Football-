import * as THREE from 'three';
import { Hero, Team } from './heroes';
import { MeshBuilder } from './body';
import { G_COMMON, G_OUT, rampTex, ROW, shared } from '../render/materials';

export type Expression = 'neutral' | 'focus' | 'strain' | 'joy' | 'frustration';

/* y, half width, front z, back z */
const PROFILE: [number, number, number, number][] = [
  [-0.124, 0.014, 0.08, 0.052],
  [-0.117, 0.035, 0.09, 0.022],
  [-0.099, 0.054, 0.094, -0.006],
  [-0.074, 0.072, 0.094, -0.038],
  [-0.045, 0.083, 0.095, -0.072],
  [-0.01, 0.09, 0.094, -0.098],
  [0.022, 0.096, 0.098, -0.11],
  [0.06, 0.097, 0.097, -0.111],
  [0.095, 0.087, 0.086, -0.1],
  [0.12, 0.066, 0.064, -0.079],
  [0.133, 0.038, 0.036, -0.052],
  [0.138, 0.004, 0.0, -0.022],
];

function profile(y: number, col: number) {
  const n = PROFILE.length;
  if (y <= PROFILE[0][0]) return PROFILE[0][col];
  if (y >= PROFILE[n - 1][0]) return PROFILE[n - 1][col];
  let i = 0;
  while (PROFILE[i + 1][0] < y) i++;
  const p0 = PROFILE[Math.max(i - 1, 0)], p1 = PROFILE[i], p2 = PROFILE[i + 1], p3 = PROFILE[Math.min(i + 2, n - 1)];
  const t = (y - p1[0]) / (p2[0] - p1[0]);
  const m1 = ((p2[col] - p0[col]) / (p2[0] - p0[0] || 1)) * (p2[0] - p1[0]);
  const m2 = ((p3[col] - p1[col]) / (p3[0] - p1[0] || 1)) * (p2[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[col] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[col] + (t3 - t2) * m2;
}

/** Point on the sculpted head surface. theta = 0 faces +z. */
export function headPoint(theta: number, y: number, jaw: number, scale = 1, out = new THREE.Vector3()) {
  const jm = 1 + (jaw - 1) * THREE.MathUtils.clamp((0.0 - y) / 0.07, 0, 1) * 1.3;
  const W = profile(y, 1) * jm, zf = profile(y, 2), zb = profile(y, 3);
  const zc = zb + (zf - zb) * 0.53;
  const s = Math.sin(theta), c = Math.cos(theta);
  const e = c > 0 ? 0.82 : 0.95;
  const x = W * Math.sign(s) * Math.pow(Math.abs(s), e);
  let z = zc + (c > 0 ? zf - zc : zc - zb) * Math.sign(c) * Math.pow(Math.abs(c), e);
  if (c > 0) {
    // small pointed anime nose, soft eye sockets
    const ny = y + 0.046;
    z += 0.017 * Math.exp(-(x * x) / 0.00006 - (ny * ny) / (ny > 0 ? 0.00045 : 0.000045));
    z -= 0.0045 * Math.exp(-Math.pow((Math.abs(x) - 0.042) / 0.022, 2) - Math.pow((y + 0.008) / 0.02, 2));
  }
  return out.set(x * scale, y * scale + (scale - 1) * -0.005, (z - zc) * scale + zc);
}

export function headGeometry(jaw: number) {
  const NT = 72, NY = 60;
  const pos: number[] = [], idx: number[] = [];
  const y0 = PROFILE[0][0], y1 = 0.1375;
  const p = new THREE.Vector3();
  for (let j = 0; j <= NY; j++) {
    const y = y0 + ((y1 - y0) * j) / NY;
    for (let i = 0; i < NT; i++) {
      const u = i / NT;
      // denser sampling on the face
      const theta = (u * 2 - 1) * Math.PI;
      const th = theta - Math.sin(theta) * 0.35;
      headPoint(th, y, jaw, 1, p);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NT; i++) {
      const a = j * NT + i, b = j * NT + ((i + 1) % NT);
      idx.push(a, b, b + NT, a, b + NT, a + NT);
    }
  const bottom = pos.length / 3;
  pos.push(0, y0 - 0.002, 0.066);
  const top = bottom + 1;
  pos.push(0, y1 + 0.001, -0.012);
  for (let i = 0; i < NT; i++) {
    idx.push(bottom, (i + 1) % NT, i);
    idx.push(top, NY * NT + i, NY * NT + ((i + 1) % NT));
  }
  // ears
  const mb = new MeshBuilder();
  for (const s of [1, -1]) {
    const x = s * 0.09;
    mb.tube(
      [new THREE.Vector3(x * 0.99, -0.05, -0.004), new THREE.Vector3(x * 1.08, -0.026, -0.016), new THREE.Vector3(x * 1.13, 0.002, -0.024), new THREE.Vector3(x * 1.02, 0.012, -0.018)],
      [0.007, 0.012, 0.015, 0.008],
      [0.006, 0.008, 0.008, 0.005],
      new THREE.Vector3(s, 0, 0),
      8,
    );
  }
  const off = pos.length / 3;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = Array.from(g.getAttribute('normal').array);
  const all = new THREE.BufferGeometry();
  all.setAttribute('position', new THREE.Float32BufferAttribute(pos.concat(mb.pos), 3));
  all.setAttribute('normal', new THREE.Float32BufferAttribute(nrm.concat(mb.nrm), 3));
  all.setAttribute('aInk', new THREE.Float32BufferAttribute(new Float32Array(off + mb.pos.length / 3).fill(1), 1));
  all.setIndex(idx.concat(mb.idx.map((i) => i + off)));
  return all;
}

/* ------------------------------------------------------------------ */
/* Face painting                                                       */
/* ------------------------------------------------------------------ */
const S = 512 / 0.22;
const X = (x: number) => 256 + x * S;
const Y = (y: number) => (0.09 - y) * S;
const css = (c: number) => '#' + c.toString(16).padStart(6, '0');
const mix = (a: number, b: number, t: number) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
const INK = '#24102f';

function eye(c: CanvasRenderingContext2D, h: Hero, side: number, expr: Expression, blink: boolean) {
  const shapes = { sharp: [46, 19, -9], calm: [45, 17, -3], wide: [45, 25, -4], fierce: [46, 17, -11] } as const;
  let [w, hh, slant] = shapes[h.eyeShape] as readonly [number, number, number];
  if (expr === 'strain') { hh *= 0.68; slant -= 3; }
  if (expr === 'focus') { hh *= 0.86; slant -= 2; }
  if (expr === 'frustration') { hh *= 0.8; slant += 5; }
  c.save();
  c.translate(X(side * 0.0435), Y(-0.01));
  c.scale(side * 1.2, 1.3); // +x is always outward
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (blink || (expr === 'joy' && h.eyeShape !== 'sharp')) {
    c.strokeStyle = INK;
    c.lineWidth = 10;
    c.beginPath();
    const up = expr === 'joy' ? -16 : 10;
    c.moveTo(-w * 0.85, 6);
    c.quadraticCurveTo(0, up, w, expr === 'joy' ? 6 : -2);
    c.stroke();
    c.restore();
    return;
  }
  const lid = () => {
    c.beginPath();
    c.moveTo(-w * 0.86, 4);
    c.bezierCurveTo(-w * 0.55, -hh * 1.15, w * 0.35, -hh * 1.3 + slant * 0.4, w, slant - 2);
    c.bezierCurveTo(w * 0.7, hh * 0.85 + slant * 0.2, -w * 0.4, hh * 1.2, -w * 0.86, 4);
    c.closePath();
  };
  lid();
  c.fillStyle = '#ffffff';
  c.fill();
  c.save();
  c.clip();
  // sclera shade under lid
  c.fillStyle = '#b9b4e0';
  c.fillRect(-60, -60, 120, 60 - hh * 0.55 + slant * 0.3);
  const ir = Math.min(Math.max(hh * 1.12, 19), 26);
  const ix = -3, iy = 0;
  const g = c.createLinearGradient(0, iy - ir, 0, iy + ir);
  g.addColorStop(0, mix(h.eye, 0x0a0014, 0.82));
  g.addColorStop(0.5, mix(h.eye, 0x0a0014, 0.25));
  g.addColorStop(1, mix(h.eye, 0xffffff, 0.3));
  c.fillStyle = g;
  c.beginPath(); c.ellipse(ix, iy, ir * 0.86, ir * 1.04, 0, 0, Math.PI * 2); c.fill();
  c.lineWidth = 4; c.strokeStyle = mix(h.eye, 0x0a0014, 0.75); c.stroke();
  c.fillStyle = '#12061e';
  c.beginPath(); c.ellipse(ix, iy - 2, ir * (expr === 'strain' ? 0.26 : 0.36), ir * (expr === 'strain' ? 0.36 : 0.52), 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = mix(h.eye, 0xffffff, 0.62);
  c.lineWidth = 4;
  c.beginPath(); c.arc(ix, iy, ir * 0.62, 0.3 * Math.PI, 0.7 * Math.PI); c.stroke();
  // highlights (always on the light side, not mirrored)
  c.save();
  c.scale(side, 1);
  c.fillStyle = '#fff';
  c.beginPath(); c.ellipse(ix * side + 9, -ir * 0.42, 7.5, 6, -0.4, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(ix * side - 9, ir * 0.45, 3.4, 0, Math.PI * 2); c.fill();
  c.restore();
  c.restore();
  // heavy upper lid
  c.fillStyle = INK;
  c.beginPath();
  c.moveTo(-w * 0.95, 4);
  c.bezierCurveTo(-w * 0.55, -hh * 1.2 - 3, w * 0.35, -hh * 1.35 + slant * 0.4 - 6, w + 6, slant - 8);
  c.lineTo(w + 9, slant + 1);
  c.lineTo(w - 4, slant + 1);
  c.bezierCurveTo(w * 0.35, -hh * 1.22 + slant * 0.4 + 3, -w * 0.55, -hh * 1.05 + 4, -w * 0.95, 4);
  c.fill();
  // lower lid and crease
  c.strokeStyle = INK;
  c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(w * 0.9, slant * 0.5 + 4); c.quadraticCurveTo(w * 0.45, hh * 0.98, -w * 0.15, hh * 0.92); c.stroke();
  c.globalAlpha = 0.6;
  c.lineWidth = 2.6;
  c.beginPath(); c.moveTo(-w * 0.5, -hh - 9); c.quadraticCurveTo(w * 0.15, -hh * 1.35 - 9, w * 0.72, -hh * 0.8 + slant - 8); c.stroke();
  c.restore();
}

function brow(c: CanvasRenderingContext2D, h: Hero, side: number, expr: Expression) {
  const base = { sharp: [8, -8], calm: [3, -2], wide: [1, -4], fierce: [11, -10] }[h.eyeShape];
  let [inner, outer] = base;
  if (expr === 'focus') { inner += 13; outer -= 4; }
  if (expr === 'strain') { inner += 23; outer -= 8; }
  if (expr === 'joy') { inner -= 18; outer -= 10; }
  if (expr === 'frustration') { inner -= 21; outer += 15; }
  c.save();
  c.translate(X(side * 0.043), Y(0.0235));
  c.scale(side * 1.08, 1.15);
  const t = 8.5 * h.brow;
  c.fillStyle = mix(h.hair, 0x14061f, 0.6);
  c.beginPath();
  c.moveTo(-40, inner + t * 0.55);
  c.lineTo(-33, inner - t * 0.6);
  c.quadraticCurveTo(8, (inner + outer) / 2 - t - 6, 52, outer - 1);
  c.quadraticCurveTo(10, (inner + outer) / 2 + t * 0.2 - 3, -40, inner + t * 0.55);
  c.fill();
  c.restore();
}

function mouth(c: CanvasRenderingContext2D, h: Hero, expr: Expression) {
  c.save();
  c.translate(X(0), Y(-0.082));
  // open, expressive mouths are drawn big so they read from the broadcast and cinematic cameras
  const big = expr === 'joy' ? 1.55 : expr === 'strain' ? 1.45 : expr === 'frustration' ? 1.4 : 1.18;
  c.scale(big, big);
  c.strokeStyle = INK;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.lineWidth = 5;
  if (expr === 'neutral' && h.eyeShape === 'wide') {
    // cheeky grin
    c.beginPath(); c.moveTo(-28, -7); c.quadraticCurveTo(2, -1, 29, -10); c.quadraticCurveTo(4, 24, -28, -7); c.closePath();
    c.fillStyle = '#fff'; c.fill(); c.stroke();
  } else if (expr === 'neutral' && h.eyeShape === 'sharp') {
    c.beginPath(); c.moveTo(-24, 1); c.quadraticCurveTo(6, 8, 30, -12); c.stroke();
    c.lineWidth = 3; c.beginPath(); c.moveTo(27, -14); c.lineTo(34, -8); c.stroke();
  } else if (expr === 'neutral' && h.eyeShape === 'fierce') {
    c.beginPath(); c.moveTo(-24, 4); c.quadraticCurveTo(0, -4, 24, 2); c.stroke();
  } else if (expr === 'neutral') {
    c.beginPath(); c.moveTo(-22, -1); c.quadraticCurveTo(2, 5, 24, -5); c.stroke();
  } else if (expr === 'focus') {
    c.beginPath(); c.moveTo(-22, 3); c.quadraticCurveTo(0, -3, 22, 1); c.stroke();
  } else if (expr === 'strain') {
    c.fillStyle = '#fff';
    c.beginPath(); c.moveTo(-32, -8); c.quadraticCurveTo(0, -16, 32, -9); c.lineTo(25, 15); c.quadraticCurveTo(0, 10, -26, 17); c.closePath(); c.fill(); c.stroke();
    c.lineWidth = 2.5; c.beginPath(); c.moveTo(-28, 4); c.quadraticCurveTo(0, -1, 27, 3); c.stroke();
    for (const x of [-12, 4, 18]) { c.beginPath(); c.moveTo(x, -12); c.lineTo(x, 12); c.stroke(); }
  } else if (expr === 'joy') {
    c.beginPath(); c.moveTo(-34, -12); c.quadraticCurveTo(0, -6, 34, -15); c.bezierCurveTo(27, 36, -25, 38, -34, -12); c.closePath();
    c.fillStyle = '#6a1535'; c.fill();
    c.save(); c.clip();
    c.fillStyle = '#fff'; c.fillRect(-40, -22, 80, 18);
    c.fillStyle = '#ff6d7d'; c.beginPath(); c.ellipse(2, 30, 22, 13, 0, 0, Math.PI * 2); c.fill();
    c.restore(); c.stroke();
  } else {
    c.beginPath(); c.moveTo(-22, 12); c.quadraticCurveTo(0, -14, 22, 9); c.quadraticCurveTo(0, 4, -22, 12); c.closePath();
    c.fillStyle = '#6a1535'; c.fill(); c.stroke();
  }
  // lower lip accent keeps closed mouths readable from the broadcast camera
  if (expr === 'neutral' || expr === 'focus') {
    c.strokeStyle = 'rgba(150,50,80,0.55)'; c.lineWidth = 3.5; c.globalAlpha = 1;
    c.beginPath(); c.moveTo(-9, 13); c.quadraticCurveTo(1, 16, 11, 12); c.stroke();
  }
  c.restore();
}

export function paintFace(h: Hero, expr: Expression, blink: boolean) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const c = cv.getContext('2d')!;
  const shade = mix(h.skin, 0x8a2f4a, 0.42);
  // nose: one clean shadow wedge + bridge tick
  c.fillStyle = shade;
  c.beginPath(); c.moveTo(X(0.001), Y(-0.041)); c.lineTo(X(0.0085), Y(-0.051)); c.lineTo(X(-0.0015), Y(-0.0505)); c.fill();
  c.strokeStyle = shade; c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(X(0.0035), Y(-0.022)); c.lineTo(X(0.0045), Y(-0.034)); c.stroke();
  for (const s of [1, -1]) {
    eye(c, h, s, expr, blink);
    brow(c, h, s, expr);
  }
  mouth(c, h, expr);
  if (expr === 'joy' || expr === 'strain') {
    c.strokeStyle = '#ff6a6a'; c.lineWidth = 3.5;
    for (const s of [1, -1])
      for (let i = 0; i < 3; i++) {
        c.beginPath(); c.moveTo(X(s * 0.052) + (i - 1) * 11 + 4, Y(-0.038)); c.lineTo(X(s * 0.052) + (i - 1) * 11 - 4, Y(-0.047)); c.stroke();
      }
  }
  if (expr === 'strain' || expr === 'frustration') {
    // anime sweat drop on the cheek
    c.save();
    c.translate(X(expr === 'strain' ? 0.075 : -0.072), Y(0.006));
    c.beginPath(); c.moveTo(0, -20); c.bezierCurveTo(5, -8, 12, 0, 11, 8); c.bezierCurveTo(9, 20, -9, 20, -11, 8); c.bezierCurveTo(-12, 0, -5, -8, 0, -20); c.closePath();
    c.fillStyle = '#bfefff'; c.fill(); c.lineWidth = 3.5; c.strokeStyle = INK; c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.ellipse(-4, 6, 3, 6, 0.4, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  if (expr === 'frustration') {
    c.strokeStyle = '#6b5aa8'; c.lineWidth = 3.5;
    for (const s of [1, -1])
      for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(X(s * 0.036) + i * s * 11, Y(-0.033)); c.lineTo(X(s * 0.036) + i * s * 11, Y(-0.044)); c.stroke(); }
  }
  if (h.mark === 'scar') {
    c.strokeStyle = '#b8485a'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(X(0.038), Y(-0.032)); c.lineTo(X(0.07), Y(-0.058)); c.stroke();
    c.lineWidth = 3;
    for (const t of [0.3, 0.65]) { const x = X(0.038 + 0.032 * t), y = Y(-0.032 - 0.026 * t); c.beginPath(); c.moveTo(x - 6, y + 7); c.lineTo(x + 6, y - 7); c.stroke(); }
  }
  if (h.mark === 'bandage') {
    c.save(); c.translate(X(h.style === 'headband' ? 0.056 : h.style === 'cowlick' ? 0 : -0.058), Y(h.style === 'cowlick' ? -0.03 : -0.044)); c.rotate(h.style === 'cowlick' ? 0 : -0.35);
    c.fillStyle = '#fff0d6'; c.strokeStyle = INK; c.lineWidth = 3;
    c.beginPath(); c.roundRect(-30, -10, 60, 20, 8); c.fill(); c.stroke();
    c.fillStyle = '#e8cba8'; c.fillRect(-10, -9, 20, 18);
    c.restore();
  }
  if (h.mark === 'stripes') {
    c.strokeStyle = '#19b978'; c.lineWidth = 7;
    for (const s of [1, -1]) for (const d of [0, 0.012]) { c.beginPath(); c.moveTo(X(s * 0.045), Y(-0.038 - d)); c.lineTo(X(s * 0.072), Y(-0.033 - d)); c.stroke(); }
  }
  if (h.mark === 'mole') { c.fillStyle = INK; c.beginPath(); c.arc(X(0.052), Y(-0.036), 4.5, 0, Math.PI * 2); c.fill(); }
  if (h.style === 'mohawk' || h.style === 'slickfade' || h.id === 'atlas') {
    c.fillStyle = css(h.hair);
    c.beginPath(); c.moveTo(X(-0.02), Y(-0.099)); c.lineTo(X(0.02), Y(-0.099)); c.lineTo(X(0.012), Y(-0.117)); c.lineTo(X(0), Y(-0.122)); c.lineTo(X(-0.012), Y(-0.117)); c.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 8;
  return tex;
}

export function faceMaterial(h: Hero) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      uRamp: { value: rampTex }, uLightDir: shared.uLightDir, uTime: shared.uTime,
      uSkin: { value: new THREE.Color(h.skin) },
      uFace: { value: null as THREE.Texture | null },
      uElem: { value: new THREE.Color(h.element) },
      uGlow: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWN, vWP, vObj, vON, vProxy, vLo; varying float vZ;
      uniform vec3 uLightDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWP = wp.xyz;
        vWN = normalize(mat3(modelMatrix) * normal);
        vObj = position; vON = normal;
        // smooth proxy normal keeps face shadow shapes clean from every angle
        vProxy = normalize(mat3(modelMatrix) * normalize(vec3(position.x * 1.15, position.y * 0.3, position.z * 0.8 + 0.035)));
        vLo = normalize(transpose(mat3(modelMatrix)) * uLightDir);
        vec4 mv = viewMatrix * wp;
        vZ = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      ${G_OUT}
      ${G_COMMON}
      uniform vec3 uSkin, uElem; uniform sampler2D uFace; uniform float uGlow;
      varying vec3 vWN, vWP, vObj, vON, vProxy, vLo; varying float vZ;
      void main() {
        vec3 p = vObj;
        float hl = dot(normalize(vProxy), uLightDir) * 0.5 + 0.5;
        float shadow = step(hl, 0.55);
        // jagged fringe shadow on the forehead, slides with the light
        float fx = p.x + vLo.x * 0.014;
        float fringe = 0.06 - abs(fract(fx * 24.0) - 0.5) * 0.018 + p.x * p.x * 0.8;
        shadow = max(shadow, step(fringe, p.y));
        // under jaw
        shadow = max(shadow, step(p.y, -0.108 + max(0.0, abs(p.x) - 0.02) * 0.75) * step(p.z, 0.082));
        // ear interior
        shadow = max(shadow, step(0.094, abs(p.x)) * step(p.z, -0.012) * step(-0.035, p.y));
        vec3 skinLit = uSkin;
        vec3 skinSh = uSkin * ramp(0.4, ${ROW.skin}.0);
        vec3 col = mix(skinLit, skinSh, shadow);
        // one hard highlight band on the cheek that faces the key light
        col = mix(col, col * vec3(1.07, 1.05, 1.02), step(0.91, hl) * (1.0 - shadow) * step(p.y, -0.012) * step(-0.075, p.y));
        if (vON.z > 0.2 && abs(p.x) < 0.085 && p.y < 0.06) {
          vec4 f = texture(uFace, vec2(p.x / 0.22 + 0.5, (p.y + 0.13) / 0.22));
          col = mix(col, f.rgb * mix(vec3(1.0), vec3(0.83, 0.74, 0.9), shadow), f.a);
        }
        vec3 N = normalize(vWN);
        vec3 V = normalize(cameraPosition - vWP);
        float fr = 1.0 - max(dot(N, V), 0.0);
        float rim = step(0.72, fr) * step(0.0, dot(N, vec3(-uLightDir.x, 0.6, -uLightDir.z)));
        col = mix(col, vec3(1.0, 0.86, 0.72), rim * 0.55);
        col = mix(col, uElem, uGlow * step(0.75, fr) * 0.8);
        outColor = vec4(col, 1.0);
        outNormal = gbuf(N, vZ, 0.0);
      }
    `,
  });
}

/* ------------------------------------------------------------------ */
/* Hair: chunky sculpted locks                                         */
/* ------------------------------------------------------------------ */
type V = [number, number, number];
const v3 = (a: V) => new THREE.Vector3(a[0], a[1], a[2]);

export function hairGeometry(h: Hero, t: Team) {
  const mb = new MeshBuilder();
  const base = new THREE.Color(h.hair);
  const hi = new THREE.Color(h.hairHi);
  const dark = base.clone().multiplyScalar(0.72);
  const jaw = h.jaw;

  /** lock rooted on the scalp at (theta, y); tip offset is in head space; bulge lifts the middle outward */
  const lock = (theta: number, y: number, tip: V, w: number, opts: { bulge?: number; thick?: number; sway?: number; color?: THREE.Color; curl?: V } = {}) => {
    const root = headPoint(theta, y, jaw, 1.02);
    const out = root.clone().sub(new THREE.Vector3(0, 0.01, -0.012)).normalize();
    const end = root.clone().add(v3(tip));
    const mid = root.clone().lerp(end, 0.5).addScaledVector(out, opts.bulge ?? 0.03);
    const curve = new THREE.QuadraticBezierCurve3(root.clone().addScaledVector(out, -0.008), mid, end.add(v3(opts.curl ?? [0, 0, 0])));
    const pts = curve.getPoints(6);
    const wx = [1.12, 1.02, 0.84, 0.63, 0.43, 0.23, 0.015].map((k) => k * w);
    const th = opts.thick ?? 0.46;
    mb.tube(pts, wx, wx.map((k) => k * th + 0.001), out, 7, { sway: opts.sway ?? 0.35, color: opts.color ?? base });
  };

  // scalp cap
  const hairline = (th: number) => {
    const a = Math.abs(th);
    const pts: [number, number][] = [[0, 0.07], [0.6, 0.072], [0.95, 0.045], [1.25, 0.012], [1.45, 0.03], [1.9, 0.015], [2.3, -0.06], [Math.PI, -0.072]];
    let i = 0;
    while (i < pts.length - 2 && pts[i + 1][0] < a) i++;
    const [a0, y0] = pts[i], [a1, y1] = pts[i + 1];
    return y0 + ((y1 - y0) * (a - a0)) / (a1 - a0);
  };
  const cap = (scale: number, color: THREE.Color) => {
    const NT = 48, NY = 14;
    const start = mb.pos.length / 3;
    const p = new THREE.Vector3();
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i < NT; i++) {
        const th = (i / NT) * Math.PI * 2 - Math.PI;
        const lo = hairline(th);
        const y = lo + (0.1374 - lo) * Math.sin(((j / NY) * Math.PI) / 2);
        headPoint(th, y, jaw, scale, p);
        mb.pos.push(p.x, p.y, p.z);
        const n = p.clone().sub(new THREE.Vector3(0, 0.0, -0.012)).normalize();
        mb.nrm.push(n.x, n.y, n.z);
        mb.sway.push(0);
        mb.col.push(color.r, color.g, color.b);
        mb.bone.push(0);
      }
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NT; i++) {
        const a = start + j * NT + i, b = start + j * NT + ((i + 1) % NT);
        mb.idx.push(a, b, b + NT, a, b + NT, a + NT);
      }
  };

  const PI = Math.PI;
  switch (h.style) {
    case 'flame': {
      cap(1.06, base);
      // swept-back flame crown: long pointed spikes with flicked tips
      lock(0.05, 0.102, [0.035, 0.15, -0.02], 0.052, { bulge: 0.04, curl: [0.02, 0.005, -0.055] });
      lock(-0.65, 0.098, [-0.085, 0.135, -0.04], 0.048, { bulge: 0.03, curl: [-0.01, 0.015, -0.05] });
      lock(0.75, 0.095, [0.09, 0.115, -0.05], 0.048, { bulge: 0.03, curl: [0.02, 0.01, -0.05] });
      lock(-1.55, 0.085, [-0.11, 0.075, -0.1], 0.046, { curl: [-0.01, 0.025, -0.03] });
      lock(1.55, 0.085, [0.11, 0.065, -0.11], 0.046, { curl: [0.01, 0.025, -0.03] });
      lock(PI, 0.125, [0.01, 0.1, -0.17], 0.056, { curl: [0, 0.03, -0.035], sway: 0.6 });
      lock(-2.4, 0.095, [-0.075, 0.055, -0.17], 0.05, { curl: [0, 0.025, -0.02], sway: 0.6 });
      lock(2.4, 0.095, [0.075, 0.045, -0.17], 0.05, { curl: [0, 0.025, -0.02], sway: 0.6 });
      lock(PI, 0.04, [0.01, 0.0, -0.16], 0.046, { sway: 0.7 });
      lock(-2.5, -0.01, [-0.05, -0.045, -0.1], 0.034);
      lock(2.5, -0.01, [0.05, -0.045, -0.1], 0.034);
      lock(0.35, 0.132, [0.055, 0.13, -0.1], 0.044, { curl: [0.01, 0.02, -0.04] });
      lock(-0.3, 0.134, [-0.045, 0.14, -0.1], 0.046, { curl: [-0.01, 0.02, -0.04] });
      // bangs
      lock(0.12, 0.092, [-0.04, -0.082, 0.024], 0.028, { bulge: 0.034, curl: [-0.016, 0, 0] });
      lock(-0.4, 0.092, [-0.06, -0.06, 0.008], 0.028, { bulge: 0.03 });
      lock(0.5, 0.094, [0.062, -0.04, 0.014], 0.03, { bulge: 0.038 });
      lock(-1.05, 0.062, [-0.022, -0.115, 0.008], 0.022, { bulge: 0.02 });
      lock(1.1, 0.062, [0.022, -0.11, 0.008], 0.022, { bulge: 0.02 });
      // ember streak
      lock(0.42, 0.108, [0.07, 0.085, 0.05], 0.022, { color: hi, bulge: 0.038, curl: [0.04, 0.0, -0.035] });
      break;
    }
    case 'bolt': {
      cap(1.06, base);
      // Aerodynamic wind-swept spike crown with crisp flicked tips
      lock(0.0, 0.104, [0.025, 0.135, -0.04], 0.05, { bulge: 0.038, curl: [0.02, 0.015, -0.055], sway: 0.4 });
      lock(-0.55, 0.1, [-0.075, 0.125, -0.055], 0.046, { bulge: 0.034, curl: [-0.025, 0.01, -0.05], sway: 0.45 });
      lock(0.65, 0.098, [0.082, 0.11, -0.06], 0.046, { bulge: 0.034, curl: [0.025, 0.01, -0.05], sway: 0.45 });
      lock(-1.35, 0.09, [-0.105, 0.075, -0.09], 0.044, { curl: [-0.02, 0.02, -0.04], sway: 0.5 });
      lock(1.35, 0.088, [0.105, 0.068, -0.095], 0.044, { curl: [0.02, 0.02, -0.04], sway: 0.5 });
      // Back gale flare
      lock(PI, 0.115, [0.0, 0.085, -0.17], 0.054, { curl: [0, 0.025, -0.04], sway: 0.65 });
      lock(-2.35, 0.088, [-0.07, 0.045, -0.155], 0.046, { curl: [-0.015, 0.02, -0.03], sway: 0.6 });
      lock(2.35, 0.088, [0.07, 0.042, -0.155], 0.046, { curl: [0.015, 0.02, -0.03], sway: 0.6 });
      lock(PI, 0.03, [0.0, -0.01, -0.145], 0.044, { sway: 0.65 });
      lock(-2.5, -0.015, [-0.045, -0.045, -0.09], 0.032);
      lock(2.5, -0.015, [0.045, -0.045, -0.09], 0.032);
      // Sharp anime forehead bangs & cheekbone side locks
      lock(0.14, 0.096, [-0.048, -0.072, 0.026], 0.03, { bulge: 0.034, curl: [-0.018, 0, 0] });
      lock(-0.38, 0.096, [-0.058, -0.052, 0.014], 0.028, { bulge: 0.03 });
      lock(0.55, 0.096, [0.064, -0.044, 0.016], 0.03, { bulge: 0.036 });
      lock(-0.98, 0.068, [-0.022, -0.102, 0.012], 0.022, { bulge: 0.02 });
      lock(1.02, 0.068, [0.022, -0.098, 0.012], 0.022, { bulge: 0.02 });
      // Dual lightning highlight streaks
      lock(0.32, 0.114, [0.068, 0.095, 0.055], 0.025, { color: hi, bulge: 0.036, curl: [0.04, 0.01, -0.04] });
      lock(-0.22, 0.118, [-0.052, 0.115, 0.03], 0.022, { color: hi, bulge: 0.03, curl: [-0.025, 0.01, -0.035] });
      break;
    }
    case 'ponytail': {
      cap(1.06, base);
      lock(0.4, 0.108, [-0.11, -0.065, 0.015], 0.036, { bulge: 0.042 });
      lock(0.1, 0.11, [-0.1, -0.03, 0.0], 0.032, { bulge: 0.038 });
      lock(0.6, 0.1, [0.06, -0.055, 0.008], 0.03, { bulge: 0.034 });
      lock(1.1, 0.065, [0.02, -0.15, 0.015], 0.022, { sway: 0.8, bulge: 0.025 });
      lock(-1.1, 0.065, [-0.02, -0.15, 0.015], 0.022, { sway: 0.8, bulge: 0.025 });
      for (let i = 0; i < 5; i++) lock(PI - 0.9 + i * 0.45, 0.11, [-0.02 + i * 0.01, -0.01, -0.07], 0.04, { bulge: 0.025, sway: 0.15 });
      lock(PI, 0.09, [0.0, -0.2, -0.19], 0.056, { sway: 1.6, bulge: 0.11, thick: 0.62 });
      lock(PI - 0.3, 0.085, [-0.07, -0.25, -0.13], 0.04, { sway: 1.8, bulge: 0.1, thick: 0.6 });
      lock(PI + 0.3, 0.085, [0.06, -0.15, -0.21], 0.038, { sway: 1.7, bulge: 0.095, thick: 0.6, color: hi.clone().lerp(base, 0.55) });
      mb.tube([headPoint(PI, 0.086, jaw, 1.1), headPoint(PI, 0.086, jaw, 1.1).add(new THREE.Vector3(0, -0.008, -0.03))], [0.03, 0.03], [0.03, 0.03], new THREE.Vector3(0, 1, 0), 10, { color: new THREE.Color(t.accent) });
      break;
    }
    case 'mohawk': {
      // Aggressive heroic defender fade + tall sculpted swept crest with flicked spikes
      cap(1.028, base.clone().lerp(new THREE.Color(h.skin), 0.22));
      for (let i = 0; i < 10; i++) {
        const u = i / 9;
        const th = u < 0.42 ? 0 : PI;
        const y = u < 0.42 ? 0.088 + u * 0.118 : 0.14 - (u - 0.42) * 0.19;
        const spikeH = 0.132 - Math.abs(u - 0.25) * 0.055;
        lock(th, y, [0, spikeH, 0.055 - u * 0.15], 0.044, {
          thick: 0.84,
          bulge: 0.028,
          curl: [0, 0.02, -0.042],
          sway: 0.28,
          color: i % 3 === 0 ? hi.clone().lerp(base, 0.32) : base,
        });
      }
      // Layered flanking spikes for bold heroic width
      for (const s of [1, -1]) {
        lock(s * 0.24, 0.102, [s * 0.042, 0.092, -0.02], 0.038, { thick: 0.8, bulge: 0.026, curl: [s * 0.015, 0.015, -0.035], sway: 0.22, color: base });
        lock(s * 0.48, 0.094, [s * 0.052, 0.058, -0.052], 0.032, { thick: 0.78, bulge: 0.02, curl: [s * 0.012, 0.01, -0.028], sway: 0.2, color: dark });
        lock(PI + s * 0.26, 0.108, [s * 0.032, 0.055, -0.115], 0.034, { thick: 0.78, bulge: 0.024, curl: [0, 0.015, -0.03], sway: 0.24, color: base });
      }
      // Fierce amber-gold front crest highlights
      lock(0.06, 0.108, [0.018, 0.115, 0.082], 0.03, { color: hi, bulge: 0.032, curl: [0.018, 0.015, -0.035], sway: 0.28 });
      lock(-0.18, 0.104, [-0.028, 0.095, 0.068], 0.024, { color: hi, bulge: 0.024, curl: [-0.015, 0.01, -0.03], sway: 0.24 });
      break;
    }
    case 'curtain': {
      // Iconic anime playmaker wolf-cut: voluminous crown, sharp cheekbone bangs, swept nape spikes
      cap(1.062, base);
      for (const s of [1, -1]) {
        // Sharp asymmetrical framing bangs that keep both eyes fierce and visible
        lock(s * 0.18, 0.114, [s * 0.078, -0.068, 0.034], 0.035, { bulge: 0.04, curl: [s * 0.018, 0.0, -0.015], sway: 0.45 });
        lock(s * 0.52, 0.11, [s * 0.068, -0.098, 0.018], 0.034, { bulge: 0.038, curl: [s * 0.02, 0.0, -0.02], sway: 0.48 });
        // Side wing flicks for dramatic athletic profile
        lock(s * 1.12, 0.098, [s * 0.088, -0.035, -0.045], 0.04, { bulge: 0.034, curl: [s * 0.022, 0.015, -0.035], sway: 0.42 });
        lock(s * 1.85, 0.09, [s * 0.055, -0.08, -0.085], 0.042, { bulge: 0.034, curl: [s * 0.015, 0.015, -0.03], sway: 0.4 });
        lock(s * 2.55, 0.086, [s * 0.025, -0.105, -0.105], 0.042, { bulge: 0.036, curl: [0, 0.015, -0.025], sway: 0.38 });
      }
      // Back crown & flared nape
      lock(PI, 0.112, [0, 0.04, -0.155], 0.052, { bulge: 0.042, curl: [0, 0.025, -0.035], sway: 0.48 });
      lock(PI, 0.055, [0, -0.09, -0.125], 0.048, { bulge: 0.04, curl: [0, 0.01, -0.02], sway: 0.4 });
      // Sculpted crown volume & glowing violet-silver conductor streak
      lock(0.0, 0.126, [-0.035, 0.095, -0.055], 0.04, { bulge: 0.038, curl: [-0.01, 0.02, -0.045], sway: 0.4, color: base.clone().lerp(hi, 0.28) });
      lock(0.28, 0.122, [0.068, 0.075, -0.015], 0.03, { color: hi, bulge: 0.032, curl: [0.028, 0.012, -0.04], sway: 0.48 });
      lock(-0.34, 0.122, [-0.064, 0.072, -0.035], 0.032, { color: dark, bulge: 0.03, curl: [-0.02, 0.012, -0.038], sway: 0.4 });
      lock(0.55, 0.112, [0.075, 0.02, 0.042], 0.022, { color: hi, bulge: 0.026, curl: [0.02, 0, -0.02], sway: 0.45 });
      break;
    }
    case 'frost': {
      cap(1.06, base);
      lock(-0.5, 0.11, [0.085, -0.095, 0.02], 0.036, { bulge: 0.046, sway: 0.6 });
      lock(-0.2, 0.115, [0.085, -0.075, 0.015], 0.034, { bulge: 0.044, sway: 0.6 });
      lock(0.35, 0.11, [0.06, -0.075, 0.012], 0.03, { bulge: 0.038 });
      lock(-0.8, 0.09, [-0.03, -0.095, 0.014], 0.03, { bulge: 0.03 });
      for (let i = 0; i < 9; i++) {
        const th = 1.1 + i * ((PI * 2 - 2.2) / 8);
        lock(th, 0.085, [Math.sin(th) * 0.035, -0.12, Math.cos(th) * 0.035], 0.038, { bulge: 0.035, sway: 0.45, color: i % 3 === 0 ? base.clone().lerp(hi, 0.5) : base });
      }
      for (let i = 0; i < 5; i++) {
        const th = -2 + i;
        lock(th, 0.125, [Math.sin(th) * 0.09, -0.02, Math.cos(th) * 0.09], 0.036, { bulge: 0.028, sway: 0.2 });
      }
      break;
    }
    case 'crop': {
      // Modern footballer short textured crop with crisp messy boy spikes
      cap(1.045, base);
      // Tapered short crown spikes angled slightly forward & across
      for (let i = 0; i < 10; i++) {
        const th = -1.6 + (i / 9) * 3.2;
        const hOff = 0.036 + (i % 3 === 0 ? 0.016 : 0.004);
        lock(th, 0.114 - Math.abs(th) * 0.008, [Math.sin(th) * 0.045 + 0.018, hOff, Math.cos(th) * 0.04 + 0.015], 0.03, {
          bulge: 0.026,
          curl: [0.012, 0.01, -0.008],
          sway: 0.16,
          color: i % 3 === 1 ? hi.clone().lerp(base, 0.35) : base,
        });
      }
      // Mid-crown texture layer for fuller athletic shape
      for (let i = 0; i < 6; i++) {
        const th = -1.2 + (i / 5) * 2.4;
        lock(th, 0.128, [Math.sin(th) * 0.035 + 0.012, 0.048 + (i % 2) * 0.012, Math.cos(th) * 0.025 + 0.012], 0.028, {
          bulge: 0.024,
          sway: 0.14,
          color: i % 2 === 0 ? hi.clone().lerp(base, 0.4) : dark,
        });
      }
      // Clean choppy short fringe bangs above the brows
      for (const [th, dx, dy, col] of [
        [0.08, -0.016, -0.038, base],
        [-0.22, -0.024, -0.034, hi.clone().lerp(base, 0.3)],
        [0.36, 0.018, -0.032, hi],
        [-0.52, -0.028, -0.028, dark],
        [0.62, 0.026, -0.026, base],
      ] as [number, number, number, THREE.Color][]) {
        lock(th, 0.094, [dx, dy, 0.022], 0.024, { bulge: 0.024, sway: 0.12, color: col });
      }
      // Tight clean sides & back crop
      for (let i = 0; i < 7; i++) {
        const th = 1.65 + (i / 6) * (PI * 2 - 3.3);
        lock(th, 0.082, [Math.sin(th) * 0.018, -0.046, Math.cos(th) * 0.018], 0.032, { bulge: 0.022, sway: 0.08, color: i % 2 ? dark : base });
      }
      lock(PI, 0.04, [0, -0.055, -0.035], 0.038, { bulge: 0.02, color: dark });
      break;
    }
    case 'slickfade': {
      // Tough captain swept-back slick fade: crisp skin-fade sides + structured high-volume swept deck
      cap(1.02, base.clone().lerp(new THREE.Color(h.skin), 0.34));
      // Full swept-back top deck flowing cleanly from hairline to crown
      for (let i = -3; i <= 3; i++) {
        const edge = Math.abs(i);
        const y = 0.094 - edge * 0.005;
        const thick = 0.035 - edge * 0.003;
        lock(i * 0.25, y, [i * 0.014, 0.064 - edge * 0.011, -0.155 + edge * 0.012], thick, {
          bulge: 0.058 - edge * 0.005,
          curl: [0, 0.008, -0.032],
          sway: 0.1,
          color: i % 2 === 0 ? base : dark,
        });
      }
      // Sculpted front pompadour-like lift along the brow ridge for commanding silhouette
      lock(0.0, 0.096, [0, 0.072, -0.09], 0.036, { bulge: 0.048, curl: [0, 0.012, -0.028], sway: 0.08, color: base });
      lock(0.24, 0.095, [0.026, 0.062, -0.085], 0.028, { bulge: 0.038, sway: 0.08, color: hi.clone().lerp(base, 0.22) });
      lock(-0.24, 0.095, [-0.026, 0.058, -0.09], 0.028, { bulge: 0.036, sway: 0.08, color: hi.clone().lerp(base, 0.35) });
      // Sleek combed-back side edges transitioning into the fade
      for (const s of [1, -1]) {
        lock(s * 0.92, 0.082, [s * 0.012, 0.015, -0.12], 0.026, { bulge: 0.026, sway: 0.06, color: dark });
        lock(s * 1.45, 0.072, [s * 0.006, -0.005, -0.1], 0.022, { bulge: 0.02, sway: 0.05, color: dark });
      }
      // Clean tapered back
      lock(PI, 0.065, [0, -0.05, -0.075], 0.04, { bulge: 0.024, color: base });
      lock(PI, 0.025, [0, -0.065, -0.045], 0.036, { bulge: 0.018, color: dark });
      break;
    }
    case 'slick': {
      cap(1.055, base);
      for (let i = -3; i <= 3; i++) {
        lock(i * 0.27, 0.086 - Math.abs(i) * 0.004, [i * 0.012, 0.035 - Math.abs(i) * 0.008, -0.17], 0.03, { bulge: 0.062 - Math.abs(i) * 0.004, sway: 0.2, color: i % 2 ? dark : base });
      }
      for (const s of [1, -1]) lock(s * 1.5, 0.07, [s * 0.008, -0.01, -0.12], 0.028, { bulge: 0.022 });
      lock(0.35, 0.09, [0.03, -0.07, 0.035], 0.012, { bulge: 0.038, color: hi });
      lock(PI, 0.02, [0, -0.09, -0.04], 0.04);
      break;
    }
    case 'headband': {
      cap(1.055, base);
      for (let i = 0; i < 9; i++) {
        const th = (i / 9) * PI * 2 - PI + 0.15;
        lock(th, 0.108, [Math.sin(th) * 0.075, 0.062 + (i % 2) * 0.025, Math.cos(th) * 0.055 - 0.02], 0.038, {});
      }
      lock(0.1, 0.13, [-0.02, 0.085, 0.0], 0.038);
      lock(0.35, 0.088, [0.02, -0.055, 0.03], 0.018);
      lock(-0.3, 0.088, [-0.035, -0.042, 0.022], 0.018);
      const band: THREE.Vector3[] = [];
      for (let i = 0; i <= 28; i++) {
        const th = (i / 28) * PI * 2;
        band.push(headPoint(th, 0.062 - (1 - Math.cos(th)) * 0.006, jaw, 1.1));
      }
      const acc = new THREE.Color(t.gkShirt);
      mb.tube(band, band.map(() => 0.008), band.map(() => 0.016), new THREE.Vector3(0, 1, 0), 6, { color: acc });
      for (const s of [1, -1]) {
        const r = headPoint(PI, 0.05, jaw, 1.1);
        mb.tube([r, r.clone().add(new THREE.Vector3(s * 0.04, -0.06, -0.06)), r.clone().add(new THREE.Vector3(s * 0.07, -0.17, -0.07))], [0.016, 0.018, 0.012], [0.004, 0.004, 0.003], new THREE.Vector3(0, 0, -1), 6, { sway: 1.8, color: acc });
      }
      break;
    }
    case 'dreads': {
      cap(1.05, base);
      for (let ring = 0; ring < 3; ring++) {
        const n = [6, 9, 11][ring];
        for (let i = 0; i < n; i++) {
          const th = (i / n) * PI * 2 + ring * 0.3;
          const front = Math.cos(th);
          const y = [0.132, 0.112, 0.085][ring];
          if (ring === 2 && front > 0.45) continue;
          const tip: V = [Math.sin(th) * 0.055, front > 0.3 ? 0.055 - ring * 0.03 : -0.08 - ring * 0.035, front > 0.3 ? -0.03 : front * 0.055 - 0.03];
          mbDread(th, y, tip, i % 4 === 0);
        }
      }
      break;
    }
    case 'cowlick': {
      cap(1.06, base);
      // windswept crop, everything flowing to one side
      for (let i = 0; i < 11; i++) {
        const th = (i / 11) * PI * 2 - PI;
        const fr = Math.cos(th) > 0.55;
        lock(th, fr ? 0.096 : 0.1, [Math.sin(th) * 0.04 + 0.045, fr ? -0.045 : -0.055 - (i % 2) * 0.02, Math.cos(th) * 0.035], 0.029, { bulge: 0.032, sway: 0.5 });
      }
      for (let i = 0; i < 6; i++) lock(-2.2 + i * 0.85, 0.126, [0.095, 0.02 + (i % 2) * 0.025, Math.cos(-2.2 + i * 0.85) * 0.05], 0.03, { bulge: 0.03 });
      lock(-0.5, 0.1, [0.1, -0.035, 0.035], 0.028, { bulge: 0.038 });
      lock(-0.1, 0.136, [0.055, 0.095, 0.035], 0.017, { bulge: 0.07, sway: 1.8, curl: [0.05, -0.04, 0], color: base.clone().lerp(hi, 0.35) });
      break;
    }
  }
  function mbDread(th: number, y: number, tip: V, banded: boolean) {
    const root = headPoint(th, y, jaw, 1.02);
    const out = root.clone().normalize();
    const end = root.clone().add(v3(tip));
    const mid = root.clone().lerp(end, 0.45).addScaledVector(out, 0.05);
    const pts = new THREE.QuadraticBezierCurve3(root, mid, end).getPoints(6);
    const w = [0.017, 0.019, 0.018, 0.018, 0.017, 0.016, 0.01];
    mb.tube(pts, w, w, out, 7, { sway: 0.55, color: banded ? base.clone().lerp(hi, 0.6) : base });
  }
  const g = mb.build(false);
  g.setAttribute('aInk', new THREE.Float32BufferAttribute(new Float32Array(mb.pos.length / 3).fill(1), 1));
  return g;
}
