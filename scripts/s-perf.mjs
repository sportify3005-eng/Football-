// CPU cost per frame (rendering stubbed) and draw statistics of one rendered frame.
export default async ({ run }) => {
  console.log(await run(() => {
    const g = window.__game; g.startMatch(); g.endIntro(); g.match.humanTeam = -1;
    const r = g.pipe.render; g.pipe.render = () => {};
    for (let i = 0; i < 240; i++) g.tick(1 / 60);
    const t = performance.now();
    for (let i = 0; i < 900; i++) g.tick(1 / 60);
    const ms = (performance.now() - t) / 900;
    g.pipe.render = r;
    const info = g.pipe.renderer.info; info.autoReset = false; info.reset(); g.tick(1 / 60);
    return `cpu ${ms.toFixed(2)} ms/frame, draw calls ${info.render.calls}, triangles ${info.render.triangles}`;
  }));
};
