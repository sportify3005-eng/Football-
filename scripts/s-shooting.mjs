// Shooting fairness: human shots vs the AI keeper (no defenders).
export default async ({ run }) => {
  const r = await run(() => {
    const g = window.__game, out = [];
    const render = g.pipe.render; g.pipe.render = () => {};
    for (const diff of [0, 1, 2]) for (const [dist, type, power] of [[7, 'shot', 0.5], [13, 'shot', 0.7], [19, 'shot', 0.8], [13, 'finesse', 0.6], [13, 'shot', 1]]) {
      g.settings.difficulty = diff; g.startMatch(); g.endIntro();
      const m = g.match; let goals = 0, saves = 0, other = 0; const N = 40;
      const o = m.emit.bind(m); let res = null; m.emit = (e) => { if (e.type === 'goal') res = 'g'; if (e.type === 'save') res ||= 's'; o(e); };
      for (let i = 0; i < N; i++) {
        g.seq = null; g.replay = null;
        m.phase = 'play'; m.restart = null; m.keeperHold = null; m.clock = 0; m.shotLive = null; m.pendingSuper = null;
        for (const p of m.players) { p.action = null; p.celebrating = false; p.lock = 0; p.vel.set(0, 0, 0); p.ai.react = 0; if (!p.keeper) p.pos.set(-20, 0, -15 + p.id); }
        const d = m.dirOf(0), gk = m.keeperOf(1), p = m.players[4], z = (i % 5 - 2) * 2.5;
        gk.pos.set(d * 24.2, 0, z * 0.2); gk.yaw = d > 0 ? -1.57 : 1.57;
        p.pos.set(d * (26 - dist), 0, z); p.yaw = d > 0 ? 1.57 : -1.57; m.ball.reset(p.pos.x + d * 0.6, z); m.owner = p; m.lastTouch = p; m.controlled = p;
        res = null;
        m.command(p, { type, power, dir: p.want.clone().set(d, 0), age: 0 });
        for (let k = 0; k < 110 && !res; k++) { m.step(1 / 60); m.events.length = 0; }
        if (res === 'g') goals++; else if (res === 's') saves++; else other++;
      }
      out.push(`d${diff} ${type}@${dist}m p${power}: goal ${goals} save ${saves} miss ${other} /${N}`);
    }
    g.pipe.render = render;
    return out.join('\n');
  });
  console.log(r);
};
