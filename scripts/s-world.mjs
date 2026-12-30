// Goal frame / net close-ups, goal ripple moment, standing vs slide tackle in live play.
export default async ({ run, shot }) => {
  await run(() => { const g = window.__game; g.startMatch(); g.endIntro(); window.sim(1.5); window.__c = null;
    const orig = g.updateCamera.bind(g); g.updateCamera = (dt) => { orig(dt); const c = window.__c; if (c) { g.camera.position.set(c[0], c[1], c[2]); g.camera.lookAt(c[3], c[4], c[5]); g.camera.fov = c[6]; g.camera.updateProjectionMatrix(); } };
  });
  const hideUI = () => document.head.insertAdjacentHTML('beforeend', '<style id="hu">.hud,.card,.fc-touch{display:none!important}</style>');
  await run(hideUI);
  const cam = async (name, c) => { await run((c) => (window.__c = c), c); await shot(name); };
  await cam('goal-34', [20.5, 3.2, 8, 26.6, 1.2, 0, 40]);
  await cam('goal-side', [27, 1.5, 11, 27, 1.2, 0, 32]);
  await cam('goal-front', [17, 1.6, 0.2, 26, 1.3, 0, 42]);
  await cam('goal-low', [23.5, 0.25, 6.5, 27, 1.2, 1.5, 46]);
  await run(() => { const g = window.__game, m = g.match; m.phase = 'play'; m.humanTeam = -1; m.keeperHold = null; const gk = m.keeperOf(1); gk.lock = 9; gk.pos.set(25, 0, -2.5); m.ball.pos.set(24.5, 1, 1); m.ball.vel.set(30, 1.5, 1); m.lastTouch = m.players[4];
    window.__c = [21.5, 2.2, 7.5, 27, 1.1, 0.5, 40]; for (let i = 0; i < 60 && !g.seq; i++) g.tick(1 / 60); window.sim(0.36); });
  await shot('goal-ripple');
  await cam('goal-ripple-side', [27.3, 1.6, 10, 27, 1.2, 0, 32]);
  // tackles in live framing
  for (const [name, d, t] of [['tackle-near', 1.3, 0.16], ['slide-mid', 3.6, 0.3]]) {
    const kind = await run(({ d, t }) => { const g = window.__game; g.startMatch(); g.endIntro(); const m = g.match; m.phase = 'play';
      const me = m.controlled, foe = m.players[9];
      for (const p of m.players) { p.pos.set(-22 + p.id * 2, 0, p.team ? 14 : -14); p.ai.react = 9; p.vel.set(0, 0, 0); }
      foe.pos.set(0, 0, 0); foe.yaw = -Math.PI / 2; m.ball.pos.set(-0.55, 0.155, 0); m.owner = foe;
      me.pos.set(-0.55 - d, 0, 0); me.yaw = Math.PI / 2;
      m.command(me, { type: 'tackle', power: 0.5, dir: me.want.clone(), age: 0 });
      window.__c = [-1.5, 1.5, 7, -1.2, 0.7, 0, 32];
      window.sim(t); return me.action?.type; }, { d, t });
    console.log(name, kind);
    await shot(name);
  }
};
