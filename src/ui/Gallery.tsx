import { useRef, useState } from 'react';
import type { Engine } from '../game/engine';
import type { ClipName } from '../game/anim/pose';
import { TEAMS } from '../game/char/heroes';

type AnimId = ClipName | 'run' | 'sprint';
type Category = 'MOVE' | 'ATTACK' | 'DEFEND' | 'KEEPER' | 'CELEB';

const ANIM_CATEGORIES: Record<Category, { id: AnimId; label: string }[]> = {
  MOVE: [
    { id: 'hero', label: 'HERO POSE' },
    { id: 'idle', label: 'IDLE' },
    { id: 'ready', label: 'READY' },
    { id: 'gkReady', label: 'GK STANCE' },
    { id: 'run', label: 'RUN' },
    { id: 'sprint', label: 'SPRINT' },
  ],
  ATTACK: [
    { id: 'shot', label: 'SHOT' },
    { id: 'pass', label: 'PASS' },
    { id: 'lob', label: 'LOB' },
    { id: 'volley', label: 'VOLLEY' },
    { id: 'header', label: 'HEADER' },
    { id: 'bicycle', label: 'BICYCLE' },
    { id: 'stepover', label: 'STEPOVER' },
    { id: 'roulette', label: 'ROULETTE' },
    { id: 'throwin', label: 'THROW-IN' },
  ],
  DEFEND: [
    { id: 'tackle', label: 'TACKLE' },
    { id: 'slide', label: 'SLIDE' },
    { id: 'stumble', label: 'STUMBLE' },
    { id: 'fall', label: 'FALL' },
  ],
  KEEPER: [
    { id: 'diveL', label: 'DIVE L' },
    { id: 'diveR', label: 'DIVE R' },
    { id: 'diveLowL', label: 'LOW DIVE L' },
    { id: 'diveLowR', label: 'LOW DIVE R' },
    { id: 'handReachL', label: 'HAND REACH L' },
    { id: 'handReachR', label: 'HAND REACH R' },
    { id: 'tipHigh', label: 'TIP HIGH' },
    { id: 'kickSaveL', label: 'KICK SAVE L' },
    { id: 'kickSaveR', label: 'KICK SAVE R' },
    { id: 'catch', label: 'CATCH' },
    { id: 'catchLow', label: 'LOW CATCH' },
    { id: 'parry', label: 'PARRY' },
    { id: 'parryL', label: 'PARRY L' },
    { id: 'parryR', label: 'PARRY R' },
  ],
  CELEB: [
    { id: 'celeb_roar', label: 'ROAR' },
    { id: 'celeb_kneeslide', label: 'KNEE SLIDE' },
    { id: 'celeb_backflip', label: 'BACKFLIP' },
    { id: 'celeb_cross', label: 'ARMS CROSS' },
    { id: 'celeb_skypoint', label: 'SKY POINT' },
    { id: 'celeb_flex', label: 'FLEX' },
    { id: 'celeb_bow', label: 'BOW' },
    { id: 'dejected', label: 'DEJECTED' },
  ],
};

const CATS: Category[] = ['MOVE', 'ATTACK', 'DEFEND', 'KEEPER', 'CELEB'];
const SPEEDS = [0.25, 0.5, 1];

interface Props {
  engine: Engine;
  click: (fn: () => void) => () => void;
}

export function HeroGallery({ engine, click }: Props) {
  const [teamId, setTeamId] = useState(0);
  const [heroIdx, setHeroIdx] = useState(engine.settings.heroIndex);
  const [cat, setCat] = useState<Category>(TEAMS[0].heroes[engine.settings.heroIndex]?.role === 'GK' ? 'KEEPER' : 'MOVE');
  const [anim, setAnim] = useState<AnimId>('hero');
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(true);
  const [spin, setSpin] = useState(false);
  const [face, setFace] = useState(false);
  const drag = useRef<number | null>(null);

  const team = TEAMS[teamId];
  const hero = team.heroes[heroIdx];
  const color = '#' + hero.element.toString(16).padStart(6, '0');

  const pickTeam = (tid: number) => {
    setTeamId(tid);
    setHeroIdx(0);
    engine.galleryHero(tid, 0);
  };

  const pickHero = (idx: number) => {
    setHeroIdx(idx);
    engine.galleryHero(teamId, idx);
  };

  const pickAnim = (id: AnimId) => {
    setAnim(id);
    setPlaying(true);
    engine.galleryAnim(id);
  };

  const togglePlay = () => {
    const next = !playing;
    setPlaying(next);
    engine.viewer.paused = !next;
  };

  const changeSpeed = (s: number) => {
    setSpeed(s);
    engine.viewer.speed = s;
  };

  const toggleLoop = () => {
    const next = !loop;
    setLoop(next);
    engine.viewer.loop = next;
  };

  const toggleSpin = () => {
    const next = !spin;
    setSpin(next);
    engine.viewer.spin = next;
  };

  const toggleFace = () => {
    const next = !face;
    setFace(next);
    engine.viewerFace(next);
  };

  return (
    <div className="screen gallery" style={{ '--c1': color } as React.CSSProperties}>
      {/* Full-canvas drag-to-rotate stage */}
      <div
        className="gal-drag"
        onPointerDown={(e) => {
          drag.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current !== null) {
            engine.viewerDrag(e.clientX - drag.current);
            drag.current = e.clientX;
          }
        }}
        onPointerUp={() => (drag.current = null)}
      >
        <div className="gal-hint">DRAG TO ROTATE</div>
      </div>

      {/* Top header bar */}
      <div className="gal-top">
        <button className="btn small ghost" onClick={click(() => engine.toMenu())}>
          ← MENU
        </button>
        <div className="gal-hero-badge">
          <span className="gal-num">{hero.num}</span>
          <div>
            <small>{team.name} · {hero.role}</small>
            <b>{hero.name}</b>
          </div>
        </div>
        <div className="gal-view-btns">
          <button className={`gal-chip ${face ? 'on' : ''}`} onClick={click(toggleFace)}>
            {face ? 'FULL BODY' : 'FACE'}
          </button>
          <button className={`gal-chip ${spin ? 'on' : ''}`} onClick={click(toggleSpin)}>
            SPIN
          </button>
          <button className="gal-chip" onClick={click(() => engine.galleryResetAngle())}>
            RESET
          </button>
        </div>
      </div>

      {/* Left panel: team + hero selector */}
      <div className="gal-left">
        <div className="gal-team-tabs">
          <button className={`gal-team-tab t0 ${teamId === 0 ? 'on' : ''}`} onClick={click(() => pickTeam(0))}>
            {TEAMS[0].tag}
          </button>
          <button className={`gal-team-tab t1 ${teamId === 1 ? 'on' : ''}`} onClick={click(() => pickTeam(1))}>
            {TEAMS[1].tag}
          </button>
        </div>
        <div className="gal-roster">
          {team.heroes.map((h, i) => {
            const el = '#' + h.element.toString(16).padStart(6, '0');
            return (
              <button
                key={h.id}
                className={`gal-hero-row ${i === heroIdx ? 'on' : ''}`}
                style={{ '--ec': el } as React.CSSProperties}
                onClick={click(() => pickHero(i))}
              >
                <span className="gal-hnum">{h.num}</span>
                <span className="gal-hname">{h.short}</span>
                <span className="gal-hrole">{h.role}</span>
              </button>
            );
          })}
        </div>
        {teamId === 0 && (
          <button
            className="btn primary small gal-play-btn"
            onClick={click(() => {
              engine.settings.heroIndex = heroIdx;
              engine.startMatch();
            })}
          >
            PLAY AS {hero.short}
          </button>
        )}
      </div>

      {/* Right panel: animation categories & playback controls */}
      <div className="gal-right">
        <div className="gal-cats">
          {CATS.map((c) => (
            <button key={c} className={`gal-cat ${cat === c ? 'on' : ''}`} onClick={click(() => setCat(c))}>
              {c}
            </button>
          ))}
        </div>

        <div className="gal-anims">
          {ANIM_CATEGORIES[cat].map((item) => (
            <button
              key={item.id}
              className={`gal-anim-btn ${anim === item.id ? 'on' : ''}`}
              onClick={() => pickAnim(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="gal-controls">
          <div className="gal-ctrl-row">
            <button className={`gal-chip grow ${playing ? 'on' : ''}`} onClick={click(togglePlay)}>
              {playing ? 'PAUSE' : 'PLAY'}
            </button>
            <button className="gal-chip" onClick={click(() => { setPlaying(true); engine.viewer.paused = false; engine.viewer.resetAnim(); })}>
              REPLAY
            </button>
            <button className={`gal-chip ${loop ? 'on' : ''}`} onClick={click(toggleLoop)}>
              LOOP
            </button>
          </div>
          <div className="gal-ctrl-row">
            <span className="gal-spd-lbl">SPEED</span>
            {SPEEDS.map((s) => (
              <button
                key={s}
                className={`gal-chip ${speed === s ? 'on' : ''}`}
                onClick={click(() => changeSpeed(s))}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
