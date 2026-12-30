import * as THREE from 'three';
import { Hero, Team } from './heroes';
import { ARM_A, B, bodyMaterial, buildBodyGeometry, buildHands, HandShape, makeBones, makeRig, Rig } from './body';
import { Expression, faceMaterial, hairGeometry, headGeometry, paintFace } from './head';
import { ClothUniforms, outlineMaterial, ROW, shadowMaterial, toonMaterial } from '../render/materials';
import { CLIPS, ClipName, gait, I, lerpPose, makePose, Pose, sampleClip, strideLength } from '../anim/pose';

const ARM_CH = [I.las, I.laa, I.lel, I.lat, I.ras, I.raa, I.rel, I.rat, I.lpf, I.rpf];
export const handsFor = (clip: string | null): 'relax' | 'fist' | 'point' =>
  clip === 'celeb_skypoint' ? 'point' : clip === 'celeb_roar' || clip === 'celeb_flex' || clip === 'celeb_kneeslide' || clip === 'celeb_backflip' ? 'fist' : 'relax';

const geoCache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => {
  let g = geoCache.get(key);
  if (!g) geoCache.set(key, (g = make()));
  return g;
};

const Xa = new THREE.Vector3(1, 0, 0), Ya = new THREE.Vector3(0, 1, 0), Za = new THREE.Vector3(0, 0, 1);
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), qHip = new THREE.Quaternion();
const qT = new THREE.Quaternion(), qS = new THREE.Quaternion(), qF = new THREE.Quaternion();
const m4 = new THREE.Matrix4(), eu = new THREE.Euler();
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3();
const bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3();

/** quaternion that takes bind (dir = -Y, pole = +Z) onto (dir, pole) */
function orient(dir: THREE.Vector3, pole: THREE.Vector3, out: THREE.Quaternion) {
  by.copy(dir).negate().normalize();
  bz.copy(pole).addScaledVector(by, -pole.dot(by)).normalize();
  bx.crossVectors(by, bz);
  return out.setFromRotationMatrix(m4.makeBasis(bx, by, bz));
}

export class Character {
  root = new THREE.Group();
  private scaleG = new THREE.Group();
  private pivot = new THREE.Group();
  private inner = new THREE.Group();
  rig: Rig;
  bones: THREE.Bone[];
  private headG = new THREE.Group();
  private bodyMeshes: THREE.SkinnedMesh[] = [];
  private hiGeo: THREE.BufferGeometry;
  private loGeo: THREE.BufferGeometry;
  private shadows: THREE.Object3D[] = [];
  private bodyMat: THREE.ShaderMaterial;
  private faceMat: THREE.ShaderMaterial;
  private hairMat: THREE.ShaderMaterial;
  private hairLine: THREE.ShaderMaterial;
  private faces = new Map<string, THREE.Texture>();
  private faceKey = '';
  expression: Expression = 'neutral';
  private blinkT = 1 + Math.random() * 3;
  private cloth: ClothUniforms = { uDrag: { value: new THREE.Vector3() }, uHem: { value: new THREE.Vector4() } };

  pose: Pose = makePose();
  private target: Pose = makePose();
  private from: Pose = makePose();
  private blend = 1;
  private blendDur = 0.1;
  clip: ClipName | null = null;
  clipTime = 0;
  clipRate = 1;
  private lastMode = '';
  private lastSpeed = 0;
  private accel = 0;
  phase = Math.random();
  private idleT = Math.random() * 2;
  private headPrev = new THREE.Vector3();
  private sway = new THREE.Vector3();
  private swayV = new THREE.Vector3();
  private lod = 0;
  private handMeshes: THREE.SkinnedMesh[] = [];
  private handShape = '';
  /** extreme vertices per bone, used to keep every part of the body above the turf */
  private support: { bone: THREE.Object3D; pts: Float32Array }[] = [];
  private hold = 0;
  private stepT = 0;
  private stepAmp = 0;

  constructor(public hero: Hero, public team: Team, public keeper: boolean, hiCell = 0.0105) {
    const rig = (this.rig = makeRig(hero));
    const key = hero.id + (keeper ? 'k' : '');
    this.hiGeo = cached(`${key}:${hiCell}`, () => buildBodyGeometry(hero, rig, keeper, hiCell));
    this.loGeo = cached(`${key}:lo`, () => buildBodyGeometry(hero, rig, keeper, 0.0185));
    this.bones = makeBones(rig);
    this.root.add(this.scaleG);
    this.scaleG.scale.setScalar(rig.scale);
    this.scaleG.add(this.pivot);
    this.pivot.add(this.inner);
    this.pivot.position.y = rig.hipY;
    this.inner.position.y = -rig.hipY;
    this.inner.add(this.bones[B.hips]);
    this.inner.updateMatrixWorld(true);
    this.root.updateMatrixWorld(true);
    const inverses = this.bones.map((_, i) => new THREE.Matrix4().makeTranslation(-rig.joints[i][0], -rig.joints[i][1], -rig.joints[i][2]));
    const skeleton = new THREE.Skeleton(this.bones, inverses);
    const bind = new THREE.Matrix4();

    this.bodyMat = bodyMaterial(hero, team, rig, keeper, this.cloth);
    const inkColor = new THREE.Color(0x1c0a30).lerp(new THREE.Color(keeper ? team.gkShirt : team.shirt), 0.12).getHex();
    const outline = outlineMaterial(inkColor, 1.7, { cloth: this.cloth });
    const shadow = shadowMaterial();
    const skinned = (g: THREE.BufferGeometry, m: THREE.Material, order = 0) => {
      const mesh = new THREE.SkinnedMesh(g, m);
      mesh.bind(skeleton, bind);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.inner.add(mesh);
      return mesh;
    };
    this.bodyMeshes = [skinned(this.hiGeo, this.bodyMat), skinned(this.hiGeo, outline)];
    const sh = skinned(this.loGeo, shadow, 2);
    this.shadows.push(sh);

    const hands = cached(`${key}:hands:relax`, () => buildHands(hero, team, rig, keeper));
    this.handMeshes = [
      skinned(hands, toonMaterial({ vertexColors: true, row: ROW.skin, rim: 0.4, rimColor: 0xffdcb8 })),
      skinned(hands, outlineMaterial(0x43142a, 0.9)),
    ];

    // head
    const head = this.bones[B.head];
    head.add(this.headG);
    this.headG.position.set(0, 0.113, 0.01);
    const hg = cached(`${key}:head`, () => headGeometry(hero.jaw));
    this.faceMat = faceMaterial(hero);
    const headMesh = new THREE.Mesh(hg, this.faceMat);
    const headLine = new THREE.Mesh(hg, outlineMaterial(0x4a1830, 1.35));
    const hairG = cached(`${key}:hair`, () => hairGeometry(hero, team));
    this.hairMat = toonMaterial({ vertexColors: true, hair: true, row: ROW.hair, rim: 0.7, rimColor: hero.element2, side: THREE.DoubleSide });
    (this.hairMat.uniforms.uHi.value as THREE.Color).set(hero.hairHi);
    this.hairLine = outlineMaterial(new THREE.Color(hero.hair).multiplyScalar(0.22).getHex(), 1.35, { hair: true });
    const hairMesh = new THREE.Mesh(hairG, this.hairMat);
    const hairOut = new THREE.Mesh(hairG, this.hairLine);
    const hs = new THREE.Mesh(hairG, shadow);
    const hs2 = new THREE.Mesh(hg, shadow);
    hs.renderOrder = hs2.renderOrder = 2;
    this.shadows.push(hs, hs2);
    for (const m of [headMesh, headLine, hairMesh, hairOut, hs, hs2]) {
      m.frustumCulled = false;
      this.headG.add(m);
    }
    this.headG.scale.setScalar(hero.id === 'pip' ? 1.09 : hero.id === 'juno' ? 1.04 : hero.bulk > 1.15 ? 0.97 : 1);
    this.setFace('neutral', false);

    // ground-contact hull: per bone, the vertices furthest out along 26 directions
    const hull = (bone: THREE.Object3D, verts: THREE.Vector3[]) => {
      const keep = new Set<THREE.Vector3>();
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++)
          for (let z = -1; z <= 1; z++) {
            if (!x && !y && !z) continue;
            let best = verts[0], bd = -1e9;
            for (const v of verts) {
              const d = v.x * x + v.y * y + v.z * z;
              if (d > bd) { bd = d; best = v; }
            }
            if (best) keep.add(best);
          }
      this.support.push({ bone, pts: new Float32Array([...keep].flatMap((v) => [v.x, v.y, v.z])) });
    };
    const perBone: THREE.Vector3[][] = rig.joints.map(() => []);
    for (const g of [this.loGeo, hands]) {
      const pos = g.getAttribute('position'), si = g.getAttribute('skinIndex');
      for (let i = 0; i < pos.count; i++) {
        const bi = si.getX(i);
        const j = rig.joints[bi];
        perBone[bi].push(new THREE.Vector3(pos.getX(i) - j[0], pos.getY(i) - j[1], pos.getZ(i) - j[2]));
      }
    }
    perBone.forEach((verts, i) => verts.length && hull(this.bones[i], verts));
    for (const g of [hg, hairG]) {
      const pos = g.getAttribute('position');
      hull(this.headG, Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i)));
    }
  }

  setHands(shape: 'relax' | 'fist' | 'point') {
    if (this.keeper || shape === this.handShape) return;
    this.handShape = shape;
    const shapes: [HandShape, HandShape] = shape === 'point' ? ['relax', 'point'] : [shape, shape];
    const g = cached(`${this.hero.id}:hands:${shape}`, () => buildHands(this.hero, this.team, this.rig, false, shapes));
    for (const m of this.handMeshes) m.geometry = g;
  }

  /** position of a glove, boot, or the point between both gloves, relative to the character root */
  limbOffset(limb: 'lHand' | 'rHand' | 'lFoot' | 'rFoot' | 'gloves', out: THREE.Vector3) {
    out.set(0, 0, 0);
    if (limb === 'lFoot' || limb === 'rFoot') {
      const foot = this.bones[B[limb]];
      foot.updateWorldMatrix(true, false);
      return out.set(0, -0.04, 0.08).applyMatrix4(foot.matrixWorld).sub(this.root.position);
    }
    const sides = limb === 'gloves' ? [1, -1] : limb === 'lHand' ? [1] : [-1];
    for (const s of sides) {
      const hand = this.bones[s > 0 ? B.lHand : B.rHand];
      hand.updateWorldMatrix(true, false);
      out.add(v4.set(s * Math.sin(ARM_A) * 0.085, -Math.cos(ARM_A) * 0.085, 0.03).applyMatrix4(hand.matrixWorld));
    }
    return out.multiplyScalar(1 / sides.length).sub(this.root.position);
  }

  /** body language: bruisers stand wide with arms out, lean runners stay narrow and light */
  stance(p: Pose) {
    const k = this.hero.bulk - 1;
    p[I.laa] += k * 0.75;
    p[I.raa] += k * 0.75;
    p[I.lfx] += k * 0.22;
    p[I.rfx] += k * 0.22;
    if (this.hero.id === 'pip') { p[I.hy] -= 0.03; p[I.laa] += 0.2; p[I.raa] += 0.2; p[I.lel] += 0.3; p[I.rel] += 0.3; }
    if (this.hero.id === 'kai') { p[I.hr] += 0.06; p[I.ras] -= 0.1; p[I.rfz] -= 0.1; p[I.sp] -= 0.04; }
  }

  private setFace(e: Expression, blink: boolean) {
    const key = e + (blink ? 'b' : '');
    if (key === this.faceKey) return;
    let t = this.faces.get(key);
    if (!t) this.faces.set(key, (t = paintFace(this.hero, e, blink)));
    this.faceMat.uniforms.uFace.value = t;
    this.faceKey = key;
  }

  setGlow(g: number) {
    this.bodyMat.uniforms.uGlow.value = g;
    this.faceMat.uniforms.uGlow.value = g;
  }

  setShadow(v: boolean) {
    this.shadows.forEach((s) => (s.visible = v));
  }

  setLOD(level: number) {
    if (level === this.lod) return;
    this.lod = level;
    this.bodyMeshes.forEach((m) => (m.geometry = level ? this.loGeo : this.hiGeo));
  }

  play(name: ClipName, rate = 1, blend = 0.08) {
    this.from.set(this.pose);
    this.blend = 0;
    this.blendDur = blend;
    this.clip = name;
    this.clipTime = 0;
    this.clipRate = rate;
  }
  stopClip(blend = 0.14) {
    if (!this.clip) return;
    this.from.set(this.pose);
    // never unwind a full flip or spin while blending out
    for (const k of [I.bp, I.byaw]) this.from[k] = Math.atan2(Math.sin(this.from[k]), Math.cos(this.from[k]));
    this.blend = 0;
    this.blendDur = blend;
    this.clip = null;
  }

  /**
   * speed: world m/s; local direction (dx,dz) relative to facing.
   */
  animate(dt: number, speed: number, dx: number, dz: number, opts: { dribble?: boolean; ready?: boolean; keeper?: boolean; turn?: number; ballLocal?: THREE.Vector3 | null; holding?: boolean } = {}) {
    const sp = speed / this.rig.scale;
    const moving = sp > 0.35;
    const mode = this.clip ? 'clip' : moving ? 'run' : opts.ready ? 'ready' : 'idle';
    if (mode !== this.lastMode && mode !== 'clip' && this.lastMode !== 'clip') {
      this.from.set(this.pose);
      this.blend = 0;
      this.blendDur = 0.16;
    }
    this.lastMode = mode;
    this.idleT += dt;
    if (dt > 0) {
      this.accel += (THREE.MathUtils.clamp((speed - this.lastSpeed) / dt, -30, 30) - this.accel) * Math.min(1, dt * 9);
      this.lastSpeed = speed;
    }
    if (moving) this.phase = (this.phase + (sp * dt) / strideLength(sp)) % 1;
    const T = this.target;
    if (this.clip) {
      const c = CLIPS[this.clip];
      this.clipTime += dt * this.clipRate;
      sampleClip(c, this.clipTime, T);
      // steer the striking foot onto the ball around contact
      if (opts.ballLocal && c.contact > 0) {
        const w = Math.max(0, 1 - Math.abs(this.clipTime - c.contact) / 0.09);
        if (w > 0 && (this.clip === 'shot' || this.clip === 'pass' || this.clip === 'lob' || this.clip === 'volley')) {
          const b = opts.ballLocal;
          const s = this.rig.scale;
          T[I.rfx] += (THREE.MathUtils.clamp(-b.x / s - 0.098, -0.2, 0.3) - T[I.rfx]) * w;
          T[I.rfy] += (THREE.MathUtils.clamp((b.y - 0.11) / s - 0.04, 0, 1.0) - T[I.rfy]) * w;
          T[I.rfz] += (THREE.MathUtils.clamp((b.z - 0.16) / s, -0.1, 0.6) - T[I.rfz]) * w;
        }
      }
      // celebrations hold their final pose and keep breathing
      const holds = this.clip.startsWith('celeb') || this.clip === 'dejected';
      if (holds && this.clipTime > c.dur - 0.2) {
        const b = Math.sin((this.clipTime - c.dur) * 4.2);
        T[I.sp] += b * 0.022;
        T[I.np] -= b * 0.018;
        T[I.hy] += b * 0.006;
      }
      if (!c.loop && !holds && this.clipTime >= c.dur) this.stopClip();
    } else if (mode === 'run') {
      sampleClip(CLIPS.idle, 0, T);
      gait(T, sp, this.phase, dx, dz, !!opts.dribble);
      T[I.br] += THREE.MathUtils.clamp(-(opts.turn ?? 0) * sp * 0.012, -0.3, 0.3);
    } else {
      sampleClip(mode === 'ready' ? (opts.keeper ? CLIPS.gkReady : CLIPS.ready) : CLIPS.idle, this.idleT, T);
      this.stance(T);
      // turning on the spot takes little steps instead of spinning on glued boots
      const turning = THREE.MathUtils.clamp((Math.abs(opts.turn ?? 0) - 1.5) / 5, 0, 1);
      this.stepAmp += (turning - this.stepAmp) * Math.min(1, dt * 10);
      if (this.stepAmp > 0.01) {
        this.stepT += dt * 13;
        const st = Math.sin(this.stepT);
        T[I.lfy] += Math.max(0, st) * 0.085 * this.stepAmp;
        T[I.rfy] += Math.max(0, -st) * 0.085 * this.stepAmp;
        T[I.hy] -= 0.025 * this.stepAmp;
      }
    }
    if (!this.clip) {
      // lean into acceleration, sit back and brace to stop
      const brake = THREE.MathUtils.clamp(-this.accel / 26, 0, 1);
      T[I.hp] += THREE.MathUtils.clamp(this.accel * 0.011, -0.3, 0.16);
      T[I.hy] -= brake * 0.1;
      T[I.lfz] += brake * 0.3;
      T[I.laa] += brake * 0.5;
      T[I.raa] += brake * 0.5;
    }
    // a keeper carrying the ball keeps it cradled while standing or walking
    this.hold += ((opts.holding && !this.clip ? 1 : 0) - this.hold) * Math.min(1, dt * 14);
    if (this.hold > 0.001) {
      const end = CLIPS.catch.keys[CLIPS.catch.keys.length - 1].p;
      for (const ch of ARM_CH) T[ch] += (end[ch] - T[ch]) * this.hold;
    }
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendDur);
      const k = this.blend * this.blend * (3 - 2 * this.blend);
      lerpPose(this.from, T, k, this.pose);
    } else this.pose.set(T);
    this.apply(this.pose);
    this.secondary(dt, speed);
  }

  /** apply a pose directly (also used by replays) */
  apply(p: Pose) {
    const rig = this.rig, b = this.bones, J = rig.joints;
    this.pivot.rotation.set(p[I.bp], p[I.byaw], p[I.br], 'YXZ');
    this.pivot.position.y = rig.hipY + p[I.by];
    const hips = b[B.hips];
    hips.position.set(p[I.hx], rig.hipY + p[I.hy], p[I.hz]);
    hips.quaternion.setFromEuler(eu.set(p[I.hp], p[I.hyaw], p[I.hr], 'YXZ'));
    qHip.copy(hips.quaternion);
    b[B.spine].quaternion.setFromEuler(eu.set(p[I.sp] * 0.5, p[I.sy] * 0.45, p[I.sr] * 0.5, 'YXZ'));
    b[B.chest].quaternion.setFromEuler(eu.set(p[I.sp] * 0.5, p[I.sy] * 0.55, p[I.sr] * 0.5, 'YXZ'));
    const lookP = p[I.np] - (p[I.hp] + p[I.sp]) * 0.55;
    const lookY = p[I.ny] - (p[I.hyaw] + p[I.sy]) * 0.75;
    b[B.neck].quaternion.setFromEuler(eu.set(lookP * 0.45, lookY * 0.45, 0, 'YXZ'));
    b[B.head].quaternion.setFromEuler(eu.set(lookP * 0.55, lookY * 0.55, -p[I.hr] * 0.5, 'YXZ'));
    // arms (FK)
    for (const s of [1, -1]) {
      const up = s > 0 ? B.lUpper : B.rUpper;
      const sw = p[s > 0 ? I.las : I.ras], ab = p[s > 0 ? I.laa : I.raa], el = p[s > 0 ? I.lel : I.rel], tw = p[s > 0 ? I.lat : I.rat];
      q1.setFromAxisAngle(Za, s * (ab - ARM_A));
      q2.setFromAxisAngle(Xa, -sw);
      q2.multiply(q1);
      v1.set(s * Math.sin(ARM_A), -Math.cos(ARM_A), 0);
      v2.copy(v1).applyQuaternion(q2);
      q3.setFromAxisAngle(v2, -s * tw);
      q3.multiply(q2);
      // the collarbone shares the lift so the ball-and-socket never has to fold on itself
      const elev = Math.acos(THREE.MathUtils.clamp(-v2.y, -1, 1));
      const lift = s * THREE.MathUtils.clamp((elev - 1.25) * 0.36, 0, 0.55);
      b[up - 1].quaternion.setFromAxisAngle(Za, lift);
      b[up].quaternion.setFromAxisAngle(Za, -lift).multiply(q3);
      v2.crossVectors(v1, Za).normalize();
      b[up + 1].quaternion.setFromAxisAngle(v2, el);
      b[up + 2].quaternion.setFromAxisAngle(v2, el * 0.08);
      const face = p[s > 0 ? I.lpf : I.rpf];
      if (face > 0.01) this.facePalm(s, face);
    }
    // legs (IK)
    for (const s of [1, -1]) {
      const th = s > 0 ? B.lThigh : B.rThigh;
      const L = s > 0;
      v1.set(J[th][0] - J[B.hips][0], J[th][1] - J[B.hips][1], 0).applyQuaternion(qHip).add(hips.position);
      v2.set(s * (0.098 + p[L ? I.lfx : I.rfx]), rig.ankle + p[L ? I.lfy : I.rfy], p[L ? I.lfz : I.rfz]);
      v3.copy(v2).sub(v1);
      let len = v3.length();
      v3.divideScalar(len || 1);
      len = THREE.MathUtils.clamp(len, 0.16, rig.thigh + rig.shin - 0.002);
      const cosA = THREE.MathUtils.clamp((rig.thigh ** 2 + len ** 2 - rig.shin ** 2) / (2 * rig.thigh * len), -1, 1);
      const yaw = p[I.hyaw] * 0.6;
      v4.set(Math.sin(yaw) + s * 0.1, 0, Math.cos(yaw));
      v5.copy(v4).addScaledVector(v3, -v4.dot(v3)).normalize();
      v5.multiplyScalar(Math.sqrt(1 - cosA * cosA)).addScaledVector(v3, cosA); // thigh direction
      orient(v5, v4, qT);
      v5.multiplyScalar(rig.thigh).add(v1); // knee
      v2.copy(v1).addScaledVector(v3, len).sub(v5).normalize();
      orient(v2, v4, qS);
      b[th].quaternion.copy(qHip).invert().multiply(qT);
      b[th + 1].quaternion.copy(qT).invert().multiply(qS);
      qF.setFromAxisAngle(Ya, yaw + s * 0.1);
      q1.setFromAxisAngle(Xa, p[L ? I.lfp : I.rfp]);
      qF.multiply(q1);
      b[th + 2].quaternion.copy(qS).invert().multiply(qF);
    }
    // smear frames on fast strikes
    let smear = 1;
    if (this.clip) {
      const c = CLIPS[this.clip];
      if (c.contact > 0 && this.clip.match(/shot|volley|bicycle|lob/) && Math.abs(this.clipTime - c.contact + 0.015) < 0.04) smear = 1.55;
    }
    b[B.rFoot].scale.set(1, 1, smear);
    b[B.rShin].scale.set(1, smear > 1 ? 1.1 : 1, 1);
    this.ground();
  }

  /** twist the wrist so the palm looks toward the player's forward, within a natural range */
  private facePalm(s: number, weight: number) {
    const b = this.bones, up = s > 0 ? B.lUpper : B.rUpper;
    q1.copy(this.pivot.quaternion)
      .multiply(b[B.hips].quaternion).multiply(b[B.spine].quaternion).multiply(b[B.chest].quaternion)
      .multiply(b[up - 1].quaternion).multiply(b[up].quaternion).multiply(b[up + 1].quaternion).multiply(b[up + 2].quaternion);
    const axis = v1.set(s * Math.sin(ARM_A), -Math.cos(ARM_A), 0);
    const inward = v4.set(-s * Math.cos(ARM_A), -Math.sin(ARM_A), 0);
    if (this.keeper) inward.multiplyScalar(0.766).addScaledVector(Za, 0.643);
    const want = v5.set(0, 0, 1).applyQuaternion(q1.invert());
    want.addScaledVector(axis, -want.dot(axis));
    const len = want.length();
    if (len < 0.05) return;
    want.divideScalar(len);
    inward.addScaledVector(axis, -inward.dot(axis)).normalize();
    const ang = Math.atan2(v3.crossVectors(inward, want).dot(axis), inward.dot(want));
    q2.setFromAxisAngle(axis, THREE.MathUtils.clamp(ang, -1.9, 1.9) * weight * Math.min(1, len * 2));
    b[up + 2].quaternion.multiply(q2);
  }

  /** lift the whole body by exactly as much as its lowest point sits under the turf */
  private ground() {
    this.root.updateMatrixWorld(true);
    let min = Infinity;
    for (const { bone, pts } of this.support) {
      const e = bone.matrixWorld.elements;
      for (let i = 0; i < pts.length; i += 3) {
        const y = e[1] * pts[i] + e[5] * pts[i + 1] + e[9] * pts[i + 2] + e[13];
        if (y < min) min = y;
      }
    }
    // small margin covers the inked outline and blended skin between bones
    const floor = this.root.position.y + 0.008;
    if (min < floor) {
      this.pivot.position.y += (floor - min) / this.rig.scale;
      this.pivot.updateMatrixWorld(true);
    }
  }

  private secondary(dt: number, speed: number) {
    // blink + expression
    this.blinkT -= dt;
    if (this.blinkT < -0.11) this.blinkT = 1.6 + Math.random() * 3.5;
    this.setFace(this.expression, this.blinkT < 0 && this.expression !== 'strain');
    this.setHands(handsFor(this.clip));
    // hair + cloth follow head motion with a damped spring
    this.bones[B.head].updateWorldMatrix(true, false);
    v1.setFromMatrixPosition(this.bones[B.head].matrixWorld);
    v2.copy(v1).sub(this.headPrev);
    this.headPrev.copy(v1);
    if (v2.lengthSq() > 4) v2.set(0, 0, 0);
    v2.divideScalar(Math.max(dt, 1e-3));
    this.bones[B.head].getWorldQuaternion(q1).invert();
    v2.applyQuaternion(q1).multiplyScalar(-0.0075).clampLength(0, 0.055);
    v3.copy(v2).sub(this.sway).multiplyScalar(130).addScaledVector(this.swayV, -11);
    this.swayV.addScaledVector(v3, Math.min(dt, 0.033));
    this.sway.addScaledVector(this.swayV, Math.min(dt, 0.033));
    (this.hairMat.uniforms.uSway.value as THREE.Vector3).copy(this.sway);
    (this.hairLine.uniforms.uSway.value as THREE.Vector3).copy(this.sway);
    const amp = 0.35 + Math.min(1, speed / 6);
    this.cloth.uDrag.value.set(0, Math.min(speed, 8) * 0.0012 * (1 + Math.sin(this.cloth.uHem.value.w * 0.7)), -Math.min(speed, 8) * 0.0022);
    this.cloth.uHem.value.set(this.rig.joints[B.lThigh][1] + 0.08, this.rig.joints[B.lThigh][1] - (this.rig.joints[B.lThigh][1] - this.rig.joints[B.lShin][1]) * 0.54, amp, this.cloth.uHem.value.w + dt * (4 + speed * 2.2));
  }

  headWorld(out: THREE.Vector3) {
    this.headG.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.headG.matrixWorld);
  }
}
