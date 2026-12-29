// Capture gameplay, super cinematic, goal, celebration, replay and results.
export default async ({ run, shot }) => {
  await run(() => { const g = window.__game; g.startMatch(); g.endIntro(); g.match.humanTeam = -1; window.sim(7); g.match.humanTeam = 0; g.match.controlled = g.match.owner && g.match.owner.team === 0 ? g.match.owner : g.match.players[4]; window.sim(0.05); });
  await shot('b-play');
  // super shot
  await run(() => {
    const g = window.__game, m = g.match, p = m.players[4];
    m.phase = 'play'; m.restart = null; p.action = null; m.keeperHold = null; m.controlled = p;
    p.pos.set(12, 0, 1); p.vel.set(0, 0, 0); p.yaw = Math.PI / 2; m.ball.reset(12.6, 1); m.owner = p; m.meter[0] = 100;
    m.command(p, { type: 'super', power: 1, dir: p.want.clone().set(1, 0), age: 0 });
    window.sim(0.9);
  });
  await shot('b-super');
  await run(() => window.sim(1.4));
  await shot('b-superfly');
  // make sure it ends in a goal
  await run(() => { const g = window.__game, m = g.match; if (m.phase !== 'goal') { m.phase = 'play'; m.keeperHold = null; m.ball.pos.set(24, 0.8, 1.5); m.ball.vel.set(24, 2, 0); m.lastTouch = m.players[4]; m.keeperOf(1).lock = 3; m.keeperOf(1).pos.set(25, 0, -2); } for (let i = 0; i < 90 && !g.seq; i++) window.sim(1 / 60); window.sim(0.2); });
  await shot('b-goal');
  await run(() => window.sim(0.9));
  await shot('b-net');
  await run(() => window.sim(1.3));
  await shot('b-celeb');
  await run(() => window.sim(1.0));
  await shot('b-celeb2');
  await run(() => window.sim(1.6));
  await shot('b-replay');
  await run(() => window.sim(3.4));
  await shot('b-replay2');
  await run(() => { const g = window.__game; window.sim(6); g.match.finish(); window.sim(1.2); });
  await shot('b-results');
};
