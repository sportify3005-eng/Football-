import * as THREE from 'three';
import { Hero, Team } from './heroes';
import { cone, ellipsoid, meshSDF, Prim, V3 } from './sdf';
import { CLOTH_GLSL, ClothUniforms, G_COMMON, G_OUT, rampTex, ROW, shared } from '../render/materials';

export const B = {
  hips: 0, spine: 1, chest: 2, neck: 3, head: 4,
  lClav: 5, lUpper: 6, lFore: 7, lHand: 8,
  rClav: 9, rUpper: 10, rFore: 11, rHand: 12,
  lThigh: 13, lShin: 14, lFoot: 15,
  rThigh: 16, rShin: 17, rFoot: 18,
};
const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 0, 16, 17];
export const ARM_A = 0.56;
export const UPPER_LEN = 0.29;
export const FORE_LEN = 0.26;

export interface Rig {
  joints: V3[];
  hipY: number;
  dh: number;
  thigh: number;
  shin: number;
  ankle: number;
  scale: number;
  sh: number;
}

export function makeRig(h: Hero): Rig {
  const ankle = 0.095;
  const knee = ankle + 0.41 * h.legs;
  const hip = knee + 0.43 * h.legs;
  const dh = hip - 0.935;
  const sh = h.shoulders * 1.04;
  const j: V3[] = new Array(19);
  j[B.hips] = [0, hip + 0.035, 0];
  j[B.spine] = [0, 1.085 + dh, 0];
  j[B.chest] = [0, 1.22 + dh, 0];
  j[B.neck] = [0, 1.465 + dh, -0.008];
  j[B.head] = [0, 1.536 + dh, 0.004];
  for (const s of [1, -1]) {
    const c = s > 0 ? B.lClav : B.rClav;
    j[c] = [s * 0.04, 1.42 + dh, 0];
    const sx = s * 0.188 * sh, sy = 1.412 + dh;
    j[c + 1] = [sx, sy, -0.006];
    const dx = s * Math.sin(ARM_A), dy = -Math.cos(ARM_A);
    j[c + 2] = [sx + dx * UPPER_LEN, sy + dy * UPPER_LEN, -0.006];
    j[c + 3] = [sx + dx * (UPPER_LEN + FORE_LEN), sy + dy * (UPPER_LEN + FORE_LEN), -0.006];
    const t = s > 0 ? B.lThigh : B.rThigh;
    j[t] = [s * 0.098, hip, 0];
    j[t + 1] = [s * 0.098, knee, 0];
    j[t + 2] = [s * 0.098, ankle, 0];
  }
  const total = 1.8 + dh + 0.02;
  return { joints: j, hipY: hip + 0.035, dh, thigh: hip - knee, shin: knee - ankle, ankle, scale: h.height / total, sh };
}

export function makeBones(rig: Rig): THREE.Bone[] {
  const bones = rig.joints.map(() => new THREE.Bone());
  rig.joints.forEach((p, i) => {
    const par = PARENT[i];
    if (par < 0) bones[i].position.set(p[0], p[1], p[2]);
    else {
      const q = rig.joints[par];
      bones[i].position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      bones[par].add(bones[i]);
    }
  });
  return bones;
}

function bodyPrims(h: Hero, rig: Rig, keeper: boolean): Prim[] {
  const P: Prim[] = [];
  const b = h.bulk, sh = h.shoulders * 1.04, dh = rig.dh, J = rig.joints;
  const ab = b * 1.09; // heroic arms
  const hip = J[B.lThigh][1], knee = J[B.lShin][1];
  const Y = (y: number) => y + dh;
  // torso (group 0)
  P.push(ellipsoid(B.hips, 0, [0, hip + 0.035, -0.004], [0.142 * b, 0.105, 0.098 * b], 0.035));
  P.push(ellipsoid(B.hips, 0, [0, Y(1.035), 0.0], [0.132 * b, 0.07, 0.096 * b], 0.03));
  for (const s of [1, -1]) P.push(ellipsoid(B.hips, 0, [s * 0.064, hip + 0.005, -0.048], [0.07 * b, 0.082, 0.066 * b], 0.03));
  P.push(cone(B.spine, 0, [0, Y(1.03), 0], [0, Y(1.17), 0.004], 0.116 * b, 0.122 * b, 0.04, 0.74));
  P.push(ellipsoid(B.chest, 0, [0, Y(1.27), -0.006], [0.155 * sh * (0.5 + b / 2), 0.165, 0.108 * b], 0.05));
  for (const s of [1, -1]) {
    P.push(ellipsoid(B.chest, 0, [s * 0.068 * sh, Y(1.335), 0.045 * b], [0.088 * sh, 0.062, 0.062 * b], 0.028));
    P.push(cone(B.chest, 0, [s * 0.118 * sh, Y(1.34), -0.022], [s * 0.066, Y(1.13), -0.014], 0.064 * b, 0.048 * b, 0.035));
    P.push(cone(B.chest, 0, [s * 0.02, Y(1.49), -0.024], [s * 0.165 * sh, Y(1.425), -0.016], 0.05 * b, 0.044 * b, 0.035));
    P.push(cone(B.chest, 0, [s * 0.04, Y(1.405), -0.005], [s * 0.165 * sh, Y(1.405), -0.012], 0.066 * b, 0.056 * b, 0.035));
  }
  P.push(cone(B.neck, 0, [0, Y(1.43), -0.012], [0, Y(1.6), 0.006], 0.066 * (0.4 + b * 0.6), 0.054 * (0.4 + b * 0.6), 0.02));

  // arms (groups 1,2)
  for (const s of [1, -1]) {
    const up = s > 0 ? B.lUpper : B.rUpper, fo = up + 1, g = s > 0 ? 1 : 2;
    const S = J[up], E = J[fo], W = J[up + 2];
    const at = (a: V3, c: V3, t: number, ox = 0, oz = 0): V3 => [a[0] + (c[0] - a[0]) * t + ox, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t + oz];
    P.push(ellipsoid(up, g, at(S, E, 0.08, s * 0.012), [0.066 * ab, 0.078 * ab, 0.066 * ab], 0.028));
    P.push(cone(up, g, at(S, E, 0), at(S, E, 0.45), 0.06 * ab, 0.057 * ab, 0.02));
    P.push(cone(up, g, at(S, E, 0.3), at(S, E, 1), 0.047 * ab, 0.035 * ab, 0.022));
    P.push(ellipsoid(up, g, at(S, E, 0.6, 0, 0.01), [0.044 * ab, 0.075, 0.046 * ab], 0.02));
    P.push(cone(fo, g, at(E, W, 0), at(E, W, 0.35), 0.035 * ab, 0.045 * ab, 0.022));
    P.push(cone(fo, g, at(E, W, 0.35), at(E, W, 1), 0.045 * ab, 0.0255 * (keeper ? 1.3 : 1), 0.018));
  }
  // legs (groups 3,4)
  for (const s of [1, -1]) {
    const th = s > 0 ? B.lThigh : B.rThigh, sn = th + 1, ft = th + 2, g = s > 0 ? 3 : 4;
    const x = s * 0.098;
    P.push(cone(th, g, [x, hip, 0], [x, knee + 0.02, 0.002], 0.082 * b, 0.049 * b, 0.025));
    P.push(ellipsoid(th, g, [x + s * 0.006, hip - (hip - knee) * 0.48, 0.018], [0.066 * b, 0.155, 0.064 * b], 0.028));
    // loose shorts
    P.push(cone(th, g, [s * 0.082, hip + 0.01, -0.006], [s * 0.112, hip - (hip - knee) * 0.54, 0.002], 0.094 * b, 0.084 * b, 0.014));
    P.push(ellipsoid(sn, g, [x, knee, 0.008], [0.048 * b, 0.058, 0.05 * b], 0.02));
    P.push(cone(sn, g, [x, knee - 0.02, -0.002], [x, rig.ankle + 0.02, -0.006], 0.047 * b, 0.031, 0.02));
    P.push(ellipsoid(sn, g, [x + s * 0.004, knee - rig.shin * 0.31, -0.022], [0.052 * b, 0.11, 0.052 * b], 0.026));
    // boots
    P.push(ellipsoid(ft, g, [x, 0.062, -0.018], [0.05, 0.058, 0.066], 0.022));
    P.push(ellipsoid(ft, g, [x, 0.046, 0.06], [0.054, 0.045, 0.095], 0.022));
    P.push(ellipsoid(ft, g, [x, 0.036, 0.122], [0.047, 0.032, 0.052], 0.018));
    P.push(cone(ft, g, [x, 0.06, -0.012], [x, 0.12, -0.012], 0.042, 0.035, 0.014));
  }
  return P;
}

const ARM_BONES = [6, 7, 8, 10, 11, 12];

export function buildBodyGeometry(h: Hero, rig: Rig, keeper: boolean, cell: number): THREE.BufferGeometry {
  const prims = bodyPrims(h, rig, keeper);
  const m = meshSDF(prims, cell, 0.016);
  const n = m.positions.length / 3;
  const skinI = new Uint16Array(n * 4);
  const skinW = new Float32Array(n * 4);
  const part = new Float32Array(n * 3); // armness, armT, sideness
  const ink = new Float32Array(n);
  const dist = new Float32Array(19);
  const J = rig.joints;
  const near = (j: number, x: number, y: number, z: number, r: number) =>
    Math.max(0, 1 - Math.hypot(x - J[j][0], y - J[j][1], z - J[j][2]) / r);
  const jointSigma = (i: number, x: number, y: number, z: number) => {
    const limb = i >= 13 || (i >= 6 && i <= 8) || (i >= 10 && i <= 12);
    let s = limb ? 0.016 : 0.026;
    s += 0.022 * Math.max(near(B.lShin, x, y, z, 0.15), near(B.rShin, x, y, z, 0.15));
    s += 0.01 * Math.max(near(B.lFore, x, y, z, 0.11), near(B.rFore, x, y, z, 0.11));
    s += 0.024 * Math.max(near(B.lUpper, x, y, z, 0.17), near(B.rUpper, x, y, z, 0.17));
    return s;
  };
  for (let v = 0; v < n; v++) {
    const x = m.positions[v * 3], y = Math.max(m.positions[v * 3 + 1], 0.004), z = m.positions[v * 3 + 2];
    m.positions[v * 3 + 1] = y;
    dist.fill(1e9);
    for (const p of prims) {
      if (x > p.max[0] + 0.06 || x < p.min[0] - 0.06 || y > p.max[1] + 0.06 || y < p.min[1] - 0.06) continue;
      const d = p.d(x, y, z);
      if (d < dist[p.bone]) dist[p.bone] = d;
    }
    if (x > 0.035) { dist[16] = dist[17] = dist[18] = 1e9; }
    if (x < -0.035) { dist[13] = dist[14] = dist[15] = 1e9; }
    let dmin = 1e9;
    for (let i = 0; i < 19; i++) dmin = Math.min(dmin, dist[i]);
    const list: [number, number][] = [];
    for (let i = 0; i < 19; i++) {
      if (dist[i] > 1e8) continue;
      // widen the weight falloff around the big hinges so raised arms and folded knees
      // bend as rounded joints instead of creasing to a point
      const sig = jointSigma(i, x, y, z);
      const w = Math.exp(-(dist[i] - dmin) / sig);
      if (w > 0.01) list.push([i, w]);
    }
    list.sort((a, b) => b[1] - a[1]);
    list.length = Math.min(4, list.length);
    const sum = list.reduce((a, l) => a + l[1], 0);
    let armness = 0;
    list.forEach(([bi, w], k) => {
      skinI[v * 4 + k] = bi;
      skinW[v * 4 + k] = w / sum;
      if (ARM_BONES.includes(bi)) armness += w / sum;
    });
    const s = x >= 0 ? 1 : -1;
    const S = rig.joints[s > 0 ? B.lUpper : B.rUpper];
    const armT = (x - S[0]) * s * Math.sin(ARM_A) - (y - S[1]) * Math.cos(ARM_A);
    part[v * 3] = armness;
    part[v * 3 + 1] = armT;
    part[v * 3 + 2] = s;
    ink[v] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(skinI, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(skinW, 4));
  g.setAttribute('aPart', new THREE.BufferAttribute(part, 3));
  g.setAttribute('aInk', new THREE.BufferAttribute(ink, 1));
  g.setIndex(new THREE.BufferAttribute(m.indices, 1));
  return g;
}

/* ------------------------------------------------------------------ */
/* Kit decal: back name + number, front crest + number                 */
/* ------------------------------------------------------------------ */
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

function drawCrest(c: CanvasRenderingContext2D, team: number, x: number, y: number, r: number, accent: string, base: string) {
  c.save();
  c.translate(x, y);
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(-r, -r); c.lineTo(r, -r); c.lineTo(r, r * 0.3); c.lineTo(0, r * 1.25); c.lineTo(-r, r * 0.3); c.closePath();
  c.fillStyle = accent; c.fill();
  c.lineWidth = r * 0.18; c.strokeStyle = '#1a0b2e'; c.stroke();
  c.fillStyle = base;
  c.beginPath();
  if (team === 0) {
    // comet
    c.arc(r * 0.2, r * 0.1, r * 0.38, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(-r * 0.75, -r * 0.75); c.lineTo(r * 0.45, -r * 0.18); c.lineTo(-r * 0.08, r * 0.38); c.closePath(); c.fill();
  } else {
    // storm bolt
    [[0.15, -0.8], [-0.55, 0.15], [-0.05, 0.1], [-0.2, 0.85], [0.6, -0.2], [0.08, -0.18]].forEach(([px, py], i) => (i ? c.lineTo(px * r, py * r) : c.moveTo(px * r, py * r)));
    c.closePath(); c.fill();
  }
  c.restore();
}

export function kitDecal(h: Hero, t: Team, keeper: boolean) {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 512;
  const c = cv.getContext('2d')!;
  const main = keeper ? t.gkShirt : t.shirt;
  const acc = keeper ? t.gkAccent : t.accent;
  const light = ((main >> 16) & 255) + ((main >> 8) & 255) > 420;
  const ink = light ? hex(acc) : '#ffffff';
  const edge = light ? '#ffffff' : '#1a0b2e';
  const text = (s: string, x: number, y: number, size: number, maxW: number) => {
    c.font = `italic 900 ${size}px "Arial Black", Impact, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = size * 0.16; c.strokeStyle = edge; c.strokeText(s, x, y, maxW);
    c.fillStyle = ink; c.fillText(s, x, y, maxW);
  };
  text(h.short, 256, 120, 74, 420);
  text(String(h.num), 252, 315, 290, 340);
  drawCrest(c, t.id, 512 + 362, 138, 60, hex(acc), hex(main));
  text(String(h.num), 512 + 170, 146, 100, 130);
  text(t.tag, 512 + 256, 300, 80, 280);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  return tex;
}

export function bodyMaterial(h: Hero, t: Team, rig: Rig, keeper: boolean, cloth: ClothUniforms) {
  const dh = rig.dh;
  const hip = rig.joints[B.lThigh][1], knee = rig.joints[B.lShin][1];
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      uRamp: { value: rampTex }, uLightDir: shared.uLightDir, uTime: shared.uTime,
      uSkin: { value: new THREE.Color(h.skin) },
      uShirt: { value: new THREE.Color(keeper ? t.gkShirt : t.shirt) },
      uAccent: { value: new THREE.Color(keeper ? t.gkAccent : t.accent) },
      uShorts: { value: new THREE.Color(keeper ? t.gkAccent : t.shorts) },
      uSocks: { value: new THREE.Color(keeper ? t.gkShirt : t.socks) },
      uBoots: { value: new THREE.Color(t.boots) },
      uElem: { value: new THREE.Color(h.element) },
      uDecal: { value: kitDecal(h, t, keeper) },
      uL: { value: new THREE.Vector4(hip + 0.075, hip - (hip - knee) * 0.56, knee - 0.035, dh) },
      uKit: { value: new THREE.Vector4(keeper ? 0.52 : h.bulk > 1.15 ? 0.1 : 0.155, t.id, keeper ? 1 : 0, rig.sh) },
      uGlow: { value: 0 },
      uTeamStyle: { value: t.id },
      ...cloth,
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec3 aPart;
      varying vec3 vWN, vWP, vBind, vBN, vPart; varying float vZ;
      ${CLOTH_GLSL}
      void main() {
        vec3 transformed = position + clothOffset(position);
        vec3 objectNormal = normal;
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <skinning_vertex>
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vWP = wp.xyz;
        vWN = normalize(mat3(modelMatrix) * objectNormal);
        vBind = position; vBN = normal; vPart = aPart;
        vec4 mv = viewMatrix * wp;
        vZ = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      ${G_OUT}
      ${G_COMMON}
      uniform vec3 uSkin, uShirt, uAccent, uShorts, uSocks, uBoots, uElem;
      uniform sampler2D uDecal;
      uniform vec4 uL, uKit;
      uniform float uGlow, uTeamStyle;
      varying vec3 vWN, vWP, vBind, vBN, vPart; varying float vZ;

      float seg(vec2 p, vec2 a, vec2 b, float w) {
        vec2 pa = p - a, ba = b - a;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        float d = length(pa - ba * h);
        return step(d, w * (1.0 - h * 0.85));
      }

      void main() {
        vec3 p = vBind;
        vec3 bn = normalize(vBN);
        float dh = uL.w;
        float ax = abs(p.x);
        float aw = fwidth(p.y) * 0.8;
        vec3 col; float row = ${ROW.fabric}.0;
        float armness = vPart.x, armT = vPart.y;
        float fold = 0.0; float line = 0.0; float boot = 0.0;

        if (armness > 0.5) {
          float sleeve = uKit.x;
          if (armT < sleeve) {
            col = uShirt;
            if (armT > sleeve - 0.028) col = uAccent;
            if (uTeamStyle < 0.5 && armT > sleeve - 0.05 && armT < sleeve - 0.038) col = uAccent;
            line = step(abs(armT - (sleeve - 0.029)), 0.0022);
          } else {
            col = uSkin; row = ${ROW.skin}.0;
            line = step(abs(armT - sleeve - 0.002), 0.003);
            if (uKit.z > 0.5 && armT > 0.52) { col = uAccent; row = ${ROW.fabric}.0; }
            else if (armT > 0.505 && armT < 0.545 && vPart.z > 0.0) { col = uAccent; row = ${ROW.fabric}.0; }
          }
        } else if (p.y > uL.x) {
          col = uShirt;
          float neckY = 1.462 + dh - max(0.0, bn.z) * max(0.0, 0.052 - ax) * 1.05;
          // team graphics
          if (uKit.z < 0.5) {
            if (uTeamStyle < 0.5) {
              float sweep = p.y - (1.215 + dh) - p.x * 0.55;
              if (sweep < 0.0 && sweep > -0.035) col = uAccent;
              if (sweep < -0.052 && sweep > -0.066) col = uAccent;
              if (sweep < -0.085) col = mix(uShirt, uShorts, 0.55);
            } else {
              float yk = p.y - (1.375 + dh) + ax * 0.34;
              if (yk > 0.0) col = uAccent;
              else if (yk > -0.018) col = vec3(0.1, 0.85, 1.0);
              if (ax > 0.118 * uKit.w && p.y < 1.3 + dh && abs(bn.x) > 0.75) col = uAccent;
            }
          } else {
            if (abs(p.y - (1.25 + dh)) < 0.028) col = uAccent;
            if (p.y > 1.385 + dh - ax * 0.3) col = uAccent;
          }
          if (armness < 0.3 && ax < 0.16 && p.y > 1.08 + dh && p.y < 1.42 + dh) {
            float v = (p.y - (1.08 + dh)) / 0.34;
            if (bn.z < -0.35) {
              vec4 d = texture(uDecal, vec2((0.16 - p.x) / 0.32 * 0.5, v));
              col = mix(col, d.rgb, d.a);
            } else if (bn.z > 0.35) {
              vec4 d = texture(uDecal, vec2(0.5 + (p.x + 0.16) / 0.32 * 0.5, v));
              col = mix(col, d.rgb, d.a);
            }
          }
          // side panels carry the trim down the ribs
          if (uKit.z < 0.5 && abs(bn.x) > 0.93 && abs(p.z) < 0.022 && ax > 0.09 && p.y < 1.29 + dh) col = uAccent;
          // collar + neck
          if (p.y > neckY - 0.022 && ax < 0.085) col = uAccent;
          line = step(abs(p.y - (neckY - 0.022)), 0.0024) * step(ax, 0.085);
          if (p.y > neckY && ax < 0.085) {
            col = uSkin; row = ${ROW.skin}.0;
            line = step(p.y, neckY + 0.0035);
          }
          // hem
          if (p.y < uL.x + 0.018) { col = uAccent; }
          // painted folds (hard-edged anime strokes)
          vec2 q = vec2(ax, p.y - dh);
          if (row == ${ROW.fabric}.0) {
            fold = seg(q, vec2(0.135, 1.30), vec2(0.075, 1.262), 0.011);
            fold += seg(q, vec2(0.128, 1.095), vec2(0.04, 1.135), 0.013);
            fold += seg(q, vec2(0.11, 1.055), vec2(0.055, 1.06), 0.008);
            if (bn.z > 0.3) fold += seg(q, vec2(0.004, 1.292), vec2(0.105, 1.29), 0.006);
          }
        } else if (p.y > uL.y) {
          col = uShorts;
          if (abs(bn.x) > 0.8 && abs(p.z) < 0.028 && ax > 0.12) col = uAccent;
          if (p.y < uL.y + 0.02) col = uAccent;
          line = step(uL.x - 0.006, p.y);
          vec2 q = vec2(ax, p.y);
          fold = seg(q, vec2(0.02, uL.x - 0.11), vec2(0.11, uL.x - 0.075), 0.01) + seg(q, vec2(0.03, uL.x - 0.15), vec2(0.075, uL.x - 0.2), 0.007);
        } else if (p.y > uL.z) {
          col = uSkin; row = ${ROW.skin}.0;
          line = step(uL.y - 0.004, p.y);
          // knee crease
          line += step(abs(p.y - (uL.z + 0.02 + (ax-0.098)*(ax-0.098)*8.0)), 0.002) * step(0.5, bn.z) * step(abs(ax - 0.098), 0.022);
        } else if (p.y > 0.118) {
          col = uSocks; row = ${ROW.fabric}.0;
          if (p.y > uL.z - 0.03) col = uAccent;
          if (abs(p.y - (uL.z - 0.052)) < 0.009) col = uAccent;
          // ribbed cuff and a crisp seam under the sock band
          if (p.y > uL.z - 0.03) line += step(0.72, fract(atan(ax - 0.098, p.z) * 5.5)) * 0.55;
          line = max(line, step(uL.z - 0.0045, p.y));
          line += step(abs(p.y - 0.135), 0.0025);
        } else {
          col = uBoots; row = ${ROW.boot}.0; boot = 1.0;
          float sw = p.y - 0.052 - (p.z - 0.02) * 0.34 + sin(p.z * 32.0) * 0.007;
          if (abs(sw) < 0.011 && p.z > -0.05) col = vec3(0.98);
          if (p.z < -0.045) col = uElem;
          if (p.y < 0.026) col = vec3(0.13, 0.07, 0.24);
          line = step(0.113, p.y) + step(abs(p.y - 0.027), 0.0024);
          // laces across the instep, and studs along the sole
          if (bn.y > 0.45 && p.z > 0.012 && p.z < 0.092 && abs(ax - 0.098) < 0.021) line += step(0.6, fract(p.z * 52.0));
          if (p.y < 0.016 && fract(p.z * 24.0) > 0.55) col = vec3(0.85, 0.88, 1.0);
        }

        vec3 N = normalize(vWN);
        vec3 V = normalize(cameraPosition - vWP);
        float hl = dot(N, uLightDir) * 0.5 + 0.5;
        // permanent anime cast shadows
        if (row == ${ROW.skin}.0 && p.y > 1.488 + dh + max(0.0, p.z) * 0.25 - ax * 0.15 && armness < 0.5) hl = min(hl, 0.45);
        if (armness < 0.5 && p.y < uL.x && p.y > uL.x - 0.026) hl = min(hl, 0.5);
        if (row == ${ROW.skin}.0 && armness < 0.5 && p.y < uL.y && p.y > uL.y - 0.028) hl = min(hl, 0.48);
        if (fold > 0.0) hl = min(hl, 0.42);
        vec3 shade = col * ramp(hl, row);
        if (boot > 0.5) {
          vec3 H = normalize(uLightDir + V);
          shade = mix(shade, vec3(1.0), step(0.93, dot(N, H)) * 0.85);
          vec3 vn = normalize((viewMatrix * vec4(N, 0.0)).xyz);
          shade = mix(shade, vec3(0.6, 0.9, 1.0), step(0.7, vn.x * 0.5 + vn.y * 0.3 + 0.3) * 0.35);
        }
        float fr = 1.0 - max(dot(N, V), 0.0);
        float rim = step(0.67, fr) * step(-0.05, dot(N, vec3(-uLightDir.x, 0.6, -uLightDir.z)));
        shade = mix(shade, row == ${ROW.skin}.0 ? vec3(1.0, 0.86, 0.72) : vec3(0.72, 0.93, 1.0), rim * 0.62);
        shade = mix(shade, shade * vec3(0.28, 0.14, 0.36), clamp(line, 0.0, 1.0));
        shade = mix(shade, uElem, uGlow * step(0.7, fr) * 0.85);
        outColor = vec4(shade, 1.0);
        outNormal = gbuf(N, vZ, 1.0);
      }
    `,
  });
}

/* ------------------------------------------------------------------ */
/* Lofted tube helper (hands, hair)                                    */
/* ------------------------------------------------------------------ */
export class MeshBuilder {
  pos: number[] = [];
  nrm: number[] = [];
  idx: number[] = [];
  sway: number[] = [];
  col: number[] = [];
  bone: number[] = [];

  /** ring-lofted tube along points; wx/wy are per-ring radii in the side/up frame. */
  tube(pts: THREE.Vector3[], wx: number[], wy: number[], up: THREE.Vector3, sides = 8, opts: { bone?: number; sway?: number; color?: THREE.Color; crease?: number } = {}) {
    const base = this.pos.length / 3;
    const n = pts.length;
    const t = new THREE.Vector3(), s = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      t.copy(pts[Math.min(i + 1, n - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize();
      s.crossVectors(up, t).normalize();
      u.crossVectors(t, s).normalize();
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        v.copy(pts[i]).addScaledVector(s, ca * wx[i]).addScaledVector(u, sa * wy[i]);
        this.pos.push(v.x, v.y, v.z);
        const nx = ca / Math.max(wx[i], 0.004), ny = sa / Math.max(wy[i], 0.004);
        v.set(0, 0, 0).addScaledVector(s, nx).addScaledVector(u, ny).normalize();
        if (i === 0) v.addScaledVector(t, -0.5).normalize();
        if (i === n - 1) v.addScaledVector(t, 0.8).normalize();
        this.nrm.push(v.x, v.y, v.z);
        this.sway.push((opts.sway ?? 0) * Math.pow(i / (n - 1), 2));
        if (opts.color) this.col.push(opts.color.r, opts.color.g, opts.color.b);
        this.bone.push(opts.bone ?? 0);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < sides; k++) {
        const a = base + i * sides + k, b = base + i * sides + ((k + 1) % sides);
        const c = a + sides, d = b + sides;
        this.idx.push(a, b, d, a, d, c);
      }
    // caps
    for (const end of [0, n - 1]) {
      const ci = this.pos.length / 3;
      const p = pts[end];
      this.pos.push(p.x, p.y, p.z);
      t.copy(pts[Math.min(end + 1, n - 1)]).sub(pts[Math.max(end - 1, 0)]).normalize();
      if (end === 0) t.negate();
      this.nrm.push(t.x, t.y, t.z);
      this.sway.push(end ? (opts.sway ?? 0) : 0);
      if (opts.color) this.col.push(opts.color.r, opts.color.g, opts.color.b);
      this.bone.push(opts.bone ?? 0);
      for (let k = 0; k < sides; k++) {
        const a = base + end * sides + k, b = base + end * sides + ((k + 1) % sides);
        if (end === 0) this.idx.push(ci, b, a);
        else this.idx.push(ci, a, b);
      }
    }
  }

  build(skinned: boolean) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (skinned) {
      const n = this.bone.length;
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      this.bone.forEach((b, i) => { si[i * 4] = b; sw[i * 4] = 1; });
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    }
    g.setIndex(this.idx);
    return g;
  }
}

export type HandShape = 'relax' | 'open' | 'fist' | 'point';
/** [proximal, distal] curl angles in radians */
const CURL: Record<HandShape, [number, number]> = { relax: [0.32, 0.85], open: [0.1, 0.34], fist: [1.5, 2.95], point: [1.5, 2.95] };

export function buildHands(h: Hero, t: Team, rig: Rig, keeper: boolean, shapes: [HandShape, HandShape] = ['relax', 'relax']) {
  const mb = new MeshBuilder();
  const skin = new THREE.Color(keeper ? t.gkAccent : h.skin);
  const palmC = keeper ? new THREE.Color(0xffffff) : skin;
  const cuff = new THREE.Color(keeper ? t.gkShirt : t.accent);
  const k = (keeper ? 1.42 : 1.04) * (0.5 + h.bulk * 0.5);
  for (const s of [1, -1]) {
    const shape = keeper ? 'open' : shapes[s > 0 ? 0 : 1];
    const bone = s > 0 ? B.lHand : B.rHand;
    const W = new THREE.Vector3(...rig.joints[bone]);
    const d = new THREE.Vector3(s * Math.sin(ARM_A), -Math.cos(ARM_A), 0);
    const inward = new THREE.Vector3(-s * Math.cos(ARM_A), -Math.sin(ARM_A), 0);
    const z = new THREE.Vector3(0, 0, 1);
    // keeper gloves angle the palm forward-and-inward; outfield palms face the thigh
    const palmN = keeper ? new THREE.Vector3().addScaledVector(inward, 0.766).addScaledVector(z, 0.643).normalize() : inward;
    const palmW = keeper ? new THREE.Vector3().addScaledVector(z, 0.766).addScaledVector(inward, -0.643).normalize() : z;
    const at = (along: number, wide = 0, fwd = 0) => W.clone().addScaledVector(d, along * k).addScaledVector(palmW, wide * k).addScaledVector(palmN, fwd * k);
    if (keeper) mb.tube([at(-0.034), at(-0.002), at(0.016)], [0.0245, 0.0285, 0.027], [0.022, 0.026, 0.023], palmN, 10, { bone, color: cuff });
    mb.tube([at(-0.012), at(0.022, 0, 0.002), at(0.058, 0, 0.004), at(0.084, 0, 0.006)], [0.025, 0.037, 0.041, 0.034], [0.019, 0.022, 0.017, 0.012], palmN, 10, { bone, color: palmC });
    const lens = [0.064, 0.074, 0.07, 0.054];
    for (let f = 0; f < 4; f++) {
      const ww = 0.029 - f * 0.0195;
      const half = lens[f] * 0.52;
      const straight = shape === 'point' && f === 0;
      const [c1, c2] = straight ? [0, 0.04] : CURL[shape];
      const spread = shape === 'open' || keeper ? 0.12 : 0.06;
      const extra = shape === 'relax' ? f * 0.1 : 0;
      const p0 = at(0.076, ww, 0.004);
      const p1 = at(0.076 + half * Math.cos(c1 + extra), ww * (1 + spread * 0.6), 0.004 + half * Math.sin(c1 + extra));
      const len2 = straight ? half * 1.15 : half;
      const p2 = at(0.076 + half * Math.cos(c1 + extra) + len2 * Math.cos(c2 + extra), ww * (1 + spread), 0.004 + half * Math.sin(c1 + extra) + len2 * Math.sin(c2 + extra));
      const r = keeper ? 1.08 : 1;
      mb.tube([p0, p1, p2], [0.0103 * r, 0.0096 * r, 0.0072 * r], [0.0103 * r, 0.0096 * r, 0.0072 * r], palmN, 6, { bone, color: keeper && f % 2 === 0 ? palmC : skin });
    }
    const closed = shape === 'fist' || shape === 'point';
    if (closed) mb.tube([at(0.012, 0.028, 0.006), at(0.052, 0.044, 0.022), at(0.078, 0.016, 0.036)], [0.016, 0.0125, 0.0085], [0.015, 0.012, 0.0085], palmN, 7, { bone, color: skin });
    else mb.tube([at(0.012, 0.028, 0.006), at(0.048, 0.052, 0.018), at(0.074, 0.056, 0.032)], [0.016, 0.0125, 0.0085], [0.015, 0.012, 0.0085], palmN, 7, { bone, color: skin });
  }
  const g = mb.build(true);
  g.setAttribute('aInk', new THREE.Float32BufferAttribute(new Float32Array(mb.bone.length).fill(1), 1));
  return g;
}
