export default async ({ run, shot }, pg) => {
  await run(() => { const g = window.__game; g.toSelect(); g.viewer.spin = false; });
  await pg.addStyleTag({ content: '.screen,.card{display:none !important}' });
  for (let t = 0; t < 2; t++) for (let i = 0; i < 5; i++) {
    await run(([t, i]) => { const v = window.__game.viewer; v.show(t, i); v.anim = 'idle'; v.frozen = 0; v.yaw = 0.35; }, [t, i]);
    await shot(`L${t}${i}`);
  }
};
