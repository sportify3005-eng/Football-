import * as THREE from 'three';
import { Ball, BR, G, GH, GW, HL, HW, ROLL } from './ball';
import type { Character } from '../char/character';
import type { Hero } from '../char/heroes';
import type { ClipName } from '../anim/pose';
import { thinkAI } from './ai';

export type ActionType = 'pass' | 'through' | 'lob' | 'shot' | 'finesse' | 'tackle' | 'slide' | 'skill' | 'dive' | 'diveLow' | 'handReach' | 'tipHigh' | 'kickSave' | 'catch' | 'parry' | 'stumble' | 'fall' | 'throwin';
export interface Action {
  type: ActionType;
  clip: ClipName;
  t: number;
  dur: number;
  contact: number;
  done: boolean;
  power: number;
  target?: THREE.Vector3;
  mate?: Player;
  dir?: THREE.Vector2;
  superShot?: boolean;
  air?: boolean;
  /** standing tackle: forward burst speed, scaled to the gap being closed */
  lunge?: number;
}

export interface Stats { goals: number; shots: number; onTarget: number; passes: number; passOk: number; tackles: number; saves: number; assists: number }

export interface Player {
  id: number;
  team: 0 | 1;
  hero: Hero;
  char: Character;
  keeper: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  turnRate: number;
  want: THREE.Vector2; // desired move direction (world x,z), magnitude 0..1
  sprint: boolean;
  face: number | null;
  action: Action | null;
  stamina: number;
  touchCd: number;
  lock: number; // cannot control ball
  dashT: number;
  superKeeperT: number;
  slowT: number;
  stats: Stats;
  ai: { t: number; target: THREE.Vector3; run: number; calling: number; react: number; sprint: boolean; close: boolean };
  celebrating: boolean;
}

export interface Command {
  type: 'pass' | 'through' | 'lob' | 'shot' | 'finesse' | 'tackle' | 'slide' | 'skill' | 'super';
  power: number;
  dir: THREE.Vector2;
  age: number;
}

export type Difficulty = 0 | 1 | 2;
/** gap (m) under which a challenge stays on its feet, and the furthest a slide is offered */
export const TACKLE_REACH = 2.25;
export const SLIDE_REACH = 4.8;
/** per-save hitbox: lateral limb reach, covered height band, and time for the limb to get there */
const SAVE_BOX: Partial<Record<ActionType | 'none', { reach: number; lo: number; hi: number; out: number }>> = {
  none: { reach: 0.3, lo: 0, hi: 2.3, out: 0.1 },
  dive: { reach: 1.85, lo: 0.3, hi: 2.5, out: 0.24 },
  diveLow: { reach: 1.75, lo: 0, hi: 1.35, out: 0.2 },
  handReach: { reach: 1.25, lo: 0.4, hi: 2.1, out: 0.1 },
  tipHigh: { reach: 0.75, lo: 1.2, hi: 3.05, out: 0.18 },
  kickSave: { reach: 1.15, lo: 0, hi: 1.0, out: 0.08 },
  catch: { reach: 0.3, lo: 0, hi: 2.2, out: 0.08 },
  parry: { reach: 0.4, lo: 0.3, hi: 2.3, out: 0.12 },
};
export const DIFF = [
  { name: 'ROOKIE', react: 0.42, err: 2.2, press: 0.55, tackle: 0.35, keeper: 0.74, gkReact: 0.24, decide: 0.55 },
  { name: 'PRO', react: 0.26, err: 1.2, press: 0.8, tackle: 0.65, keeper: 0.88, gkReact: 0.15, decide: 0.32 },
  { name: 'LEGEND', react: 0.14, err: 0.6, press: 1.0, tackle: 0.9, keeper: 0.98, gkReact: 0.09, decide: 0.18 },
];

export type MatchEvent =
  | { type: 'kick'; power: number; pos: THREE.Vector3; kind: ActionType; player: Player }
  | { type: 'whistle'; kind: 'start' | 'half' | 'end' | 'short' }
  | { type: 'goal'; team: 0 | 1; scorer: Player | null; own: boolean }
  | { type: 'save'; keeper: Player; pos: THREE.Vector3; catch: boolean }
  | { type: 'tackle'; player: Player; victim: Player | null; pos: THREE.Vector3; slide: boolean }
  | { type: 'post' | 'net' | 'bounce'; speed: number; pos: THREE.Vector3 }
  | { type: 'chance'; team: 0 | 1 }
  | { type: 'super'; player: Player }
  | { type: 'banner'; text: string; sub?: string }
  | { type: 'shockwave'; player: Player }
  | { type: 'grass'; pos: THREE.Vector3; amount: number };

export type Phase = 'kickoff' | 'play' | 'restart' | 'goal' | 'halftime' | 'over';

const v = new THREE.Vector3(), w = new THREE.Vector3();
export const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export const dist2 = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

export class Match {
  ball = new Ball();
  players: Player[] = [];
  score: [number, number] = [0, 0];
  meter: [number, number] = [20, 20];
  half = 1;
  clock = 0; // seconds in current period
  stoppage = 0;
  golden = false;
  phase: Phase = 'kickoff';
  phaseT = 0;
  events: MatchEvent[] = [];
  owner: Player | null = null;
  lastTouch: Player | null = null;
  prevTouch: Player | null = null;
  passTarget: Player | null = null;
  controlled: Player | null = null;
  keeperHold: Player | null = null;
  holdT = 0;
  restart: { kind: 'throw' | 'corner' | 'goalkick' | 'free'; team: 0 | 1; spot: THREE.Vector3; taker: Player } | null = null;
  possession: [number, number] = [0.001, 0.001];
  buffer: Command | null = null;
  shotLive: { team: number; t: number; super: boolean; player: Player; knuckle: boolean } | null = null;
  pendingSuper: Player | null = null;
  slow = 1;
  kickoffTeam: 0 | 1 = 0;
  /** human is holding "second defender" / "keeper rush" */
  secondPress = false;
  gkRush = false;
  /** hero the human picked */
  captain: Player | null = null;

  constructor(
    players: { team: 0 | 1; hero: Hero; char: Character }[],
    public difficulty: Difficulty,
    public halfLen: number,
    public humanTeam: 0 | -1 = 0,
  ) {
    this.players = players.map((p, id) => ({
      id, team: p.team, hero: p.hero, char: p.char, keeper: p.hero.role === 'GK',
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, turnRate: 0,
      want: new THREE.Vector2(), sprint: false, face: null, action: null, stamina: 1, touchCd: 0, lock: 0, dashT: 0, superKeeperT: 0, slowT: 0,
      stats: { goals: 0, shots: 0, onTarget: 0, passes: 0, passOk: 0, tackles: 0, saves: 0, assists: 0 },
      ai: { t: Math.random() * 0.3, target: new THREE.Vector3(), run: 0, calling: 0, react: 0, sprint: false, close: false },
      celebrating: false,
    }));
    this.setupKickoff(0);
  }

  /** attack direction along x */
  dirOf(team: number) {
    return (team === 0 ? 1 : -1) * (this.half === 2 ? -1 : 1);
  }
  team(t: number) {
    return this.players.filter((p) => p.team === t);
  }
  keeperOf(t: number) {
    return this.players.find((p) => p.team === t && p.keeper)!;
  }
  emit(e: MatchEvent) {
    this.events.push(e);
  }
  isHuman(p: Player) {
    return p.team === this.humanTeam;
  }

  home(p: Player, out = new THREE.Vector3()) {
    const map: Record<string, [number, number]> = { GK: [-0.95, 0], DF: [-0.52, 0.02], MF: [-0.16, -0.42], WG: [0.08, 0.55], ST: [0.3, -0.08] };
    const [u, s] = map[p.hero.role];
    const d = this.dirOf(p.team);
    return out.set(u * HL * d, 0, s * HW * d);
  }

  setupKickoff(team: 0 | 1) {
    this.kickoffTeam = team;
    this.phase = 'kickoff';
    this.phaseT = 0;
    this.restart = null;
    this.keeperHold = null;
    this.shotLive = null;
    this.ball.reset();
    this.owner = this.lastTouch = this.prevTouch = this.passTarget = null;
    this.buffer = null;
    this.secondPress = this.gkRush = false;
    for (const p of this.players) {
      p.ai.react = 0;
      this.home(p, p.pos);
      const d = this.dirOf(p.team);
      if (!p.keeper && p.pos.x * d > -1.5) p.pos.x = -d * (p.team === team ? 1.5 : 4);
      p.vel.set(0, 0, 0);
      p.yaw = d > 0 ? Math.PI / 2 : -Math.PI / 2;
      p.action = null;
      p.celebrating = false;
      p.lock = 0;
      p.dashT = 0;
      p.char.stopClip(0.01);
      p.char.expression = 'focus';
    }
    const ps = this.team(team);
    const st = ps.find((p) => p.hero.role === 'ST')!;
    const mf = ps.find((p) => p.hero.role === 'MF')!;
    const d = this.dirOf(team);
    st.pos.set(-d * 0.55, 0, 0.15);
    mf.pos.set(-d * 3.2, 0, -3.2);
    if (this.humanTeam === 0) {
      const c = this.captain;
      if (c && !c.keeper) {
        // the chosen hero takes the kickoff (or lines up as the support man)
        if (team === 0 && c !== st && c !== mf) {
          const a = c.pos.clone();
          c.pos.copy(st.pos);
          st.pos.copy(a);
        }
        this.controlled = c;
      } else this.controlled = this.team(0).find((p) => p.hero.role === 'ST')!;
    }
    this.emit({ type: 'whistle', kind: 'start' });
  }

  /* ---------------------------------------------------------------- */
  /* Actions                                                           */
  /* ---------------------------------------------------------------- */
  private startAction(p: Player, type: ActionType, clip: ClipName, opts: Partial<Action> & { rate?: number; dur: number; contact: number }) {
    const rate = opts.rate ?? 1;
    p.action = { type, clip, t: 0, done: false, power: 0.5, ...opts, dur: opts.dur / rate, contact: opts.contact / rate };
    p.char.play(clip, rate, 0.06);
  }

  canAct(p: Player) {
    return !p.action || (p.action.done && p.action.t > p.action.contact + 0.16 && !['fall', 'stumble', 'slide', 'dive', 'diveLow', 'handReach', 'tipHigh', 'kickSave'].includes(p.action.type));
  }

  /** command from human or AI. Returns true if consumed. */
  command(p: Player, c: Command): boolean {
    if (this.phase === 'goal' || this.phase === 'halftime' || this.phase === 'over') return true;
    if (this.phase === 'restart' && this.restart) {
      if (p !== this.restart.taker || !['pass', 'through', 'lob', 'shot', 'finesse'].includes(c.type)) return false;
      if (this.phaseT < 0.55) return false;
    }
    if (c.type === 'super') return this.trySuper(p);
    if (this.keeperHold === p) {
      if (c.type === 'tackle' || c.type === 'slide' || c.type === 'skill') return false;
      this.releaseKeeper(p, c);
      return true;
    }
    if (!this.canAct(p)) return false;
    const ballD = dist2(p.pos, this.ball.pos);
    if (c.type === 'tackle' || c.type === 'slide') {
      if (this.owner === p) return false;
      // one button for the human: stand-up tackle in close, slide only to cover real ground
      const plan = this.tacklePlan(p);
      const kind = c.type === 'tackle' && this.isHuman(p) ? plan.kind : c.type;
      if (plan.gap < 6) p.yaw = Math.atan2(plan.aim.x - p.pos.x, plan.aim.z - p.pos.z);
      if (kind === 'tackle') this.startAction(p, 'tackle', 'tackle', { dur: 0.48, contact: 0.14, rate: 1.05, lunge: THREE.MathUtils.clamp((plan.gap - 0.75) / 0.17, 1.5, 7.5) });
      else {
        this.startAction(p, 'slide', 'slide', { dur: 1.0, contact: 0.12 });
        p.vel.set(Math.sin(p.yaw) * 10.5, 0, Math.cos(p.yaw) * 10.5);
        this.emit({ type: 'grass', pos: p.pos.clone(), amount: 24 });
      }
      return true;
    }
    if (c.type === 'skill') {
      if (this.owner !== p) return false;
      const spin = Math.random() < 0.5;
      this.startAction(p, 'skill', spin ? 'roulette' : 'stepover', { dur: spin ? 0.5 : 0.6, contact: spin ? 0.4 : 0.46, dir: c.dir.clone(), rate: 1 + (p.hero.tech - 1) * 0.5 });
      p.lock = 0;
      return true;
    }
    // kicks: ball must be at or about to reach the feet (or head)
    const soon = this.ball.predict(0.16, w);
    const reach = Math.min(ballD, dist2(p.pos, soon));
    const isRestart = this.phase === 'restart' && this.restart?.taker === p;
    if (!isRestart && (reach > (this.owner === p ? 2.0 : 1.45) || this.ball.pos.y > 2.9 || this.keeperHold)) return false;
    const incomingHigh = Math.max(this.ball.pos.y, soon.y);
    if (p.action) p.action = null;
    const d = this.dirOf(p.team);
    const dir = c.dir.lengthSq() > 0.04 ? c.dir.clone().normalize() : new THREE.Vector2(Math.sin(p.yaw), Math.cos(p.yaw));
    const act: Partial<Action> = { power: c.power, dir };
    let type: ActionType = c.type as ActionType;
    if (type === 'shot' || type === 'finesse') {
      p.yaw = Math.atan2(d * HL - p.pos.x, -p.pos.z * 0.8);
    } else {
      const { mate, point } = this.pickTarget(p, dir, type as 'pass' | 'through' | 'lob');
      act.mate = mate ?? undefined;
      act.target = point;
      p.yaw = Math.atan2(point.x - p.pos.x, point.z - p.pos.z);
    }
    if (isRestart && this.restart!.kind === 'throw') {
      this.startAction(p, 'throwin', 'throwin', { ...act, dur: 0.75, contact: 0.4 });
      return true;
    }
    const high = !isRestart && incomingHigh > 0.75 && this.owner !== p;
    if (high) {
      const facingOwn = Math.sin(p.action ? p.yaw : Math.atan2(dir.x, dir.y)) * d < -0.3;
      if (incomingHigh > 1.45) this.startAction(p, type, 'header', { ...act, dur: 0.74, contact: 0.34, rate: 1.35, air: true });
      else if ((type === 'shot') && (c.power > 0.6 || facingOwn) && Math.abs(d * HL - p.pos.x) < 14) {
        p.yaw += Math.PI; // back to goal
        this.startAction(p, type, 'bicycle', { ...act, dur: 1.45, contact: 0.4, rate: 1.2, air: true });
      } else this.startAction(p, type, 'volley', { ...act, dur: 0.66, contact: 0.22, rate: 1.1, air: true });
      return true;
    }
    if (type === 'shot' || type === 'finesse') this.startAction(p, type, 'shot', { ...act, dur: 0.78, contact: 0.27, rate: c.power < 0.35 ? 1.35 : 1.12 });
    else if (type === 'lob') this.startAction(p, type, 'lob', { ...act, dur: 0.62, contact: 0.22, rate: 1.2 });
    else this.startAction(p, type, 'pass', { ...act, dur: 0.38, contact: 0.14, rate: 1.15 });
    return true;
  }

  /** where the ball will be, how far away it is, and which challenge suits that gap */
  tacklePlan(p: Player) {
    const carrier = this.owner && this.owner.team !== p.team ? this.owner : null;
    const aim = this.ball.pos.clone();
    aim.addScaledVector(carrier ? carrier.vel : this.ball.vel, 0.14);
    // nearest of now / shortly: anything already in reach must never trigger a slide
    let gap = Math.min(dist2(p.pos, this.ball.pos), dist2(p.pos, aim));
    if (carrier) gap = Math.min(gap, dist2(p.pos, carrier.pos));
    const kind: 'tackle' | 'slide' = gap > TACKLE_REACH && gap <= SLIDE_REACH ? 'slide' : 'tackle';
    return { kind, gap, aim };
  }

  pickTarget(p: Player, dir: THREE.Vector2, type: 'pass' | 'through' | 'lob') {
    const d = this.dirOf(p.team);
    let best: Player | null = null, bs = -1e9;
    for (const m of this.players) {
      if (m.team !== p.team || m === p || m.action?.type === 'fall') continue;
      if (m.keeper && type !== 'pass') continue;
      const dx = m.pos.x - p.pos.x, dz = m.pos.z - p.pos.z;
      const L = Math.hypot(dx, dz) || 1;
      const align = (dx * dir.x + dz * dir.y) / L;
      let s = align * 3 - Math.abs(L - (type === 'lob' ? 20 : 11)) * 0.035 + (m.keeper ? -1.2 : 0);
      if (type === 'through') s += (dx * d) / L;
      // lane blocked?
      if (type !== 'lob')
        for (const o of this.players) {
          if (o.team === p.team) continue;
          const t = THREE.MathUtils.clamp(((o.pos.x - p.pos.x) * dx + (o.pos.z - p.pos.z) * dz) / (L * L), 0, 1);
          const dd = Math.hypot(p.pos.x + dx * t - o.pos.x, p.pos.z + dz * t - o.pos.z);
          if (t > 0.1 && dd < 1.6) s -= (1.6 - dd) * 0.7;
        }
      if (s > bs) { bs = s; best = m; }
    }
    const point = new THREE.Vector3();
    if (best) {
      const L = dist2(p.pos, best.pos);
      const tt = THREE.MathUtils.clamp(L / 16, 0.2, 1.3);
      point.copy(best.pos).addScaledVector(best.vel, tt * 0.8);
      if (type === 'through') {
        point.x += d * THREE.MathUtils.clamp(L * 0.35, 3, 8);
        point.z *= 0.88;
      }
    } else point.set(p.pos.x + dir.x * 12, 0, p.pos.z + dir.y * 12);
    point.x = THREE.MathUtils.clamp(point.x, -HL + 1.5, HL - 1.5);
    point.z = THREE.MathUtils.clamp(point.z, -HW + 1, HW - 1);
    point.y = 0;
    return { mate: best, point };
  }

  private launch(target: THREE.Vector3, flight: number) {
    const b = this.ball;
    b.vel.set((target.x - b.pos.x) / flight, (target.y - b.pos.y) / flight + 0.5 * G * flight, (target.z - b.pos.z) / flight);
    b.vel.x *= 1 + flight * 0.06;
    b.vel.z *= 1 + flight * 0.06;
  }

  private pressure(p: Player) {
    let m = 99;
    for (const o of this.players) if (o.team !== p.team) m = Math.min(m, dist2(o.pos, p.pos));
    return m;
  }

  private doKick(p: Player, a: Action) {
    const b = this.ball;
    const d = this.dirOf(p.team);
    const ai = !this.isHuman(p);
    const err = (ai && p.team !== this.humanTeam ? DIFF[this.difficulty].err : 0.55) / p.hero.tech;
    if (a.type !== 'throwin') {
      const maxReach = a.air ? 2.2 : 1.75;
      if (dist2(p.pos, b.pos) > maxReach || this.keeperHold) return; // whiff
      if (!a.air && b.pos.y < 0.9) {
        // small assist: seat the ball on the striking foot
        v.set(p.pos.x + Math.sin(p.yaw) * 0.6, b.pos.y, p.pos.z + Math.cos(p.yaw) * 0.6);
        b.pos.lerp(v, 0.6);
      }
    }
    b.spin.set(0, 0, 0);
    let power = a.power;
    if (a.type === 'shot' || a.type === 'finesse' || (a.type === 'throwin' && false)) {
      const goalX = d * HL;
      const gk = this.keeperOf(1 - p.team);
      let aimZ = Math.abs(a.dir!.y) > 0.3 ? Math.sign(a.dir!.y) * (GW - 0.75) : -(Math.sign(gk.pos.z - p.pos.z * 0.15) || 1) * (GW - 0.9);
      const dist = Math.hypot(goalX - b.pos.x, aimZ - b.pos.z);
      const fin = a.type === 'finesse';
      const speed = (fin ? 17 + power * 8 : 19 + power * 14) * (0.85 + p.hero.power * 0.15) * (a.air ? 1.08 : 1);
      const press = this.pressure(p) < 1.8 ? 1.5 : 1;
      const spread = (0.25 + dist * 0.028) * err * press * (fin ? 0.6 : 1) + (power > 0.96 ? 0.55 : 0);
      aimZ += (Math.random() - 0.5) * 2 * spread;
      let ty = fin ? 0.5 + power * 1.0 : 0.25 + Math.pow(power, 2) * 1.75;
      ty += Math.random() * spread * 0.5 + (power > 0.96 ? Math.random() * 0.7 : 0);
      const T = (dist / speed) * 1.05;
      const target = new THREE.Vector3(goalX, ty, aimZ);
      if (a.superShot) {
        target.set(goalX, 0.5 + Math.random() * 1.3, (Math.random() < 0.5 ? -1 : 1) * (GW - 0.9));
        const Ts = dist / (p.hero.id === 'ren' ? 43 : 34);
        if (p.hero.id === 'ren') target.y = 0.45;
        const curve = p.hero.id === 'kai' ? 1 : 0;
        if (curve) this.curveShot(target, Ts, 7);
        else this.launch(target, Ts);
      } else if (fin) this.curveShot(target, T * 1.05, 4.5);
      else this.launch(target, T);
      this.shotLive = { team: p.team, t: 0, super: !!a.superShot, player: p, knuckle: p.hero.id === 'nico' && !!a.superShot };
      p.stats.shots++;
      if (Math.abs(target.z) < GW && ty < GH) {
        p.stats.onTarget++;
        this.gain(p.team, 10);
      }
      this.emit({ type: 'chance', team: p.team });
      this.passTarget = null;
      power = a.superShot ? 1.4 : power;
    } else {
      const t = a.target!.clone();
      // lead the runner again at the moment of contact
      if (a.mate && a.type === 'pass') t.copy(a.mate.pos).addScaledVector(a.mate.vel, Math.min(1, dist2(p.pos, a.mate.pos) / 18) * 0.8);
      const L = Math.max(2, dist2(b.pos, t));
      const jitter = (Math.random() - 0.5) * err * 0.05;
      const ang = Math.atan2(t.x - b.pos.x, t.z - b.pos.z) + jitter;
      if (a.type === 'lob' || a.type === 'throwin') {
        const T = a.type === 'throwin' ? 0.45 + L * 0.025 : 0.55 + L * 0.032;
        t.set(b.pos.x + Math.sin(ang) * L, a.type === 'throwin' ? 0.4 : BR, b.pos.z + Math.cos(ang) * L);
        this.launch(t, T);
        b.spin.set(0, 0, 0);
        power = 0.5;
      } else {
        const arrive = a.type === 'through' ? 4.5 : 7;
        const speed = THREE.MathUtils.clamp(Math.sqrt(arrive * arrive + 2 * (ROLL + 1.8) * L), 10, 27) * (1 + Math.max(0, a.power - 0.3) * 0.25);
        b.vel.set(Math.sin(ang) * speed, a.air ? -1 : L > 18 ? 2.2 : 0.5, Math.cos(ang) * speed);
        power = speed / 30;
      }
      p.stats.passes++;
      this.passTarget = a.mate ?? null;
      if (a.mate && this.isHuman(p) && !a.mate.keeper) this.controlled = a.mate;
      if (a.mate && a.type === 'through') a.mate.ai.run = 1.6;
    }
    this.touch(p);
    this.owner = null;
    p.lock = 0.35;
    p.touchCd = 0.35;
    this.emit({ type: 'kick', power, pos: b.pos.clone(), kind: a.type, player: p });
    if (this.phase === 'restart' || this.phase === 'kickoff') {
      this.phase = 'play';
      this.restart = null;
    }
  }

  private curveShot(target: THREE.Vector3, T: number, bend: number) {
    const b = this.ball;
    // aim outside the post, let Magnus swing it back in
    const side = Math.sign(target.z || 1);
    const off = Math.min(4.5, bend * T * T * 2.2);
    const aimed = target.clone();
    aimed.z += side * off;
    this.launch(aimed, T);
    const vx = Math.abs(b.vel.x) < 4 ? 4 * Math.sign(b.vel.x || 1) : b.vel.x;
    b.spin.set(0, (side * 2 * off) / (T * T * vx * 0.11), 0);
  }

  private releaseKeeper(p: Player, c: Command) {
    this.keeperHold = null;
    const dir = c.dir.lengthSq() > 0.04 ? c.dir.clone().normalize() : new THREE.Vector2(this.dirOf(p.team), 0);
    const type = c.type === 'shot' || c.type === 'finesse' ? 'lob' : (c.type as 'pass' | 'through' | 'lob');
    const { mate, point } = this.pickTarget(p, dir, type);
    p.yaw = Math.atan2(point.x - p.pos.x, point.z - p.pos.z);
    this.ball.pos.set(p.pos.x + Math.sin(p.yaw) * 0.7, BR + 0.05, p.pos.z + Math.cos(p.yaw) * 0.7);
    this.ball.vel.set(0, 0, 0);
    this.startAction(p, type, type === 'lob' ? 'lob' : 'pass', { dur: type === 'lob' ? 0.62 : 0.38, contact: type === 'lob' ? 0.22 : 0.14, mate: mate ?? undefined, target: point, dir, power: 0.4 });
    this.owner = p;
  }

  private touch(p: Player) {
    if (this.lastTouch !== p) {
      this.prevTouch = this.lastTouch;
      if (this.lastTouch && this.lastTouch.team === p.team && this.lastTouch !== p) {
        this.lastTouch.stats.passOk++;
        this.gain(p.team, 7);
      }
    }
    this.lastTouch = p;
  }

  gain(team: number, amt: number) {
    this.meter[team] = Math.min(100, this.meter[team] + amt);
  }

  /* ---------------------------------------------------------------- */
  /* Hero abilities                                                    */
  /* ---------------------------------------------------------------- */
  canSuper(p: Player) {
    if (this.meter[p.team] < 100 || this.phase !== 'play' || this.pendingSuper) return false;
    if (p.action && !p.action.done) return false;
    const k = p.hero.ability.kind;
    if (k === 'shot') return dist2(p.pos, this.ball.pos) < 2.2 && this.ball.pos.y < 2.2 && !this.keeperHold;
    if (k === 'dash') return dist2(p.pos, this.ball.pos) < 3.5 && !this.keeperHold;
    return true;
  }

  private trySuper(p: Player) {
    if (!this.canSuper(p)) return false;
    this.meter[p.team] = 0;
    this.pendingSuper = p;
    this.emit({ type: 'super', player: p });
    return true;
  }

  /** called by the engine when the super cinematic ends (or is skipped) */
  releaseSuper() {
    const p = this.pendingSuper;
    if (!p) return;
    this.pendingSuper = null;
    const k = p.hero.ability.kind;
    const d = this.dirOf(p.team);
    if (k === 'shot') {
      p.yaw = Math.atan2(d * HL - p.pos.x, -p.pos.z);
      this.ball.pos.set(p.pos.x + Math.sin(p.yaw) * 0.6, BR, p.pos.z + Math.cos(p.yaw) * 0.6);
      this.ball.vel.set(0, 0, 0);
      this.startAction(p, 'shot', 'shot', { dur: 0.78, contact: 0.27, superShot: true, power: 1, dir: new THREE.Vector2(d, 0) });
      p.action!.t = 0.12;
      p.char.clipTime = 0.12;
      this.owner = p;
    } else if (k === 'dash') {
      p.dashT = p.hero.id === 'juno' ? 3 : 2.3;
      this.ball.pos.set(p.pos.x + Math.sin(p.yaw) * 0.7, BR, p.pos.z + Math.cos(p.yaw) * 0.7);
      this.ball.vel.copy(p.vel);
      this.owner = p;
      this.touch(p);
    } else if (k === 'wall') {
      this.emit({ type: 'shockwave', player: p });
      const thunder = p.hero.id === 'atlas';
      for (const o of this.players) {
        if (o.team === p.team || o.keeper || dist2(o.pos, p.pos) > (thunder ? 11 : 6.5)) continue;
        // Bedrock flattens up close; Thunderclap staggers a much wider ring
        this.knockDown(o, Math.atan2(o.pos.x - p.pos.x, o.pos.z - p.pos.z), !thunder);
      }
      if (thunder && !this.keeperHold && dist2(p.pos, this.ball.pos) < 11) {
        // ...and hurls the ball to the most advanced team-mate
        const mate = this.team(p.team).filter((q) => q !== p && !q.keeper).sort((a, b) => (b.pos.x - a.pos.x) * d)[0];
        this.ball.pos.set(p.pos.x + d * 0.8, 0.4, p.pos.z);
        this.launch(v.set(mate.pos.x + d * 2, BR, mate.pos.z), 1.0);
        this.touch(p);
        this.passTarget = mate;
        this.owner = null;
        p.lock = 0.5;
      } else if (dist2(p.pos, this.ball.pos) < 8 && !this.keeperHold) {
        this.ball.pos.set(p.pos.x + d * 0.8, BR, p.pos.z);
        this.ball.vel.set(d * 2, 0, 0);
        this.owner = p;
        this.touch(p);
      }
    } else {
      p.superKeeperT = p.hero.id === 'viktor' ? 5 : 8;
      if (p.hero.id === 'viktor') {
        this.emit({ type: 'shockwave', player: p });
        for (const o of this.players) if (o.team !== p.team && dist2(o.pos, p.pos) < 18) o.slowT = 4;
      }
    }
  }

  knockDown(p: Player, fromYaw: number, hard: boolean) {
    if (p.action?.type === 'fall') return;
    p.yaw = fromYaw + Math.PI;
    if (hard) this.startAction(p, 'fall', 'fall', { dur: 1.4, contact: 9, rate: 1.1 });
    else this.startAction(p, 'stumble', 'stumble', { dur: 0.62, contact: 9, rate: 1.1 });
    p.vel.set(Math.sin(fromYaw) * (hard ? 5 : 2.5), 0, Math.cos(fromYaw) * (hard ? 5 : 2.5));
    p.char.expression = 'strain';
    if (this.owner === p) this.owner = null;
    p.lock = 0.7;
  }

  /* ---------------------------------------------------------------- */
  /* Simulation                                                        */
  /* ---------------------------------------------------------------- */
  step(dt: number) {
    this.phaseT += dt;
    if (this.phase === 'over' || this.phase === 'halftime' || this.pendingSuper) return;
    const playing = this.phase === 'play';
    if (playing) {
      this.clock += dt;
      if (this.owner) this.possession[this.owner.team] += dt;
    }
    if (this.shotLive) {
      this.shotLive.t += dt;
      if (this.shotLive.knuckle) this.ball.vel.z += Math.sin(this.shotLive.t * 22) * 22 * dt;
      if (this.shotLive.t > 2 || this.ball.vel.length() < 8) this.shotLive = null;
    }

    if (this.phase === 'kickoff' && this.phaseT > (this.kickoffTeam === this.humanTeam ? 5 : 1.4)) {
      const taker = this.team(this.kickoffTeam).sort((a, b) => dist2(a.pos, this.ball.pos) - dist2(b.pos, this.ball.pos))[0];
      if (!taker.action) this.command(taker, { type: 'pass', power: 0.3, dir: new THREE.Vector2(-this.dirOf(this.kickoffTeam), -1).normalize(), age: 0 });
    }
    if (this.phase !== 'goal') thinkAI(this, dt);
    for (const p of this.players) this.stepPlayer(p, dt);
    this.separate();

    if (this.keeperHold) this.holdBall(dt);
    else if (this.phase === 'restart' && this.restart) this.holdRestart();
    else if (this.phase === 'kickoff') this.ball.reset();
    else {
      this.ball.step(dt);
      for (const e of this.ball.events) this.emit({ type: e.type, speed: e.speed, pos: e.pos });
      this.ball.events.length = 0;
    }
    if (this.phase === 'play' && !this.keeperHold) {
      this.keeperSaves(dt);
      this.control(dt);
      this.bounds();
    }
    if (this.phase === 'play') this.checkClock();
    if (this.phase === 'goal') this.ball.vel.multiplyScalar(1 - dt * 0.4);
    if (this.buffer && this.controlled) {
      this.buffer.age += dt;
      if (this.command(this.controlled, this.buffer) || this.buffer.age > 0.45) this.buffer = null;
    }
  }

  private checkClock() {
    const end = this.golden ? Infinity : this.halfLen + this.stoppage;
    if (!this.golden && this.stoppage === 0 && this.clock >= this.halfLen) {
      this.stoppage = 5 + Math.floor(Math.random() * 7);
      this.emit({ type: 'banner', text: `+${Math.round((this.stoppage / this.halfLen) * 45)}'`, sub: 'STOPPAGE TIME' });
      return;
    }
    // let a live attack finish
    const attacking = Math.abs(this.ball.pos.x) > HL * 0.62 && (this.shotLive || this.clock < end + 4);
    if (this.clock < end || attacking) return;
    if (this.half === 1) {
      this.phase = 'halftime';
      this.phaseT = 0;
      this.emit({ type: 'whistle', kind: 'half' });
    } else if (this.score[0] === this.score[1]) {
      this.golden = true;
      this.clock = 0;
      this.stoppage = 0;
      this.emit({ type: 'whistle', kind: 'short' });
      this.emit({ type: 'banner', text: 'GOLDEN GOAL', sub: 'NEXT GOAL WINS' });
      this.setupKickoff(0);
    } else this.finish();
  }

  finish() {
    this.phase = 'over';
    this.phaseT = 0;
    this.emit({ type: 'whistle', kind: 'end' });
  }

  startSecondHalf() {
    this.half = 2;
    this.clock = 0;
    this.stoppage = 0;
    this.setupKickoff(1);
  }

  private stepPlayer(p: Player, dt: number) {
    p.lock = Math.max(0, p.lock - dt);
    p.touchCd = Math.max(0, p.touchCd - dt);
    p.dashT = Math.max(0, p.dashT - dt);
    p.superKeeperT = Math.max(0, p.superKeeperT - dt);
    p.slowT = Math.max(0, p.slowT - dt);
    // Pip's cyclone staggers anyone it brushes
    if (p.dashT > 0 && p.hero.id === 'pip')
      for (const o of this.players) if (o.team !== p.team && !o.keeper && !o.action && dist2(o.pos, p.pos) < 1.7) this.knockDown(o, Math.atan2(o.pos.x - p.pos.x, o.pos.z - p.pos.z), false);
    p.ai.calling = Math.max(0, p.ai.calling - dt);
    const a = p.action;
    let mx = p.want.x, mz = p.want.y;
    const mag = Math.min(1, Math.hypot(mx, mz));
    const sprinting = p.sprint && mag > 0.3 && p.stamina > 0.06;
    p.stamina = THREE.MathUtils.clamp(p.stamina + (sprinting ? -0.085 : mag > 0.3 ? 0.035 : 0.12) * dt, 0, 1);
    let max = (sprinting ? 8.1 : 5.4) * (0.62 + p.hero.speed * 0.38);
    if (this.owner === p) max *= 0.92;
    if (p.keeper) max *= 0.92;
    if (p.dashT > 0) max = p.hero.id === 'juno' ? 13.5 : 11.5;
    if (p.slowT > 0) max *= 0.4;
    if (p.stamina < 0.12) max *= 0.9;
    if (this.phase === 'restart' && this.restart) {
      if (p === this.restart.taker) { mx = mz = 0; max = 0; p.vel.set(0, 0, 0); }
      else if (p.team !== this.restart.team) {
        const dd = dist2(p.pos, this.restart.spot);
        if (dd < 3.5) { mx = (p.pos.x - this.restart.spot.x) / (dd || 1); mz = (p.pos.z - this.restart.spot.z) / (dd || 1); }
      }
    }
    if (this.phase === 'kickoff') { mx = mz = 0; p.vel.set(0, 0, 0); }

    if (a) {
      a.t += dt;
      if (a.type === 'slide') {
        const k = a.t < 0.45 ? 1 - dt * 1.4 : 1 - dt * 7;
        p.vel.multiplyScalar(k);
        if (a.t < 0.6 && Math.random() < 0.5) this.emit({ type: 'grass', pos: p.pos.clone(), amount: 2 });
      } else if (a.type === 'fall' || a.type === 'stumble') p.vel.multiplyScalar(1 - dt * 4);
      else if (a.type === 'dive' || a.type === 'diveLow') p.vel.multiplyScalar(1 - dt * (a.t < (a.type === 'dive' ? 0.55 : 0.4) ? 0.85 : 7));
      else if (a.type === 'handReach' || a.type === 'tipHigh' || a.type === 'kickSave' || a.type === 'parry') p.vel.multiplyScalar(1 - dt * (a.t < 0.2 ? 1.8 : 6.5));
      else if (a.type === 'skill') {
        const d = a.dir!;
        const sp = 4.8;
        p.vel.x += ((d.x || Math.sin(p.yaw)) * sp - p.vel.x) * dt * 8;
        p.vel.z += ((d.y || Math.cos(p.yaw)) * sp - p.vel.z) * dt * 8;
      } else p.vel.multiplyScalar(1 - dt * (a.air ? 2.5 : 6));
      if (a.type === 'tackle' && a.t < 0.19) {
        const sp = a.lunge ?? 5;
        p.vel.set(Math.sin(p.yaw) * sp, 0, Math.cos(p.yaw) * sp);
      }
      if (!a.done && a.t >= a.contact) {
        a.done = true;
        if (['pass', 'through', 'lob', 'shot', 'finesse', 'throwin'].includes(a.type)) this.doKick(p, a);
      }
      if (a.type === 'tackle' || a.type === 'slide') this.tackleCheck(p, a);
      if (a.t >= a.dur) {
        p.action = null;
        p.char.stopClip();
        p.char.expression = 'focus';
      }
    } else if (!p.celebrating) {
      const tx = mag > 0.05 ? (mx / (Math.hypot(mx, mz) || 1)) * max * mag : 0;
      const tz = mag > 0.05 ? (mz / (Math.hypot(mx, mz) || 1)) * max * mag : 0;
      const acc = mag > 0.05 ? (this.isHuman(p) ? 34 : 24) : 30;
      const dx = tx - p.vel.x, dz = tz - p.vel.z;
      const dl = Math.hypot(dx, dz);
      const stp = Math.min(dl, acc * dt);
      if (dl > 1e-5) { p.vel.x += (dx / dl) * stp; p.vel.z += (dz / dl) * stp; }
    }
    p.pos.x += p.vel.x * dt;
    p.pos.z += p.vel.z * dt;
    p.pos.x = THREE.MathUtils.clamp(p.pos.x, -HL - 2.5, HL + 2.5);
    p.pos.z = THREE.MathUtils.clamp(p.pos.z, -HW - 1.5, HW + 1.5);
    // facing
    const speed = Math.hypot(p.vel.x, p.vel.z);
    let want = p.yaw;
    if (!a || a.type === 'skill') {
      if (p.face !== null) want = p.face;
      else if (speed > 0.6) want = Math.atan2(p.vel.x, p.vel.z);
      else if (!p.celebrating) want = Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
    }
    const df = angDiff(want, p.yaw);
    const turn = Math.sign(df) * Math.min(Math.abs(df), (this.isHuman(p) ? 16 : 11) * dt);
    p.yaw += turn;
    p.turnRate += (turn / dt - p.turnRate) * Math.min(1, dt * 10);
  }

  private separate() {
    for (let i = 0; i < this.players.length; i++)
      for (let j = i + 1; j < this.players.length; j++) {
        const a = this.players[i], b = this.players[j];
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.85 || d < 1e-4) continue;
        const push = (0.85 - d) * 0.5;
        const nx = dx / d, nz = dz / d;
        const wa = a.dashT > 0 ? 0 : a.hero.bulk < b.hero.bulk ? 1.2 : 0.8;
        a.pos.x -= nx * push * wa; a.pos.z -= nz * push * wa;
        b.pos.x += nx * push * (2 - wa); b.pos.z += nz * push * (2 - wa);
      }
  }

  private tackleCheck(p: Player, a: Action) {
    const slide = a.type === 'slide';
    if (a.t < 0.08 || a.t > (slide ? 0.6 : 0.27) || a.power < 0 || this.phase !== 'play') return;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const reach = slide ? 0.95 : 0.7;
    const foot = v.set(p.pos.x + fx * reach, 0, p.pos.z + fz * reach);
    const victim = this.owner && this.owner.team !== p.team ? this.owner : null;
    const ballHit = dist2(foot, this.ball.pos) < (slide ? 1.15 : 0.95) && this.ball.pos.y < 1 && !this.keeperHold;
    if (ballHit && !(victim && victim.dashT > 0) && !(victim?.action?.type === 'skill' && victim.action.t < 0.35 && Math.random() < 0.85)) {
      a.power = -1; // resolved
      const sp = slide ? 9 : 3.5;
      this.ball.vel.set(fx * sp, slide ? 2 : 0.6, fz * sp);
      this.touch(p);
      this.owner = slide ? null : p;
      p.stats.tackles++;
      this.gain(p.team, 13);
      const hitVictim = victim && Math.min(dist2(foot, victim.pos), dist2(p.pos, victim.pos)) < (slide ? 0.92 : 0.78) ? victim : null;
      if (hitVictim) this.knockDown(hitVictim, p.yaw, slide);
      this.emit({ type: 'tackle', player: p, victim: hitVictim, pos: this.ball.pos.clone(), slide });
      return;
    }
    const body = this.players.find((o) => o.team !== p.team && !o.keeper && o.dashT <= 0 && dist2(foot, o.pos) < 0.65);
    if (slide && body && body.action?.type !== 'fall') {
      a.power = -1;
      this.knockDown(body, p.yaw, true);
      this.emit({ type: 'tackle', player: p, victim: body, pos: body.pos.clone(), slide });
      // light fouls: only a slide from behind on the carrier
      const behind = Math.cos(angDiff(p.yaw, body.yaw)) > 0.6;
      if (behind && body === victim) this.setRestart('free', body.team, body.pos);
    }
  }

  private control(dt: number) {
    const b = this.ball;
    if (b.pos.y > 1.35) { if (this.owner && dist2(this.owner.pos, b.pos) > 2) this.owner = null; this.blockBody(); return; }
    let best: Player | null = null, bd = 1e9;
    for (const p of this.players) {
      if (p.lock > 0 || (p.action && !['pass', 'through', 'lob', 'shot', 'finesse', 'skill'].includes(p.action.type))) continue;
      let d = dist2(p.pos, b.pos);
      if (p === this.owner) d -= 0.35;
      if (d < bd) { bd = d; best = p; }
    }
    const rel = best ? w.copy(b.vel).sub(best.vel).length() : 0;
    const radius = best === this.owner ? 1.85 : best === this.passTarget ? 0.78 : 0.72;
    if (best && bd < radius) {
      if (this.owner !== best) {
        if (rel > (best === this.passTarget ? 30 : 17)) { this.blockBody(); return; }
        // realistic first touch: cushion velocity where the ball actually arrived (no teleport snap)
        b.vel.set(best.vel.x, 0, best.vel.z);
        b.pos.y = Math.min(b.pos.y, BR + 0.12);
        b.spin.set(0, 0, 0);
        this.owner = best;
        this.shotLive = null;
        this.touch(best);
        if (best === this.passTarget) this.passTarget = null;
        if (this.isHuman(best) && !best.keeper) this.controlled = best;
      }
      if (!best.action || best.action.type === 'skill') this.dribble(best, dt);
      else {
        // lock the ball tightly at the striking foot during windup
        const fx = Math.sin(best.yaw), fz = Math.cos(best.yaw);
        const tx = best.pos.x + fx * 0.52;
        const tz = best.pos.z + fz * 0.52;
        const k = 1 - Math.exp(-26 * dt);
        b.pos.x = THREE.MathUtils.lerp(b.pos.x, tx, k);
        b.pos.z = THREE.MathUtils.lerp(b.pos.z, tz, k);
        b.pos.y = BR;
        b.vel.set(best.vel.x, 0, best.vel.z);
        b.spin.set(0, 0, 0);
      }
    } else {
      this.owner = null;
      this.blockBody();
    }
  }

  /** two-state dribble: tightly damped stride-synced control pocket on the foot */
  private dribble(p: Player, dt: number) {
    const b = this.ball;
    const speed = Math.hypot(p.vel.x, p.vel.z);
    const moving = speed > 0.35;
    // bias toward facing yaw so turns immediately bring the ball around with the boot
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const rx = -fz, rz = fx; // right perpendicular for subtle dominant-foot offset
    const strideBob = moving ? Math.sin(this.clock * (p.sprint ? 12 : 8.5)) * (p.sprint ? 0.1 : 0.06) : 0;
    const lead = moving ? (p.dashT > 0 ? 0.68 : p.sprint ? 0.62 : 0.5) + strideBob : 0.44;
    const side = moving ? Math.sin(this.clock * 4.25) * 0.06 : 0.1;

    const tx = p.pos.x + fx * lead + rx * side;
    const tz = p.pos.z + fz * lead + rz * side;

    // critically damped pull keeps the ball glued on sharp cuts, stops, and sprints
    const gap = Math.hypot(b.pos.x - tx, b.pos.z - tz);
    const stiffness = gap > 0.45 ? 16 : p.dashT > 0 ? 28 : p.sprint ? 22 : 28;
    const k = 1 - Math.exp(-stiffness * dt);
    b.pos.x = THREE.MathUtils.lerp(b.pos.x, tx, k);
    b.pos.z = THREE.MathUtils.lerp(b.pos.z, tz, k);

    // clamp maximum drift once seated in the foot pocket so it never escapes mid-stride
    const maxDrift = gap > 0.65 ? gap : p.sprint ? 0.42 : 0.28;
    const dx = b.pos.x - tx, dz = b.pos.z - tz;
    const drift = Math.hypot(dx, dz);
    if (drift > maxDrift) {
      b.pos.x = tx + (dx / drift) * maxDrift;
      b.pos.z = tz + (dz / drift) * maxDrift;
    }

    b.pos.y = BR;
    b.vel.set(p.vel.x, 0, p.vel.z);
    b.spin.set(0, 0, 0);

    // subtle periodic touch SFX/stats while moving
    if (moving && p.touchCd <= 0) {
      p.touchCd = p.sprint ? 0.26 : 0.34;
      this.touch(p);
    }
  }

  private blockBody() {
    const b = this.ball;
    const sp = b.vel.length();
    if (sp < 8 || this.shotLive?.super) return;
    for (const p of this.players) {
      if (p.keeper || p.lock > 0 || p === this.lastTouch) continue;
      const h = p.hero.height;
      if (b.pos.y > h || dist2(p.pos, b.pos) > 0.45) continue;
      const nx = b.pos.x - p.pos.x, nz = b.pos.z - p.pos.z;
      const L = Math.hypot(nx, nz) || 1;
      const vn = (b.vel.x * nx + b.vel.z * nz) / L;
      if (vn >= 0) continue;
      b.vel.x -= (1.5 * vn * nx) / L;
      b.vel.z -= (1.5 * vn * nz) / L;
      b.vel.multiplyScalar(0.45);
      this.touch(p);
      this.shotLive = null;
      p.lock = 0.2;
      this.emit({ type: 'kick', power: 0.3, pos: b.pos.clone(), kind: 'pass', player: p });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Goalkeepers                                                       */
  /* ---------------------------------------------------------------- */
  private keeperSaves(dt: number) {
    const b = this.ball;
    for (const gk of this.players) {
      if (!gk.keeper || gk.lock > 0) continue;
      const d = this.dirOf(gk.team);
      const goalX = -d * HL;
      if (Math.abs(b.pos.x - goalX) > 9 || Math.abs(b.pos.z) > 11) continue;
      const boost = gk.superKeeperT > 0;
      const actType = gk.action?.type;
      const busy = gk.action && !(actType! in SAVE_BOX);
      if (busy) continue;
      const lx = Math.cos(gk.yaw), lz = -Math.sin(gk.yaw);
      const actClip = gk.action?.clip ?? '';
      const side = actClip.endsWith('L') ? 1 : actClip.endsWith('R') ? -1 : 0;
      const box = (SAVE_BOX[actType ?? 'none'] ?? SAVE_BOX.none)!;
      // the hitbox extends with the limb: nothing extra until the gloves are actually out
      const ramp = gk.action ? THREE.MathUtils.clamp(gk.action.t / box.out, 0, 1) : 1;
      const reach = (side !== 0 && actType === 'parry' ? 1.1 : box.reach) * ramp * (boost ? 1.55 : 1);
      // swept test: fast shots must not tunnel between two steps
      let horiz = 1e9;
      for (let k = 0; k < 3; k++) {
        const dx = b.pos.x - b.vel.x * dt * k * 0.5 - gk.pos.x, dz = b.pos.z - b.vel.z * dt * k * 0.5 - gk.pos.z;
        const lat = dx * lx + dz * lz, fwd = dx * Math.sin(gk.yaw) + dz * Math.cos(gk.yaw);
        const along = side !== 0 ? THREE.MathUtils.clamp(lat * side, 0, reach) * side : THREE.MathUtils.clamp(lat, -reach, reach);
        horiz = Math.min(horiz, Math.hypot(lat - along, fwd * 1.1));
      }
      const dx = b.pos.x - gk.pos.x, dz = b.pos.z - gk.pos.z;
      const r = ((boost ? 1.6 : 0.86) * gk.hero.height) / 1.9;
      const speed = b.vel.length();
      const incoming = b.vel.x * -d > 3;
      if (horiz > r || b.pos.y > box.hi * (boost ? 1.2 : 1) || (!boost && b.pos.y < box.lo)) continue;
      // let the limb actually get there: hold the contact while the ball is still in front of the keeper
      const ahead = dx * Math.sin(gk.yaw) + dz * Math.cos(gk.yaw);
      if (gk.action && gk.action.t < box.out * 0.75 && ahead > 0.2) continue;
      if (this.owner === gk) continue;
      if (!incoming && (speed > 9 || (this.owner && this.owner.team !== gk.team && horiz > 0.6))) continue;
      // outfield teammates' back-pass: just collect at feet
      if (this.lastTouch?.team === gk.team && speed < 16) continue;
      const shot = this.shotLive;
      const skill = this.isHuman(gk) ? 0.9 : DIFF[this.difficulty].keeper;
      let chance = skill * gk.hero.defend * (speed < 17 ? 1.1 : 1.06 - (speed - 17) / 70) * (1 - (horiz / r) * 0.25);
      if (shot?.super) chance *= boost ? 1.5 : 0.22;
      else if (shot && shot.t < 0.45) chance *= 0.45 + shot.t * 0.8; // point-blank strikes give no time to set
      if (boost) chance = Math.max(chance, 0.92);
      if (Math.random() > chance) {
        gk.lock = 0.6; // beaten
        continue;
      }
      const pos = b.pos.clone();
      gk.stats.saves++;
      this.gain(gk.team, 12);
      const act = gk.action?.type;
      const catchIt = boost || (!shot?.super && (
        act === 'catch' ? speed < 25
        : !act ? speed < 20 && Math.random() < 0.85
        : (act === 'dive' || act === 'diveLow') && speed < 19 && Math.random() < 0.4));
      const latOff = dx * lx + dz * lz;
      const hitLeft = latOff >= 0;
      if (catchIt) {
        this.keeperHold = gk;
        this.holdT = 0;
        this.owner = gk;
        if (!gk.action) {
          const low = b.pos.y < 0.75;
          this.startAction(gk, 'catch', low ? 'catchLow' : 'catch', { dur: low ? 0.85 : 0.8, contact: 9 });
        }
        if (this.isHuman(gk)) this.controlled = gk;
      } else {
        // meet the ball with whatever is making the save
        const kind = gk.action?.type;
        const limb = kind === 'kickSave' ? (side > 0 ? 'lFoot' : 'rFoot') : kind === 'tipHigh' ? 'rHand' : side > 0 ? 'lHand' : side < 0 ? 'rHand' : kind === 'parry' ? 'gloves' : null;
        if (limb && gk.action && gk.action.t > 0.08) {
          gk.char.limbOffset(limb, v);
          v.add(gk.pos);
          if (v.distanceTo(b.pos) < 1) b.pos.lerp(v, 0.6);
          b.pos.y = Math.max(BR, b.pos.y);
        }
        const sideSign = Math.sign(b.pos.z - gk.pos.z) || 1;
        const height = b.pos.y;
        b.vel.set(d * (3 + Math.random() * 5), 3 + Math.random() * 4, sideSign * (5 + Math.random() * 6));
        if (height > 1.7 && Math.random() < 0.6) b.vel.set(-d * 6, 9, sideSign * 4);
        // a catch that could not hold on becomes a punch
        if (!gk.action || gk.action.type === 'catch') {
          if (height > 1.9) this.startAction(gk, 'tipHigh', 'tipHigh', { dur: 0.8, contact: 9 });
          else if (Math.abs(latOff) > 0.55) this.startAction(gk, 'parry', hitLeft ? 'parryL' : 'parryR', { dur: 0.54, contact: 9 });
          else this.startAction(gk, 'parry', 'parry', { dur: 0.58, contact: 9 });
        }
        gk.lock = 0.5;
        this.owner = null;
      }
      this.touch(gk);
      this.passTarget = null;
      this.shotLive = null;
      this.emit({ type: 'save', keeper: gk, pos, catch: catchIt });
    }
  }

  private holdBall(dt: number) {
    const gk = this.keeperHold!;
    this.holdT += dt;
    const fx = Math.sin(gk.yaw), fz = Math.cos(gk.yaw);
    // the ball lives between the gloves (lead glove while stretched out)
    const act = gk.action;
    const stretched = act && (((act.type === 'dive' || act.type === 'diveLow') && act.t < 0.9) || (act.type === 'handReach' && act.t < 0.4));
    gk.char.limbOffset(stretched ? (act.clip.endsWith('L') ? 'lHand' : 'rHand') : 'gloves', v);
    v.add(gk.pos);
    v.x += fx * 0.1;
    v.z += fz * 0.1;
    v.y = Math.max(BR, v.y);
    this.ball.pos.lerp(v, this.holdT < 0.1 ? Math.min(1, dt * 22) : 1);
    this.ball.vel.set(0, 0, 0);
    this.ball.spin.set(0, 0, 0);
    if (!gk.action) gk.face = Math.atan2(this.dirOf(gk.team), 0);
    const auto = this.isHuman(gk) ? 4 : 1.4;
    if (this.holdT > auto && this.canAct(gk)) {
      gk.action = null;
      this.releaseKeeper(gk, { type: Math.random() < 0.5 ? 'pass' : 'lob', power: 0.4, dir: new THREE.Vector2(this.dirOf(gk.team), Math.random() - 0.5), age: 0 });
    }
  }

  private holdRestart() {
    const r = this.restart!;
    const p = r.taker;
    if (r.kind === 'throw' && !p.action?.done) this.ball.pos.set(p.pos.x + Math.sin(p.yaw) * 0.05, p.hero.height + 0.22, p.pos.z + Math.cos(p.yaw) * 0.05);
    else this.ball.pos.copy(r.spot);
    this.ball.vel.set(0, 0, 0);
    this.ball.spin.set(0, 0, 0);
    this.owner = p;
    if (!p.action) {
      const cx = r.kind === 'corner' ? Math.sign(r.spot.x) * (HL - 8) : r.spot.x + this.dirOf(r.team) * 8;
      p.yaw = Math.atan2(cx - p.pos.x, -p.pos.z);
    }
    const auto = this.isHuman(p) ? 4.5 : 1.3;
    if (this.phaseT > auto && !p.action) {
      const dir = new THREE.Vector2(Math.sin(p.yaw), Math.cos(p.yaw));
      this.command(p, { type: r.kind === 'corner' ? 'lob' : 'pass', power: 0.4, dir, age: 0 });
    }
  }

  setRestart(kind: 'throw' | 'corner' | 'goalkick' | 'free', team: 0 | 1, at: THREE.Vector3) {
    const spot = at.clone();
    spot.y = BR;
    let taker: Player;
    if (kind === 'goalkick') taker = this.keeperOf(team);
    else
      taker = this.team(team).filter((p) => !p.keeper).sort((a, b) => dist2(a.pos, spot) - dist2(b.pos, spot))[0];
    this.restart = { kind, team, spot, taker };
    this.phase = 'restart';
    this.phaseT = 0;
    this.keeperHold = null;
    this.shotLive = null;
    this.passTarget = null;
    this.owner = taker;
    taker.action = null;
    taker.char.stopClip(0.05);
    taker.vel.set(0, 0, 0);
    const inward = kind === 'throw' ? 0 : kind === 'corner' ? -Math.sign(spot.x) : 0;
    taker.pos.set(spot.x - inward * 0.2 - (kind === 'goalkick' ? Math.sign(spot.x) * -0.7 : 0), 0, spot.z - (kind === 'throw' ? 0 : 0.2));
    this.ball.pos.copy(spot);
    this.ball.vel.set(0, 0, 0);
    if (this.humanTeam === team) this.controlled = taker;
    this.lastTouch = taker;
    this.emit({ type: 'whistle', kind: 'short' });
    this.emit({ type: 'banner', text: kind === 'throw' ? 'THROW-IN' : kind === 'corner' ? 'CORNER' : kind === 'free' ? 'FREE KICK' : 'GOAL KICK' });
    if (kind === 'corner') {
      // crash the box
      let i = 0;
      for (const p of this.players) if (!p.keeper && p !== taker) { p.ai.target.set(Math.sign(spot.x) * (HL - 4 - (i % 3) * 2), 0, ((i % 4) - 1.5) * 2.4); i++; }
    }
  }

  private bounds() {
    const b = this.ball.pos;
    const sx = Math.sign(b.x);
    if (Math.abs(b.x) > HL + BR) {
      if (Math.abs(b.z) < GW && b.y < GH) return this.goal(sx);
      const defending = (this.dirOf(0) === -sx ? 0 : 1) as 0 | 1;
      const last = this.lastTouch?.team ?? defending;
      if (this.shotLive) this.emit({ type: 'chance', team: this.shotLive.team as 0 | 1 });
      if (last === defending) this.setRestart('corner', (1 - defending) as 0 | 1, v.set(sx * (HL - 0.3), BR, (Math.sign(b.z) || 1) * (HW - 0.3)));
      else this.setRestart('goalkick', defending, v.set(sx * (HL - 4), BR, (Math.sign(b.z) || 1) * 2.5));
    } else if (Math.abs(b.z) > HW + BR) {
      const last = this.lastTouch?.team ?? 0;
      this.setRestart('throw', (1 - last) as 0 | 1, v.set(THREE.MathUtils.clamp(b.x, -HL + 1, HL - 1), BR, Math.sign(b.z) * HW));
    }
  }

  private goal(sx: number) {
    const team = (this.dirOf(0) === sx ? 0 : 1) as 0 | 1;
    this.score[team]++;
    let scorer = this.lastTouch;
    let own = false;
    if (scorer && scorer.team !== team) {
      // deflection off the keeper still counts for the shooter
      if (this.prevTouch?.team === team && scorer.keeper) scorer = this.prevTouch;
      else own = true;
    }
    if (scorer && !own) {
      scorer.stats.goals++;
      if (this.prevTouch && this.prevTouch !== scorer && this.prevTouch.team === team) this.prevTouch.stats.assists++;
    }
    this.phase = 'goal';
    this.phaseT = 0;
    this.shotLive = null;
    this.owner = null;
    this.keeperHold = null;
    this.buffer = null;
    this.emit({ type: 'goal', team, scorer, own });
    this.kickoffTeam = (1 - team) as 0 | 1;
  }

  /** engine calls this once the celebration + replay are done */
  afterGoal() {
    if (this.golden) this.finish();
    else this.setupKickoff(this.kickoffTeam);
  }

  playerOfMatch() {
    const rate = (p: Player) =>
      6 + p.stats.goals * 1.6 + p.stats.assists * 0.9 + p.stats.saves * 0.45 + p.stats.tackles * 0.25 + p.stats.onTarget * 0.2 + p.stats.passOk * 0.07 + (this.score[p.team] > this.score[1 - p.team] ? 0.5 : 0);
    const best = [...this.players].sort((a, b) => rate(b) - rate(a))[0];
    return { player: best, rating: Math.min(10, rate(best)) };
  }

  get heightOfGoal() {
    return GH;
  }
}
