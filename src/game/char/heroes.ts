export type HairStyle = 'flame' | 'ponytail' | 'mohawk' | 'curtain' | 'headband' | 'bolt' | 'frost' | 'dreads' | 'cowlick' | 'slick' | 'crop' | 'slickfade';
export type AbilityKind = 'shot' | 'dash' | 'wall' | 'keeper';

export interface Hero {
  id: string;
  name: string;
  short: string;
  title: string;
  num: number;
  role: 'GK' | 'DF' | 'MF' | 'WG' | 'ST';
  height: number; // metres
  shoulders: number;
  bulk: number;
  legs: number; // leg length multiplier
  skin: number;
  hair: number;
  hairHi: number;
  eye: number;
  brow: number; // brow thickness
  eyeShape: 'sharp' | 'calm' | 'wide' | 'fierce';
  jaw: number; // jaw width
  mark?: 'scar' | 'bandage' | 'stripes' | 'mole';
  style: HairStyle;
  element: number; // aura colour
  element2: number;
  ability: { kind: AbilityKind; name: string; desc: string };
  celebration: 'roar' | 'kneeslide' | 'backflip' | 'cross' | 'skypoint' | 'flex' | 'bow';
  speed: number;
  power: number;
  tech: number;
  defend: number;
}

export interface Team {
  id: number;
  name: string;
  tag: string;
  shirt: number;
  accent: number;
  shorts: number;
  socks: number;
  boots: number;
  gkShirt: number;
  gkAccent: number;
  mascot: string;
  heroes: Hero[];
}

export const TEAMS: Team[] = [
  {
    id: 0,
    name: 'CRIMSON COMETS',
    tag: 'CMT',
    shirt: 0xf0284a,
    accent: 0xffd23f,
    shorts: 0x2b1450,
    socks: 0xf0284a,
    boots: 0xffd23f,
    gkShirt: 0xffa41b,
    gkAccent: 0x2b1450,
    mascot: 'Blaze the Comet Fox',
    heroes: [
      { id: 'dozan', name: 'DOZAN MORI', short: 'MORI', title: 'The Mountain Gate', num: 1, role: 'GK', height: 1.95, shoulders: 1.2, bulk: 1.14, legs: 1.0, skin: 0xf2b98f, hair: 0x2a2140, hairHi: 0x7a6fc0, eye: 0x8a5a20, brow: 1.4, eyeShape: 'calm', jaw: 1.14, mark: 'bandage', style: 'headband', element: 0xffa41b, element2: 0xfff1a8, ability: { kind: 'keeper', name: 'SUNFIRE BASTION', desc: 'A blazing wall of reflexes: nothing gets through for a moment.' }, celebration: 'cross', speed: 0.9, power: 0.9, tech: 0.8, defend: 1.1 },
      { id: 'goro', name: 'GORO IWATA', short: 'IWATA', title: 'Iron Boar', num: 4, role: 'DF', height: 1.89, shoulders: 1.26, bulk: 1.2, legs: 0.98, skin: 0xd6946d, hair: 0x12101a, hairHi: 0xff9c24, eye: 0xff881a, brow: 1.72, eyeShape: 'fierce', jaw: 1.16, mark: 'scar', style: 'slickfade', element: 0xff8c1a, element2: 0xffe48f, ability: { kind: 'wall', name: 'BEDROCK BREAKER', desc: 'Stomps a shockwave that flattens nearby rivals and claims the ball.' }, celebration: 'flex', speed: 0.9, power: 1.05, tech: 0.8, defend: 1.2 },
      { id: 'juno', name: 'JUNO VALE', short: 'VALE', title: 'Gale Runner', num: 7, role: 'WG', height: 1.75, shoulders: 1.0, bulk: 0.93, legs: 1.07, skin: 0xf4be96, hair: 0xf2a91b, hairHi: 0xfff099, eye: 0x00c875, brow: 1.2, eyeShape: 'sharp', jaw: 1.02, mark: 'stripes', style: 'crop', element: 0x20f296, element2: 0xd6fff0, ability: { kind: 'dash', name: 'GALE STEP', desc: 'Blurs forward, untouchable, with the ball at full speed.' }, celebration: 'backflip', speed: 1.15, power: 0.9, tech: 1.1, defend: 0.8 },
      { id: 'kai', name: 'KAI ARDEN', short: 'ARDEN', title: 'The Conductor', num: 8, role: 'MF', height: 1.85, shoulders: 1.1, bulk: 1.0, legs: 1.08, skin: 0xf2bfa0, hair: 0x181a3d, hairHi: 0xa98bff, eye: 0x8352ff, brow: 1.26, eyeShape: 'sharp', jaw: 1.07, style: 'curtain', element: 0x9b5cff, element2: 0xe6d6ff, ability: { kind: 'shot', name: 'NEBULA ARC', desc: 'A swerving cosmic strike that bends around the keeper.' }, celebration: 'bow', speed: 1.0, power: 1.0, tech: 1.2, defend: 0.95 },
      { id: 'rai', name: 'RAI HOMURA', short: 'HOMURA', title: 'Crimson Comet', num: 10, role: 'ST', height: 1.8, shoulders: 1.08, bulk: 1.02, legs: 1.02, skin: 0xfbc39a, hair: 0xe8231f, hairHi: 0xffc44d, eye: 0xf06a12, brow: 1.35, eyeShape: 'sharp', jaw: 1.06, mark: 'bandage', style: 'flame', element: 0xff5a1f, element2: 0xffe14a, ability: { kind: 'shot', name: 'METEOR BREAKER', desc: 'A burning meteor of a shot. Raw, unstoppable power.' }, celebration: 'roar', speed: 1.08, power: 1.18, tech: 1.05, defend: 0.75 },
    ],
  },
  {
    id: 1,
    name: 'AZURE TEMPEST',
    tag: 'TMP',
    shirt: 0xf4f6ff,
    accent: 0x1668ff,
    shorts: 0x1668ff,
    socks: 0xf4f6ff,
    boots: 0x19e0ff,
    gkShirt: 0x23d18b,
    gkAccent: 0x0c2b4a,
    mascot: 'Volt the Storm Hawk',
    heroes: [
      { id: 'viktor', name: 'VIKTOR HALE', short: 'HALE', title: 'Glacier Hand', num: 1, role: 'GK', height: 1.99, shoulders: 1.04, bulk: 0.92, legs: 1.14, skin: 0xf5cbb0, hair: 0x1c5c8c, hairHi: 0x9fe8ff, eye: 0x1677b8, brow: 1.2, eyeShape: 'sharp', jaw: 1.1, style: 'slick', element: 0x49d8ff, element2: 0xe4fbff, ability: { kind: 'keeper', name: 'ABSOLUTE ZERO', desc: 'Freezes the goal mouth.' }, celebration: 'cross', speed: 0.9, power: 0.9, tech: 0.85, defend: 1.1 },
      { id: 'atlas', name: 'ATLAS DRUMM', short: 'DRUMM', title: 'Thunder Wall', num: 5, role: 'DF', height: 1.98, shoulders: 1.3, bulk: 1.22, legs: 1.02, skin: 0x8d5538, hair: 0x1b1430, hairHi: 0x6f8cff, eye: 0x3b6cff, brow: 1.6, eyeShape: 'calm', jaw: 1.16, style: 'dreads', element: 0x5c7cff, element2: 0xcfd8ff, ability: { kind: 'wall', name: 'THUNDERCLAP', desc: 'A shockwave that sweeps the ball away.' }, celebration: 'flex', speed: 0.92, power: 1.05, tech: 0.85, defend: 1.18 },
      { id: 'pip', name: 'PIP SPARROW', short: 'SPARROW', title: 'Little Cyclone', num: 9, role: 'WG', height: 1.54, shoulders: 0.86, bulk: 0.94, legs: 0.9, skin: 0xffcda6, hair: 0x1fb86a, hairHi: 0xd8ff8a, eye: 0x128a9c, brow: 1.1, eyeShape: 'wide', jaw: 0.94, mark: 'bandage', style: 'cowlick', element: 0x8cff3d, element2: 0xf0ffd0, ability: { kind: 'dash', name: 'CYCLONE HOP', desc: 'A whirlwind burst past everyone.' }, celebration: 'backflip', speed: 1.16, power: 0.85, tech: 1.12, defend: 0.8 },
      { id: 'nico', name: 'NICO FROST', short: 'FROST', title: 'Silver Mind', num: 6, role: 'MF', height: 1.76, shoulders: 0.94, bulk: 0.9, legs: 1.04, skin: 0xf9d5bd, hair: 0xc9dcff, hairHi: 0xffffff, eye: 0x2aa8d8, brow: 0.9, eyeShape: 'calm', jaw: 0.97, style: 'frost', element: 0x8fe8ff, element2: 0xffffff, ability: { kind: 'shot', name: 'DIAMOND DUST', desc: 'An icy knuckleball that dips late.' }, celebration: 'skypoint', speed: 1.0, power: 0.98, tech: 1.18, defend: 1.0 },
      { id: 'ren', name: 'REN KUROGANE', short: 'KUROGANE', title: 'Black Lightning', num: 11, role: 'ST', height: 1.85, shoulders: 1.14, bulk: 1.0, legs: 1.08, skin: 0xeab08a, hair: 0x17122a, hairHi: 0x52c8ff, eye: 0x18c8ff, brow: 1.3, eyeShape: 'fierce', jaw: 1.08, mark: 'scar', style: 'bolt', element: 0x27d9ff, element2: 0xfff26b, ability: { kind: 'shot', name: 'RAIJIN LANCE', desc: 'A lightning-fast spear of a shot.' }, celebration: 'kneeslide', speed: 1.1, power: 1.14, tech: 1.06, defend: 0.75 },
    ],
  },
];
