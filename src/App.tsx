import { useEffect, useRef, useState } from 'react';
import { Card, Engine, HudState, Results, Screen } from './game/engine';
import { TEAMS } from './game/char/heroes';
import { DIFF, Difficulty } from './game/sim/match';
import { Hud, TouchControls } from './ui/Hud';
import { Controls, Crest, HeroSelect, MusicIcon, PlayIcon, SoundIcon } from './ui/Menus';
import { HeroGallery } from './ui/Gallery';
import { usePadMenus } from './ui/usePadMenus';

const LOAD_LINES = [
  'LOADING SQUADS',
  'PREPARING PITCH',
  'LIGHTING STADIUM',
  'READY FOR KICK OFF',
];

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [hud, setHud] = useState<HudState | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<Results | null>(null);
  const [help, setHelp] = useState(false);
  const [muted, setMuted] = useState(false);
  const [music, setMusic] = useState(true);
  const [level, setLevel] = useState(1);
  const [showTouch, setShowTouch] = useState(true);

  usePadMenus(screen !== 'play' && screen !== 'intro' && screen !== 'loading');

  useEffect(() => {
    const e = new Engine(canvas.current!, { screen: setScreen, hud: setHud, card: setCard, loading: setProgress, results: setResults });
    setEngine(e);
    (window as unknown as { __game: Engine }).__game = e;
    void e.load();
    const wake = () => e.sound.resume();
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
      e.dispose();
    };
  }, []);

  const click = (fn: () => void) => () => {
    engine?.sound.resume();
    engine?.sound.ui('select');
    (document.activeElement as HTMLElement | null)?.blur();
    fn();
  };
  const inMatch = screen === 'play' || screen === 'paused' || screen === 'halftime';
  const loadPct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  const loadLine = LOAD_LINES[Math.min(LOAD_LINES.length - 1, Math.floor(progress * LOAD_LINES.length))];

  const outcome = results
    ? results.score[0] > results.score[1]
      ? { text: 'VICTORY', cls: 'win' }
      : results.score[0] < results.score[1]
        ? { text: 'DEFEAT', cls: 'loss' }
        : { text: 'DRAW', cls: 'draw' }
    : null;

  const statRow = (label: string, a: number, b: number, suffix = '') => {
    const total = a + b;
    const pctA = total > 0 ? Math.round((a / total) * 100) : 50;
    return (
      <div className="stat-split" key={label}>
        <div className="stat-split-top">
          <strong className="home">{a}{suffix}</strong>
          <span>{label}</span>
          <strong className="away">{b}{suffix}</strong>
        </div>
        <div className="stat-split-bar">
          <i className="home" style={{ width: `${pctA}%` }} />
          <i className="away" style={{ width: `${100 - pctA}%` }} />
        </div>
      </div>
    );
  };

  return (
    <div className="game">
      <canvas ref={canvas} />

      {engine && inMatch && hud && (
        <Hud engine={engine} hud={hud} showTouch={showTouch} onToggleTouch={() => setShowTouch((v) => !v)} />
      )}
      {engine && screen === 'play' && showTouch && <TouchControls engine={engine} hud={hud} />}

      {screen === 'loading' && (
        <div className="screen loading">
          <div className="loading-inner">
            <div className="kicker">5V5 HERO FOOTBALL</div>
            <div className="logo">PRISM<span>STRIKERS</span></div>
            <div className="bar-wrap">
              <div className="bar"><i style={{ width: `${loadPct}%` }} /></div>
              <span className="bar-pct">{loadPct}%</span>
            </div>
            <p>{loadLine}</p>
          </div>
        </div>
      )}

      {screen === 'menu' && engine && (
        <div className="screen menu">
          <div className="menu-col">
            <div className="kicker">5V5 HERO FOOTBALL</div>
            <h1 className="logo">PRISM<span>STRIKERS</span></h1>

            <div className="menu-actions">
              <button className="btn primary" onClick={click(() => engine.toSelect())}>
                <PlayIcon size={16} />
                <span>PLAY MATCH</span>
              </button>
              <button className="btn ghost" onClick={click(() => engine.toGallery(0, engine.settings.heroIndex))}>HERO DISPLAY</button>
              <button className="btn ghost" onClick={click(() => setHelp(true))}>HOW TO PLAY</button>
            </div>

            <div className="toggle-row">
              <button
                className={`pill-toggle ${!muted ? 'active' : ''}`}
                onClick={click(() => { engine.sound.setMuted(!muted); setMuted(!muted); })}
              >
                <SoundIcon off={muted} />
                <span>SFX {muted ? 'OFF' : 'ON'}</span>
              </button>
              <button
                className={`pill-toggle ${music ? 'active' : ''}`}
                onClick={click(() => { engine.sound.musicOn = !music; setMusic(!music); })}
              >
                <MusicIcon off={!music} />
                <span>MUSIC {music ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            <div className="versus-card">
              <div className="vs-team">
                <Crest team={0} />
                <b>{TEAMS[0].name}</b>
              </div>
              <em className="vs-badge">VS</em>
              <div className="vs-team">
                <b>{TEAMS[1].name}</b>
                <Crest team={1} />
              </div>
            </div>
          </div>
        </div>
      )}

      {screen === 'select' && engine && <HeroSelect engine={engine} click={click} level={level} setLevel={setLevel} />}
      {screen === 'gallery' && engine && <HeroGallery engine={engine} click={click} />}

      {screen === 'paused' && engine && (
        <div className="screen modal">
          <div className="panel pause-panel">
            <div className="kicker">MATCH PAUSED</div>
            <h2>PAUSED</h2>
            <button className="btn primary full-w" onClick={click(() => engine.pause(false))}>
              <PlayIcon size={15} />
              <span>RESUME</span>
            </button>
            <div className="opt-group center">
              <span className="opt-label">DIFFICULTY</span>
              <div className="seg-row">
                {DIFF.map((d, i) => (
                  <button
                    key={d.name}
                    className={`seg ${level === i ? 'on' : ''}`}
                    onClick={click(() => { engine.match.difficulty = engine.settings.difficulty = i as Difficulty; setLevel(i); })}
                  >
                    {d.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="pause-links">
              <button className="btn ghost full-w" onClick={click(() => setShowTouch((v) => !v))}>
                TOUCH CONTROLS: {showTouch ? 'ON' : 'OFF'}
              </button>
              <button className="btn ghost full-w" onClick={click(() => setHelp(true))}>CONTROLS</button>
              <button className="btn ghost full-w" onClick={click(() => engine.startMatch())}>RESTART MATCH</button>
              <button className="btn danger full-w" onClick={click(() => engine.toMenu())}>QUIT TO MENU</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'halftime' && engine && hud && (
        <div className="screen modal">
          <div className="panel">
            <div className="kicker">HALF TIME</div>
            <h2>SWITCHING ENDS</h2>
            <div className="final">
              <div className="final-team"><Crest team={0} /><small>{TEAMS[0].tag}</small></div>
              <span className="final-score">{hud.score[0]} <i>–</i> {hud.score[1]}</span>
              <div className="final-team"><Crest team={1} /><small>{TEAMS[1].tag}</small></div>
            </div>
            <button className="btn primary" onClick={click(() => engine.continueHalf())}>
              <PlayIcon size={15} />
              <span>SECOND HALF</span>
            </button>
          </div>
        </div>
      )}

      {screen === 'results' && engine && results && outcome && (
        <div className="screen results">
          <div className="panel results-panel">
            <div className="kicker">FULL TIME</div>
            <h2 className={`outcome-title ${outcome.cls}`}>{outcome.text}</h2>
            <div className="final">
              <div className="final-team"><Crest team={0} /><small>{TEAMS[0].tag}</small></div>
              <span className="final-score">{results.score[0]} <i>–</i> {results.score[1]}</span>
              <div className="final-team"><Crest team={1} /><small>{TEAMS[1].tag}</small></div>
            </div>

            <div className="stats-split-list">
              {statRow('POSSESSION', results.possession, 100 - results.possession, '%')}
              {results.stats.map((s) => statRow(s.label, s.a, s.b))}
            </div>

            <div className="motm">
              <div className="rating">{results.motm.rating.toFixed(1)}</div>
              <div className="motm-info">
                <small>PLAYER OF THE MATCH</small>
                <b>{results.motm.name}</b>
                <div className="motm-chips">
                  <span>{results.motm.team}</span>
                  <span>{results.motm.goals} G</span>
                  <span>{results.motm.assists} A</span>
                  <span>{results.motm.saves ? `${results.motm.saves} SV` : `${results.motm.tackles} TKL`}</span>
                </div>
              </div>
            </div>

            <div className="row">
              <button className="btn primary" onClick={click(() => engine.startMatch())}>REMATCH</button>
              <button className="btn ghost" onClick={click(() => engine.toSelect())}>CHANGE HERO</button>
              <button className="btn ghost" onClick={click(() => engine.toMenu())}>MENU</button>
            </div>
          </div>
        </div>
      )}

      {card && screen !== 'paused' && screen !== 'results' && screen !== 'menu' && screen !== 'select' && screen !== 'gallery' && (
        <div key={card.id} className={`card ${card.kind}`} style={{ '--c1': card.color ?? '#c4ff00', '--c2': card.color2 ?? '#c4ff00' } as React.CSSProperties}>
          <div className="card-band">
            {card.num !== undefined && <div className="card-num">{card.num}</div>}
            <div className="card-text">
              {card.kind === 'replay' && <span className="rec-dot" aria-hidden="true" />}
              {card.text}
            </div>
            {card.sub && <div className="card-sub">{card.sub}</div>}
          </div>
          {(card.kind === 'super' || card.kind === 'intro' || card.kind === 'replay' || card.kind === 'goal') && (
            <button
              type="button"
              className="card-skip"
              onClick={() => engine?.skipCinematic()}
              aria-label="Skip"
            >
              {card.kind === 'replay' ? 'SKIP REPLAY ›' : 'SKIP ›'}
            </button>
          )}
        </div>
      )}

      {help && (
        <div className="screen modal top" onClick={() => setHelp(false)}>
          <div className="panel wide" onClick={(e) => e.stopPropagation()}>
            <div className="kicker">CONTROLS</div>
            <h2>HOW TO PLAY</h2>
            <Controls />
            <button className="btn primary" onClick={click(() => setHelp(false))}>CLOSE</button>
          </div>
        </div>
      )}
    </div>
  );
}
