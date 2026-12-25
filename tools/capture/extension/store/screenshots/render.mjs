// Renders index.html's pictures to PNGs beside it, at their exact store sizes (opaque, so 24-bit as the stores want):
// screenshot-1.png to screenshot-5.png (1280x800), promo-tile.png (440x280), marquee.png (1400x560).
//   node tools/capture/extension/store/screenshots/render.mjs
import { createRequire } from 'node:module';

const here = new URL('.', import.meta.url).pathname;
const { chromium } = createRequire(`${here}../../../package.json`)('playwright');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  await page.goto(`file://${here}index.html`);
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
  const names = { s1: 'screenshot-1', s2: 'screenshot-2', s3: 'screenshot-3', s4: 'screenshot-4', s5: 'screenshot-5', tile: 'promo-tile', marquee: 'marquee' };
  for (const [id, name] of Object.entries(names)) {
    await page.locator(`#${id}`).screenshot({ path: `${here}${name}.png` });
    console.log(`${name}.png`);
  }
} finally {
  await browser.close();
}
