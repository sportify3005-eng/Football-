// Contact sheets of clips. env: SHEETS='name:anim@t@yaw[@low|face|knee|hand],...;name2:...' HERO=team.idx
export default async ({ pg, run, sheet }) => {
  await run(() => { window.__game.toGallery(0, 4); document.head.insertAdjacentHTML('beforeend', '<style>.screen,.card{display:none!important}</style>'); });
  for (const spec of process.env.SHEETS.split(';')) {
    const [name, list] = spec.split(':');
    const items = [];
    for (const it of list.split(',')) {
      const [anim, t, yaw, mode = '', hero = process.env.HERO ?? '0.4'] = it.split('@');
      await run(({ anim, t, yaw, mode, hero }) => {
        const g = window.__game, v = g.viewer;
        const [team, idx] = hero.split('.').map(Number);
        v.show(team, idx); v.setAnim(anim); v.frozen = +t; v.yaw = +yaw; v.framing = mode === 'face' ? 1 : 0;
        const q = (b) => b.matrixWorld.elements;
        window.__cam = !mode || mode === 'face' ? null : (cam, c) => {
          const h = c.hero.height;
          if (mode === 'low') { cam.position.set(0, 0.12, 6.2); cam.lookAt(0, h * 0.4, 0); }
          else {
            c.root.updateMatrixWorld(true);
            const e = mode === 'knee' ? q(c.bones[14]) : mode === 'hand' ? q(c.bones[12]) : mode === 'chest' ? q(c.bones[2]) : q(c.bones[4]);
            const dist = mode === 'head' ? 2.6 : mode === 'chest' ? 4 : 2.2;
            cam.position.set(e[12], e[13] + (mode === 'knee' ? 0.15 : 0.1), e[14] + dist); cam.lookAt(e[12], e[13], e[14]);
          }
        };
        for (let i = 0; i < 2; i++) g.tick(1 / 60);
      }, { anim, t, yaw, mode, hero });
      items.push({ label: `${anim} t${t} y${yaw} ${mode}`, buf: await pg.screenshot() });
    }
    await sheet(name, items, Math.min(items.length, +(process.env.COLS ?? 4)), 320, 360);
  }
};
