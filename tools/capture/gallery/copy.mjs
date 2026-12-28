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
// Before the page's own scripts: what signing in leaves in localStorage ("storage"), and a style hiding the boxes that
// aren't the site's own design ("hide", CSS selectors: daisyUI's ads, which show other companies' products).
const prepare = ({ storage = {}, hide = [] }) => {
  for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
  if (hide.length) addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: `${hide.join(',')}{display:none!important}` })));
};
const own = (site) => (site.storage || site.hide || site.answers404 ? { storage: site.storage, hide: site.hide, answers404: site.answers404 } : null);
async function shot(browser, url, file, extra) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  if (extra) await page.addInitScript(prepare, extra);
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
    // As tall as the copy's window: the page, or a panel that scrolls inside the window (MUI's templates, Material Web's
    // docs) shown in full, as page.mjs's overflow() measures it. Otherwise the screenshot stops at 900px.
    const height = await page.evaluate(() => {
      let most = 0;
      for (const el of document.querySelectorAll('body *')) {
        const s = getComputedStyle(el);
        if (el.clientHeight && s.visibility !== 'hidden' && /auto|scroll/.test(s.overflowY)) most = Math.max(most, el.scrollHeight - el.clientHeight);
      }
      return Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, innerHeight + most);
    });
    await page.setViewportSize({ width: 1440, height: Math.min(Math.max(height, 900), 16000) });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: file, fullPage: true });
  } finally {
    await page.close();
  }
}

async function copyWith(extra, url, file) {
  const { openBrowser, newContext, capturePage } = await import('../cli/src/capture.mjs');
  const browser = await openBrowser();
  try {
    const context = await newContext(browser);
    await context.addInitScript(prepare, extra);
    // A single-page app whose host answers its deep links with 404 but still sends the app ("answers404": Naive UI's
    // since December 2026), which the command line refuses: the page goes through as a 200.
    if (extra.answers404) await context.route('**/*', async (route) => {
      if (!route.request().isNavigationRequest()) return route.continue();
      const response = await route.fetch();
      return route.fulfill({ response, status: response.status() === 404 ? 200 : response.status() });
    });
    const got = await capturePage(context, url);
    // Sometimes the demo still sends the page to its sign-in (Arco's, two pages in five): an error, so it's tried again.
    if (new URL(got.url).pathname !== new URL(url).pathname) throw new Error(`${url} went to ${got.url}`);
    writeFileSync(file, got.html);
  } finally {
    await browser.close();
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
      await shot(browser, p.url, `${base}.png`, own(site));
      // A demo behind its own sign-in (Arco Design Pro's, with the details filled in) or with boxes to hide: prepared
      // before the page loads (see prepare), in the command line's own capture.
      const copy = own(site) ? () => copyWith(own(site), p.url, `${base}.html`) : () => execFileSync('node', [`${here}cli/dist/lofting.mjs`, p.url, '--out', `${base}.html`], { env: { ...process.env, LOFTING_NO_COUNT: '1' }, stdio: ['ignore', 'ignore', 'inherit'], timeout: 180000 });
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
