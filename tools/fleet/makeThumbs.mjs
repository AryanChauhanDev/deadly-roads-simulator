// Renders public/fleet/thumbs/<id>.webp from the real models. Needs `npm run dev` running.
// Usage: node tools/fleet/makeThumbs.mjs [http://localhost:5173]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:5173';
const ids = [...readFileSync('src/fleet/catalog.ts', 'utf8').matchAll(/"id": "(fleet-[^"]+)"/g)].map((m) => m[1]);
mkdirSync('public/fleet/thumbs', { recursive: true });
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
let failed = 0;
for (const id of ids) {
  try {
    await page.goto(`${base}/tools/fleet/viewer.html?ids=${id}&bg=171b21&yaw=0.75&pitch=1.36&zoom=1.05`);
    await page.waitForFunction(() => document.title === 'ready 1', null, { timeout: 30_000 });
    const url = await page.evaluate(() => document.getElementById('c').toDataURL('image/webp', 0.82));
    writeFileSync(`public/fleet/thumbs/${id}.webp`, Buffer.from(url.split(',')[1], 'base64'));
  } catch (error) {
    failed++;
    console.error(id, error.message.split('\n')[0]);
  }
}
await browser.close();
console.log(`${ids.length - failed}/${ids.length} thumbnails`);
