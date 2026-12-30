import { useRef, useState } from 'react';
import type { Engine } from '../game/engine';
import { TEAMS } from '../game/char/heroes';
import { DIFF, Difficulty } from '../game/sim/match';

export function Crest({ team }: { team: number }) {
  return (
    <svg className="crest" viewBox="0 0 40 46" aria-hidden="true">
      <path d="M3 3h34v24L20 43 3 27z" fill={team ? '#0f6fff' : '#e62344'} stroke="#fff" strokeWidth="2.5" strokeLinejoin="miter" />
      {team ? (
        <path d="M23 8 11 24h8l-3 13 13-19h-8z" fill="#fff" />
      ) : (
        <>
          <path d="M9 10l19 7-8 9z" fill="#c4ff00" />
          <circle cx="24" cy="24" r="7" fill="#c4ff00" />
        </>
      )}
    </svg>
  );
}

export function PlayIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 4v16l13-8z" />
    </svg>
  );
}

export function PauseIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="4" width="4.5" height="16" />
      <rect x="13.5" y="4" width="4.5" height="16" />
    </svg>
  );
}

export function SoundIcon({ off, size = 14 }: { off: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" aria-hidden="true">
      <path d="M11 5L6 9H2v6h4l5 4V5z" fill="currentColor" stroke="none" />
      {off ? (
        <>
          <line x1="21" y1="9" x2="15" y2="15" />
          <line x1="15" y1="9" x2="21" y2="15" />
        </>
      ) : (
        <>
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.8 5.8a9 9 0 0 1 0 12.4" />
        </>
      )}
    </svg>
  );
}

export function MusicIcon({ off, size = 14 }: { off: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" aria-hidden="true">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
      {off && <line x1="3" y1="3" x2="21" y2="21" stroke="#e62344" />}
    </svg>
  );
}

export function Controls() {
  const rows: { action: string; tag?: 'atk' | 'def' | 'sp'; kb: string; pad: string; touch: string }[] = [
    { action: 'Move', kb: 'WASD / Arrows', pad: 'Left stick', touch: 'Drag left side' },
    { action: 'Sprint', kb: 'Shift', pad: 'RT', touch: 'SPRINT' },
    { action: 'Pass', tag: 'atk', kb: 'J', pad: 'A', touch: 'PASS' },
    { action: 'Shoot (hold)', tag: 'atk', kb: 'K', pad: 'B', touch: 'SHOOT' },
    { action: 'Tackle · slides from range', tag: 'def', kb: 'J / K', pad: 'A / B', touch: 'TACKLE' },
    { action: 'Second defender (hold)', tag: 'def', kb: 'L', pad: 'Y', touch: '2ND DEF' },
    { action: 'Keeper rush (hold)', tag: 'def', kb: 'I', pad: 'X', touch: 'Double-tap 2ND DEF' },
    { action: 'Finesse shot', tag: 'atk', kb: 'O + K', pad: 'RB + B', touch: 'CURL + SHOOT' },
    { action: 'Through ball', tag: 'atk', kb: 'L', pad: 'Y', touch: 'THRU' },
    { action: 'Lob / cross', tag: 'atk', kb: 'I', pad: 'X', touch: 'LOB' },
    { action: 'Skill move', tag: 'atk', kb: 'U', pad: 'LT', touch: 'SKILL' },
    { action: 'Switch player', tag: 'def', kb: 'Q', pad: 'LB', touch: 'SWITCH' },
    { action: 'Hero power', tag: 'sp', kb: 'Space', pad: 'R3 / Select', touch: 'HERO' },
    { action: 'Pause', kb: 'Esc / P', pad: 'Start', touch: 'PAUSE' },
  ];
  return (
    <div className="controls-wrap">
      <table className="controls">
        <thead>
          <tr><th>Action</th><th>Keyboard</th><th>Gamepad</th><th>Touch</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.action} className={r.tag === 'sp' ? 'sp-row' : ''}>
              <td className="action-cell">{r.action}</td>
              <td><kbd>{r.kb}</kbd></td>
              <td><kbd className="pad">{r.pad}</kbd></td>
              <td><span className="touch-chip">{r.touch}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="hint-box">
        Aim passes and shots with your direction. Press a kick just before the ball arrives to hit it first time: high balls become volleys, headers, or bicycle kicks. Fill the hero meter with passes, tackles, saves, and shots on target.
      </div>
    </div>
  );
}

interface Props {
  engine: Engine;
  click: (fn: () => void) => () => void;
  level: number;
  setLevel: (n: number) => void;
}

export function HeroSelect({ engine, click, level, setLevel }: Props) {
  const team = TEAMS[0];
  const [sel, setSel] = useState(engine.settings.heroIndex);
  const [len, setLen] = useState(engine.settings.halfLen);
  const [face, setFace] = useState(false);
  const drag = useRef<number | null>(null);
  const h = team.heroes[sel];
  const color = '#' + h.element.toString(16).padStart(6, '0');

  const stat = (label: string, v: number) => {
    const score = Math.max(1, Math.min(10, Math.round((v - 0.6) * 16)));
    return (
      <div className="stat">
        <span className="stat-label">{label}</span>
        <div className="stat-bars">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} className={i < score ? 'on' : ''} />
          ))}
        </div>
        <strong className="stat-val">{score * 10}</strong>
      </div>
    );
  };

  return (
    <div className="screen select" style={{ '--c1': color } as React.CSSProperties}>
      <div
        className="drag-zone"
        onPointerDown={(e) => { drag.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (drag.current !== null) { engine.viewerDrag(e.clientX - drag.current); drag.current = e.clientX; } }}
        onPointerUp={() => (drag.current = null)}
      >
        <div className="rotate-hint">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <polyline points="21 3 21 9 15 9" />
          </svg>
          DRAG TO ROTATE
        </div>
      </div>

      <div className="info-card">
        <div className="info-top">
          <div className="kicker">SELECT HERO</div>
          <div className="role-chip">{h.role}</div>
        </div>
        <div className="hero-num" aria-hidden="true">{h.num}</div>
        <h2>{h.name}</h2>
        <h3><span className="element-dot" />{h.title}</h3>

        <div className="stats-group">
          {stat('SPEED', h.speed)}
          {stat('POWER', h.power)}
          {stat('TECHNIQUE', h.tech)}
          {stat('DEFENCE', h.defend)}
        </div>

        <div className="ability">
          <div className="ability-head">
            <small>HERO POWER</small>
            <b>{h.ability.name}</b>
          </div>
          <p>{h.ability.desc}</p>
        </div>

        <div className="info-actions">
          <button className="btn small ghost" onClick={click(() => { engine.viewerFace(!face); setFace(!face); })}>
            {face ? 'FULL BODY' : 'FACE VIEW'}
          </button>
          <button className="btn small ghost" onClick={click(() => engine.toGallery(0, sel))}>
            ANIMATIONS
          </button>
        </div>
      </div>

      <div className="bottom">
        <div className="roster">
          {team.heroes.map((r, i) => {
            const elColor = '#' + r.element.toString(16).padStart(6, '0');
            return (
              <button
                key={r.id}
                className={i === sel ? 'on' : ''}
                style={{ '--hc': '#' + r.hair.toString(16).padStart(6, '0'), '--ec': elColor } as React.CSSProperties}
                onClick={() => { setSel(i); engine.selectHero(i); }}
              >
                <div className="roster-bar" />
                <b>{r.num}</b>
                <span>{r.short}</span>
                <small>{r.role}</small>
              </button>
            );
          })}
        </div>

        <div className="options-card">
          <div className="opt-group">
            <span className="opt-label">DIFFICULTY</span>
            <div className="seg-row">
              {DIFF.map((d, i) => (
                <button key={d.name} className={`seg ${level === i ? 'on' : ''}`} onClick={click(() => { engine.settings.difficulty = i as Difficulty; setLevel(i); })}>
                  {d.name}
                </button>
              ))}
            </div>
          </div>
          <div className="opt-group">
            <span className="opt-label">MATCH LENGTH</span>
            <div className="seg-row">
              {[60, 90, 150].map((s) => (
                <button key={s} className={`seg ${len === s ? 'on' : ''}`} onClick={click(() => { engine.settings.halfLen = s; setLen(s); })}>
                  {s === 60 ? '2 × 1M' : s === 90 ? '2 × 1.5M' : '2 × 2.5M'}
                </button>
              ))}
            </div>
          </div>
          <div className="opt-actions">
            <button className="btn ghost" onClick={click(() => engine.toMenu())}>BACK</button>
            <button className="btn primary" onClick={click(() => engine.startMatch())}>
              <PlayIcon size={15} />
              <span>KICK OFF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
