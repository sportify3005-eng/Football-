import * as THREE from 'three';
import { Character, handsFor } from './char/character';
import { TEAMS } from './char/heroes';
import { G_OUT, shared, toonMaterial } from './render/materials';
import type { Pipeline } from './render/pipeline';
import { CLIPS, ClipName, makePose, sampleClip, gait } from './anim/pose';

/** Hero turnaround stage, used by hero select and the screenshot harness. */
export class Viewer {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
  private chars = new Map<string, Character>();
  current: Character | null = null;
  yaw = 0.35;
  spin = true;
  /** 0 full body, 1 face */
  framing = 0;
  anim: ClipName | 'run' | 'sprint' = 'hero';
  offsetX = 0;
  speed = 1;
  paused = false;
  loop = true;
  private bg: THREE.ShaderMaterial;
  private t = 0;
  frozen: number | null = null;

  constructor() {
    this.bg = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      depthWrite: false,
      depthTest: false,
      uniforms: { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uTime: shared.uTime, uRes: shared.uRes, uX: { value: 0 } },
      vertexShader: `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }`,
      fragmentShader: /* glsl */ `
        ${G_OUT}
        uniform vec3 uA, uB; uniform float uTime, uX; uniform vec2 uRes;
        in vec2 vUv;
        float hash(float n){ return fract(sin(n*91.7)*43758.5); }
        void main() {
          vec2 q = vUv - vec2(0.5 + uX, 0.5); q.x *= uRes.x / uRes.y;
          vec3 col = mix(vec3(0.075, 0.03, 0.2), vec3(0.2, 0.08, 0.42), vUv.y);
          float ang = atan(q.y, q.x) + uTime * 0.03;
          float ray = step(0.55, hash(floor(ang * 22.0))) * smoothstep(0.1, 0.8, length(q));
          col = mix(col, uA * 0.55, ray * 0.45);
          float slash = q.x * 0.8 + q.y * 0.6;
          if (slash > 0.02 && slash < 0.3) col = mix(col, uA, 0.5);
          if (slash > 0.33 && slash < 0.37) col = uB;
          if (slash < -0.1 && slash > -0.12) col = uB * 0.8;
          // halftone floor glow
          vec2 g = fract(gl_FragCoord.xy / (9.0)) - 0.5;
          float d = length(g);
          col += uA * step(d, 0.42 * (1.0 - smoothstep(0.0, 0.45, vUv.y))) * 0.35;
          outColor = vec4(col, 1.0);
          outNormal = vec4(0.5, 0.5, 0.0, 0.0);
        }
      `,
    });
    const bgm = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bg);
    bgm.frustumCulled = false;
    bgm.renderOrder = -10;
    this.scene.add(bgm);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.1, 48), toonMaterial({ color: 0x3a2378, rim: 0 }));
    disc.position.y = -0.051;
    this.scene.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.012, 6, 80), toonMaterial({ color: 0xffd23f, emissive: 1 }));
    ring.rotation.x = Math.PI / 2;
    this.scene.add(ring);
  }

  show(teamId: number, idx: number) {
    const team = TEAMS[teamId];
    const hero = team.heroes[idx];
    let c = this.chars.get(hero.id);
    if (!c) {
      c = new Character(hero, team, hero.role === 'GK', 0.0095);
      this.chars.set(hero.id, c);
    }
    if (this.current !== c) {
      if (this.current) this.scene.remove(this.current.root);
      this.current = c;
      this.scene.add(c.root);
      (this.bg.uniforms.uA.value as THREE.Color).set(hero.element);
      (this.bg.uniforms.uB.value as THREE.Color).set(hero.element2);
      c.clip = null;
      this.t = 0;
    }
    return c;
  }

  setAnim(name: ClipName | 'run' | 'sprint') {
    this.anim = name;
    this.t = 0;
  }
  resetAnim() {
    this.t = 0;
  }

  update(dt: number, aspect: number) {
    const c = this.current;
    if (!c) return;
    if (this.frozen !== null) {
      this.t = this.frozen;
    } else if (!this.paused) {
      this.t += dt * this.speed;
      if (this.anim !== 'run' && this.anim !== 'sprint') {
        const clip = CLIPS[this.anim];
        if (!clip.loop && this.loop && this.t > clip.dur + 0.35) {
          this.t = 0;
        }
      }
    }
    if (this.spin) this.yaw += dt * 0.35;
    c.root.rotation.y = this.yaw;
    c.animate(dt, 0, 0, 1, { keeper: c.keeper });
    const p = makePose();
    if (this.anim === 'run' || this.anim === 'sprint') {
      const speed = this.anim === 'run' ? 3.5 : 7.5;
      gait(p, speed, (this.t * speed) / (0.9 + speed * 0.3), 0, 1, false);
    } else {
      sampleClip(CLIPS[this.anim], this.t, p);
      if (this.anim === 'idle' || this.anim === 'hero') c.stance(p);
    }
    c.pose.set(p);
    c.setHands(handsFor(this.anim));
    c.apply(p);
    c.expression =
      this.anim === 'hero' || this.anim === 'idle' ? 'neutral'
      : this.anim.startsWith('celeb') ? 'joy'
      : ['sprint', 'shot', 'diveL', 'diveR', 'diveLowL', 'diveLowR', 'handReachL', 'handReachR', 'tipHigh', 'kickSaveL', 'kickSaveR', 'slide', 'tackle', 'fall'].includes(this.anim) ? 'strain'
      : this.anim === 'dejected' ? 'frustration'
      : 'focus';
    const h = c.hero.height;
    const f = this.framing;
    const wide = ['diveL', 'diveR', 'diveLowL', 'diveLowR', 'slide', 'fall', 'bicycle', 'handReachL', 'handReachR', 'tipHigh'].includes(this.anim);
    const tall = ['celeb_skypoint', 'celeb_roar', 'celeb_backflip', 'celeb_kneeslide', 'header', 'throwin'].includes(this.anim);
    const ty = THREE.MathUtils.lerp(h * (wide ? 0.45 : tall ? 0.62 : 0.53), h * 0.935, f);
    const fitH = THREE.MathUtils.lerp(h * (wide ? 1.85 : tall ? 1.6 : 1.33), h * 0.36, f);
    let dist = fitH / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    if (aspect < 0.9) dist *= 0.9 / aspect;
    this.camera.aspect = aspect;
    this.camera.position.set(0, ty + (1 - f) * 0.25, dist);
    this.camera.lookAt(0, ty, 0);
    this.camera.setViewOffset(1000 * aspect, 1000, -this.offsetX * 1000 * aspect, 0, 1000 * aspect, 1000);
    this.bg.uniforms.uX.value = this.offsetX;
    this.camera.updateProjectionMatrix();
  }

  render(p: Pipeline) {
    p.render(this.scene, this.camera);
  }
}
