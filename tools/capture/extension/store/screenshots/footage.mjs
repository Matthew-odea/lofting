// Real footage for the store screenshots that tools/video's footage doesn't have: the extension loaded unpacked in
// Playwright's Chromium (as tools/video/scripts/footage.mjs does) copying shadcn/ui's site (MIT licence), whole.
// Writes, at 2x, into footage/ here:
//   site-page.jpg   ui.shadcn.com before the click
//   popup.png       the toolbar pop-up offering the whole site (status.html), as worker.js opens it after a second page
//   chooser.jpg     the chooser (choose.html) with the site's pages
// and the copy to paste into Figma (big, kept out of git): out/store/site.html at the repo root. `widths` copies
// shadcn/ui's dashboard example at phone, tablet and desktop widths side by side (the menu's "Phone, tablet and
// desktop, side by side") into out/store/widths.html.
//   node tools/capture/extension/store/screenshots/footage.mjs [site|widths]   (both by default)
// An unpacked copy sends no usage counts (worker.js, counting()).
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';

const capture = new URL('../../../', import.meta.url).pathname;
const { chromium } = createRequire(`${capture}package.json`)('playwright');
const FOOT = new URL('footage/', import.meta.url).pathname;
const OUT = `${capture}../../out/store`;
mkdirSync(FOOT, { recursive: true });
mkdirSync(OUT, { recursive: true });
const url = 'https://ui.shadcn.com/';
const only = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

execFileSync(process.execPath, [`${capture}extension/build.mjs`]);
const dir = mkdtempSync(`${tmpdir()}/lofting-store-`);
cpSync(`${capture}extension`, `${dir}/extension`, { recursive: true });
const manifest = JSON.parse(readFileSync(`${dir}/extension/manifest.json`, 'utf8'));
// Granted up front, so the whole site's permission request answers yes without a prompt.
writeFileSync(`${dir}/extension/manifest.json`, JSON.stringify({ ...manifest, host_permissions: ['<all_urls>'] }));
const context = await chromium.launchPersistentContext(`${dir}/profile`, {
  channel: 'chromium',
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  colorScheme: 'light',
  args: [`--disable-extensions-except=${dir}/extension`, `--load-extension=${dir}/extension`],
});
await context.addInitScript(() => window.addEventListener('copy', (e) => (window.__copied = e.clipboardData.getData('text/html'))));
try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const badge = (id) => worker.evaluate((t) => chrome.action.getBadgeText({ tabId: t }), id);
  const done = async (id, seconds) => {
    for (let i = 0; i < seconds * 2; i++) {
      const b = await badge(id);
      if (b === '✓') return;
      if (b === '!') throw new Error('the capture failed');
      await sleep(500);
    }
    throw new Error('the capture took too long');
  };
  if (!only || only === 'widths') {
    const w = await context.newPage();
    await w.goto(`${url}examples/dashboard`, { waitUntil: 'networkidle' });
    await sleep(2000);
    const wid = await worker.evaluate(async (u) => (await chrome.tabs.query({ url: u }))[0].id, `${url}examples/dashboard*`);
    await w.bringToFront();
    await worker.evaluate(async (t) => self.widths(await chrome.tabs.get(t)), wid);
    await done(wid, 300);
    const html = await w.evaluate(() => window.__copied ?? '');
    if (!html) throw new Error('nothing copied at three widths');
    writeFileSync(`${OUT}/widths.html`, html);
    console.log(`widths: copied ${(html.length / 1e6).toFixed(1)} MB`);
    await w.close();
  }
  if (!only || only === 'site') {
    const p = await context.newPage();
    await p.goto(url, { waitUntil: 'networkidle' });
    await sleep(2000);
    await p.screenshot({ path: `${FOOT}site-page.jpg`, type: 'jpeg', quality: 88 });
    const id = await worker.evaluate(async (u) => (await chrome.tabs.query({ url: u }))[0].id, `${url}*`);
    const text = ['Paste into Figma with Cmd+V.', 'Lofting paused this page to copy it. Reload it to use it again.'].join('\n');
    const offer = "You've copied 2 pages from ui.shadcn.com. Copy the whole site? You'll see its pages and pick which to copy, into one paste.";
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 352, height: 300 });
    await popup.goto(`${worker.url().replace(/worker\.js$/, '')}status.html?${new URLSearchParams({ tab: id, title: 'Copied', text: `${text}\n\n${offer}`, site: url })}`);
    await popup.locator('body').screenshot({ path: `${FOOT}popup.png` });
    const chooser = context.waitForEvent('page', { predicate: (pg) => pg.url().includes('/choose.html'), timeout: 30000 });
    await popup.click('#site');
    const pick = await chooser;
    await pick.setViewportSize({ width: 1040, height: 780 });
    await pick.waitForSelector('input[name=page]', { timeout: 60000 });
    await sleep(12000); // the previews draw from each page's HTML
    await pick.screenshot({ path: `${FOOT}chooser.jpg`, type: 'jpeg', quality: 88 });
    console.log(`chooser: ${await pick.textContent('#count')}`);
    const started = Date.now();
    await pick.click('#copy');
    await p.bringToFront();
    await done(id, 400);
    const html = await p.evaluate(() => window.__copied ?? '');
    if (!html) throw new Error('nothing copied');
    writeFileSync(`${OUT}/site.html`, html);
    console.log(`site: copied ${(html.length / 1e6).toFixed(1)} MB in ${Math.round((Date.now() - started) / 1000)} s`);
  }
} finally {
  await context.close();
  rmSync(dir, { recursive: true, force: true });
}
