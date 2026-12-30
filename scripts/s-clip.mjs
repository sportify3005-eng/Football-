// Numeric ground-penetration audit: lowest skinned vertex (body, hands, head, hair) per clip/time/hero.
export default async ({ run }) => {
  const res = await run(async (only) => {
    const g = window.__game, v = g.viewer;
    g.toGallery(0, 4);
    const all = only.split(',');
    const out = [];
    for (const hero of ['0.0', '0.4', '0.1', '1.0', '1.4']) {
      const [team, idx] = hero.split('.').map(Number);
      const c = v.show(team, idx);
      const meshes = [];
      c.root.traverse((o) => { if (o.isMesh && o.material && o.renderOrder === 0) meshes.push(o); });
      const seen = new Set();
      const uniq = meshes.filter((m) => !seen.has(m.geometry) && seen.add(m.geometry));
      const p = v.camera.position.clone();
      for (const anim of all) {
        v.setAnim(anim);
        let worst = 9, wt = 0, lift = 0;
        for (let t = 0; t <= 2.6; t += 0.04) {
          v.frozen = t; v.update(1 / 60, 1);
          c.root.updateMatrixWorld(true);
          let min = 9;
          for (const m of uniq) {
            const pos = m.geometry.getAttribute('position');
            const step = m.isSkinnedMesh ? 3 : 4;
            for (let i = 0; i < pos.count; i += step) {
              p.fromBufferAttribute(pos, i);
              if (m.isSkinnedMesh) m.applyBoneTransform(i, p);
              p.applyMatrix4(m.matrixWorld);
              if (p.y < min) min = p.y;
            }
          }
          if (min < worst) { worst = min; wt = t; }
        }
        out.push(`${hero} ${anim} min=${worst.toFixed(3)} @${wt.toFixed(2)}`);
      }
    }
    v.frozen = null;
    return out;
  }, process.env.CLIPS);
  const bad = res.filter((l) => parseFloat(l.split('min=')[1]) < -0.02);
  console.log(`${res.length} checks, ${bad.length} below -2cm`);
  console.log(bad.join('\n'));
};
