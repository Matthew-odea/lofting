// Copies a gallery file's pages: for each page, a screenshot of the live page and Lofting's copy of it, then one paste
// with a frame per page inside a frame named after the file.
//   node gallery/copy.mjs <slug>[:<page>] ...    (from tools/capture; slugs from gallery/sites.json)
// Writes out/gallery/<slug>-<page>.png and .html, and out/gallery/<slug>-all.paste.html. Needs cli/dist (node cli/build.mjs).
// One page at a time: the copy runs the command line's own Chrome, so a page is copied as `npx lofting` would copy it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { merge } from '../pages.mjs';

const here = new URL('..', import.meta.url).pathname;
const out = `${here}out/gallery`;
mkdirSync(out, { recursive: true });
const sites = JSON.parse(readFileSync(process.env.SITES ?? new URL('./sites.json', import.meta.url), 'utf8')); // SITES: another list, for tests
const pressure = () => +execFileSync('sysctl', ['-n', 'kern.memorystatus_vm_pressure_level']).toString();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// A screenshot in a window as tall as the page (to 16,000px), as the copy lays the page out at its full height.
const remember = (storage) => storage && ((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)));
async function shot(browser, url, file, storage) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  if (storage) await page.addInitScript(remember(storage), storage);
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    // Down the page and back, as the copy does, so what loads or fades in on scrolling is there.
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.9) {
        scrollTo({ top: y, behavior: 'instant' });
        await new Promise((r) => setTimeout(r, 150));
      }
      scrollTo({ top: 0, behavior: 'instant' });
    });
    await page.waitForTimeout(1500);
    const height = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
    await page.setViewportSize({ width: 1440, height: Math.min(Math.max(height, 900), 16000) });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: file, fullPage: true });
  } finally {
    await page.close();
  }
}

async function copyWith(storage, url, file) {
  const { openBrowser, newContext, capturePage } = await import('../cli/src/capture.mjs');
  const own = await openBrowser();
  try {
    const context = await newContext(own);
    await context.addInitScript(remember(storage), storage);
    const got = await capturePage(context, url);
    // Sometimes the demo still sends the page to its sign-in (Arco's, two pages in five): an error, so it's tried again.
    if (new URL(got.url).pathname !== new URL(url).pathname) throw new Error(`${url} went to ${got.url}`);
    writeFileSync(file, got.html);
  } finally {
    await own.close();
  }
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const arg of process.argv.slice(2)) {
    const [slug, only] = arg.split(':');
    const site = sites.find((s) => s.slug === slug) ?? process.exit(console.error(`no site "${slug}" in sites.json`) ?? 1);
    for (const p of site.pages.filter((p) => !only || p.slug === only)) {
      while (pressure() >= 4) await wait(20000);
      const base = `${out}/${slug}-${p.slug}`;
      await shot(browser, p.url, `${base}.png`, site.storage);
      // A demo behind its own sign-in (Arco Design Pro's, with the details filled in): what signing in leaves in
      // localStorage ("storage" in sites.json), set before the page loads, in the command line's own capture.
      const copy = site.storage ? () => copyWith(site.storage, p.url, `${base}.html`) : () => execFileSync('node', [`${here}cli/dist/lofting.mjs`, p.url, '--out', `${base}.html`], { env: { ...process.env, LOFTING_NO_COUNT: '1' }, stdio: ['ignore', 'ignore', 'inherit'], timeout: 180000 });
      try {
        await copy();
      } catch {
        console.log(slug, p.slug, 'failed once, trying again');
        await wait(15000);
        await copy();
      }
      console.log(slug, p.slug, 'copied');
    }
    if (only) continue;
    const html = merge(site.pages.map((p) => readFileSync(`${out}/${slug}-${p.slug}.html`, 'utf8')), site.pages.map((p) => p.name), site.title);
    writeFileSync(`${out}/${slug}-all.paste.html`, html);
    console.log(slug, `${(html.length / 1e6).toFixed(1)} MB paste`);
  }
} finally {
  await browser.close();
}
