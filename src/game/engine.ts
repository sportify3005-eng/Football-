import * as THREE from 'three';
import { Pipeline } from './render/pipeline';
import { shared } from './render/materials';
import { Viewer } from './viewer';
import { Character } from './char/character';
import { Hero, TEAMS } from './char/heroes';
import { ClipName, N } from './anim/pose';
import { Difficulty, dist2, Match, MatchEvent, Player } from './sim/match';
import { BR, GW, HL, HW } from './sim/ball';
import { Stadium } from './world/stadium';
import { makeBall, makeMarker, VFX } from './world/vfx';
import { Sound } from './audio';
import { Input } from './input';

export type Screen = 'loading' | 'menu' | 'select' | 'gallery' | 'intro' | 'play' | 'paused' | 'halftime' | 'results';

export type CameraMode = 'wide' | 'broadcast' | 'end' | 'overhead';
export const CAMERA_MODES: { id: CameraMode; label: string }[] = [
  { id: 'wide', label: 'WIDE' },
  { id: 'broadcast', label: 'CLOSE' },
  { id: 'end', label: 'END' },
  { id: 'overhead', label: 'HIGH' },
];

export interface HudState {
  score: [number, number];
  clock: string;
  period: string;
  extra: string;
  meter: number;
  foeMeter: number;
  stamina: number;
  hero: Hero | null;
  canSuper: boolean;
  defending: boolean;
  replay: boolean;
  cinematic: boolean;
  cameraMode: CameraMode;
}
export interface Card { kind: 'banner' | 'goal' | 'super' | 'intro' | 'replay'; text: string; sub?: string; color?: string; color2?: string; num?: number; id: number }
export interface Results {
  score: [number, number];
  possession: number;
  stats: { label: string; a: number; b: number }[];
  motm: { name: string; title: string; team: string; rating: number; goals: number; assists: number; saves: number; tackles: number; color: string };
}
export interface Callbacks {
  screen(s: Screen): void;
  hud(h: HudState): void;
  card(c: Card | null): void;
  loading(p: number): void;
  results(r: Results): void;
}

export interface Settings { difficulty: Difficulty; halfLen: number; heroIndex: number }

const css = (c: number) => '#' + c.toString(16).padStart(6, '0');
const REC = 420;
const STRIDE = 8 + 10 * (3 + N);
const v = new THREE.Vector3(), w = new THREE.Vector3();

export class Engine {
  pipe: Pipeline;
  viewer = new Viewer();
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.3, 400);
  stadium!: Stadium;
  vfx = new VFX();
  sound = new Sound();
  input = new Input();
  chars: Character[] = [];
  match!: Match;
  screen: Screen = 'loading';
  settings: Settings = { difficulty: 1, halfLen: 90, heroIndex: 4 };
  private ball = makeBall();
  private ballShadow: THREE.Mesh;
  private meMark = makeMarker(0xffe23a, true);
  private passMark = makeMarker(0x35f0ff, true);
  private landMark = makeMarker(0xffffff, false);
  private raf = 0;
  private last = 0;
  private acc = 0;
  private time = 0;
  private camPos = new THREE.Vector3(0, 16, 30);
  private camLook = new THREE.Vector3();
  private camFov = 32;
  private shake = 0;
  private charge = -1;
  private seq: { kind: 'super' | 'goal'; t: number; player: Player | null; team?: number } | null = null;
  private introT = 0;
  private introStage = -1;
  private cardId = 0;
  private hudT = 0;
  private rec = new Float32Array(REC * STRIDE);
  private recN = 0;
  private recHead = 0;
  private replay: { from: number; to: number; t: number; angle: number } | null = null;
  cameraMode: CameraMode = 'wide';
  private skipReq = false;

  cycleCamera() {
    const idx = CAMERA_MODES.findIndex((m) => m.id === this.cameraMode);
    const next = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    this.cameraMode = next.id;
    this.sound.ui('move');
    this.hudT = 0;
  }

  skipCinematic() {
    this.skipReq = true;
    this.sound.ui('back');
  }
  private lastOwnerTeam = -1;
  private autoSwitchCd = 0;
  private disposed = false;
  private cardTimer = 0;
  radar: HTMLCanvasElement | null = null;
  overlay: HTMLDivElement | null = null;
  private plates = new Map<number, HTMLDivElement>();
  private powerEl: HTMLDivElement | null = null;
  private frustum = new THREE.Frustum();
  private pm = new THREE.Matrix4();
  private sphere = new THREE.Sphere(new THREE.Vector3(), 2);
  fps = 60;
  private onResize = () => this.pipe.resize(window.innerWidth, window.innerHeight);
  /** switching tab or app mid-match pauses instead of letting the clock run */
  private onHide = () => { if (document.hidden) this.pause(true); };

  constructor(canvas: HTMLCanvasElement, private cb: Callbacks) {
    this.pipe = new Pipeline(canvas);
    this.onResize();
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onHide);
    const sh = new THREE.Mesh(
      new THREE.CircleGeometry(BR * 1.25, 20),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: `void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `layout(location=0) out vec4 c; layout(location=1) out vec4 n; void main(){ c = vec4(0.03,0.12,0.18,1.0); n = vec4(0.5,0.5,0.1,0.0); }`,
      }),
    );
    sh.rotation.x = -Math.PI / 2;
    this.ballShadow = sh;
  }

  async load() {
    const next = () => new Promise((r) => setTimeout(r, 0));
    this.cb.loading(0.05);
    await next();
    if (this.disposed) return;
    this.stadium = new Stadium();
    this.ball.scale.setScalar(1.12);
    this.scene.add(this.stadium.group, this.vfx.group, this.ball, this.ballShadow, this.meMark.group, this.passMark.group, this.landMark.group);
    let i = 0;
    for (const team of TEAMS)
      for (const hero of team.heroes) {
        if (this.disposed) return;
        const c = new Character(hero, team, hero.role === 'GK');
        this.chars.push(c);
        this.scene.add(c.root);
        this.cb.loading(0.1 + (++i / 10) * 0.85);
        await next();
      }
    this.newMatch(-1);
    this.setScreen('menu');
    this.last = performance.now();
    const loop = (t: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const ms = t - this.last;
      this.last = t;
      if ((window as unknown as { __manual?: boolean }).__manual) return;
      this.pipe.adapt(ms);
      if (ms > 0) this.fps += (1000 / ms - this.fps) * 0.05;
      this.tick(Math.min(0.05, ms / 1000));
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onHide);
    this.input.dispose();
    this.sound.dispose();
    this.pipe.renderer.dispose();
  }

  private newMatch(human: 0 | -1) {
    const list = TEAMS.flatMap((t, ti) => t.heroes.map((hero, hi) => ({ team: ti as 0 | 1, hero, char: this.chars[ti * 5 + hi] })));
    this.match = new Match(list, this.settings.difficulty, human === 0 ? this.settings.halfLen : 1e9, human);
    if (human === 0) {
      const p = this.match.players[this.settings.heroIndex];
      this.match.captain = p;
      this.match.setupKickoff(0);
      this.match.events.length = 0;
    }
    this.vfx.clear();
    this.ball.visible = true;
    this.seq = null;
    this.replay = null;
    this.recN = 0;
    this.lastOwnerTeam = -1;
    this.autoSwitchCd = 0;
    this.charge = -1;
    this.match.events.length = 0;
    for (const c of this.chars) c.setShadow(true);
  }

  setScreen(s: Screen) {
    this.screen = s;
    this.cb.screen(s);
    this.sound.intensity = s === 'menu' || s === 'select' || s === 'gallery' ? 0 : 1;
    if (s !== 'play') this.clearPlates();
  }

  toMenu() {
    this.card(null);
    this.newMatch(-1);
    this.setScreen('menu');
  }
  toSelect() {
    this.card(null);
    this.viewer.show(0, this.settings.heroIndex);
    this.viewer.anim = 'hero';
    this.viewer.yaw = 0.3;
    this.viewer.spin = false;
    this.setScreen('select');
  }
  selectHero(i: number) {
    this.settings.heroIndex = i;
    this.viewer.show(0, i);
    this.viewer.yaw = 0.3;
    this.sound.ui('move');
  }
  viewerDrag(dx: number) {
    this.viewer.yaw += dx * 0.01;
  }
  viewerFace(on: boolean) {
    this.viewer.framing = on ? 1 : 0;
  }
  toGallery(teamId = 0, heroIdx = this.settings.heroIndex) {
    this.card(null);
    this.viewer.show(teamId, heroIdx);
    this.viewer.setAnim('hero');
    this.viewer.yaw = 0.32;
    this.viewer.spin = false;
    this.viewer.paused = false;
    this.viewer.speed = 1;
    this.viewer.loop = true;
    this.viewer.framing = 0;
    this.setScreen('gallery');
  }
  galleryHero(teamId: number, idx: number) {
    this.viewer.show(teamId, idx);
    this.viewer.resetAnim();
    this.sound.ui('move');
  }
  galleryAnim(name: ClipName | 'run' | 'sprint') {
    this.viewer.setAnim(name);
    this.viewer.paused = false;
    this.sound.ui('move');
  }
  galleryResetAngle() {
    this.viewer.yaw = 0.32;
  }

  startMatch() {
    this.card(null);
    this.newMatch(0);
    this.introT = 0;
    this.introStage = -1;
    this.setScreen('intro');
  }
  pause(on: boolean) {
    if (on && this.screen === 'play') this.setScreen('paused');
    else if (!on && this.screen === 'paused') this.setScreen('play');
  }
  continueHalf() {
    if (this.screen !== 'halftime') return;
    this.match.startSecondHalf();
    this.recN = 0;
    this.card(null);
    this.setScreen('play');
  }

  private card(c: Omit<Card, 'id'> | null, dur = 0) {
    this.cardTimer = dur;
    this.cb.card(c ? { ...c, id: ++this.cardId } : null);
  }

  /* ---------------------------------------------------------------- */
  tick(dt: number) {
    this.time += dt;
    shared.uTime.value = this.time;
    this.input.poll();
    if (this.cardTimer > 0 && (this.cardTimer -= dt) <= 0) this.cb.card(null);
    const fx = this.pipe.fx;
    fx.flash = Math.max(0, fx.flash - dt * 4);
    fx.impact = Math.max(0, fx.impact - dt * 7);
    this.shake = Math.max(0, this.shake - dt * 2.5);

    if (this.screen === 'select' || this.screen === 'gallery') {
      this.viewer.offsetX = this.screen === 'gallery' ? (this.pipe.w > this.pipe.h ? -0.05 : 0) : (this.pipe.w > this.pipe.h ? 0.04 : 0);
      this.viewer.update(dt, this.pipe.w / this.pipe.h);
      fx.speed = fx.dim = fx.letterbox = 0;
      this.viewer.render(this.pipe);
      this.sound.update(dt, 0);
      this.input.endFrame();
      return;
    }

    let simDt = dt;
    let speedLines = 0, dim = 0, box = 0;
    const m = this.match;

    if (this.screen === 'paused') {
      if (this.input.pressed('pause')) this.pause(false);
      simDt = 0;
    } else if (this.screen === 'halftime') {
      simDt = 0;
      this.introT += dt;
      if (this.introT > 1 && (this.input.pressed('pass') || this.introT > 12)) this.continueHalf();
    } else if (this.screen === 'intro') {
      simDt = 0;
      box = 1;
      this.introT += dt;
      this.intro();
      if (this.skipReq || (this.introT > 0.4 && this.input.anyPressed())) { this.skipReq = false; this.endIntro(); }
      else if (this.introT > 7.6) this.endIntro();
    } else if (this.screen === 'play') {
      if (this.input.pressed('pause')) { this.setScreen('paused'); this.sound.ui('back'); }
      else if (!this.seq) this.control(dt);
    }

    if (this.seq?.kind === 'super') {
      const s = this.seq;
      s.t += dt;
      simDt = 0;
      box = 1; dim = 1; speedLines = 0.9;
      if (Math.random() < 0.7) this.vfx.aura(s.player!.pos, s.player!.hero.element, s.player!.hero.element2, 1.3);
      if (s.t > 1.9 || this.skipReq || (s.t > 0.25 && this.input.anyPressed())) {
        this.skipReq = false;
        this.seq = null;
        this.card(null);
        s.player!.char.stopClip(0.05);
        m.releaseSuper();
        this.pipe.fx.flash = 0.8;
        this.shake = 0.6;
        this.sound.superHit();
        this.vfx.ink(v.copy(s.player!.pos).setY(1), s.player!.hero.element, 1.6);
        this.vfx.ring(s.player!.pos, s.player!.hero.element, 7, 0.45);
      }
    } else if (this.seq?.kind === 'goal') {
      const g = this.goalSequence(dt);
      simDt = g.simDt;
      box = g.box; speedLines = g.speed;
    }

    const visualDt = this.seq?.kind === 'super' ? dt : this.replay ? dt * 0.6 : simDt;

    // fixed-step simulation
    if (!this.replay && simDt > 0) {
      this.acc += simDt;
      let n = 0;
      while (this.acc >= 1 / 60 && n++ < 4) {
        m.step(1 / 60);
        this.acc -= 1 / 60;
        this.handleEvents();
      }
      if (n >= 4) this.acc = 0;
    } else this.handleEvents();

    if (this.screen === 'menu' && m.phase === 'goal' && m.phaseT > 3) m.afterGoal();
    if (this.screen === 'menu' && m.phase === 'restart' && m.phaseT > 4) m.setupKickoff(0);
    if (this.screen === 'play') {
      if (m.phase === 'halftime' && m.phaseT === 0) {
        this.introT = 0;
        this.setScreen('halftime');
      } else if (m.phase === 'over' && !this.seq) this.showResults();
    }

    if (this.replay) this.playReplay(dt);
    else {
      this.animate(this.screen === 'paused' ? 0 : this.seq?.kind === 'super' ? dt : visualDt);
      if (simDt > 0 && this.screen === 'play') this.record();
    }

    this.updateCamera(dt);
    this.updateWorld(visualDt);

    fx.speed += (speedLines - fx.speed) * Math.min(1, dt * 12);
    const c = this.match.controlled;
    if (c && c.dashT > 0 && this.screen === 'play' && !this.seq) fx.speed = 0.55;
    fx.dim += (dim - fx.dim) * Math.min(1, dt * 10);
    fx.letterbox += (box - fx.letterbox) * Math.min(1, dt * 8);

    this.hud(dt);
    this.pipe.render(this.scene, this.camera);
    this.sound.update(dt, this.excitement());
    this.input.endFrame();
  }

  private excitement() {
    const bx = Math.abs(this.match.ball.pos.x);
    return this.match.phase === 'goal' ? 1 : THREE.MathUtils.clamp((bx - HL * 0.45) / (HL * 0.5), 0, 0.65);
  }

  /* ------------------------- human control ------------------------- */
  private control(dt: number) {
    const m = this.match, inp = this.input;
    const stick = inp.stick();
    const dir = new THREE.Vector2(stick.x, stick.y);
    const oppHas = (!!m.owner && m.owner.team === 1) || (!!m.keeperHold && m.keeperHold.team === 1);
    const ownerTeam = m.owner?.team ?? -1;
    // auto switch to nearest player while opponent holds the ball
    this.autoSwitchCd = Math.max(0, this.autoSwitchCd - dt);
    if (oppHas && m.phase === 'play' && (this.lastOwnerTeam === 0 || this.autoSwitchCd <= 0)) {
      this.switchPlayer(true, this.lastOwnerTeam === 0);
    }
    if (ownerTeam >= 0) this.lastOwnerTeam = ownerTeam;
    if (m.keeperHold?.team === 0) m.controlled = m.keeperHold;
    let p = m.controlled;
    if (!p) p = m.controlled = m.players[4];
    if (inp.pressed('switch') && m.phase === 'play' && m.keeperHold !== p) {
      this.switchPlayer(false);
      this.autoSwitchCd = 1.2;
      p = m.controlled!;
      this.sound.ui('move');
    }
    const receivingPass = m.phase === 'play' && !m.owner && m.passTarget === p;
    if (receivingPass) {
      // guide the receiver directly toward the incoming pass instead of letting a stale stick walk them away
      const meet = m.ball.predict(0.16, v);
      const dx = meet.x - p.pos.x, dz = meet.z - p.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        p.want.set(dx / dist, dz / dist);
        p.sprint = dist > 2.2 || inp.held('sprint');
      } else {
        p.want.set(dir.x * 0.35, dir.y * 0.35);
        p.sprint = false;
      }
      p.face = Math.atan2(m.ball.pos.x - p.pos.x, m.ball.pos.z - p.pos.z);
    } else {
      p.want.set(dir.x, dir.y);
      p.sprint = inp.held('sprint');
      // when idle off the ball, orient the controlled player toward the ball
      if (dir.lengthSq() < 0.04 && m.owner !== p && m.phase === 'play') {
        p.face = Math.atan2(m.ball.pos.x - p.pos.x, m.ball.pos.z - p.pos.z);
      } else {
        p.face = null;
      }
    }
    const send = (type: 'pass' | 'through' | 'lob' | 'shot' | 'finesse' | 'tackle' | 'slide' | 'skill' | 'super', power: number) => {
      const c = { type, power, dir: dir.clone(), age: 0 };
      if (!m.command(p!, c) && ['pass', 'through', 'lob', 'shot', 'finesse'].includes(type)) m.buffer = c;
      else m.buffer = null;
    };
    const defending = oppHas && m.phase === 'play';
    // on defence both action buttons mean "win it"; match picks standing tackle or slide by distance
    m.secondPress = defending && inp.held('through');
    m.gkRush = defending && inp.held('lob');
    if (inp.pressed('pass')) send(defending ? 'tackle' : 'pass', 0.35);
    if (inp.pressed('through') && !defending) send('through', 0.4);
    if (inp.pressed('lob') && !defending) send('lob', 0.5);
    if (inp.pressed('skill')) send('skill', 0.5);
    if (inp.pressed('super')) {
      const user = this.superUser();
      if (!m.command(user, { type: 'super', power: 1, dir: dir.clone(), age: 0 }) && m.meter[0] >= 100)
        this.card({ kind: 'banner', text: user.hero.ability.kind === 'wall' || user.hero.ability.kind === 'keeper' ? 'NOT YET' : 'GET THE BALL FIRST', sub: user.hero.ability.name }, 1);
    }
    if (inp.pressed('shoot')) {
      if (defending) send('tackle', 0.5);
      else this.charge = 0;
    }
    if (this.charge >= 0) {
      this.charge = Math.min(1, this.charge + dt / 0.85);
      const rel = inp.released('shoot');
      if (rel !== undefined || !inp.held('shoot')) {
        send(inp.held('finesse') ? 'finesse' : 'shot', Math.max(0.15, this.charge));
        this.charge = -1;
      } else if (defending) this.charge = -1;
    }
  }

  /** a keeper captain's power works from anywhere while the ball is in our half */
  private superUser() {
    const m = this.match;
    const cap = m.captain;
    if (cap?.keeper && m.ball.pos.x * m.dirOf(0) < 0) return cap;
    return m.controlled!;
  }

  private switchPlayer(auto: boolean, immediate = false) {
    const m = this.match;
    const b = m.ball.predict(auto ? 0.2 : 0.35, v);
    const list = m.players.filter((p) => p.team === 0 && !p.keeper).sort((a, c) => dist2(a.pos, b) - dist2(c.pos, b));
    if (!list.length) return;
    const cur = m.controlled;
    if (auto) {
      if (cur && !cur.keeper && cur === list[0]) return;
      const margin = immediate ? 0.2 : 0.65;
      if (cur && !cur.keeper && dist2(cur.pos, b) <= dist2(list[0].pos, b) + margin) return;
      m.controlled = list[0];
      this.autoSwitchCd = 0.25;
    } else {
      m.controlled = list[0] === cur && list[1] ? list[1] : list[0];
    }
  }

  /* ------------------------------ events --------------------------- */
  private handleEvents() {
    const m = this.match;
    if (!m.events.length) return;
    const quiet = this.screen === 'menu';
    const s = this.sound;
    for (const e of m.events.splice(0) as MatchEvent[]) {
      switch (e.type) {
        case 'kick': {
          if (!quiet) s.kick(Math.min(1, e.power));
          if (e.power > 0.55) {
            this.vfx.ink(e.pos, e.player.hero.element, Math.min(1.5, e.power));
            this.shake = Math.max(this.shake, e.power * 0.35);
            this.vfx.grass(e.pos, 10);
          } else this.vfx.burst(e.pos, 0xffffff, 4, 2.5, 1, 0.18, 0.2);
          const shot = e.kind === 'shot' || e.kind === 'finesse';
          if (shot) {
            const hero = e.player.hero;
            this.vfx.trailColor.set(hero.element);
            this.vfx.trailColor2.set(hero.element2);
            this.vfx.trailPower = e.power > 1 ? 1.6 : e.power > 0.65 ? 0.8 : 0.3;
            if (e.power > 0.9 && !quiet) this.pipe.fx.impact = 0.85;
          }
          break;
        }
        case 'bounce': if (!quiet && e.speed > 2.5) s.bounce(e.speed); if (e.speed > 6) this.vfx.grass(e.pos, 6); break;
        case 'post':
          if (!quiet) s.post(e.speed);
          this.vfx.burst(e.pos, 0xfff3a0, 14, 8, 1, 0.4);
          this.shake = 0.5;
          this.stadium.postHit(e.pos, e.speed);
          this.vfx.ring(e.pos, 0xffffff, 1.4, 0.25);
          this.stadium.cheer(0.9);
          if (!quiet) { s.cheer(0.9); this.card({ kind: 'banner', text: 'OFF THE WOODWORK!' }, 1.3); }
          break;
        case 'net': if (!quiet) s.net(); this.stadium.netHit(e.pos, e.speed); break;
        case 'whistle': if (!quiet) s.whistle(e.kind); break;
        case 'save':
          if (!quiet) { s.save(e.catch); this.card({ kind: 'banner', text: e.catch ? 'GREAT CATCH!' : 'WHAT A SAVE!', sub: e.keeper.hero.name }, 1.2); }
          this.vfx.ink(e.pos, e.keeper.hero.element, 0.7);
          this.stadium.cheer(0.8);
          this.shake = 0.3;
          this.vfx.trailPower = 0;
          break;
        case 'tackle':
          if (!quiet) { s.tackle(); if (e.slide) s.slide(); }
          this.vfx.ink(e.pos.clone().setY(0.4), 0xffffff, 0.7);
          this.vfx.grass(e.pos, 16);
          this.shake = Math.max(this.shake, e.slide ? 0.25 : 0.14);
          break;
        case 'chance': this.stadium.cheer(0.65); if (!quiet) s.cheer(0.6); break;
        case 'grass': this.vfx.grass(e.pos, e.amount); break;
        case 'shockwave':
          this.vfx.ring(e.player.pos, e.player.hero.element, 8, 0.55);
          this.vfx.ring(e.player.pos, e.player.hero.element2, 6, 0.45);
          this.vfx.grass(e.player.pos, 80);
          this.vfx.burst(v.copy(e.player.pos).setY(0.3), e.player.hero.element, 40, 12, 2, 0.45, 0.6);
          this.shake = 0.9;
          break;
        case 'banner': if (!quiet) this.card({ kind: 'banner', text: e.text, sub: e.sub }, 1.4); break;
        case 'super': {
          const h = e.player.hero;
          if (quiet) { m.releaseSuper(); break; }
          this.seq = { kind: 'super', t: 0, player: e.player };
          e.player.char.play('hero', 1, 0.1);
          e.player.char.expression = 'strain';
          s.superCharge();
          this.pipe.fx.tint.set(h.element);
          this.pipe.fx.impact = 1;
          this.card({ kind: 'super', text: h.ability.name, sub: h.name, color: css(h.element), color2: css(h.element2), num: h.num });
          break;
        }
        case 'goal': {
          const team = TEAMS[e.team];
          this.stadium.cheer(1.4);
          this.vfx.confetti(v.set(Math.sign(m.ball.pos.x) * (HL - 7), 0, 0), [team.shirt, team.accent, 0xffffff]);
          this.vfx.ink(m.ball.pos, e.scorer?.hero.element ?? 0xffffff, 1.15);
          this.shake = 1;
          if (quiet) break;
          s.goal();
          s.impact();
          this.charge = -1;
          this.seq = { kind: 'goal', t: 0, player: e.own ? null : e.scorer, team: e.team };
          this.pipe.fx.tint.set(e.scorer?.hero.element ?? team.shirt);
          this.pipe.fx.impact = 1;
          this.pipe.fx.flash = 0.5;
          this.card({ kind: 'goal', text: e.own ? 'OWN GOAL' : 'GOAL!', sub: e.scorer ? `${e.scorer.hero.name} · ${team.name}` : team.name, color: css(team.shirt), color2: css(team.accent), num: e.scorer?.hero.num }, 2.4);
          break;
        }
      }
    }
  }

  private goalSequence(dt: number) {
    const s = this.seq!, m = this.match;
    const prev = s.t;
    s.t += dt;
    const cross = (at: number) => prev < at && s.t >= at;
    let simDt = dt, box = 0;
    let speed = 0;
    if (s.t < 0.3) { simDt = 0; speed = 1; } // hit-stop
    else if (s.t < 1.5) { simDt = dt * 0.45; speed = 0.35; box = 1; }
    else box = 1;
    const hero = s.player;
    if (cross(1.5)) {
      for (const p of m.players) {
        p.celebrating = true;
        p.vel.set(0, 0, 0);
        p.action = null;
        p.want.set(0, 0);
        const won = p.team === s.team;
        if (p === hero) {
          p.yaw = Math.atan2(-p.pos.x * 0.2, 1);
          p.char.play(`celeb_${p.hero.celebration}` as ClipName, 0.85, 0.15);
          p.char.expression = 'joy';
        } else if (won) {
          p.char.expression = 'joy';
          if (!p.keeper && hero) {
            const a = p.id * 2.4;
            p.pos.set(hero.pos.x + Math.cos(a) * 3.4, 0, hero.pos.z - 1.5 - Math.abs(Math.sin(a)) * 2.5);
            p.yaw = Math.atan2(hero.pos.x - p.pos.x, hero.pos.z - p.pos.z);
          }
          p.char.play(p.id % 2 ? 'celeb_roar' : 'celeb_skypoint', 0.9 + (p.id % 3) * 0.1);
        } else {
          p.char.play('dejected', 0.9 + (p.id % 3) * 0.1);
          p.char.expression = 'frustration';
        }
      }
    }
    if (s.t > 1.5 && s.t < 4.4) {
      simDt = dt;
      if (hero && Math.random() < 0.5) this.vfx.aura(hero.pos, hero.hero.element, hero.hero.element2, 0.8);
    }
    if (cross(4.4) && this.recN > 120) {
      const to = this.recN - 1;
      this.replay = { from: Math.max(0, to - 200), to, t: 0, angle: 0 };
      this.vfx.clear();
      this.pipe.fx.flash = 0.9;
      this.card({ kind: 'replay', text: 'REPLAY', sub: 'press any button to skip' });
    }
    const skip = this.skipReq || (s.t > 1.8 && this.input.anyPressed());
    if (skip || (s.t > 4.6 && !this.replay)) {
      this.skipReq = false;
      this.replay = null;
      this.seq = null;
      this.card(null);
      this.recN = 0;
      this.pipe.fx.flash = 0.8;
      this.vfx.clear();
      for (const p of m.players) p.celebrating = false;
      m.afterGoal();
    }
    return { simDt, box, speed };
  }

  /* ------------------------------ replay --------------------------- */
  private record() {
    if (this.match.phase === 'goal' && this.seq && this.seq.t > 1.45) return;
    const o = this.recHead * STRIDE, r = this.rec, m = this.match;
    const b = m.ball;
    r.set([b.pos.x, b.pos.y, b.pos.z, b.quat.x, b.quat.y, b.quat.z, b.quat.w, b.vel.length()], o);
    m.players.forEach((p, i) => {
      const q = o + 8 + i * (3 + N);
      r[q] = p.pos.x; r[q + 1] = p.pos.z; r[q + 2] = p.yaw;
      r.set(p.char.pose, q + 3);
    });
    this.recHead = (this.recHead + 1) % REC;
    this.recN = Math.min(REC, this.recN + 1);
  }

  private frameAt(i: number) {
    return ((this.recHead - this.recN + i + REC * 2) % REC) * STRIDE;
  }

  private playReplay(dt: number) {
    const rp = this.replay!, r = this.rec;
    rp.t += dt * 60 * 0.6;
    let idx = rp.from + rp.t;
    if (idx >= rp.to) {
      if (rp.angle === 0) {
        rp.angle = 1;
        rp.t = 0;
        rp.from = Math.max(0, rp.to - 100);
        idx = rp.from;
        this.pipe.fx.flash = 0.7;
      } else {
        this.replay = null;
        return;
      }
    }
    const o = this.frameAt(Math.floor(idx));
    const m = this.match;
    this.ball.position.set(r[o], r[o + 1], r[o + 2]);
    this.ball.quaternion.set(r[o + 3], r[o + 4], r[o + 5], r[o + 6]);
    m.players.forEach((p, i) => {
      const q = o + 8 + i * (3 + N);
      const c = p.char;
      c.root.position.set(r[q], 0, r[q + 1]);
      c.root.rotation.y = r[q + 2];
      c.pose.set(r.subarray(q + 3, q + 3 + N));
      c.apply(c.pose);
    });
  }

  /* ----------------------------- animation ------------------------- */
  private animate(dt: number) {
    const m = this.match;
    const b = m.ball;
    this.ball.position.copy(b.pos);
    this.ball.quaternion.copy(b.quat);
    for (const p of m.players) {
      const c = p.char;
      c.root.position.copy(p.pos);
      c.root.rotation.y = p.yaw;
      if (dt <= 0) continue;
      const sp = Math.hypot(p.vel.x, p.vel.z);
      const cs = Math.cos(p.yaw), sn = Math.sin(p.yaw);
      const dx = sp > 0.01 ? (p.vel.x * cs - p.vel.z * sn) / sp : 0;
      const dz = sp > 0.01 ? (p.vel.x * sn + p.vel.z * cs) / sp : 1;
      const rx = b.pos.x - p.pos.x, rz = b.pos.z - p.pos.z;
      const local = w.set(rx * cs - rz * sn, b.pos.y, rx * sn + rz * cs);
      const near = Math.hypot(rx, rz);
      const ready = p.keeper ? near < 22 : !!m.owner && m.owner.team !== p.team && near < 6;
      if (!p.action && !p.celebrating && this.seq?.kind !== 'super') c.expression = p.stamina < 0.25 || p.dashT > 0 ? 'strain' : near < 8 ? 'focus' : 'neutral';
      else if (p.action && ['shot', 'finesse', 'slide', 'dive', 'diveLow', 'handReach', 'tipHigh', 'kickSave', 'parry', 'fall', 'stumble', 'tackle'].includes(p.action.type)) c.expression = 'strain';
      c.animate(dt, sp, dx, dz, { dribble: m.owner === p, ready, keeper: p.keeper, turn: p.turnRate, ballLocal: near < 2.5 ? local : null, holding: m.keeperHold === p });
      const flying = this.seq?.kind === 'super' && this.seq.player === p;
      c.setGlow(flying || p.dashT > 0 || p.superKeeperT > 0 || (m.meter[p.team] >= 100 && p === m.controlled) ? 1 : 0);
      if ((p.dashT > 0 || p.superKeeperT > 0) && Math.random() < 0.6) this.vfx.aura(p.pos, p.hero.element, p.hero.element2);
      if (p.stamina < 1 && p.sprint && sp > 6 && Math.random() < 0.25) this.vfx.dust(p.pos);
    }
  }

  /* ------------------------------ camera --------------------------- */
  private intro() {
    const t = this.introT;
    const stage = t < 3 ? 0 : t < 5.2 ? 1 : 2;
    if (stage !== this.introStage) {
      this.introStage = stage;
      this.pipe.fx.flash = 0.6;
      if (stage === 0) this.card({ kind: 'intro', text: `${TEAMS[0].name}  VS  ${TEAMS[1].name}`, sub: 'PRISM ARENA · EXHIBITION', color: css(TEAMS[0].shirt), color2: css(TEAMS[1].accent) });
      else {
        const p = stage === 1 ? this.match.players[this.settings.heroIndex] : this.match.players[9];
        const h = p.hero;
        this.card({ kind: 'intro', text: h.name, sub: `${h.title} · ${h.ability.name}`, color: css(h.element), color2: css(h.element2), num: h.num });
        p.char.play('hero', 1, 0.01);
        this.sound.impact();
      }
    }
    this.match.players.forEach((p) => {
      if (!p.char.clip) p.char.expression = 'focus';
    });
    // keep bodies breathing while the sim is frozen
    const dt = 1 / 60;
    for (const p of this.match.players) p.char.animate(dt, 0, 0, 1, {});
  }

  private endIntro() {
    for (const p of this.match.players) p.char.stopClip(0.1);
    this.card(null);
    this.pipe.fx.flash = 0.7;
    this.setScreen('play');
    this.match.phaseT = 0;
    this.match.emit({ type: 'whistle', kind: 'start' });
    this.snapCamera();
    this.card({ kind: 'banner', text: 'KICK OFF', sub: 'press PASS to start' }, 1.6);
  }

  snapCamera() {
    this.updateCamera(10);
  }

  private updateCamera(dt: number) {
    const m = this.match, cam = this.camera;
    const aspect = this.pipe.w / this.pipe.h;
    const wide = THREE.MathUtils.clamp(1.55 / aspect, 1, 1.75);
    let pos = v, look = w;
    let fov = 31, rate = 4.5;
    const b = this.replay ? this.ball.position : m.ball.pos;
    if (this.screen === 'menu') {
      const a = this.time * 0.05;
      look.set(b.x * 0.55, 1, b.z * 0.4);
      pos.set(look.x + Math.sin(a) * 9, 7.5, look.z + 17 * wide);
      rate = 1.2;
    } else if (this.screen === 'intro') {
      const t = this.introT;
      rate = 100;
      if (t < 3) {
        const u = t / 3;
        pos.set(-30 + u * 32, 17 - u * 9, 34 - u * 12);
        look.set(u * 2, 1.5, -4);
        fov = 38;
      } else {
        const p = t < 5.2 ? m.players[this.settings.heroIndex] : m.players[9];
        const u = (t - (t < 5.2 ? 3 : 5.2)) / 2.3;
        const a = p.yaw + 0.55 - u * 0.5;
        const h = p.hero.height;
        look.set(p.pos.x, h * 0.74 + u * 0.12, p.pos.z);
        pos.set(p.pos.x + Math.sin(a) * (3.5 - u * 0.5), h * 0.62 + u * 0.3, p.pos.z + Math.cos(a) * (3.5 - u * 0.5));
        look.x -= Math.cos(a) * 0.45; look.z += Math.sin(a) * 0.45;
        fov = 30;
      }
    } else if (this.screen === 'results') {
      const p = m.playerOfMatch().player;
      const a = p.yaw + 0.3 + Math.sin(this.time * 0.35) * 0.3;
      const h = p.hero.height;
      look.set(p.pos.x, h * 0.58, p.pos.z);
      pos.set(p.pos.x + Math.sin(a) * 5 * wide, h * 0.62, p.pos.z + Math.cos(a) * 5 * wide);
      if (aspect > 1.1) { look.x -= Math.cos(a) * 1.3; look.z += Math.sin(a) * 1.3; pos.x -= Math.cos(a) * 1.3; pos.z += Math.sin(a) * 1.3; }
      fov = 30;
    } else if (this.seq?.kind === 'super') {
      const p = this.seq.player!;
      const u = Math.min(1, this.seq.t / 1.9);
      const a = p.yaw + 0.75 - u * 1.0;
      const h = p.hero.height;
      const d = 2.9 - (1 - (1 - u) ** 3) * 0.9;
      look.set(p.pos.x, h * 0.76, p.pos.z);
      pos.set(p.pos.x + Math.sin(a) * d, h * 0.45 + u * 0.55, p.pos.z + Math.cos(a) * d);
      fov = 34;
      rate = 100;
    } else if (this.replay) {
      const sx = Math.sign(b.x) || 1;
      if (this.replay.angle === 0) {
        pos.set(b.x - sx * 9, 2.2, b.z + 7.5);
        look.set(b.x + sx * 1.5, 1, b.z * 0.8);
        fov = 34;
      } else {
        pos.set(sx * (HL + 5), 3.4, b.z * 0.3 + 6.5);
        look.set(b.x, b.y * 0.7 + 0.6, b.z);
        fov = 36;
      }
      rate = 7;
    } else if (this.seq?.kind === 'goal' && this.seq.t > 1.5 && this.seq.player) {
      const p = this.seq.player;
      const u = (this.seq.t - 1.5) / 2.9;
      const h = p.hero.height;
      const a = p.yaw + (u < 0.5 ? 0.55 - u * 0.8 : -0.6 + u * 0.5);
      const d = u < 0.5 ? 4.6 - u * 1.6 : 3.2;
      look.set(p.pos.x, h * (u < 0.5 ? 0.6 : 0.78), p.pos.z);
      pos.set(p.pos.x + Math.sin(a) * d * wide, u < 0.5 ? 0.8 : h * 0.85, p.pos.z + Math.cos(a) * d * wide);
      fov = 34;
      rate = prevJump(this.seq.t) ? 100 : 6;
    } else {
      // Wide broadcast follow: eliminates blind spots across wings, boxes & aerial balls
      const c = m.controlled;
      const bvx = m.ball.vel.x, bvz = m.ball.vel.z;
      const ballSpd = Math.hypot(bvx, bvz);
      let tx = b.x + THREE.MathUtils.clamp(bvx * 0.34, -6.5, 6.5);
      let tz = b.z * 0.76 + THREE.MathUtils.clamp(bvz * 0.18, -2.8, 2.8);
      // Slight look-ahead toward attacking goal when holding possession
      if (m.owner && m.owner.team === 0 && m.humanTeam === 0) {
        tx += m.dirOf(0) * 2.4;
      }
      let spread = 0;
      if (c && m.humanTeam === 0) {
        const d = dist2(c.pos, b);
        const k = THREE.MathUtils.clamp(d / 28, 0, 0.42);
        tx += (c.pos.x - b.x) * k;
        tz += (c.pos.z - b.z) * k * 0.7;
        spread = Math.min(1, d / 16);
      }
      // Pull back smoothly for high balls, fast long passes & wide player separation
      const airZoom = THREE.MathUtils.clamp((b.y - 0.8) / 5, 0, 0.22);
      const speedZoom = THREE.MathUtils.clamp((ballSpd - 10) / 28, 0, 0.22);
      const zoom = Math.min(0.45, spread * 0.28 + airZoom + speedZoom);
      const dist = (1 + zoom) * wide;
      const ly = 0.55 + Math.min(1.2, b.y * 0.18);
      if (this.cameraMode === 'broadcast') {
        tx = THREE.MathUtils.clamp(tx, -HL + 7.5, HL - 7.5);
        tz = THREE.MathUtils.clamp(tz, -HW + 3.5, HW - 4.5);
        fov = 33 + zoom * 7;
        look.set(tx, ly, tz * 0.9 - 0.25);
        pos.set(tx * 0.94, 8.2 * dist, tz * 0.85 + 14.2 * dist);
        rate = 5.5;
      } else if (this.cameraMode === 'end') {
        const dir = m.dirOf(0);
        tx = THREE.MathUtils.clamp(tx, -HL + 6, HL - 6);
        tz = THREE.MathUtils.clamp(tz, -HW + 2.5, HW - 2.5);
        fov = 42 + zoom * 6;
        look.set(tx + dir * 4.5, ly + 0.15, tz * 0.78);
        pos.set(tx - dir * 16.5 * dist, 9.5 * dist, tz * 0.65);
        rate = 5.2;
      } else if (this.cameraMode === 'overhead') {
        tx = THREE.MathUtils.clamp(tx, -HL + 10, HL - 10);
        tz = THREE.MathUtils.clamp(tz, -HW + 6, HW - 6);
        fov = 44 + zoom * 4;
        look.set(tx * 0.85, 0, tz * 0.75);
        pos.set(tx * 0.75, 23.5 * dist, tz * 0.55 + 13.5 * dist);
        rate = 4.8;
      } else {
        fov = 38 + zoom * 10;
        tx = THREE.MathUtils.clamp(tx, -HL + 9, HL - 9);
        tz = THREE.MathUtils.clamp(tz, -HW + 4.5, HW - 5.5);
        look.set(tx, ly, tz * 0.85 - 0.4);
        pos.set(tx * 0.88, 11.8 * dist, tz * 0.72 + 19.5 * dist);
        rate = 5.8;
      }
      if (this.seq?.kind === 'goal') { pos.set(b.x * 0.75, 4.5, b.z + 12); look.set(b.x, 1.2, b.z); fov = 34; rate = 6; }
    }
    const k = 1 - Math.exp(-rate * dt);
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    this.camFov += (fov - this.camFov) * (rate > 50 ? 1 : k);
    cam.position.copy(this.camPos);
    if (this.shake > 0) cam.position.add(v.set(Math.sin(this.time * 71) * this.shake * 0.16, Math.cos(this.time * 93) * this.shake * 0.13, 0));
    cam.lookAt(this.camLook);
    cam.aspect = aspect;
    cam.fov = this.camFov;
    cam.updateProjectionMatrix();
  }

  /* ---------------------------- world sync ------------------------- */
  private updateWorld(dt: number) {
    const m = this.match;
    const b = this.ball.position;
    this.stadium.update(dt, 0.14 + this.excitement() * 0.6);
    this.vfx.update(dt, this.camera, b, this.replay ? 20 : m.ball.vel.length());
    this.ballShadow.position.set(b.x, 0.015, b.z);
    this.ballShadow.scale.setScalar(THREE.MathUtils.clamp(1.1 - b.y * 0.1, 0.55, 1.1));

    // frustum cull + LOD
    this.camera.updateMatrixWorld();
    this.pm.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pm);
    for (const c of this.chars) {
      this.sphere.center.copy(c.root.position).setY(1);
      c.root.visible = this.frustum.intersectsSphere(this.sphere);
      const d = this.camera.position.distanceTo(c.root.position);
      c.setLOD(d > 13 ? 1 : 0);
    }

    const playing = (this.screen === 'play' || this.screen === 'paused') && !this.seq && !this.replay;
    const c = m.controlled;
    this.meMark.group.visible = playing && !!c;
    this.passMark.group.visible = false;
    if (playing && c) {
      this.meMark.group.position.set(c.pos.x, 0, c.pos.z);
      this.meMark.ring.rotation.z = this.time * 3;
      this.meMark.chevron.position.y = c.hero.height + 0.75 + Math.sin(this.time * 6) * 0.07;
      this.meMark.chevron.rotation.y = this.time * 2;
      if (m.owner === c) {
        const s = this.input.stick();
        const dir = new THREE.Vector2(s.x, s.y);
        if (dir.lengthSq() < 0.04) dir.set(Math.sin(c.yaw), Math.cos(c.yaw));
        const t = m.passTarget ?? m.pickTarget(c, dir.normalize(), 'pass').mate;
        if (t) {
          this.passMark.group.visible = true;
          this.passMark.group.position.set(t.pos.x, 0, t.pos.z);
          this.passMark.ring.rotation.z = -this.time * 3;
          this.passMark.chevron.position.y = t.hero.height + 0.7;
        }
      }
    }
    // landing marker for high balls
    this.landMark.group.visible = false;
    if (playing && m.ball.pos.y > 2.2) {
      for (let t = 0.1; t < 2.5; t += 0.1) {
        m.ball.predict(t, v);
        if (v.y < 0.4) {
          this.landMark.group.visible = true;
          this.landMark.group.position.set(v.x, 0, v.z);
          this.landMark.group.scale.setScalar(0.8 + t * 0.3);
          break;
        }
      }
    }
  }

  /* -------------------------------- HUD ---------------------------- */
  private clearPlates() {
    this.plates.forEach((e) => (e.style.display = 'none'));
    if (this.powerEl) this.powerEl.style.display = 'none';
  }

  private project(p: THREE.Vector3) {
    p.project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.pipe.w, y: (-p.y * 0.5 + 0.5) * this.pipe.h, ok: p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05 };
  }

  private hud(dt: number) {
    const m = this.match;
    const playing = this.screen === 'play' && !this.seq && !this.replay;
    if (this.overlay) {
      if (!playing) this.clearPlates();
      else {
        const c = m.controlled;
        for (const p of m.players) {
          const calling = p.ai.calling > 0 && p.team === 0 && p !== c;
          const show = p === c || p === m.owner || calling || (this.passMark.group.visible && dist2(p.pos, this.passMark.group.position) < 0.1);
          let el = this.plates.get(p.id);
          if (!show) { if (el) el.style.display = 'none'; continue; }
          if (!el || el.parentElement !== this.overlay) {
            el = document.createElement('div');
            this.overlay.appendChild(el);
            this.plates.set(p.id, el);
          }
          const s = this.project(v.set(p.pos.x, p.hero.height + 0.36, p.pos.z));
          // never lose the player you control: pin their tag to the screen edge
          const off = p === c && !s.ok;
          if (off) {
            s.x = THREE.MathUtils.clamp(s.x, 46, this.pipe.w - 46);
            s.y = THREE.MathUtils.clamp(s.y, 110, this.pipe.h - 110);
          }
          el.style.display = s.ok || off ? 'flex' : 'none';
          el.classList.toggle('off', off);
          el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;
          const key = `${p === c}|${calling}`;
          if (el.dataset.k !== key) {
            el.dataset.k = key;
            el.className = `plate t${p.team}${p === c ? ' me' : ''}`;
            el.innerHTML = `${calling ? '<i>!</i>' : ''}<b>${p.hero.num}</b><span>${p.hero.short}</span>`;
          }
        }
        if (!this.powerEl || this.powerEl.parentElement !== this.overlay) {
          this.powerEl = document.createElement('div');
          this.powerEl.className = 'power';
          this.powerEl.innerHTML = '<i></i><em></em>';
          this.overlay.appendChild(this.powerEl);
        }
        if (this.charge >= 0 && c) {
          const s = this.project(v.set(c.pos.x, 1, c.pos.z));
          this.powerEl.style.display = 'block';
          this.powerEl.style.transform = `translate(${s.x + 36}px, ${s.y - 50}px)`;
          (this.powerEl.firstChild as HTMLElement).style.height = `${this.charge * 100}%`;
          this.powerEl.classList.toggle('over', this.charge > 0.96);
        } else this.powerEl.style.display = 'none';
      }
    }
    if (this.radar && this.screen === 'play') {
      const c = this.radar.getContext('2d')!;
      const W = this.radar.width, H = this.radar.height;
      c.clearRect(0, 0, W, H);
      const X = (x: number) => 8 + ((x + HL) / (2 * HL)) * (W - 16);
      const Z = (z: number) => 8 + ((z + HW) / (2 * HW)) * (H - 16);
      // mown stripes and crisp markings
      c.fillStyle = 'rgba(255,255,255,.045)';
      for (let i = 0; i < 14; i += 2) c.fillRect(8 + (i * (W - 16)) / 14, 8, (W - 16) / 14, H - 16);
      c.strokeStyle = 'rgba(255,255,255,.5)';
      c.lineWidth = 2;
      c.strokeRect(8, 8, W - 16, H - 16);
      c.beginPath(); c.moveTo(W / 2, 8); c.lineTo(W / 2, H - 8); c.stroke();
      c.beginPath(); c.arc(W / 2, H / 2, H * 0.14, 0, 7); c.stroke();
      for (const s of [-1, 1]) {
        c.strokeRect(Math.min(X(s * HL), X(s * (HL - 8.5))), Z(-9.5), X(8.5) - X(0), Z(9.5) - Z(-9.5));
        c.fillStyle = 'rgba(255,255,255,.85)';
        c.fillRect(s < 0 ? 2 : W - 8, Z(-GW), 6, Z(GW) - Z(-GW));
      }
      c.lineWidth = 2.5;
      for (const p of m.players) {
        const me = p === m.controlled;
        c.fillStyle = me ? '#c8ff1f' : p.team === 0 ? (p.keeper ? '#ffa21f' : '#ff3b5c') : p.keeper ? '#3ee6a8' : '#35c8ff';
        c.strokeStyle = '#07060f';
        c.beginPath(); c.arc(X(p.pos.x), Z(p.pos.z), me ? 7.5 : 6, 0, 7); c.fill(); c.stroke();
      }
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(X(m.ball.pos.x), Z(m.ball.pos.z), 4.5, 0, 7); c.fill(); c.stroke();
    }
    this.hudT -= dt;
    if (this.hudT > 0) return;
    this.hudT = 0.08;
    if (!this.match) return;
    const c = m.controlled ? this.superUser() : null;
    const frac = Math.min(m.clock / m.halfLen, 1);
    const mins = m.golden ? 90 + (m.clock / m.halfLen) * 45 : (m.half - 1) * 45 + frac * 45;
    const extra = !m.golden && m.clock > m.halfLen ? `+${Math.ceil(((m.clock - m.halfLen) / m.halfLen) * 45)}'` : '';
    this.cb.hud({
      score: [m.score[0], m.score[1]],
      clock: `${String(Math.floor(mins)).padStart(2, '0')}:${String(Math.floor((mins % 1) * 60)).padStart(2, '0')}`,
      period: m.golden ? 'GOLDEN GOAL' : m.half === 1 ? '1ST HALF' : '2ND HALF',
      extra,
      meter: m.meter[0],
      foeMeter: m.meter[1],
      stamina: m.controlled?.stamina ?? 1,
      hero: c?.hero ?? null,
      canSuper: !!c && m.meter[0] >= 100,
      defending: (!!m.owner && m.owner.team === 1) || (!!m.keeperHold && m.keeperHold.team === 1),
      replay: !!this.replay,
      cinematic: !!this.seq || !!this.replay,
      cameraMode: this.cameraMode,
    });
  }

  private showResults() {
    const m = this.match;
    const { player: p, rating } = m.playerOfMatch();
    const sum = (t: number, k: keyof Player['stats']) => m.team(t).reduce((a, q) => a + q.stats[k], 0);
    const pos = m.possession[0] + m.possession[1];
    this.cb.results({
      score: [m.score[0], m.score[1]],
      possession: Math.round((m.possession[0] / pos) * 100),
      stats: (['shots', 'onTarget', 'passOk', 'tackles', 'saves'] as const).map((k) => ({ label: { shots: 'SHOTS', onTarget: 'ON TARGET', passOk: 'COMPLETED PASSES', tackles: 'TACKLES WON', saves: 'SAVES' }[k], a: sum(0, k), b: sum(1, k) })),
      motm: { name: p.hero.name, title: p.hero.title, team: TEAMS[p.team].name, rating: Math.round(rating * 10) / 10, goals: p.stats.goals, assists: p.stats.assists, saves: p.stats.saves, tackles: p.stats.tackles, color: css(p.hero.element) },
    });
    this.card(null);
    this.vfx.clear();
    for (const q of m.players) {
      q.action = null;
      q.vel.set(0, 0, 0);
      q.celebrating = true;
      if (q !== p) q.char.play(q.team === p.team ? 'celeb_roar' : 'dejected');
    }
    p.pos.set(0, 0, 3);
    p.yaw = 0;
    p.char.play(`celeb_${p.hero.celebration}` as ClipName, 0.8);
    p.char.expression = 'joy';
    for (const q of m.players) if (q !== p && dist2(q.pos, p.pos) < 9) q.pos.set((q.id - 5) * 2.2, 0, -8 - (q.id % 3));
    this.ball.visible = false;
    this.setScreen('results');
  }
}

/* camera cuts inside the celebration */
let lastStage = -1;
function prevJump(t: number) {
  const stage = t < 2.95 ? 0 : 1;
  const cut = stage !== lastStage;
  lastStage = stage;
  return cut;
}
