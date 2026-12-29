// Real keyboard input test + CPU cost + draw statistics.
export default async ({ run, shot }, pg) => {
  await run(() => { const g = window.__game; g.startMatch(); g.endIntro(); window.sim(0.3); const m = g.match; window.log = []; const o = m.emit.bind(m); m.emit = (e) => { window.log.push(e.type === 'kick' ? 'kick_' + e.kind + (m.isHuman(e.player) ? '(me)' : '') : e.type); o(e); }; });
  const tap = async (code, hold = 0.05) => { await pg.keyboard.down(code); await run((h) => window.sim(h), hold); await pg.keyboard.up(code); await run(() => window.sim(0.5)); };
  const st = () => run(() => { const g = window.__game, m = g.match, c = m.controlled; return { ctl: c.hero.short, owner: m.owner?.hero.short, phase: m.phase, x: +c.pos.x.toFixed(1), z: +c.pos.z.toFixed(1), log: window.log.splice(0).filter((x) => x !== 'bounce' && x !== 'grass').join(' ') }; });
  console.log('start', JSON.stringify(await st()));
  await tap('KeyJ'); console.log('J pass', JSON.stringify(await st()));
  await pg.keyboard.down('KeyD'); await run(() => window.sim(0.8)); console.log('D move', JSON.stringify(await st()));
  await pg.keyboard.down('ShiftLeft'); await run(() => window.sim(0.8)); await pg.keyboard.up('ShiftLeft'); await pg.keyboard.up('KeyD'); console.log('sprint', JSON.stringify(await st()));
  // give the hero the ball for kicking tests
  const give = () => run(() => { const g = window.__game, m = g.match, p = m.players[4]; m.phase = 'play'; m.restart = null; m.keeperHold = null; m.controlled = p; p.action = null; p.pos.set(8, 0, 0); p.vel.set(0, 0, 0); p.yaw = Math.PI / 2; p.lock = 0; m.ball.reset(8.6, 0); m.owner = p; m.lastTouch = p; for (const o of m.players) if (o.team === 1 && !o.keeper) o.pos.set(-10, 0, o.id * 2 - 14); window.log.length = 0; });
  await give(); await tap('KeyL'); console.log('L through', JSON.stringify(await st()));
  await give(); await tap('KeyI'); console.log('I lob', JSON.stringify(await st()));
  await give(); await tap('KeyU'); console.log('U skill', JSON.stringify(await st()));
  await give(); await tap('KeyK', 0.6); console.log('K shot', JSON.stringify(await st()));
  await run(() => window.sim(8));
  await give(); await run(() => (window.__game.match.meter[0] = 100)); await tap('Space', 0.05); await run(() => window.sim(2.5)); console.log('Space super', JSON.stringify(await st()));
  await run(() => window.sim(12));
  await tap('KeyQ'); console.log('Q switch', JSON.stringify(await st()));
  await tap('Escape'); console.log('Esc', await run(() => window.__game.screen));
  await shot('c-pause');
  await tap('Escape'); console.log('Esc again', await run(() => window.__game.screen));
  const perf = await run(() => {
    const g = window.__game; const render = g.pipe.render; g.pipe.render = () => {};
    const t0 = performance.now(); for (let i = 0; i < 600; i++) g.tick(1 / 60); const cpu = (performance.now() - t0) / 600;
    g.pipe.render = render;
    const r = g.pipe.renderer; r.info.autoReset = false; r.info.reset(); g.tick(1 / 60); const out = { cpuMsPerTick: +cpu.toFixed(2), calls: r.info.render.calls, tris: r.info.render.triangles }; r.info.autoReset = true; return out;
  });
  console.log('perf', JSON.stringify(perf));
};
