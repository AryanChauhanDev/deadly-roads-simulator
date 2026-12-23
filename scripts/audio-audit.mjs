import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { chromium } from 'playwright';

const source = await readFile('src/audio/ProceduralAudioEngine.ts', 'utf8');
const js = ts.transpile(source, {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext});
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const levels = await page.evaluate(async code => {
    const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'}));
    const { ProceduralAudioEngine } = await import(url);
    URL.revokeObjectURL(url);
    async function sample(health, fuel, impulse = 0) {
      const audio = new ProceduralAudioEngine();
      const ctx = new OfflineAudioContext(1, 48000, 48000);
      audio.ctx = ctx;
      audio.buildGraph(ctx);
      audio.initialized = true;
      audio.lastImpactAtMs = -Infinity;
      audio.update({ rpm: 1500, speedKmh: 0, throttle: 0.5, airPressurePsi: 110,
        fuelPct: fuel, damage: {components: {engine: health}}, currentSurface: 'gravel',
        brake: 0, handbrake: false, hornActive: false }, 'clear');
      if (impulse) audio.triggerImpact(impulse);
      const wave = (await ctx.startRendering()).getChannelData(0);
      const window = impulse ? wave.slice(0, 12000) : wave.slice(-12000);
      return Math.sqrt(window.reduce((sum, x) => sum + x*x, 0) / window.length);
    }
    return { running: await sample(1,100), broken: await sample(0,100),
      empty: await sample(1,0), scrape: await sample(0,0,1000), crash: await sample(0,0,24000) };
  }, js);
  console.log(levels);
  assert.ok(levels.running > levels.broken && levels.running > levels.empty);
  assert.ok(levels.crash > 2 * levels.scrape);
} finally {
  await browser.close();
}
