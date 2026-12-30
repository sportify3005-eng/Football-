// Behaviour audit: keeper save choice and success per shot type, tackle/slide threshold, AI-vs-AI soak.
export default async ({ run }) => {
  let t0 = Date.now();
  const lap = (n) => { console.log(`[${n}: ${((Date.now() - t0) / 1000).toFixed(0)}s]`); t0 = Date.now(); };
  if (!process.env.SOAK_ONLY) {
  const saves = await run(() => {
    window.__game.pipe.render = () => {};
    const g = window.__game;
    const cases = [
      ['straight chest', 0, 1.1, 18], ['straight low', 0.1, 0.3, 14], ['hard at body', 0.2, 1.2, 28],
      ['reach mid', 1.1, 1.2, 17], ['reach hard', 1.1, 1.2, 25], ['reach low', 1.1, 0.3, 22], ['top corner', 1.6, 2.3, 22],
      ['wide mid', 2.8, 1.3, 23], ['wide low', 2.8, 0.3, 22], ['over the bar', 0, 3.6, 24], ['wide of post', 5.5, 1, 24],
    ];
    const out = [];
    for (const [name, z, y, speed] of cases) {
      const tally = {}; let saved = 0, goals = 0; const N = 8;
      for (let n = 0; n < N; n++) {
        g.startMatch(); g.endIntro();
        const m = g.match; m.humanTeam = -1; g.seq = null;
        const gk = m.keeperOf(1);
        for (const p of m.players) if (p !== gk) p.pos.set(-20 + p.id * 0.5, 0, 14);
        m.phase = 'play'; gk.pos.set(24.8, 0, 0); gk.vel.set(0, 0, 0); gk.yaw = -Math.PI / 2;
        const side = n % 2 ? 1 : -1, x0 = 11, T = (24.8 - x0) / speed;
        const b = m.ball; b.pos.set(x0, 0.155, 0); 
        b.vel.set(speed, (y - 0.155) / T + 7 * T, (z * side) / T);
        if (y < 0.5) b.vel.y = 0.5;
        m.lastTouch = m.players[4]; m.shotLive = { team: 0, t: 0, super: false, player: m.players[4], knuckle: false };
        let act = null;
        for (let i = 0; i < 150; i++) {
          m.players.forEach((p) => { if (!p.keeper) { p.pos.set(-20 + p.id * 0.5, 0, 14); p.vel.set(0, 0, 0); } });
          g.tick(1 / 60);
          if (gk.action && !act) act = gk.action.clip;
          if (gk.stats.saves) { saved++; break; }
          if (m.score[0]) { goals++; break; }
        }
        tally[act ?? 'none'] = (tally[act ?? 'none'] ?? 0) + 1;
      }
      out.push(`${name.padEnd(15)} saved ${saved}/${N} goals ${goals} ${JSON.stringify(tally)}`);
    }
    return out;
  });
  console.log(saves.join('\n')); lap('saves');
  const tk = await run(() => {
    const g = window.__game, out = [];
    for (const d of [0.8, 1.4, 2.0, 2.2, 2.6, 3.4, 4.4, 5.0, 6.5]) {
      let kind, won = 0; const N = 6;
      for (let n = 0; n < N; n++) {
        g.startMatch(); g.endIntro(); const m = g.match; m.phase = 'play';
        const me = m.controlled, foe = m.players[9];
        for (const p of m.players) { p.pos.set(-22 + p.id, 0, p.team ? 15 : -15); p.ai.react = 9; }
        foe.pos.set(0, 0, 0); foe.yaw = -Math.PI / 2; m.ball.pos.set(-0.5, 0.155, 0); m.ball.vel.set(0, 0, 0); m.owner = foe;
        me.pos.set(-0.5 - d, 0, 0); me.yaw = Math.PI / 2;
        m.command(me, { type: 'tackle', power: 0.5, dir: me.want.clone(), age: 0 });
        kind = me.action?.type;
        for (let i = 0; i < 70; i++) { m.step(1 / 60); if (me.stats.tackles) break; }
        won += me.stats.tackles ? 1 : 0;
      }
      out.push(`ball at ${d}m -> ${kind}, won ${won}/${N}`);
    }
    return out;
  });
  console.log(tk.join('\n')); lap('tackle');
  }
  const soak = await run(() => {
    const g = window.__game, out = [];
    for (const diff of [0, 1, 2]) {
      const t = { goals: 0, shots: 0, onT: 0, saves: 0, tackles: 0, clips: {} };
      for (let n = 0; n < 8; n++) {
        g.settings.difficulty = diff; g.startMatch(); g.endIntro(); const m = g.match; m.humanTeam = -1; g.screen = 'soak';
        const seen = new Map();
        for (let i = 0; i < 60 * 240 && m.phase !== 'over'; i++) {
          if (m.phase === 'halftime') m.startSecondHalf();
          if (m.pendingSuper) m.releaseSuper();
          if (m.phase === 'goal' && m.phaseT > 1) m.afterGoal();
          m.step(1 / 60); m.events.length = 0;
          for (const p of m.players) if (p.keeper) { const a = p.action; if (a && seen.get(p.id) !== a) { t.clips[a.clip] = (t.clips[a.clip] ?? 0) + 1; } seen.set(p.id, a); }
          if (!Number.isFinite(m.ball.pos.x + m.ball.pos.y)) throw new Error('NaN ball');
        }
        t.goals += m.score[0] + m.score[1];
        for (const p of m.players) { t.shots += p.stats.shots; t.onT += p.stats.onTarget; t.saves += p.stats.saves; t.tackles += p.stats.tackles; }
      }
      out.push(`difficulty ${diff}: ${JSON.stringify(t)}`);
    }
    return out;
  });
  console.log(soak.join('\n'));
};
