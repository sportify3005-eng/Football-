// Every hero power, in a live match, plus keeper-captain and half-time / golden-goal / rematch flow.
export default async ({ run, shot }) => {
  const r = await run(() => {
    const g = window.__game, out = [];
    for (let i = 0; i < 10; i++) {
      g.settings.heroIndex = i % 5; g.startMatch(); g.endIntro(); window.sim(1.5);
      const m = g.match, p = m.players[i], d = m.dirOf(p.team);
      m.phase = 'play'; m.restart = null; m.keeperHold = null; p.action = null;
      if (!p.keeper) { p.pos.set(d * 8, 0, 1); p.vel.set(0, 0, 0); p.yaw = d > 0 ? 1.57 : -1.57; m.ball.reset(d * 8.6, 1); m.owner = p; }
      m.meter[p.team] = 100;
      const ok = m.command(p, { type: 'super', power: 1, dir: p.want.clone().set(d, 0), age: 0 });
      window.sim(0.2);
      const cine = !!g.seq;
      window.sim(3);
      out.push(`${p.hero.short}:${ok && cine ? 'ok' : 'FAIL'}`);
    }
    // keeper captain keeps an outfield player under control
    g.settings.heroIndex = 0; g.startMatch(); g.endIntro();
    out.push('keeperCaptainControls=' + g.match.controlled.hero.short);
    g.settings.heroIndex = 2; g.startMatch(); g.endIntro();
    out.push('wingerCaptainControls=' + g.match.controlled.hero.short);
    // half time -> draw -> golden goal -> results -> rematch
    let m = g.match; m.phase = 'play'; m.clock = 1e4; m.stoppage = 1; window.sim(0.2); out.push('screen=' + g.screen);
    g.continueHalf(); window.sim(0.5); m.phase = 'play'; m.clock = 1e4; m.stoppage = 1; m.score = [1, 1]; window.sim(0.2); out.push('golden=' + m.golden);
    m.phase = 'play'; m.lastTouch = m.players[4]; m.keeperOf(1).lock = 5; m.keeperOf(1).pos.z = -3; m.ball.pos.set(25.5, 0.6, 1); m.ball.vel.set(20, 0, 0); m.owner = null;
    window.sim(9); out.push('after=' + g.screen + ' ' + m.score.join('-'));
    g.startMatch(); window.sim(9); out.push('rematch=' + g.screen + ' ' + g.match.score.join('-'));
    return out.join('  ');
  });
  console.log(r);
};
