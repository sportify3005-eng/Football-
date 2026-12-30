/** Pose = flat channel array. All clips and gaits write into this. */
export const CH = [
  'hy', 'hx', 'hz', 'hp', 'hyaw', 'hr',
  'sp', 'sy', 'sr', 'np', 'ny',
  'las', 'laa', 'lel', 'lat',
  'ras', 'raa', 'rel', 'rat',
  'lfx', 'lfy', 'lfz', 'lfp',
  'rfx', 'rfy', 'rfz', 'rfp',
  'bp', 'br', 'by', 'byaw',
  'lpf', 'rpf', // 0..1: rotate the palm to face the player's forward (the ball)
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
  keys: { t: number; p: Pose; e: Ease; m: Pose }[];
}

function clip(keys: Key[], contact = 0, loop = false): Clip {
  const out = keys.map(([t, p, e]) => ({ t, p: makePose(p), e: e ?? ('io' as Ease), m: new Float32Array(N) }));
  // monotone (Fritsch-Carlson) tangents: motion flows through in-between keys instead of
  // stopping dead on each one, and never overshoots an authored extreme
  const n = out.length;
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? out[i - 1] : loop ? out[n - 2] : null;
    const next = i < n - 1 ? out[i + 1] : loop ? out[1] : null;
    if (!prev || !next) continue;
    const h0 = i > 0 ? out[i].t - prev.t : out[n - 1].t - prev.t;
    const h1 = i < n - 1 ? next.t - out[i].t : next.t;
    for (let c = 0; c < N; c++) {
      const d0 = (out[i].p[c] - prev.p[c]) / h0, d1 = (next.p[c] - out[i].p[c]) / h1;
      out[i].m[c] = d0 * d1 > 0 ? (2 * d0 * d1) / (d0 + d1) : 0;
    }
  }
  return { dur: keys[keys.length - 1][0], contact, loop, keys: out };
}

const ease = (t: number, e: Ease) =>
  e === 'in' ? t * t * t : e === 'out' ? 1 - (1 - t) ** 3 : e === 'snap' ? 1 - (1 - t) ** 5 : t;

export function sampleClip(c: Clip, time: number, out: Pose) {
  const t = c.loop ? time % c.dur : Math.min(time, c.dur);
  const k = c.keys;
  let i = 0;
  while (i < k.length - 2 && k[i + 1].t <= t) i++;
  const a = k[i], b = k[i + 1];
  const h = Math.max(1e-4, b.t - a.t);
  const u = Math.max(0, Math.min(1, (t - a.t) / h));
  if (b.e !== 'io') return lerpPose(a.p, b.p, ease(u, b.e), out);
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  for (let n = 0; n < N; n++) out[n] = h00 * a.p[n] + h10 * h * a.m[n] + h01 * b.p[n] + h11 * h * b.m[n];
  return out;
}

/* ------------------------------------------------------------------ */
const windUp: Partial_ = { hy: -0.11, hp: 0.02, hyaw: -0.45, sy: 0.5, sp: 0.06, lfz: 0.16, lfx: 0.04, rfz: -0.52, rfy: 0.42, rfp: 1.1, laa: 1.25, las: 0.5, lel: 0.3, raa: 0.75, ras: -0.75, rel: 0.5, np: 0.3 };
const strike: Partial_ = { hy: -0.07, hp: -0.02, hyaw: 0.15, sy: -0.15, sp: 0.18, lfz: -0.02, rfz: 0.38, rfy: 0.1, rfp: 0.9, laa: 1.0, las: -0.1, raa: 0.6, ras: 0.1, np: 0.42 };
const through_: Partial_ = { hy: 0.04, hp: -0.16, hyaw: 0.55, sy: -0.55, lfz: -0.22, rfz: 0.62, rfy: 0.92, rfp: 0.5, laa: 0.9, las: -0.75, raa: 0.85, ras: 0.95, rel: 0.6, np: 0.1, by: 0.08 };

/* ---------------- shared keeper / celebration poses ---------------- */
const GK: Partial_ = { hy: -0.14, hp: 0.26, sp: 0.06, lfx: 0.16, rfx: 0.16, lfz: 0.07, rfz: -0.07, lfp: 0.12, rfp: 0.12, laa: 0.59, raa: 0.59, las: 0.34, ras: 0.34, lat: -0.17, rat: -0.17, lel: 0.96, rel: 0.96, np: -0.2, lpf: 0.7, rpf: 0.7 };
const CRADLE: Partial_ = { las: 0.49, ras: 0.55, laa: 0.3, raa: 0.3, lat: -0.55, rat: -0.55, lel: 1.79, rel: 1.72, lfx: 0.14, rfx: 0.14, lpf: 0.5, rpf: 0.5 };
const ROAR: Partial_ = { las: 2.46, ras: 2.46, laa: 0.92, raa: 0.92, lat: -1.07, rat: -1.07, lel: 1.08, rel: 1.08, lfx: 0.2, rfx: 0.2, lfz: 0.18, rfz: -0.18 };
const KNEEL: Partial_ = { hy: -0.53, lfz: -0.34, rfz: -0.34, lfy: 0.0, rfy: 0.0, lfp: 1.45, rfp: 1.45, lfx: 0.06, rfx: 0.06, las: 2.3, ras: 2.3, laa: 1.18, raa: 1.18, lat: -0.9, rat: -0.9, lel: 0.45, rel: 0.45, np: -0.3 };
const CROSS: Partial_ = { ras: 0.6, raa: 0.03, rat: -1.45, rel: 1.52, las: 0.46, laa: 0.07, lat: -1.22, lel: 2.04, np: -0.14, hyaw: 0.24, ny: -0.24, lfx: 0.11, rfx: 0.11, lfz: 0.1, rfz: -0.08 };
const SKY: Partial_ = { ras: 2.84, raa: 0.2, rat: -0.67, rel: 0.16, rpf: 1, las: 0.0, laa: 0.3, lat: -0.39, lel: 0.41, np: -0.5, sp: -0.1, hr: 0.05, lfx: 0.09, rfx: 0.09 };
const FLEX: Partial_ = { hy: -0.15, las: 1.74, ras: 1.74, laa: 1.48, raa: 1.48, lat: -0.29, rat: -0.29, lel: 1.6, rel: 1.6, np: 0.1, lfx: 0.22, rfx: 0.22 };

/** reflect a left-side save into the right-side one so both read identically */
function mirror(keys: Key[]): Key[] {
  const swap: Partial<Record<Channel, Channel>> = {};
  for (const k of ['as', 'aa', 'el', 'at', 'fx', 'fy', 'fz', 'fp', 'pf']) {
    swap[`l${k}` as Channel] = `r${k}` as Channel;
    swap[`r${k}` as Channel] = `l${k}` as Channel;
  }
  const flip: Channel[] = ['hx', 'br', 'hyaw', 'sy', 'sr', 'hr', 'ny', 'byaw'];
  return keys.map(([t, p, e]) => {
    const out: Partial_ = {};
    for (const c of CH) {
      const v = p[c] ?? BASE[c];
      if (v !== undefined) out[swap[c] ?? c] = flip.includes(c) ? -v : v;
    }
    return [t, out, e];
  });
}

/* full-stretch flying dive: load, drive off the trail leg, extend, land hip-then-shoulder, roll up */
const DIVE: Key[] = [
  [0, GK],
  [0.08, { hy: -0.28, hp: 0.3, br: -0.2, sy: 0.2, lfx: 0.3, lfz: 0.05, rfx: 0.06, laa: 0.95, las: 0.55, lel: 0.7, raa: 0.25, ras: 0.85, rat: -0.6, rel: 0.95, lpf: 1, rpf: 1 }, 'out'],
  [0.17, { hy: -0.06, hp: 0.12, br: -0.72, by: 0.18, sy: 0.2, sr: -0.1, lfx: 0.12, lfy: 0.2, rfx: 0.2, rfy: 0, rfp: 0.9, laa: 2.1, las: 0.35, lel: 0.45, raa: 0.2, ras: 2.0, rat: -0.5, rel: 0.6, lpf: 1, rpf: 1 }],
  [0.3, { br: -1.22, by: 0.36, bp: 0.06, sy: 0.14, sr: -0.16, laa: 2.72, las: 0.12, lel: 0.12, raa: -0.2, ras: 2.82, rat: -0.67, rel: 0.2, lfy: 0.3, lfz: 0.06, lfx: 0.08, lfp: 0.8, rfy: 0.05, rfx: 0.1, rfp: 1.0, np: -0.1, ny: 0.2, lpf: 1, rpf: 1 }, 'out'],
  [0.47, { br: -1.42, by: 0.08, bp: 0.08, sy: 0.1, sr: -0.1, laa: 2.72, las: 0.16, lel: 0.16, raa: -0.15, ras: 2.75, rat: -0.67, rel: 0.3, lfy: 0.24, lfz: 0.1, rfy: 0.12, rfp: 0.8, ny: 0.14, lpf: 1, rpf: 1 }],
  [0.64, { br: -1.52, by: -0.95, bp: 0.1, sy: 0.04, laa: 3.08, las: 0.34, lel: 0.3, lfx: -0.04, raa: 0.0, ras: 2.35, rat: -0.5, rel: 0.65, lfy: 0.16, lfz: 0.14, rfy: 0.34, rfz: 0.2, ny: 0.1, lpf: 0.8, rpf: 0.8 }, 'in'],
  [0.78, { br: -1.46, by: -0.82, bp: 0.12, laa: 2.95, las: 0.55, lel: 0.65, lfx: -0.04, raa: 0.2, ras: 1.8, rel: 0.9, lfy: 0.22, lfz: 0.2, rfy: 0.3, rfz: 0.28, np: 0.12, lpf: 0.6, rpf: 0.6 }, 'out'],
  [1.0, { br: -0.72, by: -0.45, hy: -0.36, hp: 0.34, laa: 1.15, las: 0.55, lel: 0.55, raa: 0.8, ras: 0.7, rel: 0.7, lfx: 0.22, rfx: 0.14, lfz: 0.18, rfz: -0.12 }],
  [1.18, { br: -0.12, hy: -0.22, hp: 0.3, laa: 0.62, raa: 0.62, las: 0.38, ras: 0.38, lel: 0.9, rel: 0.9, lfx: 0.18, rfx: 0.16 }],
  [1.36, GK],
];
/* low collapsing dive: the near leg gives way and the body falls along the turf behind the gloves */
const DIVE_LOW: Key[] = [
  [0, GK],
  [0.07, { hy: -0.32, hp: 0.32, br: -0.28, lfx: 0.3, rfx: 0.1, laa: 1.0, las: 0.5, lel: 0.6, raa: 0.3, ras: 0.9, rat: -0.5, rel: 0.9, lpf: 1, rpf: 1 }, 'out'],
  [0.16, { hy: -0.24, hp: 0.2, br: -0.9, by: -0.22, sy: 0.18, lfx: 0.05, lfy: 0.24, lfz: -0.05, rfx: 0.22, rfp: 0.8, laa: 2.0, las: 0.5, lel: 0.3, raa: 0.15, ras: 1.9, rat: -0.5, rel: 0.55, lpf: 1, rpf: 1 }],
  [0.27, { br: -1.38, by: -0.45, bp: 0.08, sy: 0.14, sr: -0.08, laa: 2.82, las: 0.42, lel: 0.14, raa: -0.15, ras: 2.55, rat: -0.6, rel: 0.3, lfy: 0.14, lfz: 0.1, rfy: 0.12, rfp: 0.9, ny: 0.2, np: 0.05, lpf: 1, rpf: 1 }, 'out'],
  [0.46, { br: -1.52, by: -0.95, bp: 0.1, laa: 3.08, las: 0.4, lel: 0.25, lfx: -0.04, raa: -0.1, ras: 2.45, rat: -0.55, rel: 0.5, lfy: 0.14, lfz: 0.14, rfy: 0.3, rfz: 0.24, ny: 0.14, lpf: 1, rpf: 1 }, 'in'],
  [0.64, { br: -1.46, by: -0.9, bp: 0.12, laa: 2.9, las: 0.6, lel: 0.65, lfx: -0.04, raa: 0.15, ras: 2.0, rel: 0.85, lfy: 0.18, lfz: 0.2, rfy: 0.28, rfz: 0.28, np: 0.1, lpf: 0.7, rpf: 0.7 }],
  [0.84, { br: -0.7, by: -0.45, hy: -0.36, hp: 0.34, laa: 1.1, raa: 0.75, las: 0.55, ras: 0.7, lel: 0.6, rel: 0.7, lfx: 0.22, rfx: 0.14, lfz: 0.16, rfz: -0.12 }],
  [0.98, { br: -0.1, hy: -0.22, hp: 0.3, laa: 0.62, raa: 0.62, lel: 0.9, rel: 0.9, lfx: 0.18, rfx: 0.16 }],
  [1.1, GK],
];
/* standing one-hand stretch: step across, near glove out, far arm counterbalances */
const REACH: Key[] = [
  [0, GK],
  [0.05, { ...GK, hy: -0.22, hp: 0.28, sr: -0.06, lfx: 0.28, lfy: 0.08, laa: 0.9, las: 0.8, lel: 0.9 }, 'out'],
  [0.12, { hy: -0.19, hp: 0.16, hr: -0.14, sr: -0.2, sy: 0.22, lfx: 0.36, rfx: 0.1, lfz: 0.08, rfz: -0.08, rfp: 0.4, las: 1.96, laa: 1.26, lat: 0.07, lel: 0.1, ras: 0.52, raa: 0.55, rat: -0.15, rel: 1.11, np: -0.08, ny: 0.24, lpf: 1, rpf: 0.6 }, 'snap'],
  [0.3, { hy: -0.21, hp: 0.18, hr: -0.12, sr: -0.17, sy: 0.18, lfx: 0.34, rfx: 0.12, rfp: 0.35, las: 1.85, laa: 1.2, lat: 0.05, lel: 0.24, ras: 0.5, raa: 0.55, rel: 1.1, ny: 0.18, lpf: 1, rpf: 0.6 }],
  [0.44, { ...GK, hy: -0.19, lfx: 0.24, laa: 0.85, las: 0.8, lel: 0.8 }],
  [0.56, GK],
];
/* reflex leg save: sink on the standing leg and flick the boot wide */
const KICK: Key[] = [
  [0, GK],
  [0.1, { hy: -0.27, hp: 0.22, hr: 0.04, sr: -0.14, sy: 0.14, lfx: 0.56, lfz: 0.14, lfy: 0.16, lfp: -0.35, rfx: 0.1, rfz: -0.06, las: 0.51, laa: 1.03, lat: 0.34, lel: 0.62, ras: 0.45, raa: 0.95, rat: -0.2, rel: 0.75, np: 0.14, ny: 0.2, lpf: 1, rpf: 0.5 }, 'snap'],
  [0.26, { hy: -0.27, hp: 0.24, sr: -0.12, sy: 0.12, lfx: 0.52, lfz: 0.14, lfy: 0.08, lfp: -0.2, rfx: 0.12, las: 0.5, laa: 0.95, lel: 0.7, ras: 0.45, raa: 0.85, rel: 0.85, np: 0.12, ny: 0.14, lpf: 0.8, rpf: 0.5 }],
  [0.38, { ...GK, hy: -0.2, lfx: 0.26, lfy: 0.06 }],
  [0.5, GK],
];
/* angled side parry: both palms steer the ball wide of the post */
const SIDE_PARRY: Key[] = [
  [0, GK],
  [0.05, { ...GK, hy: -0.22, lfx: 0.24, lfy: 0.05, sy: 0.14, lpf: 1, rpf: 1 }, 'out'],
  [0.11, { hy: -0.17, hp: 0.16, hr: -0.07, sy: 0.32, sr: -0.12, lfx: 0.3, rfx: 0.1, lfz: 0.1, rfz: -0.1, rfp: 0.45, las: 1.3, laa: 0.95, lel: 0.55, ras: 1.2, raa: 0.0, rat: -0.95, rel: 0.95, ny: 0.22, lpf: 1, rpf: 1 }, 'snap'],
  [0.2, { hy: -0.15, hp: 0.16, sy: 0.42, sr: -0.14, lfx: 0.3, rfx: 0.1, rfp: 0.5, las: 1.45, laa: 1.15, lel: 0.2, ras: 1.3, raa: -0.05, rat: -0.9, rel: 0.55, ny: 0.24, lpf: 1, rpf: 1 }],
  [0.34, { hy: -0.21, hp: 0.22, sy: 0.3, lfx: 0.26, rfx: 0.14, las: 0.95, laa: 0.95, lel: 0.7, ras: 0.85, raa: 0.25, rat: -0.6, rel: 1.0, lpf: 0.8, rpf: 0.8 }],
  [0.54, GK],
];

export const CLIPS = {
  /* breathing with a slow weight shift from hip to hip */
  idle: clip([
    [0, {}],
    [0.8, { hy: -0.048, hx: 0.022, hr: -0.022, sr: 0.022, sp: 0.035, laa: 0.29, raa: 0.28, np: -0.02, lel: 0.45, rel: 0.42 }],
    [1.6, { hy: -0.034, sp: 0.01 }],
    [2.4, { hy: -0.048, hx: -0.022, hr: 0.022, sr: -0.022, sp: 0.035, laa: 0.28, raa: 0.29, ny: 0.05, lel: 0.42, rel: 0.45 }],
    [3.2, {}],
  ], 0, true),
  /* on the toes, small split-step bounce */
  ready: clip([
    [0, { hy: -0.14, hp: 0.26, lfx: 0.13, rfx: 0.13, lfz: 0.1, rfz: -0.1, lfp: 0.14, rfp: 0.2, laa: 0.5, raa: 0.5, lel: 0.9, rel: 0.9, np: -0.2 }],
    [0.26, { hy: -0.105, hp: 0.24, hx: 0.016, lfx: 0.13, rfx: 0.13, lfz: 0.1, rfz: -0.1, lfp: 0.28, rfp: 0.34, laa: 0.56, raa: 0.54, lel: 0.98, rel: 0.94, np: -0.2 }],
    [0.52, { hy: -0.145, hp: 0.27, lfx: 0.13, rfx: 0.13, lfz: 0.1, rfz: -0.1, lfp: 0.14, rfp: 0.2, laa: 0.5, raa: 0.5, lel: 0.9, rel: 0.9, np: -0.2 }],
    [0.78, { hy: -0.105, hp: 0.24, hx: -0.016, lfx: 0.13, rfx: 0.13, lfz: 0.1, rfz: -0.1, lfp: 0.28, rfp: 0.34, laa: 0.54, raa: 0.56, lel: 0.94, rel: 0.98, np: -0.2 }],
    [1.04, { hy: -0.14, hp: 0.26, lfx: 0.13, rfx: 0.13, lfz: 0.1, rfz: -0.1, lfp: 0.14, rfp: 0.2, laa: 0.5, raa: 0.5, lel: 0.9, rel: 0.9, np: -0.2 }],
  ], 0, true),
  shot: clip([
    [0, { hp: 0.14 }],
    [0.15, windUp, 'out'],
    [0.21, windUp],
    [0.27, strike, 'in'],
    [0.42, through_, 'out'],
    [0.56, { ...through_, rfy: 0.72, rfz: 0.56, by: 0.02 }],
    [0.7, { hy: -0.12, hp: 0.18, rfz: 0.34, rfy: 0.04, hyaw: 0.14, sy: -0.14, laa: 0.55, raa: 0.5 }],
    [0.78, { hy: -0.08, hp: 0.12, rfz: 0.2 }],
  ], 0.27),
  pass: clip([
    [0, {}],
    [0.08, { hy: -0.1, hp: 0.1, rfz: -0.3, rfy: 0.17, rfp: 0.4, lfz: 0.12, hyaw: -0.2, sy: 0.18, laa: 0.72, las: 0.35, raa: 0.45, ras: -0.35, np: 0.32 }, 'out'],
    [0.14, { hy: -0.08, rfz: 0.26, rfy: 0.08, hyaw: 0.2, rfx: -0.02, laa: 0.6, np: 0.38 }, 'in'],
    [0.24, { hy: -0.05, rfz: 0.46, rfy: 0.22, hyaw: 0.3, sy: -0.22, laa: 0.58, las: -0.3, ras: 0.3, np: 0.22 }, 'out'],
    [0.31, { hy: -0.07, hp: 0.09, rfz: 0.24, rfy: 0.08, hyaw: 0.12, laa: 0.4, raa: 0.35 }],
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
  /* standing tackle: load, stab, stay low, pop back up */
  tackle: clip([
    [0, { hp: 0.2, hy: -0.08 }],
    [0.06, { hy: -0.17, hp: 0.24, rfz: -0.18, rfy: 0.14, rfp: 0.7, lfz: 0.08, las: -0.3, ras: 0.55, lel: 0.9, rel: 0.9, sy: 0.18 }, 'out'],
    [0.14, { hy: -0.3, hp: 0.34, hyaw: 0.18, sy: -0.3, rfz: 0.7, rfy: 0.02, rfp: -0.28, lfz: -0.3, lfp: 0.55, laa: 0.85, las: 0.65, lel: 0.7, raa: 0.7, ras: -0.6, rel: 0.6, np: 0.12 }, 'snap'],
    [0.25, { hy: -0.31, hp: 0.36, hyaw: 0.2, sy: -0.3, rfz: 0.72, rfy: 0.02, rfp: -0.2, lfz: -0.3, lfp: 0.6, laa: 0.9, las: 0.6, lel: 0.75, raa: 0.75, ras: -0.6, rel: 0.65, np: 0.1 }],
    [0.36, { hy: -0.18, hp: 0.22, rfz: 0.22, rfy: 0.05, lfz: -0.08, lel: 0.8, rel: 0.8 }],
    [0.48, {}],
  ], 0.14),
  /* slide: hip drops to the turf, lead boot extended, trail knee folded, roll up out of it */
  slide: clip([
    [0, { hp: 0.25, hy: -0.08 }],
    [0.13, { bp: -1.05, by: -0.7, br: 0.22, rfz: 0.74, rfy: 0.2, rfp: -0.3, lfz: 0.12, lfy: 0.3, lfx: 0.1, lfp: 0.8, laa: 1.25, las: 0.2, lel: 0.5, raa: 0.85, ras: -0.85, rel: 0.45, hp: 0.1, np: 0.55, sp: 0.24 }, 'out'],
    [0.55, { bp: -1.16, by: -0.82, br: 0.26, rfz: 0.8, rfy: 0.12, rfp: -0.2, lfz: 0.1, lfy: 0.3, lfx: 0.12, lfp: 0.9, laa: 1.15, las: 0.3, lel: 0.6, raa: 0.7, ras: -0.95, rel: 0.4, np: 0.68, sp: 0.32 }],
    [0.76, { bp: -0.5, by: -0.45, br: 0.1, rfz: 0.45, rfy: 0.02, lfz: -0.15, lfy: 0.12, hy: -0.26, ras: -0.55, raa: 0.55, sp: 0.34, hp: 0.2 }],
    [0.9, { bp: -0.08, by: -0.05, hy: -0.2, hp: 0.28, rfz: 0.22, lfz: -0.14 }],
    [1.0, {}],
  ], 0.2),
  stumble: clip([
    [0, {}],
    [0.12, { hp: 0.55, sp: 0.28, hy: -0.18, rfz: 0.4, lfz: -0.3, lfy: 0.3, lfp: 0.7, laa: 1.45, raa: 1.05, las: 0.8, lel: 0.7, rel: 0.6, np: -0.35 }, 'out'],
    [0.3, { hp: 0.46, hy: -0.22, lfz: 0.38, rfz: -0.26, rfy: 0.22, rfp: 0.8, raa: 1.5, laa: 0.85, ras: 0.75, rel: 0.6, np: -0.3 }],
    [0.45, { hp: 0.26, hy: -0.14, lfz: 0.14, rfz: -0.04, rfy: 0.1, raa: 0.8, laa: 0.6, np: -0.15 }],
    [0.62, {}],
  ]),
  fall: clip([
    [0, {}],
    [0.14, { bp: 0.55, by: 0.1, las: 1.4, ras: 1.2, laa: 0.8, raa: 0.8, lel: 0.5, rel: 0.6, lfy: 0.3, rfz: -0.3, rfy: 0.4, np: -0.35 }, 'out'],
    [0.34, { bp: 1.5, by: -0.95, las: 2.35, ras: 2.15, laa: 0.62, raa: 0.62, lel: 0.9, rel: 0.95, lfy: 0.25, rfy: 0.45, rfz: -0.2, np: -0.6 }, 'in'],
    [0.46, { bp: 1.42, by: -0.82, las: 2.3, ras: 2.1, lel: 1.0, rel: 1.1, lfy: 0.3, rfy: 0.52, rfz: -0.3, np: -0.65 }, 'out'],
    [0.8, { bp: 1.52, by: -0.95, las: 2.1, ras: 1.8, lel: 1.2, rel: 1.35, lfy: 0.05, rfy: 0.2, np: -0.55 }],
    [1.08, { bp: 0.8, by: -0.45, hy: -0.32, las: 1.05, ras: 1.05, lel: 0.6, rel: 0.6, lfz: 0.3, rfz: -0.3, np: -0.3 }],
    [1.4, {}],
  ]),
  gkReady: clip([
    [0, GK],
    [0.3, { ...GK, hy: -0.115, hp: 0.23, las: 0.38, ras: 0.38, lel: 1.02, rel: 1.02, hx: 0.018, lfp: 0.2, rfp: 0.2 }],
    [0.6, { ...GK, hy: -0.155, hp: 0.27 }],
    [0.9, { ...GK, hy: -0.115, hp: 0.23, las: 0.38, ras: 0.38, lel: 1.02, rel: 1.02, hx: -0.018, lfp: 0.2, rfp: 0.2 }],
    [1.2, GK],
  ], 0, true),
  diveL: clip(DIVE, 0.3),
  diveR: clip(mirror(DIVE), 0.3),
  diveLowL: clip(DIVE_LOW, 0.27),
  diveLowR: clip(mirror(DIVE_LOW), 0.27),
  handReachL: clip(REACH, 0.11),
  handReachR: clip(mirror(REACH), 0.11),
  kickSaveL: clip(KICK, 0.1),
  kickSaveR: clip(mirror(KICK), 0.1),
  parryL: clip(SIDE_PARRY, 0.1),
  parryR: clip(mirror(SIDE_PARRY), 0.1),
  /* vertical leap, one glove tips over the bar, two-footed cushioned landing */
  tipHigh: clip([
    [0, GK],
    [0.07, { ...GK, hy: -0.3, hp: 0.36, las: -0.45, ras: -0.45, laa: 0.4, raa: 0.4, lel: 0.7, rel: 0.7, np: -0.45, lfp: 0.2, rfp: 0.2 }, 'out'],
    [0.2, { hy: 0.03, hp: -0.04, by: 0.56, sp: -0.16, sr: 0.1, ras: -0.23, raa: 2.98, rat: 0.97, rel: 0.1, las: 1.88, laa: 0.83, lat: -0.76, lel: 0.53, lfy: 0.34, lfz: 0.16, lfp: 0.7, rfy: 0.04, rfz: -0.08, rfp: 0.8, np: -0.4, lpf: 1, rpf: 1 }, 'out'],
    [0.36, { hy: 0.0, by: 0.48, sp: -0.12, sr: 0.1, ras: -0.3, raa: 2.85, rat: 0.8, rel: 0.25, las: 1.5, laa: 0.75, lat: -0.5, lel: 0.7, lfy: 0.24, lfz: 0.1, rfy: 0.08, rfp: 0.6, np: -0.3, lpf: 1, rpf: 1 }],
    [0.54, { ...GK, hy: -0.3, hp: 0.34, las: 0.7, ras: 0.7, laa: 0.75, raa: 0.75, lfx: 0.2, rfx: 0.2, np: -0.1 }, 'in'],
    [0.68, { ...GK, hy: -0.12, hp: 0.2 }],
    [0.8, GK],
  ], 0.2),
  /* two hands out early, give with the ball, wrap it into the chest */
  catch: clip([
    [0, GK],
    [0.09, { ...GK, hy: -0.13, hp: 0.16, sp: 0.04, las: 1.08, ras: 1.08, laa: 0.3, raa: 0.3, lat: -0.49, rat: -0.49, lel: 0.95, rel: 0.95, lfz: 0.14, rfz: -0.14, np: 0.04, lpf: 1, rpf: 1 }, 'snap'],
    [0.24, { ...CRADLE, hy: -0.19, hp: 0.24, sp: 0.2, rfz: -0.2, rfp: 0.3, np: 0.3 }, 'out'],
    [0.5, { ...CRADLE, hy: -0.08, hp: 0.12, sp: 0.1, np: 0.12 }],
    [0.8, CRADLE],
  ], 0.1),
  /* low scoop: drop the trail knee behind the ball, rise with it held tight */
  catchLow: clip([
    [0, GK],
    [0.12, { hy: -0.42, hp: 0.5, sp: 0.3, lfx: 0.16, rfx: 0.1, lfz: 0.2, rfz: -0.34, rfp: 1.0, las: 0.57, ras: 0.57, laa: 0.28, raa: 0.28, lat: -0.87, rat: -0.87, lel: 0.6, rel: 0.6, np: 0.3, lpf: 1, rpf: 1 }, 'snap'],
    [0.34, { ...CRADLE, hy: -0.38, hp: 0.4, sp: 0.28, lfx: 0.16, rfx: 0.1, lfz: 0.2, rfz: -0.3, rfp: 0.9, np: 0.36 }],
    [0.64, { ...CRADLE, hy: -0.13, hp: 0.16, sp: 0.12, np: 0.18 }],
    [0.85, CRADLE],
  ], 0.12),
  /* strong two-palm push at chest/face height */
  parry: clip([
    [0, GK],
    [0.08, { hy: -0.13, hp: 0.12, las: 1.35, ras: 1.35, laa: 0.14, raa: 0.14, lat: -0.35, rat: -0.35, lel: 0.95, rel: 0.95, lfx: 0.18, rfx: 0.18, lfz: 0.12, rfz: -0.14, lpf: 1, rpf: 1 }, 'out'],
    [0.15, { hy: -0.08, hp: 0.14, sp: 0.08, las: 1.62, ras: 1.62, laa: 0.06, raa: 0.06, lel: 0.22, rel: 0.22, lfx: 0.18, rfx: 0.18, lfz: 0.16, rfz: -0.18, rfp: 0.5, by: 0.03, lpf: 1, rpf: 1 }, 'snap'],
    [0.32, { hy: -0.2, hp: 0.18, las: 1.25, ras: 1.25, laa: 0.55, raa: 0.55, lel: 0.7, rel: 0.7, lfx: 0.18, rfx: 0.18, lfz: 0.1, rfz: -0.1, lpf: 0.8, rpf: 0.8 }],
    [0.58, GK],
  ], 0.12),
  celeb_roar: clip([
    [0, {}],
    [0.24, { hy: -0.27, hp: 0.34, sp: 0.16, np: 0.34, las: 0.25, ras: 0.25, laa: 0.35, raa: 0.35, lat: -0.32, rat: -0.32, lel: 1.55, rel: 1.55, lfx: 0.16, rfx: 0.16 }, 'out'],
    [0.46, { ...ROAR, hy: -0.08, hp: -0.06, sp: -0.14, np: -0.38 }, 'snap'],
    [0.82, { ...ROAR, hy: -0.18, hp: 0.04, sp: -0.02, np: -0.22, las: 2.0, ras: 2.0, lel: 1.55, rel: 1.55, laa: 0.8, raa: 0.8 }],
    [1.15, { ...ROAR, hy: -0.08, hp: -0.08, sp: -0.16, np: -0.4 }],
    [2.4, { ...ROAR, hy: -0.11, hp: -0.04, sp: -0.12, np: -0.34 }],
  ]),
  celeb_kneeslide: clip([
    [0, { hp: 0.2, hy: -0.08 }],
    [0.16, { hy: -0.34, hp: 0.14, lfz: -0.14, rfz: -0.3, rfy: 0.06, rfp: 1.1, lfp: 0.4, laa: 0.9, raa: 0.9, las: 0.6, ras: 0.6, lel: 0.9, rel: 0.9 }],
    [0.34, { ...KNEEL, hp: -0.1, sp: -0.1 }, 'out'],
    [0.9, { ...KNEEL, hp: -0.22, sp: -0.18, np: -0.4 }],
    [2.4, { ...KNEEL, hp: -0.18, sp: -0.15, np: -0.32 }],
  ]),
  celeb_backflip: clip([
    [0, {}],
    [0.25, { hy: -0.3, hp: 0.35, las: -0.9, ras: -0.9 }, 'out'],
    [0.5, { bp: -1.8, by: 0.95, las: 2.5, ras: 2.5, laa: 0.4, raa: 0.4, lfy: 0.45, rfy: 0.45, lfz: 0.25, rfz: 0.25 }, 'out'],
    [0.75, { bp: -4.6, by: 0.85, las: 1.2, ras: 1.2, lfy: 0.55, rfy: 0.55, lfz: 0.2, rfz: 0.2 }, 'lin'],
    [0.98, { bp: -6.283, by: 0, hy: -0.3, hp: 0.28, las: 0.7, ras: 0.7, laa: 0.7, raa: 0.7 }, 'lin'],
    [1.3, { bp: -6.283, hy: -0.03, ras: 2.85, raa: 0.58, rat: -1.18, rel: 0.4, laa: 0.5, las: 0.1, lel: 1.3, sp: -0.06, np: -0.2, lfx: 0.12, rfx: 0.12 }, 'out'],
    [2.4, { bp: -6.283, hy: -0.06, ras: 2.78, raa: 0.62, rat: -1.18, rel: 0.55, laa: 0.55, las: 0.1, lel: 1.35, sp: -0.08, np: -0.24, lfx: 0.12, rfx: 0.12 }],
  ]),
  /* right forearm sits low and in front, left rides higher and behind it */
  celeb_cross: clip([
    [0, {}],
    [0.2, { las: 0.5, ras: 0.6, laa: 0.8, raa: 0.8, lel: 1.3, rel: 1.3, hy: -0.1 }],
    [0.42, { ...CROSS, sp: -0.08 }, 'out'],
    [2.4, { ...CROSS, sp: -0.11, np: -0.16, hy: -0.045 }],
  ]),
  celeb_skypoint: clip([
    [0, {}],
    [0.22, { hy: -0.16, hp: 0.16, ras: 0.9, raa: 0.4, rel: 1.9, las: 0.1, np: 0.2 }],
    [0.48, { ...SKY, hy: -0.01 }, 'out'],
    [2.4, { ...SKY, hy: -0.035, np: -0.56, sp: -0.13 }],
  ]),
  celeb_flex: clip([
    [0, {}],
    [0.3, { hy: -0.2, hp: 0.25, laa: 0.9, raa: 0.9, las: 0.3, ras: 0.3, lel: 1.4, rel: 1.4, lfx: 0.2, rfx: 0.2 }, 'out'],
    [0.55, { ...FLEX, sp: -0.14 }, 'snap'],
    [1.4, { ...FLEX, hy: -0.2, sp: -0.05, lel: 1.82, rel: 1.82, np: 0.18 }],
    [2.4, { ...FLEX, sp: -0.14 }],
  ]),
  celeb_bow: clip([
    [0, {}],
    [0.5, { hp: 0.3, sp: 0.34, np: -0.28, ras: 0.39, raa: 0.27, rat: -1.08, rel: 1.84, las: -0.46, laa: 1.22, lat: 0.88, lel: 0.35, rfz: -0.35, rfp: 0.5, lfz: 0.1 }, 'out'],
    [2.4, { hp: 0.34, sp: 0.4, np: -0.36, ras: 0.42, raa: 0.27, rat: -1.08, rel: 1.9, las: -0.5, laa: 1.3, lat: 0.88, lel: 0.28, rfz: -0.35, rfp: 0.5, lfz: 0.1 }],
  ]),
  dejected: clip([
    [0, {}],
    [0.6, { hp: 0.2, sp: 0.28, np: 0.55, hy: -0.09, laa: 0.2, raa: 0.2, lel: 0.2, rel: 0.2 }],
    [1.4, { hp: 0.25, sp: 0.32, np: 0.62, ny: 0.25, hy: -0.11, laa: 0.22, raa: 0.22, lel: 0.26, rel: 0.26 }],
    [2.6, { hp: 0.22, sp: 0.28, np: 0.55, ny: -0.2, hy: -0.09, laa: 0.2, raa: 0.2, lel: 0.2, rel: 0.2 }],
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
