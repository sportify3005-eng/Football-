import * as THREE from 'three';
import { Hero, Team } from './heroes';
import { ARM_A, B, bodyMaterial, buildBodyGeometry, buildHands, makeBones, makeRig, Rig } from './body';
import { Expression, faceMaterial, hairGeometry, headGeometry, paintFace } from './head';
import { ClothUniforms, outlineMaterial, ROW, shadowMaterial, toonMaterial } from '../render/materials';
import { CLIPS, ClipName, gait, I, lerpPose, makePose, Pose, sampleClip, strideLength } from '../anim/pose';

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

    const hands = cached(`${key}:hands`, () => buildHands(hero, team, rig, keeper));
    skinned(hands, toonMaterial({ vertexColors: true, row: ROW.skin, rim: 0.4, rimColor: 0xffdcb8 }));
    skinned(hands, outlineMaterial(0x43142a, 0.9));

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
    this.setFace('neutral', false);
    this.headG.scale.setScalar(hero.id === 'pip' ? 1.09 : hero.id === 'juno' ? 1.04 : hero.bulk > 1.15 ? 0.97 : 1);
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
  animate(dt: number, speed: number, dx: number, dz: number, opts: { dribble?: boolean; ready?: boolean; keeper?: boolean; turn?: number; ballLocal?: THREE.Vector3 | null; footL?: boolean } = {}) {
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
      if (!c.loop && this.clipTime >= c.dur) this.stopClip();
    } else if (mode === 'run') {
      sampleClip(CLIPS.idle, 0, T);
      gait(T, sp, this.phase, dx, dz, !!opts.dribble);
      T[I.br] += THREE.MathUtils.clamp(-(opts.turn ?? 0) * sp * 0.012, -0.3, 0.3);
    } else {
      sampleClip(mode === 'ready' ? (opts.keeper ? CLIPS.gkReady : CLIPS.ready) : CLIPS.idle, this.idleT, T);
      this.stance(T);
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
      b[up].quaternion.copy(q3).multiply(q2);
      // shoulders lift with raised arms
      const raise = Math.max(0, Math.max(ab, Math.abs(sw)) - 1.2);
      b[up - 1].quaternion.setFromAxisAngle(Za, s * Math.min(0.45, raise * 0.3));
      v2.crossVectors(v1, Za).normalize();
      b[up + 1].quaternion.setFromAxisAngle(v2, el);
      b[up + 2].quaternion.setFromAxisAngle(v2, el * 0.08);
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
    // Keep diving, low catches, slides, and tilted bodies strictly above the turf (y >= rootY)
    if (this.keeper || Math.abs(p[I.bp]) > 0.08 || Math.abs(p[I.br]) > 0.08 || p[I.by] < -0.02 || p[I.hy] < -0.15) {
      this.root.updateMatrixWorld(true);
      let minY = Infinity;
      const handPad = this.keeper ? 0.1 : 0.05;
      const checkBones = [
        [B.lFoot, rig.ankle], [B.rFoot, rig.ankle],
        [B.lShin, 0.075], [B.rShin, 0.075],
        [B.lThigh, 0.09], [B.rThigh, 0.09],
        [B.hips, 0.105], [B.chest, 0.125],
        [B.lUpper, 0.075], [B.rUpper, 0.075],
        [B.lFore, 0.065], [B.rFore, 0.065],
        [B.lHand, handPad], [B.rHand, handPad],
        [B.head, 0.14],
      ] as const;
      for (const [bi, pad] of checkBones) {
        b[bi].getWorldPosition(v1);
        const y = v1.y - pad * rig.scale;
        if (y < minY) minY = y;
      }
      const rootY = this.root.position.y;
      if (minY < rootY) {
        this.pivot.position.y += (rootY - minY) / (rig.scale || 1);
        this.pivot.updateMatrixWorld(true);
      }
    }
  }

  private secondary(dt: number, speed: number) {
    // blink + expression
    this.blinkT -= dt;
    if (this.blinkT < -0.11) this.blinkT = 1.6 + Math.random() * 3.5;
    this.setFace(this.expression, this.blinkT < 0 && this.expression !== 'strain');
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
