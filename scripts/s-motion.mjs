// Motion sheets: every key action sampled at a few times in the viewer.
export default async ({ run, shot }, pg) => {
  await run(() => { const g = window.__game; g.toSelect(); g.viewer.spin = false; });
  await pg.addStyleTag({ content: '.screen,.card{display:none !important}' });
  const list = [['shot',0.17],['shot',0.27],['shot',0.42],['pass',0.14],['header',0.32],['bicycle',0.4],['volley',0.23],['slide',0.4],['tackle',0.16],['fall',0.34],['diveL',0.32],['catch',0.2],['run',0.1],['sprint',0.35],['throwin',0.3],['stepover',0.14],['celeb_kneeslide',1],['celeb_backflip',0.7],['celeb_cross',1],['celeb_flex',1]];
  for (let i = 0; i < list.length; i++) {
    const [anim, t] = list[i];
    await run(([anim, t]) => { const g = window.__game; g.viewer.anim = anim; g.viewer.frozen = t; g.viewer.yaw = anim.startsWith('dive') || anim.startsWith('celeb_c') || anim === 'catch' ? 0.3 : 1.2; g.viewer.offsetX = 0; }, [anim, t]);
    await shot(`m${String(i).padStart(2, '0')}`);
  }
};
