import { useCallback, useEffect, useRef, useState } from 'react';
import { CAMERA_MODES, type Engine, type HudState } from '../game/engine';
import type { Button } from '../game/input';
import { TEAMS } from '../game/char/heroes';
import { Crest, PauseIcon } from './Menus';

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

export function Hud({
  engine,
  hud,
  showTouch,
  onToggleTouch,
}: {
  engine: Engine;
  hud: HudState;
  showTouch: boolean;
  onToggleTouch: () => void;
}) {
  const radar = useCallback((el: HTMLCanvasElement | null) => { engine.radar = el; }, [engine]);
  const overlay = useCallback((el: HTMLDivElement | null) => { engine.overlay = el; }, [engine]);
  const h = hud.hero;
  const keyItems = hud.defending
    ? [
        ['J / K', 'TACKLE · SLIDE'],
        ['L', '2ND DEF'],
        ['I', 'GK RUSH'],
        ['Q', 'SWITCH'],
        ['SHIFT', 'SPRINT'],
      ]
    : [
        ['J', 'PASS'],
        ['K', 'SHOOT'],
        ['L', 'THRU'],
        ['I', 'LOB'],
        ['U', 'SKILL'],
      ];

  return (
    <div className={`hud ${hud.cinematic ? 'cine' : ''} ${showTouch ? 'has-touch' : ''}`}>
      <div ref={overlay} className="overlay" />

      <div className="scoreboard">
        <div className="time">
          <strong>{hud.clock}</strong>
          <small>{hud.period}</small>
          {hud.extra && <em>{hud.extra}</em>}
        </div>
        <div className="side home">
          <Crest team={0} />
          <span>{TEAMS[0].tag}</span>
        </div>
        <div className="nums">
          <b key={`a${hud.score[0]}`}>{hud.score[0]}</b>
          <i />
          <b key={`b${hud.score[1]}`}>{hud.score[1]}</b>
        </div>
        <div className="side away">
          <span>{TEAMS[1].tag}</span>
          <Crest team={1} />
        </div>
      </div>

      <div className="top-right-btns">
        <button
          className="icon-hud-btn cam-toggle-btn"
          onClick={() => engine.cycleCamera()}
          aria-label="Change camera angle"
          title="Change camera angle"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M23 7l-7 5 7 5V7z" />
            <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
          </svg>
          <span>{CAMERA_MODES.find((m) => m.id === hud.cameraMode)?.label ?? 'WIDE'}</span>
        </button>
        <button
          className={`icon-hud-btn ${showTouch ? 'active' : ''}`}
          onClick={onToggleTouch}
          aria-label="Toggle touch controls"
          title="Toggle FC Mobile touch controls"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <rect x="2" y="6" width="20" height="12" rx="2" />
            <circle cx="8" cy="12" r="2" fill="currentColor" stroke="none" />
            <circle cx="15" cy="10.5" r="1.2" fill="currentColor" stroke="none" />
            <circle cx="17.5" cy="13" r="1.2" fill="currentColor" stroke="none" />
          </svg>
        </button>
        <button className="pause-btn" onClick={() => engine.pause(true)} aria-label="Pause" title="Pause (Esc)">
          <PauseIcon size={15} />
        </button>
      </div>

      {h && (
        <div className="player-panel" style={{ '--c1': hex(h.element), '--c2': hex(h.element2) } as React.CSSProperties}>
          <div className="badge">
            <span>{h.num}</span>
          </div>
          <div className="meta">
            <div className="meta-top">
              <b>{h.name}</b>
              <small>{h.role}</small>
            </div>
            <div className="stamina" title="Stamina">
              <i style={{ width: `${hud.stamina * 100}%` }} className={hud.stamina < 0.25 ? 'low' : ''} />
            </div>
            <div className={`meter ${hud.canSuper ? 'full' : ''}`}>
              <i style={{ width: `${hud.meter}%` }} />
              <span>{hud.canSuper ? `HERO · ${h.ability.name}` : `HERO METER · ${Math.round(hud.meter)}%`}</span>
            </div>
          </div>
        </div>
      )}

      <div className="radar-box">
        <div className="foe">
          <div className="foe-head">
            <span>RIVAL</span>
            <strong>{Math.round(hud.foeMeter)}%</strong>
          </div>
          <div className="foe-track">
            <i style={{ width: `${hud.foeMeter}%` }} />
          </div>
        </div>
        <div className="radar-frame">
          <canvas ref={radar} className="radar" width={300} height={196} />
        </div>
      </div>

      {!showTouch && (
        <div className="keys">
          {keyItems.map(([k, label]) => (
            <span key={k} className="key-chip">
              <kbd>{k}</kbd>
              <span>{label}</span>
            </span>
          ))}
          {hud.canSuper && (
            <span className="key-chip super-chip">
              <kbd>SPACE</kbd>
              <span>HERO</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Starfall Strikers style touch controls (icons, comic circles, diagonal gradients,
 * wedge joystick, spinning sprint ring, conic shot charge arc) wired to Prism Strikers inputs.
 */
const SF_ICONS = {
  sprintskill: 'M8 8l13 12L8 32l4-12zM20 8l13 12-13 12 4-12z',
  sprinttackle: 'M7 9l11 11L7 31l3-11zM24 6h8l-3 12 6 3-6 3 3 10h-8l-3-10-5-4 5-4z',
  pass: 'M4 17h17l-3-9 18 12-18 12 3-9H4z',
  through: 'M4 30C10 18 18 14 26 14V7l12 11-12 11v-7c-7 0-13 3-18 10z',
  shoot: 'M25 11a11 11 0 1 1-.1 0zM2 12h13l-3 3H4zM1 20h12l-2 3H3zM4 28h11l1 3H7z',
  hero: 'M20 2l5 12 13 1-10 9 3 14-11-8-11 8 3-14L2 15l13-1z',
  switch: 'M8 15C12 7 26 5 32 14l4-3-1 14-13-4 5-3c-4-6-12-5-15 1zM32 25c-4 8-18 10-24 1l-4 3 1-14 13 4-5 3c4 6 12 5 15-1z',
  press: 'M14 6a5 5 0 1 1-.1 0zM28 6a5 5 0 1 1-.1 0zM8 18h12l-2 18h-8zM22 18h12l-2 18h-8z',
  gkrush: 'M9 36V16l4-1V6h4v9h2V4h4v11h2V6h4v12l5-3 2 4-9 11v6z',
} as const;

export function TouchControls({ engine, hud }: { engine: Engine; hud: HudState | null }) {
  const origin = useRef<{ x: number; y: number; id: number } | null>(null);
  const mainDownAt = useRef<number>(0);
  const shootDownAt = useRef<number | null>(null);
  const [stick, setStick] = useState<{ dx: number; dy: number; active: boolean }>({ dx: 0, dy: 0, active: false });
  const [pressedBtn, setPressedBtn] = useState<string | null>(null);
  const [charge, setCharge] = useState(0);
  const [midRush, setMidRush] = useState(false);
  const midTapAt = useRef(0);
  const midButton = useRef<Button>('through');
  const held = useRef(new Map<string, Button>());

  const def = !!hud?.defending;
  useEffect(() => () => engine.input.releaseTouch(), [engine]);

  useEffect(() => {
    if (pressedBtn !== 'top' || def) {
      setCharge(0);
      return;
    }
    let raf = 0;
    const loop = () => {
      if (shootDownAt.current !== null) {
        setCharge(Math.min(1, (performance.now() - shootDownAt.current) / 800));
        raf = requestAnimationFrame(loop);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [pressedBtn, def]);

  const moveStick = (e: React.PointerEvent) => {
    const o = origin.current;
    if (!o || o.id !== e.pointerId) return;
    let dx = (e.clientX - o.x) / 52;
    let dy = (e.clientY - o.y) / 52;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    engine.input.touchStick = { x: dx, y: dy };
    setStick({ dx, dy, active: true });
  };

  const endStick = (e: React.PointerEvent) => {
    if (origin.current?.id !== e.pointerId) return;
    origin.current = null;
    engine.input.touchStick = { x: 0, y: 0 };
    setStick({ dx: 0, dy: 0, active: false });
  };

  const pressAction = (id: string, b: Button) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setPressedBtn(id);
    if (id === 'top' && !def) shootDownAt.current = performance.now();
    held.current.set(id, b);
    engine.input.touchButton(b, true);
  };

  const releaseAction = (id: string) => () => {
    setPressedBtn((prev) => (prev === id ? null : prev));
    if (id === 'top') {
      shootDownAt.current = null;
      setCharge(0);
    }
    const b = held.current.get(id);
    if (b) engine.input.touchButton(b, false);
    held.current.delete(id);
  };

  // Main button: hold = Sprint; when player has ball, quick tap = Skill move
  const onMainDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    mainDownAt.current = performance.now();
    setPressedBtn('main');
    engine.input.touchButton('sprint', true);
  };

  const onMainUp = () => {
    const heldMs = performance.now() - mainDownAt.current;
    setPressedBtn((prev) => (prev === 'main' ? null : prev));
    engine.input.touchButton('sprint', false);
    if (!def && heldMs < 240) {
      engine.input.touchButton('skill', true);
      window.setTimeout(() => engine.input.touchButton('skill', false), 70);
    }
  };

  // Middle arc: THROUGH on the ball; off it, hold for 2nd defender, double-tap-hold to rush keeper
  const onMidDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setPressedBtn('mid');
    const now = performance.now();
    const isRush = def && now - midTapAt.current < 320;
    midButton.current = isRush ? 'lob' : 'through';
    setMidRush(isRush);
    midTapAt.current = now;
    engine.input.touchButton(midButton.current, true);
  };

  const onMidUp = () => {
    setPressedBtn((prev) => (prev === 'mid' ? null : prev));
    setMidRush(false);
    engine.input.touchButton(midButton.current, false);
  };

  const stickMag = Math.hypot(stick.dx, stick.dy);
  const stickAngle = Math.atan2(stick.dy, stick.dx);
  const midRole = def ? (midRush ? 'gkrush' : 'press') : 'through';

  return (
    <div className="sf-touch">
      {/* Left: Starfall Strikers Touchpad / Joystick */}
      <div
        className="sf-pad-zone"
        onPointerDown={(e) => {
          origin.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          e.currentTarget.setPointerCapture(e.pointerId);
          moveStick(e);
        }}
        onPointerMove={moveStick}
        onPointerUp={endStick}
        onPointerCancel={endStick}
      >
        <div className={`t-stick ${stick.active ? 'active' : ''}`}>
          <div
            className="t-wedge"
            style={{
              opacity: stickMag > 0.15 ? 1 : 0,
              transform: `rotate(${stickAngle}rad)`,
            }}
          />
          <div
            className="t-knob"
            style={{ transform: `translate(${stick.dx * 36}px, ${stick.dy * 36}px)` }}
          />
        </div>
      </div>

      {/* Right: Starfall Strikers Comic Radial Action Cluster */}
      <div className="sf-cluster">
        {hud?.canSuper && (
          <button
            className={`tbtn t-hero pop ${pressedBtn === 'super' ? 'down' : ''}`}
            data-role="hero"
            onPointerDown={pressAction('super', 'super')}
            onPointerUp={releaseAction('super')}
            onPointerCancel={releaseAction('super')}
          >
            <svg viewBox="0 0 40 40"><path d={SF_ICONS.hero} /></svg>
            <span>HERO</span>
          </button>
        )}

        {/* Top of arc: SHOOT / TACKLE */}
        <button
          className={`tbtn t-shoot pop ${!def && pressedBtn === 'top' ? 'charging' : ''} ${pressedBtn === 'top' ? 'down' : ''}`}
          data-role={def ? 'tackle' : 'shoot'}
          style={{ '--charge': charge } as React.CSSProperties}
          onPointerDown={pressAction('top', def ? 'pass' : 'shoot')}
          onPointerUp={releaseAction('top')}
          onPointerCancel={releaseAction('top')}
        >
          <svg viewBox="0 0 40 40"><path d={def ? SF_ICONS.sprinttackle : SF_ICONS.shoot} /></svg>
          <span>{def ? 'TACKLE' : 'SHOOT'}</span>
        </button>

        {/* Middle of arc: THROUGH / 2ND DEF (GK RUSH) */}
        <button
          className={`tbtn t-through pop ${pressedBtn === 'mid' ? 'down' : ''}`}
          data-role={midRole}
          onPointerDown={onMidDown}
          onPointerUp={onMidUp}
          onPointerCancel={onMidUp}
        >
          <svg viewBox="0 0 40 40"><path d={SF_ICONS[midRole]} /></svg>
          <span>{def ? (midRush ? 'GK RUSH' : '2ND DEF') : 'THROUGH'}</span>
        </button>

        {/* Bottom of arc: PASS / SWITCH */}
        <button
          className={`tbtn t-pass pop ${pressedBtn === 'bot' ? 'down' : ''}`}
          data-role={def ? 'switch' : 'pass'}
          onPointerDown={pressAction('bot', def ? 'switch' : 'pass')}
          onPointerUp={releaseAction('bot')}
          onPointerCancel={releaseAction('bot')}
        >
          <svg viewBox="0 0 40 40"><path d={def ? SF_ICONS.switch : SF_ICONS.pass} /></svg>
          <span>{def ? 'SWITCH' : 'PASS'}</span>
        </button>

        {/* Main anchor button: SPRINT & SKILL / SPRINT & TACKLE */}
        <button
          className={`tbtn t-anchor pop ${pressedBtn === 'main' ? 'down' : ''}`}
          data-role={def ? 'sprinttackle' : 'sprintskill'}
          onPointerDown={onMainDown}
          onPointerUp={onMainUp}
          onPointerCancel={onMainUp}
        >
          <svg viewBox="0 0 40 40"><path d={def ? SF_ICONS.sprinttackle : SF_ICONS.sprintskill} /></svg>
          <span>{def ? <>SPRINT<br />&amp; TACKLE</> : <>SPRINT<br />&amp; SKILL</>}</span>
        </button>
      </div>
    </div>
  );
}
