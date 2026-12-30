// Real DOM input: keyboard defence buttons, touch buttons, stuck-button release, live rAF loop.
export default async ({ run, pg }) => {
  const step = () => run(() => window.sim(1 / 60));
  const setup = (d) => run((d) => { const g = window.__game; if (g.screen !== 'play') { g.startMatch(); g.endIntro(); } const m = g.match; m.phase = 'play'; m.keeperHold = null; m.pendingSuper = null;
    const foe = m.players[9]; for (const p of m.players) { p.action = null; p.ai.react = 9; p.vel.set(0, 0, 0); p.pos.set(-22 + p.id * 2, 0, p.team ? 14 : -14); }
    foe.pos.set(0, 0, 0); m.ball.pos.set(-0.5, 0.155, 0); m.ball.vel.set(0, 0, 0); m.owner = foe; m.controlled = m.players[4]; m.players[4].pos.set(-0.5 - d, 0, 0); g.autoSwitchCd = 9; g.lastOwnerTeam = 1; }, d);
  for (const [key, d] of [['KeyJ', 1.2], ['KeyK', 1.2], ['KeyJ', 3.8], ['KeyK', 3.8]]) {
    await setup(d); await pg.keyboard.down(key); await step(); await pg.keyboard.up(key);
    console.log(`${key} at ${d}m ->`, await run(() => window.__game.match.players[4].action?.type));
  }
  await setup(9); await pg.keyboard.down('KeyL'); await step();
  console.log('  carrier still has ball:', await run(() => window.__game.match.owner?.team === 1));
  console.log('L held: secondPress', await run(() => window.__game.match.secondPress));
  await pg.keyboard.up('KeyL');
  await setup(9); await pg.keyboard.down('KeyI'); await run(() => window.sim(0.2));
  console.log('I held: gkRush', await run(() => window.__game.match.gkRush));
  await pg.keyboard.up('KeyI');
  // touch: hold sprint, pause while held, resume
  await setup(9); await run(() => window.sim(0.3));
  const box = await pg.locator('.fc-main').boundingBox();
  await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await pg.mouse.down(); await step();
  const held = await run(() => window.__game.input.held('sprint'));
  await run(() => window.__game.pause(true)); await pg.waitForTimeout(400); await pg.mouse.up();
  console.log('sprint held before pause', held, '-> after pause', await run(() => window.__game.input.held('sprint')));
  await run(() => window.__game.pause(false)); await pg.waitForTimeout(400);
  await setup(1.2); await run(() => window.sim(0.3)); await setup(1.2);
  await pg.locator('.fc-top').dispatchEvent('pointerdown', { pointerId: 1 }).catch((e) => console.log(e.message.slice(0, 100)));
  await step();
  console.log('touch TACKLE near ->', await run(() => window.__game.match.players[4].action?.type));
  // unmanaged loop for a few seconds
  await run(() => { window.__manual = false; }); await pg.waitForTimeout(6000);
  console.log('live loop screen:', await run(() => window.__game.screen), 'clock', await run(() => window.__game.match.clock.toFixed(1)));
};
