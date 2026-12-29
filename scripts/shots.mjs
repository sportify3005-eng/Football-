// Full-game capture harness. Drives the engine deterministically and saves screenshots.
// usage: node scripts/shots.mjs <scenario.js> [outDir] [width] [height] [dpr]
import { chromium } from 'playwright';
import fs from 'fs';
const [, , scenario, out = 'shots', w = '1280', h = '720', dpr = '1'] = process.argv;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const pg = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH });
const errs = [];
pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 1200)); });
pg.on('pageerror', (e) => errs.push('PAGEERROR ' + e.stack));
await pg.addInitScript(() => { window.__manual = true; });
const t0 = Date.now();
await pg.goto('http://localhost:5173', { waitUntil: 'load' });
await pg.waitForFunction(() => window.__game && window.__game.screen === 'menu', null, { timeout: 150000 }).catch(() => errs.push('menu never reached'));
console.log('loaded in', Date.now() - t0, 'ms');
fs.mkdirSync(out, { recursive: true });
// helpers in page: sim(seconds) advances without rendering, shot() renders one frame
await pg.evaluate(() => {
  const g = window.__game;
  window.sim = (sec, keys) => {
    const render = g.pipe.render;
    g.pipe.render = () => {};
    for (let i = 0; i < Math.round(sec * 60); i++) g.tick(1 / 60);
    g.pipe.render = render;
  };
});
const api = {
  run: (fn, arg) => pg.evaluate(fn, arg),
  shot: async (name) => { await pg.evaluate(() => window.__game.tick(1 / 60)); await pg.screenshot({ path: `${out}/${name}.png` }); },
};
const mod = await import(process.cwd() + '/' + scenario);
try { await mod.default(api, pg); } catch (e) { errs.push('SCENARIO ' + e.stack); }
if (errs.length) console.log([...new Set(errs)].slice(0, 8).join('\n'));
await b.close();
