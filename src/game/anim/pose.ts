/** Pose = flat channel array. All clips and gaits write into this. */
export const CH = [
  'hy', 'hx', 'hz', 'hp', 'hyaw', 'hr',
  'sp', 'sy', 'sr', 'np', 'ny',
  'las', 'laa', 'lel', 'lat',
  'ras', 'raa', 'rel', 'rat',
  'lfx', 'lfy', 'lfz', 'lfp',
  'rfx', 'rfy', 'rfz', 'rfp',
  'bp', 'br', 'by', 'byaw',
] as const;
export type Channel = (typeof CH)[number];
export const N = CH.length;
export const I = Object.fromEntries(CH.map((c, i) => [c, i])) as Record<Channel, number>;
export type Partial_ = { [k in Channel]?: number };
export type Pose = Float32Array;

export const BASE: Partial_ = {
  hy: -0.035, hp: 0.06, laa: 0.24, raa: 0.24, lel: 0.38, rel: 0.38, las: 0.02, ras: -0.02,
  lfx: 0.035, rfx: 0.035, lfz: 0.05, rfz: -0.045,
};

export function makePose(p: Partial_ = {}): Pose {
  const out = new Float32Array(N);
  for (const c of CH) out[I[c]] = p[c] ?? BASE[c] ?? 0;
  return out;
}

export function lerpPose(a: Pose, b: Pose, t: number, out: Pose) {
  for (let i = 0; i < N; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

export type Ease = 'io' | 'in' | 'out' | 'lin' | 'snap';
export type Key = [number, Partial_, Ease?];
export interface Clip {
  dur: number;
  contact: number;
  loop?: boolean;
  keys: { t: number; p: Pose; e: Ease }[];
}

function clip(keys: Key[], contact = 0, loop = false): Clip {
  return { dur: keys[keys.length - 1][0], contact, loop, keys: keys.map(([t, p, e]) => ({ t, p: makePose(p), e: e ?? 'io' })) };
}

const ease = (t: number, e: Ease) =>
  e === 'lin' ? t : e === 'in' ? t * t * t : e === 'out' ? 1 - (1 - t) ** 3 : e === 'snap' ? 1 - (1 - t) ** 5 : t * t * (3 - 2 * t);

export function sampleClip(c: Clip, time: number, out: Pose) {
  const t = c.loop ? time % c.dur : Math.min(time, c.dur);
  const k = c.keys;
  let i = 0;
  while (i < k.length - 2 && k[i + 1].t <= t) i++;
  const a = k[i], b = k[i + 1];
  const u = Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-4, b.t - a.t)));
  return lerpPose(a.p, b.p, ease(u, b.e), out);
}

/* ------------------------------------------------------------------ */
const windUp: Partial_ = { hy: -0.11, hp: 0.02, hyaw: -0.45, sy: 0.5, sp: 0.06, lfz: 0.16, lfx: 0.04, rfz: -0.52, rfy: 0.42, rfp: 1.1, laa: 1.25, las: 0.5, lel: 0.3, raa: 0.75, ras: -0.75, rel: 0.5, np: 0.3 };
const strike: Partial_ = { hy: -0.07, hp: -0.02, hyaw: 0.15, sy: -0.15, sp: 0.18, lfz: -0.02, rfz: 0.38, rfy: 0.1, rfp: 0.9, laa: 1.0, las: -0.1, raa: 0.6, ras: 0.1, np: 0.42 };
const through_: Partial_ = { hy: 0.04, hp: -0.16, hyaw: 0.55, sy: -0.55, lfz: -0.22, rfz: 0.62, rfy: 0.92, rfp: 0.5, laa: 0.9, las: -0.75, raa: 0.85, ras: 0.95, rel: 0.6, np: 0.1, by: 0.08 };

const run = (p: Partial_): Partial_ => p;

export const CLIPS = {
  idle: clip([
    [0, {}],
    [1.0, { hy: -0.05, sp: 0.035, laa: 0.29, raa: 0.29, np: -0.02, lel: 0.44, rel: 0.44 }],
    [2.0, {}],
  ], 0, true),
  ready: clip([
    [0, { hy: -0.14, hp: 0.26, lfx: 0.13, rfx: 0.13, lfz: 0.1, rfz: -0.1, laa: 0.5, raa: 0.5, lel: 0.9, rel: 0.9, np: -0.2 }],
    [0.45, { hy: -0.11, hp: 0.24, lfx: 0.13, rfx: 0.13, lfz: 0.1, rfz: -0.1, laa: 0.56, raa: 0.56, lel: 0.95, rel: 0.95, np: -0.2 }],
    [0.9, { hy: -0.14, hp: 0.26, lfx: 0.13, rfx: 0.13, lfz: 0.1, rfz: -0.1, laa: 0.5, raa: 0.5, lel: 0.9, rel: 0.9, np: -0.2 }],
  ], 0, true),
  shot: clip([
    [0, { hp: 0.14 }],
    [0.15, windUp, 'out'],
    [0.21, windUp],
    [0.27, strike, 'in'],
    [0.42, through_, 'out'],
    [0.56, { ...through_, rfy: 0.72, rfz: 0.56, by: 0.02 }],
    [0.78, { hy: -0.09, hp: 0.14, rfz: 0.24 }],
  ], 0.27),
  pass: clip([
    [0, {}],
    [0.08, { hy: -0.09, rfz: -0.3, rfy: 0.17, rfp: 0.4, lfz: 0.12, hyaw: -0.2, laa: 0.7, raa: 0.45, np: 0.3 }, 'out'],
    [0.14, { hy: -0.08, rfz: 0.26, rfy: 0.08, hyaw: 0.2, rfx: -0.02, laa: 0.6, np: 0.38 }, 'in'],
    [0.24, { hy: -0.05, rfz: 0.46, rfy: 0.22, hyaw: 0.3, sy: -0.2, laa: 0.55, ras: -0.3 }, 'out'],
    [0.38, {}],
  ], 0.14),
  lob: clip([
    [0, {}],
    [0.14, { ...windUp, hp: -0.04 }, 'out'],
    [0.22, { ...strike, hp: -0.2, rfy: 0.06, rfp: 0.2 }, 'in'],
    [0.36, { ...through_, hp: -0.32, rfy: 0.55, sy: -0.3 }, 'out'],
    [0.62, {}],
  ], 0.22),
  volley: clip([
    [0, {}],
    [0.13, { br: -0.35, rfz: -0.4, rfy: 0.6, rfx: 0.3, laa: 1.6, raa: 0.9, hyaw: -0.5, by: 0.15, lfy: 0.1 }, 'out'],
    [0.22, { br: -0.6, rfz: 0.45, rfy: 0.85, rfx: 0.1, laa: 1.8, raa: 0.6, hyaw: 0.3, sy: -0.4, by: 0.28, lfy: 0.22, np: 0.2 }, 'in'],
    [0.38, { br: -0.4, rfz: 0.6, rfy: 0.7, rfx: -0.2, laa: 1.4, hyaw: 0.8, sy: -0.6, by: 0.12, lfy: 0.1 }, 'out'],
    [0.66, {}],
  ], 0.22),
  header: clip([
    [0, {}],
    [0.1, { hy: -0.24, hp: 0.3, las: -0.8, ras: -0.8, lel: 0.8, rel: 0.8 }, 'out'],
    [0.28, { by: 0.55, hp: -0.3, sp: -0.35, np: -0.4, laa: 1.3, raa: 1.3, las: 0.4, ras: 0.4, lfy: 0.5, lfz: -0.3, rfy: 0.32, rfz: -0.15, lfp: 0.9, rfp: 0.9 }, 'out'],
    [0.36, { by: 0.6, hp: 0.3, sp: 0.4, np: 0.45, laa: 0.9, raa: 0.9, las: -0.4, ras: -0.4, lfy: 0.45, lfz: -0.25, rfy: 0.3, lfp: 0.8, rfp: 0.8 }, 'snap'],
    [0.56, { by: 0.05, hy: -0.16, hp: 0.2, lfy: 0.02 }, 'in'],
    [0.74, {}],
  ], 0.34),
  bicycle: clip([
    [0, {}],
    [0.12, { hy: -0.2, hp: -0.15, las: -0.5, ras: -0.5, bp: -0.2 }, 'out'],
    [0.3, { bp: -1.5, by: 0.75, lfz: 0.55, lfy: 0.75, rfz: -0.1, rfy: 0.15, laa: 1.6, raa: 1.6, np: 0.4 }, 'out'],
    [0.4, { bp: -2.1, by: 0.95, lfz: 0.1, lfy: 0.2, rfz: 0.65, rfy: 1.15, rfp: 0.8, laa: 1.7, raa: 1.7, np: 0.55 }, 'snap'],
    [0.6, { bp: -1.65, by: 0.3, rfz: 0.3, rfy: 0.6, lfy: 0.3, laa: 1.0, raa: 1.0, las: -0.6, ras: -0.6 }],
    [0.78, { bp: -1.45, by: -0.72, laa: 1.3, raa: 1.3, lfy: 0.35, rfy: 0.28, lfz: 0.3, rfz: 0.4 }, 'in'],
    [1.1, { bp: -0.6, by: -0.35, hy: -0.2, lfz: 0.35, rfz: 0.15, las: -0.8, ras: -0.8 }],
    [1.45, {}],
  ], 0.4),
  stepover: clip([
    [0, { hp: 0.2, hy: -0.1 }],
    [0.12, { hp: 0.24, hy: -0.14, rfz: 0.3, rfx: -0.12, rfy: 0.2, sr: 0.18, laa: 0.9, raa: 0.7 }, 'out'],
    [0.24, { hp: 0.22, hy: -0.16, rfz: 0.2, rfx: 0.3, rfy: 0.04, hyaw: -0.3, sr: -0.2 }],
    [0.36, { hp: 0.24, hy: -0.14, lfz: 0.3, lfx: -0.12, lfy: 0.2, sr: -0.18, raa: 0.9, laa: 0.7 }],
    [0.48, { hp: 0.22, hy: -0.16, lfz: 0.2, lfx: 0.3, lfy: 0.04, hyaw: 0.3, sr: 0.2 }],
    [0.6, { hp: 0.2 }],
  ], 0.48),
  roulette: clip([
    [0, {}],
    [0.14, { byaw: 1.4, hy: -0.12, rfz: 0.25, rfy: 0.14, laa: 1.2, raa: 1.2 }, 'in'],
    [0.34, { byaw: 4.6, hy: -0.08, lfz: -0.2, lfy: 0.2, laa: 1.3, raa: 1.1 }, 'lin'],
    [0.5, { byaw: 6.283, hy: -0.1, hp: 0.2 }, 'out'],
  ], 0.4),
  throwin: clip([
    [0, { las: 2.9, ras: 2.9, lel: 1.3, rel: 1.3, laa: 0.12, raa: 0.12, sp: -0.25, lfz: 0.2, rfz: -0.2 }],
    [0.3, { las: 3.1, ras: 3.1, lel: 1.5, rel: 1.5, laa: 0.12, raa: 0.12, sp: -0.4, lfz: 0.25, rfz: -0.25 }],
    [0.42, { las: 1.7, ras: 1.7, lel: 0.2, rel: 0.2, laa: 0.12, raa: 0.12, sp: 0.4, hp: 0.2, lfz: 0.25, rfz: -0.25, rfp: 0.6 }, 'snap'],
    [0.75, {}],
  ], 0.4),
  tackle: clip([
    [0, { hp: 0.2 }],
    [0.1, { hy: -0.24, hp: 0.34, rfz: 0.62, rfy: 0.04, rfp: -0.2, lfz: -0.28, laa: 0.9, raa: 0.7, las: 0.5, ras: -0.6 }, 'out'],
    [0.22, { hy: -0.26, hp: 0.36, rfz: 0.72, rfy: 0.06, lfz: -0.3, laa: 1.0, raa: 0.8 }],
    [0.46, {}],
  ], 0.14),
  slide: clip([
    [0, { hp: 0.25 }],
    [0.12, { bp: -1.0, by: -0.44, br: 0.2, rfz: 0.75, rfy: 0.2, lfz: 0.15, lfy: 0.28, laa: 1.3, raa: 0.7, ras: -1.1, hp: 0.1, np: 0.55, sp: 0.2 }, 'out'],
    [0.55, { bp: -1.15, by: -0.56, br: 0.25, rfz: 0.8, rfy: 0.14, lfz: 0.12, lfy: 0.3, laa: 1.2, raa: 0.5, ras: -1.2, np: 0.7, sp: 0.3 }],
    [0.75, { bp: -0.5, by: -0.3, rfz: 0.4, hy: -0.2, ras: -0.9, sp: 0.3 }],
    [1.0, {}],
  ], 0.2),
  stumble: clip([
    [0, {}],
    [0.12, { hp: 0.6, sp: 0.3, hy: -0.18, rfz: 0.4, lfz: -0.35, lfy: 0.3, laa: 1.5, raa: 1.1, las: 0.7, np: -0.3 }, 'out'],
    [0.32, { hp: 0.45, hy: -0.2, lfz: 0.4, rfz: -0.3, rfy: 0.22, raa: 1.6, laa: 0.9, ras: 0.7 }],
    [0.62, {}],
  ]),
  fall: clip([
    [0, {}],
    [0.14, { bp: 0.6, by: 0.12, las: 1.4, ras: 1.2, laa: 0.8, raa: 0.8, lfy: 0.3, rfz: -0.3, rfy: 0.4, np: -0.3 }, 'out'],
    [0.34, { bp: 1.5, by: -0.72, las: 2.4, ras: 2.2, laa: 0.6, raa: 0.6, lel: 0.9, rel: 0.9, lfy: 0.25, rfy: 0.45, rfz: -0.2, np: -0.5 }, 'in'],
    [0.75, { bp: 1.52, by: -0.75, las: 2.2, ras: 1.9, lel: 1.1, rel: 1.3, lfy: 0.05, rfy: 0.25, np: -0.5 }],
    [1.05, { bp: 0.8, by: -0.4, hy: -0.3, las: 1.0, ras: 1.0, lfz: 0.3, rfz: -0.3, np: -0.3 }],
    [1.4, {}],
  ]),
  gkReady: clip([
    [0, { hy: -0.14, hp: 0.26, sp: 0.06, lfx: 0.16, rfx: 0.16, lfz: 0.08, rfz: -0.08, laa: 0.48, raa: 0.48, las: 0.36, ras: 0.36, lel: 0.96, rel: 0.96, np: -0.2 }],
    [0.24, { hy: -0.1, hp: 0.22, sp: 0.04, lfx: 0.16, rfx: 0.16, lfz: 0.05, rfz: -0.05, laa: 0.52, raa: 0.52, las: 0.42, ras: 0.42, lel: 1.02, rel: 1.02, np: -0.18, hr: 0.03 }],
    [0.48, { hy: -0.15, hp: 0.27, sp: 0.07, lfx: 0.17, rfx: 0.17, lfz: 0.09, rfz: -0.09, laa: 0.46, raa: 0.46, las: 0.35, ras: 0.35, lel: 0.94, rel: 0.94, np: -0.22, hr: -0.02 }],
    [0.72, { hy: -0.1, hp: 0.22, sp: 0.04, lfx: 0.16, rfx: 0.16, lfz: 0.05, rfz: -0.05, laa: 0.52, raa: 0.52, las: 0.42, ras: 0.42, lel: 1.02, rel: 1.02, np: -0.18, hr: -0.03 }],
    [0.96, { hy: -0.14, hp: 0.26, sp: 0.06, lfx: 0.16, rfx: 0.16, lfz: 0.08, rfz: -0.08, laa: 0.48, raa: 0.48, las: 0.36, ras: 0.36, lel: 0.96, rel: 0.96, np: -0.2 }],
  ], 0, true),
  diveL: clip([
    [0, { hy: -0.14, hp: 0.24, lfx: 0.16, rfx: 0.16, laa: 0.48, raa: 0.48, las: 0.35, ras: 0.35, lel: 0.92, rel: 0.92 }],
    [0.08, { hy: -0.2, hp: 0.28, br: -0.24, sy: 0.18, lfx: 0.24, lfz: 0.14, rfx: -0.04, laa: 1.15, raa: 0.78, las: 0.52, ras: 0.38, lel: 0.52, rel: 0.76 }, 'snap'],
    [0.24, { br: -1.18, by: 0.42, bp: 0.08, sy: 0.22, sr: -0.16, laa: 2.28, las: 0.22, lel: 0.18, raa: 1.98, ras: 0.35, rel: 0.32, lfy: 0.28, lfx: 0.18, rfy: 0.08, rfx: -0.08, lfp: 0.7, rfp: 0.85, np: -0.14, ny: 0.18 }, 'out'],
    [0.48, { br: -1.42, by: -0.04, bp: 0.1, sy: 0.14, sr: -0.1, laa: 2.22, las: 0.24, lel: 0.22, raa: 1.88, ras: 0.4, rel: 0.42, lfy: 0.22, lfx: 0.16, rfy: 0.18, rfx: -0.04, lfp: 0.55, rfp: 0.7, ny: 0.14 }, 'in'],
    [0.7, { br: -1.45, by: -0.18, bp: 0.12, sy: 0.04, laa: 1.75, las: 0.48, lel: 0.45, raa: 1.35, ras: 0.56, rel: 0.82, lfy: 0.18, lfz: 0.22, rfy: 0.24, rfz: 0.28, np: 0.08 }],
    [0.94, { br: -0.68, by: 0.0, hy: -0.22, hp: 0.22, laa: 0.85, raa: 0.9, las: 0.4, ras: 0.45, lel: 0.78, rel: 0.65, lfx: 0.18, rfx: 0.1, lfz: 0.16, rfz: 0.14 }, 'out'],
    [1.14, { br: -0.1, by: 0.0, hy: -0.14, hp: 0.24, laa: 0.52, raa: 0.52, las: 0.36, ras: 0.36, lel: 0.9, rel: 0.9, lfx: 0.15, rfx: 0.15 }, 'out'],
    [1.24, {}],
  ], 0.24),
  diveR: clip([
    [0, { hy: -0.14, hp: 0.24, lfx: 0.16, rfx: 0.16, laa: 0.48, raa: 0.48, las: 0.35, ras: 0.35, lel: 0.92, rel: 0.92 }],
    [0.08, { hy: -0.2, hp: 0.28, br: 0.24, sy: -0.18, rfx: 0.24, rfz: 0.14, lfx: -0.04, raa: 1.15, laa: 0.78, ras: 0.52, las: 0.38, rel: 0.52, lel: 0.76 }, 'snap'],
    [0.24, { br: 1.18, by: 0.42, bp: 0.08, sy: -0.22, sr: 0.16, raa: 2.28, ras: 0.22, rel: 0.18, laa: 1.98, las: 0.35, lel: 0.32, rfy: 0.28, rfx: 0.18, lfy: 0.08, lfx: -0.08, rfp: 0.7, lfp: 0.85, np: -0.14, ny: -0.18 }, 'out'],
    [0.48, { br: 1.42, by: -0.04, bp: 0.1, sy: -0.14, sr: 0.1, raa: 2.22, ras: 0.24, rel: 0.22, laa: 1.88, las: 0.4, lel: 0.42, rfy: 0.22, rfx: 0.16, lfy: 0.18, lfx: -0.04, rfp: 0.55, lfp: 0.7, ny: -0.14 }, 'in'],
    [0.7, { br: 1.45, by: -0.18, bp: 0.12, sy: -0.04, raa: 1.75, ras: 0.48, rel: 0.45, laa: 1.35, las: 0.56, lel: 0.82, rfy: 0.18, rfz: 0.22, lfy: 0.24, lfz: 0.28, np: 0.08 }],
    [0.94, { br: 0.68, by: 0.0, hy: -0.22, hp: 0.22, raa: 0.85, laa: 0.9, ras: 0.4, las: 0.45, rel: 0.78, lel: 0.65, rfx: 0.18, lfx: 0.1, rfz: 0.16, lfz: 0.14 }, 'out'],
    [1.14, { br: 0.1, by: 0.0, hy: -0.14, hp: 0.24, raa: 0.52, laa: 0.52, ras: 0.36, las: 0.36, rel: 0.9, lel: 0.9, rfx: 0.15, lfx: 0.15 }, 'out'],
    [1.24, {}],
  ], 0.24),
  diveLowL: clip([
    [0, { hy: -0.16, hp: 0.28, lfx: 0.16, rfx: 0.16, laa: 0.52, raa: 0.52, las: 0.4, ras: 0.4, lel: 0.92, rel: 0.92 }],
    [0.08, { hy: -0.26, hp: 0.32, br: -0.38, by: -0.06, laa: 1.45, las: 0.42, lel: 0.24, raa: 1.15, ras: 0.5, rel: 0.5, lfx: 0.22, rfx: 0.06 }, 'snap'],
    [0.24, { br: -1.3, by: -0.16, bp: 0.12, sy: 0.18, laa: 2.12, las: 0.32, lel: 0.18, raa: 1.62, ras: 0.48, rel: 0.48, lfy: 0.14, lfx: 0.16, rfy: 0.18, rfx: -0.05, np: 0.04, ny: 0.18 }, 'out'],
    [0.52, { br: -1.38, by: -0.22, bp: 0.12, laa: 1.85, las: 0.48, lel: 0.36, raa: 1.4, ras: 0.58, rel: 0.78, lfy: 0.14, rfy: 0.22, rfz: 0.26 }],
    [0.78, { br: -0.45, by: 0.0, hy: -0.2, laa: 0.8, raa: 0.85, lel: 0.78, rel: 0.65, lfx: 0.18, rfx: 0.12 }, 'out'],
    [0.98, {}],
  ], 0.2),
  diveLowR: clip([
    [0, { hy: -0.16, hp: 0.28, lfx: 0.16, rfx: 0.16, laa: 0.52, raa: 0.52, las: 0.4, ras: 0.4, lel: 0.92, rel: 0.92 }],
    [0.08, { hy: -0.26, hp: 0.32, br: 0.38, by: -0.06, raa: 1.45, ras: 0.42, rel: 0.24, laa: 1.15, las: 0.5, lel: 0.5, rfx: 0.22, lfx: 0.06 }, 'snap'],
    [0.24, { br: 1.3, by: -0.16, bp: 0.12, sy: -0.18, raa: 2.12, ras: 0.32, rel: 0.18, laa: 1.62, las: 0.48, lel: 0.48, rfy: 0.14, rfx: 0.16, lfy: 0.18, lfx: -0.05, np: 0.04, ny: -0.18 }, 'out'],
    [0.52, { br: 1.38, by: -0.22, bp: 0.12, raa: 1.85, ras: 0.48, rel: 0.36, laa: 1.4, las: 0.58, lel: 0.78, rfy: 0.14, lfy: 0.22, lfz: 0.26 }],
    [0.78, { br: 0.45, by: 0.0, hy: -0.2, raa: 0.8, laa: 0.85, rel: 0.78, lel: 0.65, rfx: 0.18, lfx: 0.12 }, 'out'],
    [0.98, {}],
  ], 0.2),
  handReachL: clip([
    [0, { hy: -0.14, hp: 0.26, lfx: 0.16, rfx: 0.16, laa: 0.5, raa: 0.5, las: 0.38, ras: 0.38, lel: 0.94, rel: 0.94 }],
    [0.09, { hy: -0.18, hp: 0.2, hr: -0.16, sr: -0.18, sy: 0.22, by: 0.04, laa: 1.78, las: 0.48, lel: 0.16, lat: 0, raa: 0.68, ras: 0.28, rel: 0.82, lfx: 0.26, rfx: 0.08, lfz: 0.14, rfz: -0.1, np: -0.08, ny: 0.2 }, 'snap'],
    [0.28, { hy: -0.14, hp: 0.16, hr: -0.12, sr: -0.14, sy: 0.16, by: 0.0, laa: 1.65, las: 0.62, lel: 0.26, lat: 0, raa: 0.62, ras: 0.32, rel: 0.86, lfx: 0.22, rfx: 0.1, np: -0.04, ny: 0.15 }],
    [0.52, {}],
  ], 0.09),
  handReachR: clip([
    [0, { hy: -0.14, hp: 0.26, lfx: 0.16, rfx: 0.16, laa: 0.5, raa: 0.5, las: 0.38, ras: 0.38, lel: 0.94, rel: 0.94 }],
    [0.09, { hy: -0.18, hp: 0.2, hr: 0.16, sr: 0.18, sy: -0.22, by: 0.04, raa: 1.78, ras: 0.48, rel: 0.16, rat: 0, laa: 0.68, las: 0.28, lel: 0.82, rfx: 0.26, lfx: 0.08, rfz: 0.14, lfz: -0.1, np: -0.08, ny: -0.2 }, 'snap'],
    [0.28, { hy: -0.14, hp: 0.16, hr: 0.12, sr: 0.14, sy: -0.16, by: 0.0, raa: 1.65, ras: 0.62, rel: 0.26, rat: 0, laa: 0.62, las: 0.32, lel: 0.86, rfx: 0.22, lfx: 0.1, np: -0.04, ny: -0.15 }],
    [0.52, {}],
  ], 0.09),
  tipHigh: clip([
    [0, { hy: -0.18, hp: 0.28, lfx: 0.15, rfx: 0.15, laa: 0.48, raa: 0.48, las: 0.38, ras: 0.38, lel: 0.96, rel: 0.96 }],
    [0.14, { hy: 0.04, by: 0.52, bp: -0.12, sp: -0.18, sr: -0.08, ras: 2.25, raa: 0.18, rel: 0.14, las: 1.95, laa: 0.28, lel: 0.26, lfy: 0.36, lfz: 0.22, rfy: 0.06, rfp: 0.55, np: -0.35 }, 'out'],
    [0.36, { hy: 0.0, by: 0.3, bp: -0.06, sp: -0.12, ras: 2.12, raa: 0.24, rel: 0.22, las: 1.82, laa: 0.34, lel: 0.34, lfy: 0.22, rfy: 0.12, np: -0.25 }, 'in'],
    [0.54, { hy: -0.2, by: 0.0, hp: 0.24, sp: 0.08, ras: 0.95, las: 0.9, rel: 0.78, lel: 0.78, lfx: 0.18, rfx: 0.18, lfy: 0.0, rfy: 0.0 }, 'out'],
    [0.74, {}],
  ], 0.14),
  kickSaveL: clip([
    [0, { hy: -0.16, hp: 0.28, lfx: 0.16, rfx: 0.16, laa: 0.5, raa: 0.5, lel: 0.94, rel: 0.94 }],
    [0.09, { hy: -0.18, hp: 0.3, by: 0.0, hr: 0.14, sr: 0.14, lfx: 0.48, lfz: 0.2, lfy: 0.08, lfp: -0.2, rfx: 0.1, rfz: -0.08, laa: 1.15, raa: 0.85, las: 0.32, ras: 0.45, lel: 0.48, rel: 0.62, np: 0.12 }, 'snap'],
    [0.26, { hy: -0.14, hp: 0.24, by: 0.0, lfx: 0.4, lfz: 0.16, lfy: 0.06, rfx: 0.12, laa: 0.95, raa: 0.75, lel: 0.62, rel: 0.74 }],
    [0.48, {}],
  ], 0.09),
  kickSaveR: clip([
    [0, { hy: -0.16, hp: 0.28, lfx: 0.16, rfx: 0.16, laa: 0.5, raa: 0.5, lel: 0.94, rel: 0.94 }],
    [0.09, { hy: -0.18, hp: 0.3, by: 0.0, hr: -0.14, sr: -0.14, rfx: 0.48, rfz: 0.2, rfy: 0.08, rfp: -0.2, lfx: 0.1, lfz: -0.08, raa: 1.15, laa: 0.85, ras: 0.32, las: 0.45, rel: 0.48, lel: 0.62, np: 0.12 }, 'snap'],
    [0.26, { hy: -0.14, hp: 0.24, by: 0.0, rfx: 0.4, rfz: 0.16, rfy: 0.06, lfx: 0.12, raa: 0.95, laa: 0.75, rel: 0.62, lel: 0.74 }],
    [0.48, {}],
  ], 0.09),
  catch: clip([
    [0, { hy: -0.14, hp: 0.24, lfx: 0.15, rfx: 0.15, laa: 0.45, raa: 0.45, las: 0.42, ras: 0.42, lel: 0.9, rel: 0.9 }],
    [0.1, { hy: -0.16, hp: 0.2, sp: 0.05, las: 1.35, ras: 1.35, laa: 0.14, raa: 0.14, lel: 0.42, rel: 0.42, lfx: 0.16, rfx: 0.16, lfz: 0.1, rfz: -0.08, np: 0.05 }, 'snap'],
    [0.28, { hy: -0.12, hp: 0.22, sp: 0.16, las: 0.68, ras: 0.68, laa: 0.12, raa: 0.12, lel: 1.65, rel: 1.65, lfx: 0.15, rfx: 0.15, np: 0.3 }, 'out'],
    [0.54, { hy: -0.1, hp: 0.15, sp: 0.1, las: 0.5, ras: 0.5, laa: 0.14, raa: 0.14, lel: 1.6, rel: 1.6, np: 0.26 }],
    [0.78, { hy: -0.05, hp: 0.08, las: 0.44, ras: 0.44, laa: 0.16, raa: 0.16, lel: 1.56, rel: 1.56 }],
  ], 0.1),
  catchLow: clip([
    [0, { hy: -0.16, hp: 0.26, lfx: 0.16, rfx: 0.16, laa: 0.48, raa: 0.48, lel: 0.92, rel: 0.92 }],
    [0.12, { hy: -0.34, by: -0.04, hp: 0.5, sp: 0.26, lfx: 0.22, rfx: 0.22, lfz: 0.12, rfz: -0.12, las: 0.88, ras: 0.88, laa: 0.16, raa: 0.16, lel: 0.45, rel: 0.45, np: 0.32 }, 'snap'],
    [0.34, { hy: -0.24, by: 0.0, hp: 0.34, sp: 0.2, las: 0.62, ras: 0.62, laa: 0.14, raa: 0.14, lel: 1.62, rel: 1.62, np: 0.34 }],
    [0.62, { hy: -0.1, hp: 0.16, sp: 0.12, las: 0.46, ras: 0.46, laa: 0.16, raa: 0.16, lel: 1.58, rel: 1.58, np: 0.25 }],
    [0.82, { hy: -0.05, hp: 0.08, las: 0.44, ras: 0.44, laa: 0.16, raa: 0.16, lel: 1.56, rel: 1.56 }],
  ], 0.12),
  parry: clip([
    [0, { hy: -0.14, hp: 0.24, lfx: 0.16, rfx: 0.16, laa: 0.48, raa: 0.48, lel: 0.94, rel: 0.94 }],
    [0.09, { hy: -0.04, by: 0.16, hp: -0.05, sp: -0.12, las: 1.75, ras: 1.75, laa: 0.32, raa: 0.32, lel: 0.28, rel: 0.28, lfx: 0.16, rfx: 0.16, lfy: 0.1, rfy: 0.1, np: -0.1 }, 'snap'],
    [0.26, { hy: -0.1, by: 0.05, hp: 0.1, las: 1.95, ras: 1.95, laa: 0.56, raa: 0.56, lel: 0.45, rel: 0.45 }],
    [0.44, { hy: -0.18, by: 0.0, hp: 0.22, las: 0.85, ras: 0.85, lel: 0.78, rel: 0.78 }, 'out'],
    [0.58, {}],
  ], 0.09),
  parryL: clip([
    [0, { hy: -0.14, hp: 0.24, lfx: 0.16, rfx: 0.16, laa: 0.48, raa: 0.48, lel: 0.94, rel: 0.94 }],
    [0.09, { hy: -0.08, by: 0.12, hp: -0.04, sy: 0.3, sr: -0.14, las: 1.45, ras: 1.25, laa: 0.82, raa: 0.38, lel: 0.22, rel: 0.42, lfx: 0.22, rfx: 0.08, lfy: 0.08, ny: 0.2 }, 'snap'],
    [0.28, { hy: -0.12, by: 0.02, sy: 0.4, sr: -0.12, las: 1.25, ras: 1.15, laa: 1.18, raa: 0.55, lel: 0.38, rel: 0.54 }],
    [0.52, {}],
  ], 0.09),
  parryR: clip([
    [0, { hy: -0.14, hp: 0.24, lfx: 0.16, rfx: 0.16, laa: 0.48, raa: 0.48, lel: 0.94, rel: 0.94 }],
    [0.09, { hy: -0.08, by: 0.12, hp: -0.04, sy: -0.3, sr: 0.14, ras: 1.45, las: 1.25, raa: 0.82, laa: 0.38, rel: 0.22, lel: 0.42, rfx: 0.22, lfx: 0.08, rfy: 0.08, ny: -0.2 }, 'snap'],
    [0.28, { hy: -0.12, by: 0.02, sy: -0.4, sr: 0.12, ras: 1.25, las: 1.15, raa: 1.18, laa: 0.55, rel: 0.38, lel: 0.54 }],
    [0.52, {}],
  ], 0.09),
  celeb_roar: clip([
    [0, {}],
    [0.25, { hy: -0.24, hp: 0.34, las: 0.3, ras: 0.6, lel: 1.8, rel: 2.0, lfx: 0.16, rfx: 0.16, np: 0.3 }, 'out'],
    [0.5, { hy: -0.1, hp: -0.2, sp: -0.28, np: -0.45, laa: 0.95, las: -0.35, lel: 1.6, raa: 0.5, ras: 2.85, rel: 0.5, lfx: 0.2, rfx: 0.2, lfz: 0.18, rfz: -0.18 }, 'snap'],
    [1.3, { hy: -0.13, hp: -0.24, sp: -0.3, np: -0.5, laa: 1.05, las: -0.4, lel: 1.75, raa: 0.55, ras: 3.0, rel: 0.6, lfx: 0.2, rfx: 0.2, lfz: 0.18, rfz: -0.18 }],
    [2.4, { hy: -0.1, hp: -0.2, sp: -0.28, np: -0.45, laa: 0.95, las: -0.35, lel: 1.6, raa: 0.5, ras: 2.85, rel: 0.5, lfx: 0.2, rfx: 0.2, lfz: 0.18, rfz: -0.18 }],
  ]),
  celeb_kneeslide: clip([
    [0, { hp: 0.2 }],
    [0.3, run({ hy: -0.44, hp: -0.22, sp: -0.2, lfz: -0.45, rfz: -0.45, lfy: 0.04, rfy: 0.04, lfp: 1.4, rfp: 1.4, lfx: 0.09, rfx: 0.09, laa: 1.9, raa: 1.9, lel: 0.3, rel: 0.3, np: -0.3 }), 'out'],
    [2.4, { hy: -0.46, hp: -0.34, sp: -0.25, lfz: -0.45, rfz: -0.45, lfy: 0.04, rfy: 0.04, lfp: 1.4, rfp: 1.4, lfx: 0.09, rfx: 0.09, laa: 2.15, raa: 2.15, lel: 0.25, rel: 0.25, np: -0.45 }],
  ]),
  celeb_backflip: clip([
    [0, {}],
    [0.25, { hy: -0.3, hp: 0.35, las: -0.9, ras: -0.9 }, 'out'],
    [0.5, { bp: -1.8, by: 0.95, las: 2.6, ras: 2.6, lfy: 0.45, rfy: 0.45, lfz: 0.25, rfz: 0.25 }, 'out'],
    [0.75, { bp: -4.6, by: 0.85, las: 1.2, ras: 1.2, lfy: 0.55, rfy: 0.55, lfz: 0.2, rfz: 0.2 }, 'lin'],
    [0.98, { bp: -6.283, by: 0.02, hy: -0.28, hp: 0.25, las: 0.8, ras: 0.8 }, 'lin'],
    [1.3, { bp: -6.283, hy: -0.04, las: 0, ras: 3.05, rel: 0.15, laa: 0.5, lel: 1.2, np: -0.2, lfx: 0.12, rfx: 0.12 }, 'out'],
    [2.4, { bp: -6.283, hy: -0.06, ras: 2.95, rel: 0.2, laa: 0.55, lel: 1.3, np: -0.25, lfx: 0.12, rfx: 0.12 }],
  ]),
  celeb_cross: clip([
    [0, {}],
    [0.4, { las: 0.55, ras: 0.62, laa: -0.02, raa: -0.02, lel: 1.95, rel: 1.85, lat: -1.15, rat: -1.15, sp: -0.1, np: -0.14, hyaw: 0.3, ny: -0.3, lfx: 0.11, rfx: 0.11, lfz: 0.1, rfz: -0.08 }, 'out'],
    [2.4, { las: 0.58, ras: 0.65, laa: -0.02, raa: -0.02, lel: 1.97, rel: 1.87, lat: -1.15, rat: -1.15, sp: -0.13, np: -0.18, hyaw: 0.3, ny: -0.3, lfx: 0.11, rfx: 0.11, lfz: 0.1, rfz: -0.08 }],
  ]),
  celeb_skypoint: clip([
    [0, {}],
    [0.45, { ras: 0.2, raa: 2.9, rel: 0.05, np: -0.5, sp: -0.14, laa: 0.3, hy: -0.02, hr: 0.08 }, 'out'],
    [2.4, { ras: 0.2, raa: 2.95, rel: 0.02, np: -0.55, sp: -0.18, laa: 0.34, hy: -0.04, hr: 0.09 }],
  ]),
  celeb_flex: clip([
    [0, {}],
    [0.3, { hy: -0.2, hp: 0.25, laa: 0.9, raa: 0.9, lel: 1.4, rel: 1.4, lfx: 0.2, rfx: 0.2 }, 'out'],
    [0.55, { hy: -0.15, sp: -0.15, laa: 1.6, raa: 1.6, lel: 1.55, rel: 1.55, lat: 1.6, rat: 1.6, np: 0.1, lfx: 0.22, rfx: 0.22 }, 'snap'],
    [1.4, { hy: -0.18, sp: -0.08, laa: 1.5, raa: 1.5, lel: 1.75, rel: 1.75, lat: 1.6, rat: 1.6, np: 0.15, lfx: 0.22, rfx: 0.22 }],
    [2.4, { hy: -0.15, sp: -0.15, laa: 1.6, raa: 1.6, lel: 1.55, rel: 1.55, lat: 1.6, rat: 1.6, np: 0.1, lfx: 0.22, rfx: 0.22 }],
  ]),
  celeb_bow: clip([
    [0, {}],
    [0.45, { hp: 0.3, sp: 0.35, np: -0.3, ras: 0.55, raa: 0.05, rel: 1.9, rat: -1.1, laa: 1.4, las: -0.4, lel: 0.2, rfz: -0.35, lfz: 0.1 }, 'out'],
    [2.4, { hp: 0.34, sp: 0.4, np: -0.38, ras: 0.55, raa: 0.05, rel: 1.95, rat: -1.1, laa: 1.5, las: -0.45, lel: 0.15, rfz: -0.35, lfz: 0.1 }],
  ]),
  dejected: clip([
    [0, {}],
    [0.5, { hp: 0.22, sp: 0.28, np: 0.55, hy: -0.09, laa: 0.12, raa: 0.12, lel: 0.15, rel: 0.15 }],
    [1.4, { hp: 0.25, sp: 0.3, np: 0.6, ny: 0.25, hy: -0.1, laa: 0.14, raa: 0.14, lel: 0.2, rel: 0.2 }],
    [2.6, { hp: 0.22, sp: 0.28, np: 0.55, ny: -0.2, hy: -0.09, laa: 0.12, raa: 0.12, lel: 0.15, rel: 0.15 }],
  ]),
  /* pose used on menus / intro cards */
  hero: clip([
    [0, { hyaw: -0.25, sy: 0.3, lfx: 0.15, rfx: 0.12, lfz: 0.16, rfz: -0.14, hy: -0.07, ras: 0.45, raa: 0.55, rel: 2.0, laa: 0.42, lel: 0.3, np: 0.08, ny: 0.05, hp: 0.02 }],
    [1.2, { hyaw: -0.25, sy: 0.3, lfx: 0.15, rfx: 0.12, lfz: 0.16, rfz: -0.14, hy: -0.09, ras: 0.5, raa: 0.58, rel: 2.08, laa: 0.46, lel: 0.34, np: 0.05, ny: 0.05, sp: 0.025 }],
    [2.4, { hyaw: -0.25, sy: 0.3, lfx: 0.15, rfx: 0.12, lfz: 0.16, rfz: -0.14, hy: -0.07, ras: 0.45, raa: 0.55, rel: 2.0, laa: 0.42, lel: 0.3, np: 0.08, ny: 0.05, hp: 0.02 }],
  ], 0, true),
};
export type ClipName = keyof typeof CLIPS;

const TAU = Math.PI * 2;
/**
 * Speed-matched gait. Stance feet travel backwards at exactly root speed, so they plant.
 * speed is in pose units/s; (dx,dz) is local movement direction.
 */
export function gait(out: Pose, speed: number, phase: number, dx: number, dz: number, dribble: boolean) {
  const run = Math.min(1, speed / 7.5);
  const L = strideLength(speed);
  const stance = 0.6 - run * 0.27;
  const half = (L * stance) / 2;
  const lift = 0.1 + run * 0.2;
  for (const [side, off] of [[0, 0], [1, 0.5]] as const) {
    const p = (phase + off) % 1;
    let z: number, y: number, fp: number;
    if (p < stance) {
      z = half - p * L;
      y = 0;
      fp = p / stance > 0.7 ? ((p / stance - 0.7) / 0.3) * 0.55 : -0.12 * (1 - p / stance);
    } else {
      const u = (p - stance) / (1 - stance);
      const s = u * u * (3 - 2 * u);
      z = -half + 2 * half * s - Math.sin(u * Math.PI) * run * 0.12 * (1 - u);
      y = Math.sin(u * Math.PI) * lift + Math.max(0, Math.sin(u * Math.PI * 1.5)) * run * 0.22;
      fp = (1 - u) * 1.0 * (0.4 + run) - u * 0.25;
    }
    const sgn = side === 0 ? 1 : -1;
    const fx = side === 0 ? I.lfx : I.rfx;
    out[fx] = 0.015 + z * dx * sgn;
    out[side === 0 ? I.lfz : I.rfz] = z * dz;
    out[side === 0 ? I.lfy : I.rfy] = y;
    out[side === 0 ? I.lfp : I.rfp] = fp;
  }
  const c = Math.cos(phase * TAU);
  const amp = 0.25 + run * 0.85;
  out[I.las] = -c * amp + run * 0.1;
  out[I.ras] = c * amp + run * 0.1;
  out[I.lel] = 0.55 + run * 1.0 + Math.max(0, -c) * 0.35;
  out[I.rel] = 0.55 + run * 1.0 + Math.max(0, c) * 0.35;
  out[I.laa] = out[I.raa] = 0.2 + run * 0.06 + (dribble ? 0.3 : 0);
  out[I.hy] = -0.045 - run * 0.055 + Math.cos(phase * TAU * 2 + 0.6) * (0.012 + run * 0.02) - (dribble ? 0.03 : 0);
  out[I.hp] = (0.05 + run * 0.2) * dz + (dribble ? 0.08 : 0);
  out[I.hr] = -(0.05 + run * 0.1) * dx + Math.sin(phase * TAU) * 0.03;
  out[I.sp] = run * 0.1;
  out[I.hyaw] = Math.sin(phase * TAU) * 0.1 * run;
  out[I.sy] = -Math.sin(phase * TAU) * 0.24 * (0.3 + run);
  out[I.np] = -run * 0.2 + (dribble ? 0.22 : 0);
}
export const strideLength = (speed: number) => 0.9 + speed * 0.3;
