import * as THREE from 'three';

export const HL = 26; // half length
export const HW = 17; // half width
export const GW = 3.6; // goal half width
export const GH = 2.55;
export const GD = 1.9;
/** the back netting slopes: deepest on the turf, shallower under the roof */
export const GD_TOP = 1.35;
export const netDepth = (y: number) => GD - (GD - GD_TOP) * Math.min(1, Math.max(0, y / GH));
export const BR = 0.155;
export const G = 14; // arcade gravity
export const ROLL = 3.2;

export interface BallEvent { type: 'bounce' | 'post' | 'net'; speed: number; pos: THREE.Vector3 }

export class Ball {
  pos = new THREE.Vector3(0, BR, 0);
  vel = new THREE.Vector3();
  spin = new THREE.Vector3();
  events: BallEvent[] = [];
  quat = new THREE.Quaternion();
  private prev = new THREE.Vector3();
  private axis = new THREE.Vector3();
  private roll = new THREE.Quaternion();

  reset(x = 0, z = 0) {
    this.pos.set(x, BR, z);
    this.vel.set(0, 0, 0);
    this.spin.set(0, 0, 0);
  }

  step(dt: number) {
    const sub = 4;
    const h = dt / sub;
    for (let i = 0; i < sub; i++) this.sub(h);
    // visual rotation from travel
    const v = this.vel;
    const sp = Math.hypot(v.x, v.z);
    if (sp > 0.05) {
      this.axis.set(v.z, 0, -v.x).normalize();
      this.quat.premultiply(this.roll.setFromAxisAngle(this.axis, (sp * dt) / BR * 0.55));
    }
  }

  private sub(h: number) {
    const p = this.pos, v = this.vel, s = this.spin;
    this.prev.copy(p);
    const grounded = p.y <= BR + 0.005 && Math.abs(v.y) < 0.4;
    if (grounded) {
      p.y = BR;
      v.y = 0;
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0) {
        const k = Math.max(0, sp - (ROLL + sp * 0.12) * h) / sp;
        v.x *= k;
        v.z *= k;
      }
      s.multiplyScalar(1 - h * 3);
    } else {
      v.y -= G * h;
      v.multiplyScalar(1 - h * 0.12);
    }
    // Magnus
    if (s.lengthSq() > 0.01) {
      const ax = s.y * v.z - s.z * v.y;
      const ay = s.z * v.x - s.x * v.z;
      const az = s.x * v.y - s.y * v.x;
      v.x += ax * h * 0.11;
      v.y += ay * h * 0.11;
      v.z += az * h * 0.11;
      s.multiplyScalar(1 - h * 0.5);
    }
    p.addScaledVector(v, h);
    if (p.y < BR) {
      p.y = BR;
      if (v.y < -1.4) {
        this.events.push({ type: 'bounce', speed: -v.y, pos: p.clone() });
        v.y = -v.y * 0.56;
        v.x *= 0.86;
        v.z *= 0.86;
      } else v.y = 0;
    }
    this.goalFrame();
  }

  private goalFrame() {
    const p = this.pos, v = this.vel;
    const sx = Math.sign(p.x) || 1;
    const ax = p.x * sx;
    if (ax < HL - 1) return;
    const R = 0.075 + BR;
    const hit = (nx: number, ny: number, nz: number, depth: number) => {
      p.x += nx * depth; p.y += ny * depth; p.z += nz * depth;
      const vn = v.x * nx + v.y * ny + v.z * nz;
      if (vn < 0) {
        v.x -= 1.65 * vn * nx; v.y -= 1.65 * vn * ny; v.z -= 1.65 * vn * nz;
        if (-vn > 2) this.events.push({ type: 'post', speed: -vn, pos: p.clone() });
      }
    };
    // uprights
    for (const pz of [-GW, GW]) {
      const dx = p.x - sx * HL, dz = p.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < R && p.y < GH + 0.1 && d > 1e-4) hit(dx / d, 0, dz / d, R - d);
    }
    // crossbar
    {
      const dx = p.x - sx * HL, dy = p.y - GH;
      const d = Math.hypot(dx, dy);
      if (d < R && Math.abs(p.z) < GW && d > 1e-4) hit(dx / d, dy / d, 0, R - d);
    }
    // netting
    const prevIn = this.prev.x * sx > HL && Math.abs(this.prev.z) < GW && this.prev.y < GH;
    if (prevIn && ax > HL) {
      const soft = () => {
        const sp = v.length();
        if (sp > 2.5) this.events.push({ type: 'net', speed: sp, pos: p.clone() });
        v.multiplyScalar(0.22);
        this.spin.set(0, 0, 0);
      };
      const back = HL + netDepth(p.y) - BR;
      if (ax > back) { p.x = sx * back; if (v.x * sx > 0) { v.x = -v.x * 0.5; soft(); } }
      if (Math.abs(p.z) > GW - BR) { p.z = Math.sign(p.z) * (GW - BR); v.z = -v.z * 0.5; soft(); }
      if (p.y > GH - BR) { p.y = GH - BR; if (v.y > 0) { v.y = -v.y * 0.4; soft(); } }
    } else if (ax > HL && ax < HL + netDepth(p.y)) {
      // outside of the net
      if (Math.abs(p.z) < GW + BR && Math.abs(this.prev.z) >= GW && p.y < GH) { p.z = Math.sign(this.prev.z) * (GW + BR); v.z *= -0.2; v.x *= 0.4; }
      if (Math.abs(p.z) < GW && p.y < GH + BR && this.prev.y >= GH) { p.y = GH + BR; v.y = Math.abs(v.y) * 0.3; v.x *= 0.6; }
    }
  }

  /** forward-simulate (without spin noise) to find position after t seconds */
  predict(t: number, out = new THREE.Vector3()) {
    let { x, y, z } = this.pos;
    let vx = this.vel.x, vy = this.vel.y, vz = this.vel.z;
    const s = this.spin;
    const h = 1 / 30;
    for (let e = 0; e < t; e += h) {
      if (y <= BR + 0.01 && Math.abs(vy) < 0.4) {
        const sp = Math.hypot(vx, vz);
        const k = sp > 0 ? Math.max(0, sp - (ROLL + sp * 0.12) * h) / sp : 0;
        vx *= k; vz *= k; vy = 0;
      } else {
        vy -= G * h;
        const drag = 1 - h * 0.12;
        vx *= drag; vy *= drag; vz *= drag;
      }
      const ax = s.y * vz - s.z * vy, az = s.x * vy - s.y * vx;
      vx += ax * h * 0.11; vz += az * h * 0.11;
      x += vx * h; y += vy * h; z += vz * h;
      if (y < BR) { y = BR; vy = -vy * 0.56; if (vy < 1) vy = 0; }
    }
    return out.set(x, y, z);
  }
}
