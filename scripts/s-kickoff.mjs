export default async ({ run }, pg) => {
  const state = (label) => run((label) => { const g = window.__game, m = g.match; return `${label}: phase=${m.phase} clock=${m.clock.toFixed(2)} ctl=${m.controlled.hero.short}@${m.controlled.pos.x.toFixed(2)},${m.controlled.pos.z.toFixed(2)} action=${m.controlled.action?.type} ball=${m.ball.pos.x.toFixed(2)},${m.ball.pos.z.toFixed(2)}`; }, label);
  for (const hero of [4, 2, 1]) for (const key of [null, 'KeyD', 'KeyA', 'KeyW']) {
    await run((hero) => { const g = window.__game; g.settings.heroIndex = hero; g.startMatch(); g.endIntro(); window.sim(0.3); }, hero);
    if (key) await pg.keyboard.down(key);
    await pg.keyboard.press('KeyJ'); await run(() => window.sim(0.6));
    if (key) await pg.keyboard.up(key);
    console.log(await state(`hero${hero} ${key}`));
  }
};
