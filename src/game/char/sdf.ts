/** Tiny SDF modeller + surface nets mesher: continuous, gap-free anatomy. */
export type V3 = [number, number, number];

export interface Prim {
  bone: number;
  group: number; // prims in same group blend softly
  k: number; // blend radius
  min: V3;
  max: V3;
  d: (x: number, y: number, z: number) => number;
}

/** Tapered capsule, optionally squashed in z (flat = depth/width ratio). */
export function cone(bone: number, group: number, a: V3, b: V3, r1: number, r2: number, k = 0.02, flat = 1): Prim {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = (b[2] - a[2]) / flat;
  const l2 = bx * bx + by * by + bz * bz;
  const R = Math.max(r1, r2);
  return {
    bone, group, k,
    min: [Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.min(a[2], b[2]) - R],
    max: [Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, Math.max(a[2], b[2]) + R],
    d(x, y, z) {
      const px = x - a[0], py = y - a[1], pz = (z - a[2]) / flat;
      let t = (px * bx + py * by + pz * bz) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
      return (Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * t)) * Math.min(flat, 1);
    },
  };
}

export function ellipsoid(bone: number, group: number, c: V3, r: V3, k = 0.02): Prim {
  return {
    bone, group, k,
    min: [c[0] - r[0], c[1] - r[1], c[2] - r[2]],
    max: [c[0] + r[0], c[1] + r[1], c[2] + r[2]],
    d(x, y, z) {
      const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
      const k0 = Math.sqrt(px * px + py * py + pz * pz);
      const qx = px / r[0], qy = py / r[1], qz = pz / r[2];
      const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
      return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(r[0], r[1], r[2]);
    },
  };
}

function smin(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export interface SDFMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
}

/** Groups are blended internally, then joined with a tighter blend. */
export function meshSDF(prims: Prim[], cell: number, groupK = 0.012): SDFMesh {
  const min: V3 = [1e9, 1e9, 1e9], max: V3 = [-1e9, -1e9, -1e9];
  for (const p of prims)
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p.min[i]);
      max[i] = Math.max(max[i], p.max[i]);
    }
  const pad = cell * 3;
  for (let i = 0; i < 3; i++) { min[i] -= pad; max[i] += pad; }
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1;
  const ny = Math.ceil((max[1] - min[1]) / cell) + 1;
  const nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const N = nx * ny * nz;
  const groups = [...new Set(prims.map((p) => p.group))];
  const field = new Float32Array(N).fill(1);
  const tmp = new Float32Array(N);
  for (const g of groups) {
    tmp.fill(1);
    for (const p of prims) {
      if (p.group !== g) continue;
      const m = p.k + cell * 2;
      const x0 = Math.max(0, Math.floor((p.min[0] - m - min[0]) / cell)), x1 = Math.min(nx - 1, Math.ceil((p.max[0] + m - min[0]) / cell));
      const y0 = Math.max(0, Math.floor((p.min[1] - m - min[1]) / cell)), y1 = Math.min(ny - 1, Math.ceil((p.max[1] + m - min[1]) / cell));
      const z0 = Math.max(0, Math.floor((p.min[2] - m - min[2]) / cell)), z1 = Math.min(nz - 1, Math.ceil((p.max[2] + m - min[2]) / cell));
      for (let z = z0; z <= z1; z++)
        for (let y = y0; y <= y1; y++) {
          let o = (z * ny + y) * nx + x0;
          for (let x = x0; x <= x1; x++, o++) {
            const d = p.d(min[0] + x * cell, min[1] + y * cell, min[2] + z * cell);
            tmp[o] = smin(tmp[o], d, p.k);
          }
        }
    }
    for (let i = 0; i < N; i++) if (tmp[i] < 0.5) field[i] = smin(field[i], tmp[i], groupK);
  }

  // surface nets
  const vid = new Int32Array(N).fill(-1);
  const pos: number[] = [];
  const corner = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const o = (z * ny + y) * nx + x;
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          v[c] = field[o + corner[c]];
          if (v[c] < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, b] of EDGES) {
          if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
          const t = v[a] / (v[a] - v[b]);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        vid[o] = pos.length / 3;
        pos.push(min[0] + (x + sx / n) * cell, min[1] + (y + sy / n) * cell, min[2] + (z + sz / n) * cell);
      }
  const idx: number[] = [];
  const stride = [1, nx, nx * ny];
  for (let z = 1; z < nz - 1; z++)
    for (let y = 1; y < ny - 1; y++)
      for (let x = 1; x < nx - 1; x++) {
        const o = (z * ny + y) * nx + x;
        const inside = field[o] < 0;
        for (let axis = 0; axis < 3; axis++) {
          if (inside === field[o + stride[axis]] < 0) continue;
          const u = stride[(axis + 1) % 3], w = stride[(axis + 2) % 3];
          const a = vid[o], b = vid[o - u], c = vid[o - u - w], d = vid[o - w];
          if (a < 0 || b < 0 || c < 0 || d < 0) continue;
          if (inside) idx.push(a, b, c, a, c, d);
          else idx.push(a, c, b, a, d, c);
        }
      }

  // smooth normals from the field gradient
  const sample = (px: number, py: number, pz: number) => {
    const fx = (px - min[0]) / cell, fy = (py - min[1]) / cell, fz = (pz - min[2]) / cell;
    const x = Math.floor(fx), y = Math.floor(fy), z = Math.floor(fz);
    const tx = fx - x, ty = fy - y, tz = fz - z;
    const o = (z * ny + y) * nx + x;
    const L = (a: number, b: number, t: number) => a + (b - a) * t;
    const f = (i: number) => Math.min(field[o + corner[i]], cell * 3);
    return L(L(L(f(0), f(1), tx), L(f(2), f(3), tx), ty), L(L(f(4), f(5), tx), L(f(6), f(7), tx), ty), tz);
  };
  const nrm = new Float32Array(pos.length);
  const e = cell * 0.9;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const gx = sample(x + e, y, z) - sample(x - e, y, z);
    const gy = sample(x, y + e, z) - sample(x, y - e, z);
    const gz = sample(x, y, z + e) - sample(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    nrm[i] = gx / l; nrm[i + 1] = gy / l; nrm[i + 2] = gz / l;
  }
  return { positions: new Float32Array(pos), normals: nrm, indices: new Uint32Array(idx) };
}
