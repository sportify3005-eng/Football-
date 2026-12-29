// Cinematic close-ups and a retina gameplay frame.
export default async ({ run, shot }) => {
  await run(() => window.sim(1));
  await run(() => { const g = window.__game; g.startMatch(); window.sim(4.2); });
  await shot('d-intro');
  await run(() => { const g = window.__game; g.endIntro(); g.match.humanTeam = -1; window.sim(6); g.match.humanTeam = 0; });
  await shot('d-play');
  await run(() => { const g = window.__game, m = g.match, p = m.players[9]; m.phase = 'play'; m.restart = null; m.keeperHold = null; p.action = null; p.pos.set(-10, 0, 1); p.vel.set(0, 0, 0); p.yaw = -Math.PI / 2; m.ball.reset(-10.6, 1); m.meter[1] = 100; m.command(p, { type: 'super', power: 1, dir: p.want.clone().set(-1, 0), age: 0 }); window.sim(0.7); });
  await shot('d-super');
};
