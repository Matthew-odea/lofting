// The live page each tool is scored against: a full-page screenshot at 1440x900 in a fresh headless Chromium, with the
// page's visible text beside it, taken just before a tool copies the same page.
//   [WIDTH=1200] [COLOR=dark] [STORE_PASSWORD=...] node bench/ref.mjs <out folder> [page ...]   (pages are names from pages.json; all of them by default)
// Writes <out>/<page>.png and <page>.txt.
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';

const pages = JSON.parse(readFileSync(new URL('pages.json', import.meta.url)));
const [out, ...names] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const width = +(process.env.WIDTH || 1440); // a tool that can't copy at 1440 is compared with the page at its own width
const browser = await chromium.launch();
for (const name of names.length ? names : Object.keys(pages)) {
  // COLOR=dark for a tool that copied the page in dark mode, as a browser set to dark shows it
  const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: process.env.COLOR || 'light' });
  // a Shopify development store is always behind its password page: STORE_PASSWORD gets past it, as a visitor typing it would
  if (process.env.STORE_PASSWORD && pages[name].includes('.myshopify.com/'))
    await page.request.post(new URL('/password', pages[name]).href, { form: { form_type: 'storefront_password', password: process.env.STORE_PASSWORD } });
  await page.goto(pages[name], { waitUntil: 'load', timeout: 60000 });
  // scroll once to the bottom so lazy pictures load, as a reader scrolling would, then back to the top
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); }
    scrollTo(0, 0);
  });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  writeFileSync(`${out}/${name}.txt`, await page.evaluate(() => document.body.innerText));
  console.log(name, new Date().toISOString());
  await page.close();
}
await browser.close();
