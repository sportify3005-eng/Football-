import * as THREE from 'three';
import { BR, GW, HL, HW } from './ball';
import { angDiff, DIFF, dist2, Match, Player } from './match';

const v = new THREE.Vector3(), w = new THREE.Vector3();
const V2 = (x: number, y: number) => new THREE.Vector2(x, y);

function steer(p: Player, t: THREE.Vector3, sprint = false, arrive = 0.5) {
  const dx = t.x - p.pos.x, dz = t.z - p.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < arrive * 0.5) p.want.set(0, 0);
  else {
    const m = Math.min(1, d / (arrive * 3));
    p.want.set((dx / d) * m, (dz / d) * m);
  }
  p.sprint = sprint && d > 2.5;
}

/** earliest point where p can meet the ball */
function intercept(m: Match, p: Player, out: THREE.Vector3) {
  for (let t = 0; t < 2.2; t += 0.15) {
    m.ball.predict(t, out);
    if (dist2(p.pos, out) / 7.2 <= t && out.y < 1.6) return t;
  }
  m.ball.predict(1.4, out);
  return 2.2;
}

function laneClear(m: Match, from: THREE.Vector3, to: THREE.Vector3, team: number) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const L2 = dx * dx + dz * dz || 1;
  let worst = 9;
  for (const o of m.players) {
    if (o.team === team) continue;
    const t = THREE.MathUtils.clamp(((o.pos.x - from.x) * dx + (o.pos.z - from.z) * dz) / L2, 0, 1);
    if (t < 0.08) continue;
    worst = Math.min(worst, Math.hypot(from.x + dx * t - o.pos.x, from.z + dz * t - o.pos.z));
  }
  return worst;
}

function withBall(m: Match, p: Player, dt: number) {
  const diff = DIFF[p.team === m.humanTeam ? 1 : m.difficulty];
  const d = m.dirOf(p.team);
  const goal = v.set(d * HL, 0, 0);
  const gd = dist2(p.pos, goal);
  let near: Player | null = null, nd = 99;
  for (const o of m.players) if (o.team !== p.team && dist2(o.pos, p.pos) < nd) { nd = dist2(o.pos, p.pos); near = o; }

  p.ai.t -= dt;
  if (p.ai.t <= 0) {
    p.ai.t = diff.decide * (0.6 + Math.random() * 0.8);
    if (m.canSuper(p) && (p.hero.ability.kind !== 'shot' || gd < 22) && Math.random() < 0.5) {
      m.command(p, { type: 'super', power: 1, dir: V2(d, 0), age: 0 });
      return;
    }
    const angleOk = Math.abs(p.pos.z) < GW + gd * 0.75;
    const lane = laneClear(m, p.pos, w.set(d * HL, 0, -Math.sign(m.keeperOf(1 - p.team).pos.z || 1) * (GW - 1)), p.team);
    if (gd < 17 && angleOk && (lane > 1.0 || gd < 9) && Math.random() < (gd < 11 ? 0.9 : 0.45)) {
      m.command(p, { type: Math.abs(p.pos.z) > 4 && Math.random() < 0.6 ? 'finesse' : 'shot', power: 0.45 + Math.random() * 0.45, dir: V2(d, 0), age: 0 });
      return;
    }
    // pass options
    let best: Player | null = null, bs = 0.4 + (nd < 2.6 ? -1.4 : 0);
    for (const q of m.players) {
      if (q.team !== p.team || q === p || q.keeper) continue;
      const adv = ((q.pos.x - p.pos.x) * d) / 10;
      let openness = 9;
      for (const o of m.players) if (o.team !== p.team) openness = Math.min(openness, dist2(o.pos, q.pos));
      const s = adv * 1.1 + Math.min(openness, 6) * 0.22 + Math.min(laneClear(m, p.pos, q.pos, p.team), 3) * 0.35 - 1.3 - Math.abs(dist2(p.pos, q.pos) - 11) * 0.05 + Math.random() * 0.4;
      if (s > bs) { bs = s; best = q; }
    }
    // holding it too long is boring; release after a while
    if (best && (nd < 3.2 || Math.random() < 0.35)) {
      const dir = V2(best.pos.x - p.pos.x, best.pos.z - p.pos.z).normalize();
      const L = dist2(p.pos, best.pos);
      const lane2 = laneClear(m, p.pos, best.pos, p.team);
      const type = lane2 < 1.1 && L > 9 ? 'lob' : (best.pos.x - p.pos.x) * d > 3 && best.vel.x * d > 2 ? 'through' : 'pass';
      m.command(p, { type, power: 0.35, dir, age: 0 });
      return;
    }
    if (near && nd < 2.2 && Math.random() < 0.25 + p.hero.tech * 0.15) {
      const side = angDiff(Math.atan2(near.pos.x - p.pos.x, near.pos.z - p.pos.z), p.yaw) > 0 ? -1 : 1;
      const a = p.yaw + side * 0.9;
      m.command(p, { type: 'skill', power: 0.5, dir: V2(Math.sin(a), Math.cos(a)), age: 0 });
      return;
    }
  }
  // dribble toward goal, veering away from opponents
  let tx = d * (HL - 6) - p.pos.x, tz = -p.pos.z * 0.6;
  const L = Math.hypot(tx, tz) || 1;
  tx /= L; tz /= L;
  for (const o of m.players) {
    if (o.team === p.team) continue;
    const dd = dist2(o.pos, p.pos);
    if (dd < 4.5 && (o.pos.x - p.pos.x) * d > -1) {
      const k = ((4.5 - dd) / 4.5) * 1.3;
      tx += ((p.pos.x - o.pos.x) / dd) * k;
      tz += ((p.pos.z - o.pos.z) / dd) * k * 1.8;
    }
  }
  if (Math.abs(p.pos.z) > HW - 3) tz -= Math.sign(p.pos.z) * 1.2;
  const n = Math.hypot(tx, tz) || 1;
  p.want.set(tx / n, tz / n);
  p.sprint = nd > 3.5 && p.stamina > 0.35;
}

function keeperThink(m: Match, gk: Player, dt: number) {
  const d = m.dirOf(gk.team);
  const goalX = -d * HL;
  const b = m.ball;
  const diff = DIFF[gk.team === m.humanTeam ? 1 : m.difficulty];
  gk.face = null;
  if (m.keeperHold === gk) {
    if (!gk.action) gk.want.set(d * 0.4, 0);
    else gk.want.set(0, 0);
    if (Math.abs(gk.pos.x - goalX) > 6) gk.want.set(0, 0);
    gk.face = Math.atan2(d, 0);
    return;
  }
  // incoming shot?
  const toward = b.vel.x * -d;
  const ballSpeed = b.vel.length();
  if (toward > 7.5 && Math.abs(b.pos.x - goalX) < 25 && !gk.action && m.lastTouch?.team !== gk.team) {
    gk.ai.react += dt;
    if (gk.ai.react >= diff.gkReact) {
      // where does it cross our plane?
      const t = Math.max(0, (gk.pos.x - b.pos.x) / b.vel.x);
      if (t < 0.78) {
        b.predict(t, w);
        if (Math.abs(w.z) < GW + 0.9 && w.y < 3.35) {
          gk.yaw = Math.atan2(d, 0);
          const lx = Math.cos(gk.yaw), lz = -Math.sin(gk.yaw);
          const off = (w.x - gk.pos.x) * lx + (w.z - gk.pos.z) * lz;
          const absOff = Math.abs(off);
          const left = off >= 0;
          const side = left ? 1 : -1;

          // Pick FC Mobile–style athletic reaction based on lateral offset, height & shot power
          let type: 'dive' | 'diveLow' | 'handReach' | 'tipHigh' | 'kickSave' | 'catch' | 'parry';
          let clip: 'diveL' | 'diveR' | 'diveLowL' | 'diveLowR' | 'handReachL' | 'handReachR' | 'tipHigh' | 'kickSaveL' | 'kickSaveR' | 'catch' | 'catchLow' | 'parry' | 'parryL' | 'parryR';
          let dur = 0.6;
          let latSpeed = 0;

          if (absOff <= 0.65) {
            if (w.y < 0.7 && ballSpeed > 15) {
              type = 'kickSave'; clip = left ? 'kickSaveL' : 'kickSaveR'; dur = 0.48;
              latSpeed = Math.min(3.5, absOff / Math.max(0.14, t));
            } else if (w.y > 1.85) {
              type = 'tipHigh'; clip = 'tipHigh'; dur = 0.74;
              latSpeed = Math.min(3.0, absOff / Math.max(0.16, t));
            } else if (ballSpeed > 19) {
              type = 'parry'; clip = 'parry'; dur = 0.58;
            } else if (w.y < 0.95) {
              type = 'catch'; clip = 'catchLow'; dur = 0.82;
            } else {
              type = 'catch'; clip = 'catch'; dur = 0.78;
            }
          } else if (absOff <= 1.65) {
            // Within standing reach: use hand reach, side parry, kick save, or high tip instead of diving!
            latSpeed = Math.min(6.4, Math.max(1.2, absOff - 0.55) / Math.max(0.14, t)) * diff.keeper;
            if (w.y < 0.65 && ballSpeed > 14) {
              type = 'kickSave'; clip = left ? 'kickSaveL' : 'kickSaveR'; dur = 0.48;
            } else if (w.y < 0.78) {
              type = 'diveLow'; clip = left ? 'diveLowL' : 'diveLowR'; dur = 0.98;
              latSpeed = Math.min(7.5, Math.max(1.8, absOff - 0.65) / Math.max(0.15, t)) * diff.keeper;
            } else if (w.y > 1.85) {
              type = 'tipHigh'; clip = 'tipHigh'; dur = 0.74;
              latSpeed = Math.min(5.2, absOff / Math.max(0.16, t)) * diff.keeper;
            } else if (ballSpeed > 18.5) {
              type = 'parry'; clip = left ? 'parryL' : 'parryR'; dur = 0.52;
            } else {
              type = 'handReach'; clip = left ? 'handReachL' : 'handReachR'; dur = 0.52;
            }
          } else {
            // Wide corner shots: low collapsing dive or full-stretch flying dive
            latSpeed = Math.min(9.5, Math.max(2.0, absOff - 0.95) / Math.max(0.16, t)) * diff.keeper;
            if (w.y < 0.95) {
              type = 'diveLow'; clip = left ? 'diveLowL' : 'diveLowR'; dur = 0.98;
            } else {
              type = 'dive'; clip = left ? 'diveL' : 'diveR'; dur = 1.24;
            }
          }

          gk.action = { type, clip, t: 0, dur, contact: 9, done: false, power: 0 };
          gk.char.play(clip, 1, 0.05);
          gk.vel.set(lx * latSpeed * side, 0, lz * latSpeed * side);
          gk.char.expression = 'strain';
          gk.want.set(0, 0);
          return;
        }
      }
    }
  } else if (toward < 4) gk.ai.react = 0;

  if (gk.action) return;
  const bd = Math.hypot(b.pos.x - goalX, b.pos.z);
  // sweep up loose balls in the box
  const inBox = Math.abs(b.pos.x - goalX) < 7.5 && Math.abs(b.pos.z) < 7;
  if (inBox && b.vel.length() < 9 && (!m.owner || (m.owner.team !== gk.team && dist2(m.owner.pos, gk.pos) < 4))) {
    steer(gk, b.pos, true, 0.2);
    if (dist2(gk.pos, b.pos) < 0.9 && b.pos.y < 1.5 && !m.keeperHold && m.phase === 'play') {
      if (!m.owner || Math.random() < 0.06 * diff.keeper) {
        m.keeperHold = gk;
        m.holdT = 0;
        const victim = m.owner;
        m.owner = gk;
        m.lastTouch = gk;
        const low = b.pos.y < 0.85;
        gk.action = { type: 'catch', clip: low ? 'catchLow' : 'catch', t: 0, dur: low ? 0.82 : 0.78, contact: 9, done: false, power: 0 };
        gk.char.play(low ? 'catchLow' : 'catch', 1.1);
        gk.stats.saves++;
        if (victim && victim !== gk) m.knockDown(victim, gk.yaw, false);
        if (m.isHuman(gk)) m.controlled = gk;
        m.emit({ type: 'save', keeper: gk, pos: b.pos.clone(), catch: true });
      }
    }
    return;
  }
  // stand on the ball-to-goal line
  const out = THREE.MathUtils.clamp(bd * 0.14, 0.8, 3.6);
  const dx = b.pos.x - goalX, dz = b.pos.z;
  const L = Math.hypot(dx, dz) || 1;
  v.set(goalX + (dx / L) * out, 0, THREE.MathUtils.clamp((dz / L) * out * 1.5, -GW + 0.6, GW - 0.6));
  v.x = d > 0 ? Math.max(v.x, goalX + 0.7) : Math.min(v.x, goalX - 0.7);
  steer(gk, v, dist2(gk.pos, v) > 4, 0.3);
  gk.face = Math.atan2(b.pos.x - gk.pos.x, b.pos.z - gk.pos.z);
}

export function thinkAI(m: Match, dt: number) {
  const b = m.ball;
  const human = m.controlled;
  if (m.phase === 'restart' && m.restart) {
    for (const p of m.players) {
      if (p === m.restart.taker || (p === human && p.team === m.humanTeam)) continue;
      if (p.keeper) { keeperThink(m, p, dt); continue; }
      const d = m.dirOf(p.team);
      if (m.restart.kind === 'corner') {
        v.copy(p.ai.target);
        if (p.team !== m.restart.team) v.x += Math.sign(m.restart.spot.x) * 1.2, (v.z += 0.6);
      } else {
        m.home(p, v);
        v.x = THREE.MathUtils.clamp(v.x + m.restart.spot.x * 0.6, -HL + 3, HL - 3);
        v.z = v.z * 0.7 + m.restart.spot.z * 0.35;
        if (p.team === m.restart.team && p.hero.role === 'MF') v.set(m.restart.spot.x + d * 4, 0, m.restart.spot.z * 0.6);
      }
      steer(p, v, true);
    }
    return;
  }
  if (m.phase !== 'play') return;

  const owner = m.owner;
  const teamWithBall = owner ? owner.team : m.passTarget ? m.passTarget.team : -1;
  const chasers: (Player | null)[] = [null, null];
  const second: (Player | null)[] = [null, null];
  for (let t = 0; t < 2; t++) {
    const list = m.players
      .filter((p) => p.team === t && !p.keeper && p.action?.type !== 'fall')
      .map((p) => ({ p, s: dist2(p.pos, b.pos) - (p === m.passTarget ? 8 : 0) }))
      .sort((a, c) => a.s - c.s);
    chasers[t] = list[0]?.p ?? null;
    second[t] = list[1]?.p ?? null;
  }
  const marked = new Set<Player>();

  for (const p of m.players) {
    const isUser = p === human && p.team === m.humanTeam;
    if (p.keeper) { if (!isUser || m.keeperHold !== p) keeperThink(m, p, dt); continue; }
    if (isUser) continue;
    const diff = DIFF[p.team === m.humanTeam ? 1 : m.difficulty];
    p.face = null;
    p.sprint = false;
    if (p.action) continue;
    const d = m.dirOf(p.team);
    const bu = (b.pos.x * d) / HL, bw = (b.pos.z * d) / HW;

    if (owner === p) { withBall(m, p, dt); continue; }

    if (teamWithBall === p.team) {
      if (p === m.passTarget) { intercept(m, p, v); steer(p, v, true, 0.3); continue; }
      m.home(p, v);
      let u = (v.x * d) / HL, s = (v.z * d) / HW;
      u = THREE.MathUtils.clamp(u + bu * 0.6 + 0.2, -0.75, 0.82);
      s = s * 1.05 + bw * 0.18;
      // timed forward runs
      p.ai.t -= dt;
      if (p.ai.t <= 0) {
        p.ai.t = 1.2 + Math.random() * 2;
        if ((p.hero.role === 'ST' || p.hero.role === 'WG') && Math.random() < 0.6) p.ai.run = 1.5;
        p.ai.target.set((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 5);
      }
      if (p.ai.run > 0) { p.ai.run -= dt; u = Math.min(0.86, u + 0.28); }
      v.set(u * HL * d + p.ai.target.x, 0, THREE.MathUtils.clamp(s * HW * d + p.ai.target.z, -HW + 1.2, HW - 1.2));
      if (owner && dist2(v, owner.pos) < 5) v.z += (v.z > owner.pos.z ? 1 : -1) * 4;
      steer(p, v, p.ai.run > 0 || dist2(p.pos, v) > 8);
      // call for the ball when open
      if (owner && p.ai.calling <= 0 && (p.pos.x - owner.pos.x) * d > 3 && laneClear(m, owner.pos, p.pos, p.team) > 2.4 && Math.random() < dt * 0.9) p.ai.calling = 1.1;
      if (Math.hypot(p.want.x, p.want.y) < 0.2) p.face = Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
      continue;
    }

    // defending or loose ball
    if (p === chasers[p.team] || (!owner && !m.passTarget && p === second[p.team] && dist2(p.pos, b.pos) < 4)) {
      if (!owner || m.keeperHold) {
        intercept(m, p, v);
        if (m.keeperHold) v.copy(m.keeperHold.pos).x += d * -4;
        steer(p, v, true, 0.2);
      } else {
        const od = dist2(p.pos, owner.pos);
        v.copy(owner.pos).addScaledVector(owner.vel, 0.22);
        v.x -= d * (od > 3 ? 1.1 : 0.2);
        // the player's own team-mates jockey rather than stealing everything
        const press = p.team === m.humanTeam ? 0.6 : diff.press;
        if (od < 3 && Math.random() > press && p.ai.react <= 0) v.x -= d * 1.6;
        steer(p, v, od > 3.5 && press > 0.6, 0.2);
        p.face = Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
        p.ai.react = Math.max(0, p.ai.react - dt);
        const bd = dist2(p.pos, b.pos);
        if (bd < 1.6 && p.ai.react <= 0 && owner.team !== p.team) {
          p.ai.react = diff.react * 2 + 0.35;
          const rate = diff.tackle * p.hero.defend * (p.team === m.humanTeam ? 0.5 : 1);
          if (Math.random() < rate * 0.7) m.command(p, { type: 'tackle', power: 0.5, dir: V2(0, 0), age: 0 });
        } else if (bd > 2.2 && bd < 3.6 && p.ai.react <= 0 && Math.random() < dt * 0.5 * diff.tackle && p.team !== m.humanTeam) {
          p.ai.react = 1.4;
          if (Math.abs(angDiff(Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z), owner.yaw)) > 1.6) m.command(p, { type: 'slide', power: 0.5, dir: V2(0, 0), age: 0 });
        }
      }
      continue;
    }
    if (p === second[p.team]) {
      // cover: between ball and own goal
      v.set(-d * HL, BR, 0).sub(b.pos).normalize().multiplyScalar(5).add(b.pos);
    } else {
      // mark the most dangerous free opponent, goal side
      let best: Player | null = null, bs = -1e9;
      for (const o of m.players) {
        if (o.team === p.team || o.keeper || o === owner || marked.has(o)) continue;
        const s = (-o.pos.x * d) * 0.6 - dist2(o.pos, p.pos);
        if (s > bs) { bs = s; best = o; }
      }
      m.home(p, v);
      v.x = THREE.MathUtils.clamp(v.x + b.pos.x * 0.55, -HL + 4, HL - 4);
      v.z = v.z * 0.75 + b.pos.z * 0.3;
      if (best) {
        marked.add(best);
        w.copy(best.pos);
        w.x -= d * 1.4;
        w.z *= 0.9;
        v.lerp(w, 0.5 + diff.press * 0.35);
      }
    }
    steer(p, v, dist2(p.pos, v) > 6);
    if (Math.hypot(p.want.x, p.want.y) < 0.25) p.face = Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
  }
}
