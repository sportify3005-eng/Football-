import { useCallback, useRef, useState } from 'react';
import type { Engine, HudState } from '../game/engine';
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
        ['J', 'TACKLE'],
        ['K', 'SLIDE'],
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
        <div className="side home">
          <Crest team={0} />
          <span>{TEAMS[0].tag}</span>
        </div>
        <div className="nums">
          <b key={`a${hud.score[0]}`}>{hud.score[0]}</b>
          <i>–</i>
          <b key={`b${hud.score[1]}`}>{hud.score[1]}</b>
        </div>
        <div className="side away">
          <span>{TEAMS[1].tag}</span>
          <Crest team={1} />
        </div>
        <div className="time">
          <small>{hud.period}</small>
          <strong>{hud.clock}</strong>
          {hud.extra && <em>{hud.extra}</em>}
        </div>
      </div>

      <div className="top-right-btns">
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
 * FC Mobile style touch controls:
 * - Left: Virtual joystick / touchpad
 * - Right: Main bottom-right button (Skill/Sprint on ball, Sprint off ball)
 *          Arc buttons top -> bottom:
 *            Top:    Shoot / Tackle
 *            Middle: Through / 2nd Def (GK Rush)
 *            Bottom: Pass / Switch
 */
export function TouchControls({ engine, hud }: { engine: Engine; hud: HudState | null }) {
  const origin = useRef<{ x: number; y: number; id: number } | null>(null);
  const mainDownAt = useRef<number>(0);
  const [stick, setStick] = useState<{ dx: number; dy: number; active: boolean }>({ dx: 0, dy: 0, active: false });
  const [pressedBtn, setPressedBtn] = useState<string | null>(null);
  const [rushMode, setRushMode] = useState(false);

  const def = !!hud?.defending;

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
    engine.input.touchButton(b, true);
  };

  const releaseAction = (id: string, b: Button) => () => {
    setPressedBtn((prev) => (prev === id ? null : prev));
    engine.input.touchButton(b, false);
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

  const onMidDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setPressedBtn('mid');
    if (def) {
      setRushMode((r) => !r);
      engine.input.touchButton('shoot', true);
    } else {
      engine.input.touchButton('through', true);
    }
  };

  const onMidUp = () => {
    setPressedBtn((prev) => (prev === 'mid' ? null : prev));
    engine.input.touchButton(def ? 'shoot' : 'through', false);
  };

  return (
    <div className="fc-touch">
      {/* Left: Virtual Touchpad / Joystick */}
      <div
        className={`fc-pad-zone ${stick.active ? 'active' : ''}`}
        onPointerDown={(e) => {
          origin.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          e.currentTarget.setPointerCapture(e.pointerId);
          moveStick(e);
        }}
        onPointerMove={moveStick}
        onPointerUp={endStick}
        onPointerCancel={endStick}
      >
        <div className="fc-stick-base">
          <div className="fc-stick-cross" />
          <div
            className="fc-stick-knob"
            style={{ transform: `translate(${stick.dx * 36}px, ${stick.dy * 36}px)` }}
          />
        </div>
      </div>

      {/* Right: FC Mobile Action Cluster */}
      <div className="fc-cluster">
        {hud?.canSuper && (
          <button
            className={`fc-btn fc-super ready ${pressedBtn === 'super' ? 'is-down' : ''}`}
            onPointerDown={pressAction('super', 'super')}
            onPointerUp={releaseAction('super', 'super')}
            onPointerCancel={releaseAction('super', 'super')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
            </svg>
            <span>HERO</span>
          </button>
        )}

        {/* Top of arc: SHOOT / TACKLE */}
        <button
          className={`fc-btn fc-top ${def ? 'is-def' : 'is-shoot'} ${pressedBtn === 'top' ? 'is-down' : ''}`}
          onPointerDown={pressAction('top', def ? 'pass' : 'shoot')}
          onPointerUp={releaseAction('top', def ? 'pass' : 'shoot')}
          onPointerCancel={releaseAction('top', def ? 'pass' : 'shoot')}
        >
          <span>{def ? 'TACKLE' : 'SHOOT'}</span>
        </button>

        {/* Middle of arc: THROUGH / 2ND DEF (GK RUSH) */}
        <button
          className={`fc-btn fc-mid ${def ? 'is-def' : ''} ${pressedBtn === 'mid' ? 'is-down' : ''}`}
          onPointerDown={onMidDown}
          onPointerUp={onMidUp}
          onPointerCancel={onMidUp}
        >
          <span>{def ? (rushMode ? 'GK RUSH' : '2ND DEF') : 'THROUGH'}</span>
          {def && <small>{rushMode ? '2ND DEF' : 'GK RUSH'}</small>}
        </button>

        {/* Bottom of arc: PASS / SWITCH */}
        <button
          className={`fc-btn fc-bot ${def ? 'is-def' : 'is-pass'} ${pressedBtn === 'bot' ? 'is-down' : ''}`}
          onPointerDown={pressAction('bot', def ? 'switch' : 'pass')}
          onPointerUp={releaseAction('bot', def ? 'switch' : 'pass')}
          onPointerCancel={releaseAction('bot', def ? 'switch' : 'pass')}
        >
          <span>{def ? 'SWITCH' : 'PASS'}</span>
        </button>

        {/* Main Button (bottom-right anchor): SKILL / SPRINT (with ball) or SPRINT (without ball) */}
        <button
          className={`fc-btn fc-main ${pressedBtn === 'main' ? 'is-down' : ''}`}
          onPointerDown={onMainDown}
          onPointerUp={onMainUp}
          onPointerCancel={onMainUp}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M13 2L4 14h6.5L9.5 22l9.5-12h-6.5L13 2z" />
          </svg>
          <span>{def ? 'SPRINT' : 'SPRINT'}</span>
          <small>{def ? 'HOLD' : '& SKILL'}</small>
        </button>
      </div>
    </div>
  );
}
