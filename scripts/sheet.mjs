import { chromium } from 'playwright';
import fs from 'fs';
const [, , out, cols, w, ...files] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w * +cols, height: 100 } });
await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px);gap:4px;background:#000">${files.map((f) => `<img style="width:${w}px" src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}">`).join('')}</body>`);
await p.screenshot({ path: out, fullPage: true });
await b.close();
