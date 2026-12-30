// Compose PNGs into one labelled sheet. usage: node scripts/montage.mjs out.png cols cellW cellH a.png b.png ...
import { chromium } from 'playwright';
import fs from 'fs';
const [, , out, cols, cw, ch, ...files] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: cols * cw, height: Math.ceil(files.length / cols) * ch } });
await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${cw}px);background:#000">${files.map((f) => `<div style="position:relative;width:${cw}px;height:${ch}px"><img src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}" style="width:100%;height:100%;object-fit:contain"><span style="position:absolute;left:3px;bottom:2px;font:bold 11px monospace;color:#ff0;background:#000c">${f.split('/').pop()}</span></div>`).join('')}</body>`);
await p.screenshot({ path: out });
await b.close();
