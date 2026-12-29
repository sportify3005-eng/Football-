// Expression sheet plus consecutive match frames.
export default async ({ run, shot }, pg) => {
  await run(() => { const g = window.__game; g.toSelect(); g.viewer.spin = false; });
  const style = await pg.addStyleTag({ content: '.screen,.card{display:none !important}' });
  let n = 0;
  for (const i of [4, 1]) for (const e of ['neutral', 'focus', 'strain', 'joy', 'frustration']) {
    await run(([i, e]) => {
      const g = window.__game, v = g.viewer; const c = v.show(0, i); v.anim = 'idle'; v.frozen = 0; v.yaw = 0.25; v.framing = 1; v.offsetX = 0;
      v.update(0.016, 1); c.expression = e; c.blinkT = 2; c.animate(0.016, 0, 0, 1); v.update(0, 1); c.expression = e; c.setFace(e, false); v.render(g.pipe);
    }, [i, e]);
    await pg.screenshot({ path: `shots/f/x${n++}.png` });
  }
  await style.evaluate((s) => s.remove());
  await run(() => { const g = window.__game; g.startMatch(); g.endIntro(); window.sim(0.2); const m = g.match; m.humanTeam = -1; for (let i = 0; i < 3000 && !(m.phase === 'play' && Math.abs(m.ball.pos.x) > 17 && m.owner); i++) window.sim(1 / 30); m.humanTeam = 0; });
  for (let k = 0; k < 3; k++) { await run(() => { const g = window.__game; g.match.humanTeam = -1; window.sim(0.12); g.match.humanTeam = 0; }); await shot(`f/y${k}`); }
};
