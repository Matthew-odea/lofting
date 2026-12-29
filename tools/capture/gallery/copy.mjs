// Copies a gallery file's pages: for each page, a screenshot of the live page and Lofting's copy of it, then one paste
// with a frame per page inside a frame named after the file.
//   node gallery/copy.mjs <slug>[:<page>] ...    (from tools/capture; slugs from gallery/sites.json)
//   node gallery/copy.mjs --merge <slug> ...     only the paste again, from the pages' copies already in out/gallery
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
// Before the page's own scripts: what signing in leaves in localStorage ("storage"), a style hiding the boxes that aren't
// the site's own design ("hide", CSS selectors: daisyUI's ads, which show other companies' products), and grey boxes
// for the photos that aren't the project's to give away, as the Community file goes out under an open licence: stock
// and avatar services' pictures, and the site's own "photos" (CSS selectors: people, brands' products). The screenshot
// and the copy are both of the page so changed, so the gallery's pictures show the file as published.
const prepare = ({ storage = {}, hide = [], photos = [] }) => {
  for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
  // And on every site, the ad networks docs sites carry (Carbon's on Docsify, EthicalAds on Read the Docs, Google's on Tailblocks, and
  // Google's consent dialog, which dimmed Minimal Mistakes' whole page), which show
  // other companies' products, and Read the Docs' version menu, which floats over the page.
  hide = [...hide, '#carbonads', '[id^="carbonads"]', '.VPCarbonAds', '[data-ea-publisher]', '[data-ea-type]', '#ethical-ad-placement', '.ethical-fixedfooter', '.ethical-sidebar', 'readthedocs-flyout', 'ins.adsbygoogle', '.fc-consent-root', 'iframe[id^="google_ads"]', 'iframe[src*="googlesyndication"]'];
  if (hide.length) addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: `${hide.join(',')}{display:none!important}` })));
  // Unsplash by name too: Hugo themes keep its photos on their own site, named after it (Congo's thumbnails).
  const STOCK = /unsplash|picsum\.photos|pexels\.com|pravatar\.cc|randomuser\.me|gravatar\.com|avatars\.githubusercontent\.com|github\.com\/[^/]+\.png/i;
  // Pictures a demo names as people's (avatars, users, team): photos as a rule. Drawings come as SVG, and stay.
  const PEOPLE = /\/(avatars?|users?|people|profiles?|team|faces?|authors?)\/[^?#]*\.(jpe?g|png|webp|avif)/i;
  const chosen = photos.join(',');
  const GREY = 'rgb(217, 217, 217)';
  const grey = (w, h) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${GREY}"/></svg>`)}`;
  const swap = () => {
    for (const img of document.images) {
      const src = img.currentSrc || img.src;
      // img.src too: currentSrc keeps the photo's address until the grey one loads, and swapping it again set off the
      // observer below, again and again (shadcn/ui's avatars hung the page).
      if (img.src.startsWith('data:image/svg+xml') || src.startsWith('data:image/svg+xml') || !(STOCK.test(src) || PEOPLE.test(src) || (chosen && img.matches(chosen)))) continue;
      for (const s of img.closest('picture')?.querySelectorAll('source') ?? []) s.remove();
      if (img.complete && img.naturalWidth) { [img.srcset, img.src] = ['', grey(img.naturalWidth, img.naturalHeight)]; continue; } // the same size, so the layout stays
      // Not loaded yet (Arco's carousel photos take seconds): grey now, or a copy taken meanwhile keeps the photo's
      // address and Figma fetches it. The photo's own size follows when a separate load of it finishes.
      const probe = new Image();
      probe.onload = () => { if (img.src.startsWith('data:image/svg+xml')) img.src = grey(probe.naturalWidth, probe.naturalHeight); };
      probe.src = src;
      const r = img.getBoundingClientRect();
      [img.srcset, img.src] = ['', grey(img.width || Math.round(r.width) || 16, img.height || Math.round(r.height) || 9)];
    }
  };
  // Backgrounds: every element's, now and then (Mantine's heroes set an Unsplash photo from a stylesheet).
  const backgrounds = () => {
    for (const el of document.querySelectorAll('body *')) {
      if (el instanceof HTMLImageElement) continue;
      const bg = getComputedStyle(el).backgroundImage;
      if (bg !== 'none' && (STOCK.test(bg) || PEOPLE.test(bg) || (chosen && el.matches(chosen)))) for (const [k, v] of [['background-image', 'none'], ['background-color', GREY]]) el.style.setProperty(k, v, 'important');
      // And a ::before or ::after's (React Suite's photos are a sprite in a ::before): a class, as inline styles can't reach them.
      for (const which of ['before', 'after']) {
        const pbg = getComputedStyle(el, `::${which}`).backgroundImage;
        if (/url\(/.test(pbg) && (STOCK.test(pbg) || PEOPLE.test(pbg) || (chosen && el.matches(chosen)))) el.classList.add(`lofting-grey-${which}`);
      }
    }
  };
  addEventListener('DOMContentLoaded', () => {
    document.head.append(Object.assign(document.createElement('style'), { textContent: ['before', 'after'].map((w) => `.lofting-grey-${w}::${w}{background-image:none!important;background-color:${GREY}!important}`).join('') }));
    swap();
    new MutationObserver(swap).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'srcset'] });
    backgrounds();
    setInterval(backgrounds, 1000);
  });
};
const own = (site) => ({ storage: site.storage, hide: site.hide, photos: site.photos, answers404: site.answers404 });
async function shot(browser, url, file, extra) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(prepare, extra);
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
      const walk = (root) => { // shadow roots too: Material Web's panel is inside one
        for (const el of root.querySelectorAll('*')) {
          const s = getComputedStyle(el);
          if (el.clientHeight && s.visibility !== 'hidden' && /auto|scroll/.test(s.overflowY)) most = Math.max(most, el.scrollHeight - el.clientHeight);
          if (el.shadowRoot) walk(el.shadowRoot);
        }
      };
      walk(document.body);
      return Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, innerHeight + most);
    });
    // PrimeVue's 58,000px DataTable page stalled its copy for ten minutes; Figma's render of a page this tall comes back scaled down.
    if (height > 25000) throw new Error(`${url} is ${height}px tall, over the 25,000px a gallery page can be: pick a shorter page`);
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
    if (extra.storage && new URL(got.url).pathname !== new URL(url).pathname) throw new Error(`${url} went to ${got.url}`);
    writeFileSync(file, got.html);
  } finally {
    await browser.close();
  }
}

const again = process.argv[2] === '--merge';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const arg of process.argv.slice(again ? 3 : 2)) {
    const [slug, only] = arg.split(':');
    const site = sites.find((s) => s.slug === slug) ?? process.exit(console.error(`no site "${slug}" in sites.json`) ?? 1);
    for (const p of again ? [] : site.pages.filter((p) => !only || p.slug === only)) {
      while (pressure() >= 4) await wait(20000);
      const base = `${out}/${slug}-${p.slug}`;
      await shot(browser, p.url, `${base}.png`, own(site));
      // Prepared before the page loads (see prepare), in the command line's own capture.
      const copy = () => copyWith(own(site), p.url, `${base}.html`);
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
