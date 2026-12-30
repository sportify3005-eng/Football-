// Live in-match saves: peak contact and landing for each save family, seen from the pitch side of goal.
export default async ({ run, shot }) => {
  await run(() => { const g = window.__game; document.head.insertAdjacentHTML('beforeend', '<style>.hud,.card,.fc-touch{display:none!important}</style>');
    window.__c = null; const orig = g.updateCamera.bind(g); g.updateCamera = (dt) => { orig(dt); const c = window.__c; if (c) { g.camera.position.set(c[0], c[1], c[2]); g.camera.lookAt(c[3], c[4], c[5]); g.camera.fov = 36; g.camera.updateProjectionMatrix(); } }; });
  const cases = [['dive', 2.8, 1.4, 22], ['divelow', 2.6, 0.3, 21], ['catch', 0, 1.2, 17], ['scoop', 0, 0.3, 14], ['parry', 0.1, 1.5, 28], ['reach', 1.2, 1.3, 17], ['sideparry', 1.2, 1.4, 25], ['kick', 1.3, 0.3, 24], ['tip', 1.5, 2.4, 22]];
  for (const [name, z, y, speed] of cases) {
    const clip = await run(({ z, y, speed }) => {
      const g = window.__game; g.startMatch(); g.endIntro(); g.seq = null;
      const m = g.match; m.humanTeam = -1; const gk = m.keeperOf(1);
      const park = () => m.players.forEach((p) => { if (p !== gk) { p.pos.set(-20 + p.id * 0.5, 0, 14); p.vel.set(0, 0, 0); } });
      window.__c = [18.5, 1.7, 2.5, 25, 1.1, 0];
      let clip = null;
      for (let n = 0; n < 30; n++) {
        gk.action = null; gk.lock = 0; gk.stats.saves = 0; gk.char.stopClip(0.01); m.keeperHold = null; m.phase = 'play'; m.score[0] = 0;
        gk.pos.set(24.8, 0, 0); gk.vel.set(0, 0, 0); gk.yaw = -Math.PI / 2; gk.ai.react = 0; park();
        const x0 = 11, T = (24.8 - x0) / speed, b = m.ball;
        b.pos.set(x0, 0.155, 0); b.vel.set(speed * 1.06, (y - 0.155) / T + 7 * T, (z / T) * 1.06); if (y < 0.5) b.vel.y = 0.5;
        m.owner = null; m.lastTouch = m.players[4]; m.shotLive = { team: 0, t: 0, super: false, player: m.players[4], knuckle: false };
        for (let i = 0; i < 100 && !gk.stats.saves && !m.score[0]; i++) { park(); window.sim(1 / 60); }
        if (gk.stats.saves) { clip = gk.action?.clip + ' contact@' + gk.action?.t.toFixed(2) + ' ballY=' + m.ball.pos.y.toFixed(2); break; }
      }
      return clip;
    }, { z, y, speed });
    await run(() => window.sim(0.03));
    await shot(`sv-${name}-a`);
    await run(() => window.sim(0.38));
    await shot(`sv-${name}-b`);
    console.log(name, clip);
  }
};
