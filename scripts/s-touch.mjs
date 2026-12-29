export default async ({ run, shot }, pg) => {
  const tag = pg.viewportSize().width > pg.viewportSize().height ? 'land' : 'port';
  await run(() => window.sim(1)); await shot(`t-${tag}-menu`);
  await run(() => window.__game.toSelect()); await run(() => window.sim(0.2)); await shot(`t-${tag}-select`);
  await run(() => { const g = window.__game; g.startMatch(); g.endIntro(); window.sim(3); }); await shot(`t-${tag}-play`);
};
