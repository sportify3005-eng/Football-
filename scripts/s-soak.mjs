// Gameplay soak: full AI-vs-AI matches at each difficulty, reporting stats.
export default async ({ run }) => {
  for (const diff of [0, 1, 2]) {
    const r = await run((diff) => {
      const g = window.__game;
      g.settings.difficulty = diff; g.settings.halfLen = 90;
      g.startMatch(); g.endIntro();
      const m = g.match;
      m.humanTeam = -1; m.controlled = null;
      const ev = {}; const orig = m.emit.bind(m);
      m.emit = (e) => { const k = e.type === 'kick' ? 'kick_' + e.kind : e.type === 'banner' ? e.text.replace(/\+.*/, 'stoppage') : e.type; ev[k] = (ev[k] || 0) + 1; orig(e); };
      const render = g.pipe.render; g.pipe.render = () => {};
      let t = 0, stuck = 0, maxStuck = 0, last = m.ball.pos.clone(), bad = 0;
      while (t < 600 && g.screen !== 'results') {
        g.tick(1 / 60); t += 1 / 60;
        if (g.screen === 'halftime') g.continueHalf();
        if (m.ball.pos.distanceTo(last) < 0.02 && m.phase === 'play' && !m.keeperHold) stuck += 1 / 60; else stuck = 0;
        maxStuck = Math.max(maxStuck, stuck); last.copy(m.ball.pos);
        if (!isFinite(m.ball.pos.x) || m.players.some((p) => !isFinite(p.pos.x))) bad++;
      }
      g.pipe.render = render;
      return { diff, screen: g.screen, secs: Math.round(t), score: m.score, golden: m.golden, maxStuck: +maxStuck.toFixed(1), bad, ev, poss: m.possession.map(Math.round) };
    }, diff);
    console.log(JSON.stringify(r));
  }
};
