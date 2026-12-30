// Verification harness against the built single-file app.
// usage: node scripts/verify.mjs <scenario.mjs> <outDir> [width] [height]   (TOUCH=1 for touch emulation)
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
const [, , scenario, out = 'shots', w = '1280', h = '720'] = process.argv;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: +w, height: +h }, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH });
const errs = [];
pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 600)); });
pg.on('pageerror', (e) => errs.push('PAGEERROR ' + e.stack));
await pg.addInitScript(() => { window.__manual = true; });
await pg.goto('file://' + path.resolve('dist/index.html'));
await pg.waitForFunction(() => window.__game && window.__game.screen === 'menu', null, { timeout: 150000 });
fs.mkdirSync(out, { recursive: true });
await pg.evaluate(() => {
  const g = window.__game;
  window.sim = (sec) => { const r = g.pipe.render; g.pipe.render = () => {}; for (let i = 0; i < Math.round(sec * 60); i++) g.tick(1 / 60); g.pipe.render = r; };
  const v = g.viewer, orig = v.render.bind(v);
  v.render = (p) => { if (window.__cam) window.__cam(v.camera, v.current); orig(p); };
});
const api = {
  pg,
  run: (fn, arg) => pg.evaluate(fn, arg),
  shot: async (name) => { await pg.evaluate(() => window.__game.tick(1 / 60)); await pg.screenshot({ path: `${out}/${name}.png`, timeout: 150000 }); },
  /** lay a set of png buffers out as a labelled contact sheet */
  sheet: async (name, items, cols, cw, ch) => {
    const p2 = await b.newPage({ viewport: { width: cols * cw, height: Math.ceil(items.length / cols) * ch } });
    await p2.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${cw}px);background:#000">${items.map((i) => `<div style="position:relative;width:${cw}px;height:${ch}px"><img src="data:image/png;base64,${i.buf.toString('base64')}" style="width:100%;height:100%;object-fit:cover"><span style="position:absolute;left:3px;top:2px;font:bold 11px monospace;color:#ff0;background:#000a">${i.label}</span></div>`).join('')}</body>`);
    await p2.screenshot({ path: `${out}/${name}.png` });
    await p2.close();
  },
};
const mod = await import(path.resolve(scenario));
try { await mod.default(api, pg); } catch (e) { errs.push('SCENARIO ' + e.stack); }
console.log(errs.length ? [...new Set(errs)].slice(0, 6).join('\n') : 'no console errors');
await b.close();
