// Every screen: loading is transient, then menu, select, gallery, intro card, HUD, goal, pause, half time, help, results.
export default async ({ run, shot: snap, pg }) => {
  const shot = async (n) => { await new Promise((r) => setTimeout(r, 700)); await snap(`${process.env.PREFIX ?? ''}${n}`); };
  await run(() => window.sim(2));
  const click = async (text) => { await pg.getByRole('button', { name: text }).first().click(); await run(() => window.sim(0.2)); };
  await shot('ui-menu');
  await click('HOW TO PLAY'); await shot('ui-help'); await click('CLOSE');
  await click('PLAY MATCH'); await run(() => window.sim(0.6)); await shot('ui-select');
  await run(() => window.__game.toGallery(0, 4)); await run(() => window.sim(0.6)); await shot('ui-gallery');
  await run(() => window.__game.startMatch()); await run(() => window.sim(4)); await shot('ui-intro');
  await run(() => { const g = window.__game; g.endIntro(); g.match.humanTeam = -1; window.sim(6); g.match.humanTeam = 0; const m = g.match; m.controlled = m.players[4]; m.meter[0] = 100; window.sim(2); });
  await shot('ui-play');
  await run(() => window.__game.pause(true)); await shot('ui-pause');
  await run(() => { const g = window.__game; g.pause(false); const m = g.match; m.phase = 'play'; m.keeperHold = null; const gk = m.keeperOf(1); gk.lock = 9; gk.pos.set(25, 0, -2.5); m.ball.pos.set(24.5, 1, 1); m.ball.vel.set(30, 1.5, 1); m.lastTouch = m.players[4]; for (let i = 0; i < 90 && !g.seq; i++) window.sim(1 / 60); window.sim(1.0); });
  await shot('ui-goal');
  await run(() => window.sim(2.4)); await shot('ui-celebrate');
  await run(() => window.sim(1.2)); await shot('ui-replay');
  await run(() => { const g = window.__game; window.sim(8); g.match.phase = 'halftime'; g.match.phaseT = 0; window.sim(0.5); });
  await shot('ui-half');
  await run(() => { const g = window.__game; g.continueHalf(); window.sim(2); g.match.finish(); window.sim(2); });
  await shot('ui-results');
};
