import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({headless:false});
try {
  for (const [width,height] of [[1280,720],[390,844],[844,390]]) {
    const page = await browser.newPage({viewport:{width,height}, reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:4173');
    const menu = page.getByRole('dialog',{name:'Main Menu'});
    await menu.waitFor();
    const controls = menu.getByRole('button',{name:'Controls'});
    await controls.focus();
    await page.keyboard.press('Space');
    await menu.getByText('Driver controls').waitFor({timeout:5000});
    await page.keyboard.press('Escape');
    await menu.getByText('Driver controls').waitFor({state:'hidden',timeout:5000});
    await menu.getByTestId('menu-selected-vehicle').click();
    await menu.getByLabel('Close details').click();
    const overflow = await menu.evaluate(el => [el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]);
    console.log(width, height, overflow);
    assert.deepEqual(overflow,[0,0]);
    await page.getByTestId('btn-mission-cargo').click();
    await page.getByTestId('hud-camera-btn').waitFor();
    await page.keyboard.press('Escape');
    await menu.waitFor({timeout:5000});
    await page.getByTestId('btn-continue').click();
    await menu.waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally {
  await browser.close();
}
