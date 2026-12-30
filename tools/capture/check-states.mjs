// Self-check for the extension's states: a capture, then each way one can fail. Every failure must open the toolbar
// button's pop-up saying why, and leave the page as the reader had it (no picture over it, nothing hidden).
//   node check-states.mjs
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';

const here = new URL('.', import.meta.url).pathname;
execFileSync(process.execPath, [`${here}extension/build.mjs`]);
const dir = mkdtempSync(`${tmpdir()}/check-states-`);
cpSync(`${here}extension`, `${dir}/extension`, { recursive: true });
const manifest = JSON.parse(readFileSync(`${dir}/extension/manifest.json`, 'utf8'));
writeFileSync(`${dir}/extension/manifest.json`, JSON.stringify({ ...manifest, host_permissions: ['<all_urls>'] }));
// Another extension, which puts a frame of its own in the page: as it loads, or a moment later, or again each time it's taken out.
mkdirSync(`${dir}/other`);
writeFileSync(`${dir}/other/manifest.json`, JSON.stringify({ manifest_version: 3, name: 'Other', version: '1', content_scripts: [{ matches: ['https://states.test/other-*'], js: ['other.js'] }], web_accessible_resources: [{ resources: ['frame.html'], matches: ['<all_urls>'] }] }));
writeFileSync(`${dir}/other/frame.html`, 'Another extension');
writeFileSync(`${dir}/other/other.js`, `const add = () => { const box = document.body.appendChild(document.createElement('other-box')); const f = document.createElement('iframe'); f.src = chrome.runtime.getURL('frame.html'); box.attachShadow({ mode: 'closed' }).append(f); };
if (location.pathname === '/other-late') document.addEventListener('late', add); else add();
if (location.pathname === '/other-stubborn') { const put = () => { const f = document.createElement('iframe'); f.className = 'stubborn'; f.src = chrome.runtime.getURL('frame.html'); document.body.append(f); }; new MutationObserver(() => document.querySelector('.stubborn') || put()).observe(document.body, { childList: true }); put(); }`);
const context = await chromium.launchPersistentContext(`${dir}/profile`, {
  channel: 'chromium', // the headless shell can't load extensions
  viewport: { width: 1000, height: 700 },
  colorScheme: null, // the system's own mode, which the extension puts the page back to after a dark-mode copy
  args: [`--disable-extensions-except=${dir}/extension,${dir}/other`, `--load-extension=${dir}/extension,${dir}/other`],
});
// A long page, so the capture scrolls, with a masked picture, so it screenshots.
const body = `<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0;font:16px sans-serif">${Array.from({ length: 80 }, (_, i) => `<p style="height:80px">Para ${i}</p>`).join('')}<img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='4'%3E%3Crect width='8' height='4' fill='red'/%3E%3C/svg%3E" style="width:80px;height:40px;mask-image:linear-gradient(to right, transparent, #000)"></body>`;
// Pages a copy gets little or nothing of, each by its path; every other path is the long page.
const PAGES = {
  '/framed': '<body style="margin:0"><iframe src="https://framed.test/app" style="border:0;width:100vw;height:100vh"></iframe>',
  '/written': '<body style="margin:0"><iframe srcdoc="Written by the page" style="border:0;width:100vw;height:100vh"></iframe>',
  '/builder': `<body style="margin:0;display:flex;height:100vh"><div style="width:35%">${'<p>A message in the chat</p>'.repeat(12)}</div><iframe src="https://framed.test/app" style="border:0;flex:1"></iframe>`,
  '/blank': '<div id="root"></div>',
  '/loading': '<meta charset="utf-8"><div>Loading…</div>',
  '/game': '<body style="margin:0"><canvas width="1000" height="700"></canvas><script>document.querySelector("canvas").getContext("2d").fillRect(9, 9, 500, 400)</script>',
  '/tiny': '<h1>Hello</h1>',
  '/tiny-ja': '<meta charset="utf-8"><h1>こんにちは</h1>',
  '/tiny-picture': '<img alt="" src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'8\' height=\'4\'%3E%3Crect width=\'8\' height=\'4\' fill=\'red\'/%3E%3C/svg%3E">',
  '/stalled': '<h1>One picture never arrives</h1><p>Words</p><div style="width:90px;height:90px;background:url(/never.png) left top/cover"></div>',
};
const PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\ntrailer<</Root 1 0 R>>';
await context.route('https://states.test/**', (r) => {
  const { pathname } = new URL(r.request().url());
  if (pathname === '/never.png') return; // never answered
  r.fulfill(pathname === '/doc.pdf' ? { contentType: 'application/pdf', body: PDF } : { contentType: 'text/html', body: PAGES[pathname] ? `<!doctype html>${PAGES[pathname]}` : body });
});
await context.route(/^https:\/\/(framed\.test|figma\.new)\//, (r) => r.fulfill({ contentType: 'text/html', body: '<h1>The framed app</h1>' }));
await context.route('https://lofting.dev/**', (r) => r.abort()); // the welcome page, if a check ever opened the real one
// A small site with no sitemap, whose home page links to its other pages: two of them made from one template.
await context.route('https://site.test/**', (r) => {
  const { pathname } = new URL(r.request().url());
  if (/\.(xml|txt)$/.test(pathname)) return r.fulfill({ status: 404 });
  const links = ['/about', '/blog/1', '/blog/2', 'https://other.test/'].map((h) => `<a href="${h}">${h}</a> `).join('');
  r.fulfill({ contentType: 'text/html', body: `<!doctype html><title>${pathname}</title><body style="font:16px sans-serif"><h1>Page ${pathname}</h1>${links}</body>` });
});
// What the extension copies, read as the copy event passes the page on its way back up.
await context.addInitScript(() => window.addEventListener('copy', (e) => (window.__copied = e.clipboardData.getData('text/html'))));
const fails = [];
try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const tabOf = `(url) => url.startsWith('chrome:') ? chrome.tabs.query({}).then((t) => t.sort((a, b) => b.id - a.id)[0]) : chrome.tabs.query({ url }).then(([t]) => t)`;
  // Click the toolbar button on the tab at url, with `meanwhile` run in the worker as it captures.
  const click = (url, meanwhile = '') => worker.evaluate(`(async () => { const tab = await (${tabOf})(${JSON.stringify(url)}); ${meanwhile}; return self.run(tab); })()`);
  const button = (url) => worker.evaluate(`(async () => {
    const tab = await (${tabOf})(${JSON.stringify(url)});
    const [popup] = await chrome.runtime.getContexts({ contextTypes: ['POPUP'] });
    const q = popup && new URL(popup.documentUrl).searchParams;
    return { badge: await chrome.action.getBadgeText({ tabId: tab.id }), popup: q?.get('text'), next: q?.get('next') ?? '' };
  })()`);
  const page = (p) => p.evaluate(() => ({ y: scrollY, notice: [...document.querySelectorAll('[data-capture-cover]')].map((e) => e.textContent).join(''), hidden: [...document.querySelectorAll('style')].some((s) => s.textContent.includes('visibility: hidden')) }));
  const open = async (url) => {
    const p = await context.newPage();
    await p.goto(url);
    return p;
  };
  const expect = async (name, url, p, { badge, popup, next, notice = '', y = 0 }) => {
    const [b, pg] = [await button(url), p && (await page(p))];
    if (b.badge !== badge) fails.push(`${name}: the badge shows "${b.badge}", not "${badge}"`);
    if (popup && !b.popup?.includes(popup)) fails.push(`${name}: the pop-up says "${b.popup}", not "${popup}…"`);
    if (next !== undefined && b.next !== next) fails.push(`${name}: the pop-up's buttons are ${b.next}, not ${next}`);
    if (pg && !pg.notice.startsWith(notice)) fails.push(`${name}: the page shows "${pg.notice}"`);
    if (pg && pg.hidden) fails.push(`${name}: the page was left hidden`);
    if (pg && pg.y !== y) fails.push(`${name}: the page is at ${pg.y}px, not where the reader had it (${y}px)`);
  };

  // The anonymous counts (count() in worker.js): stand in for a store install, which an unpacked copy isn't, and catch
  // what would go to lofting.dev. First let added() finish with the real, unpacked install, or it would count that one.
  await worker.evaluate(async () => { while (!(await chrome.storage.local.get('toldCounts')).toldCounts) await new Promise((r) => setTimeout(r, 50)); });
  await worker.evaluate(() => {
    self.counted = [];
    chrome.management.getSelf = async () => ({ installType: 'normal' });
    const real = self.fetch;
    self.fetch = (url, init) => (url === 'https://lofting.dev/count' ? (self.counted.push(JSON.parse(init.body)), Promise.resolve(new Response(null, { status: 204 }))) : real(url, init));
  });
  const counted = async (name, want) => {
    await new Promise((r) => setTimeout(r, 300));
    const got = await worker.evaluate(() => self.counted.splice(0));
    const fine = want.length === got.length && want.every((w, i) => Object.entries(w).every(([k, v]) => (typeof v === 'function' ? v(got[i][k]) : got[i][k] === v)));
    if (!fine) fails.push(`${name}: counted ${JSON.stringify(got)}`);
  };

  let p = await open('https://states.test/a');
  await p.evaluate(() => scrollTo(0, 1500));
  await click('https://states.test/a');
  await expect('a capture', 'https://states.test/a', p, { badge: '✓', notice: 'Copied. Paste into Figma', y: 1500 });
  await counted('a capture', [{ ok: true, nth: 'first', week: true, month: true, browser: 'chrome', layers: (n) => n > 80, kits: (k) => Array.isArray(k), seconds: Number.isInteger, url: undefined }]);
  // A tab copied already is reloaded and copied afresh. Then forget the site, so the next page is its second.
  await worker.evaluate(() => chrome.storage.session.remove('copied'));
  await click('https://states.test/a');
  const reloaded = await p.evaluate(() => performance.getEntriesByType('navigation')[0]?.type);
  if (reloaded !== 'reload') fails.push(`a second capture of the same tab: the tab wasn't reloaded (${reloaded})`);
  await expect('a second capture of the same tab', 'https://states.test/a', p, { badge: '✓', notice: 'Copied.', y: await p.evaluate(() => scrollY) });
  await counted('a second capture of the same tab', [{ ok: true, nth: 'few', week: false, month: false, lastCopy: undefined }]);

  p = await open('https://states.test/twice');
  await Promise.all([click('https://states.test/twice'), new Promise((r) => setTimeout(r, 300)).then(() => click('https://states.test/twice'))]);
  await expect('a second click while capturing', 'https://states.test/twice', p, { badge: '✓', notice: 'Copied.', popup: "That's your second copy from states.test. Copy the whole site?" });
  const offered = await worker.evaluate(async () => { const [popup] = await chrome.runtime.getContexts({ contextTypes: ['POPUP'] }); return popup && new URL(popup.documentUrl).searchParams.get('site'); });
  if (offered !== 'https://states.test/twice') fails.push(`the second page from a site: the pop-up offers the whole site of ${offered}`);
  await counted('a second click while capturing', [{ ok: true, nth: 'few' }]);

  // The third copy had the whole site to offer, so the fourth links to the store's reviews, once.
  p = await open('https://states.test/rate');
  await click('https://states.test/rate');
  const rate = await worker.evaluate(async () => { const [popup] = await chrome.runtime.getContexts({ contextTypes: ['POPUP'] }); return popup && new URL(popup.documentUrl).searchParams.get('rate'); });
  if (!rate?.startsWith('https://chromewebstore.google.com/')) fails.push(`the copy after the third: the pop-up links to ${rate}, not the store's reviews`);
  await counted('the copy after the third', [{ ok: true, nth: 'few' }]);
  const kept = await worker.evaluate(() => chrome.storage.local.get(['copies', 'askRating']));
  if (kept.copies !== 4 || 'askRating' in kept) fails.push(`the copy after the third: kept ${JSON.stringify(kept)}`);

  // From the button's menu: a phone's width and dark mode, for the capture only. The page notes what it saw.
  p = await open('https://states.test/narrow');
  // The system's own mode, which the page goes back to: a Mac set to switch automatically is dark at night.
  const was = await p.evaluate(() => `${innerWidth}${matchMedia('(prefers-color-scheme: dark)').matches ? ' dark' : ''}`);
  await p.evaluate(() => {
    window.__seen = [];
    const dark = matchMedia('(prefers-color-scheme: dark)');
    const note = () => window.__seen.push(`${innerWidth}${dark.matches ? ' dark' : ''}`);
    addEventListener('resize', note);
    dark.addEventListener('change', note);
  });
  await worker.evaluate(async () => self.run((await chrome.tabs.query({ url: 'https://states.test/narrow' }))[0], { width: 390, theme: 'dark' }));
  await expect('a phone width in dark mode', 'https://states.test/narrow', p, { badge: '✓', notice: 'Copied.' });
  const seen = await p.evaluate(() => ({ seen: window.__seen, now: `${innerWidth}${matchMedia('(prefers-color-scheme: dark)').matches ? ' dark' : ''}` }));
  if (!seen.seen.includes('390 dark')) fails.push(`a phone width in dark mode: the page saw ${JSON.stringify(seen.seen)}`);
  if (seen.now !== was || !was.startsWith('1000')) fails.push(`a phone width in dark mode: the page was left at ${seen.now}, not ${was}`);
  await counted('a phone width in dark mode', [{ ok: true }]);

  // Phone, tablet and desktop side by side, from the button's menu: one paste, a frame a width, the page left as it was.
  p = await open('https://states.test/widths');
  await worker.evaluate(async () => self.widths((await chrome.tabs.query({ url: 'https://states.test/widths' }))[0]));
  await expect('three widths side by side', 'https://states.test/widths', p, { badge: '✓', notice: 'Copied this page at 390px, 768px, 1440px' });
  const wide = await p.evaluate(() => window.__copied ?? '');
  const sides = wide && JSON.parse(Buffer.from(wide.match(/\(figh2d\)(.*?)\(\/figh2d\)/)[1], 'base64').toString('utf8'));
  const frames = sides ? sides.root.childNodes.map((f) => [f.owningReactComponent, Math.round(f.rect.width)]) : [];
  if (JSON.stringify(frames) !== JSON.stringify([['Phone (390px)', 390], ['Tablet (768px)', 768], ['Desktop (1440px)', 1440]])) fails.push(`three widths side by side: copied ${JSON.stringify(frames)}`);
  if ((await p.evaluate(() => innerWidth)) !== 1000) fails.push('three widths side by side: the page was left at another width');
  await counted('three widths side by side', [{ ok: true, nth: 'many' }]); // the sixth copy

  // "Copy part of the page", from the button's menu: the reader points at the first paragraph and clicks it, and only
  // that is copied, at the frame's top left. Then once more, cancelled with Esc: nothing copied, counted or said.
  const picking = () => p.waitForFunction(() => [...document.querySelectorAll('[data-capture-cover]')].some((e) => e.textContent.startsWith('Click the part')));
  p = await open('https://states.test/part');
  let picked = worker.evaluate(async () => self.run((await chrome.tabs.query({ url: 'https://states.test/part' }))[0], { part: true }));
  await picking();
  await p.mouse.move(40, 50);
  await p.mouse.click(40, 50);
  await picked;
  await expect('a part of the page', 'https://states.test/part', p, { badge: '✓', notice: 'Copied.' });
  const part = await p.evaluate(() => window.__copied ?? '');
  const doc = part && JSON.parse(Buffer.from(part.match(/\(figh2d\)(.*?)\(\/figh2d\)/)[1], 'base64').toString('utf8'));
  const [first] = doc ? doc.root.childNodes[0].childNodes : [];
  const words = JSON.stringify(doc ? doc.root : '');
  if (!doc || doc.documentRect.height !== 80 || first?.rect.x !== 0 || first?.rect.y !== 0 || !words.includes('Para 0') || words.includes('Para 1')) fails.push(`a part of the page: copied ${doc ? JSON.stringify({ size: doc.documentRect, at: first?.rect, tag: first?.tag, words: words.match(/Para \d+/g) }) : 'nothing'}`);
  await counted('a part of the page', [{ ok: true, layers: (n) => n < 10 }]); // the part's layers, not the page's
  // ↑ up past everything stops at the body, the whole page, rather than <html>, which isn't drawn as a box.
  p = await open('https://states.test/up');
  picked = worker.evaluate(async () => self.run((await chrome.tabs.query({ url: 'https://states.test/up' }))[0], { part: true }));
  await picking();
  await p.mouse.move(40, 50);
  for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowUp');
  await p.keyboard.press('Enter');
  await picked;
  await expect('a part of the page, up to the body', 'https://states.test/up', p, { badge: '✓', notice: 'Copied.' });
  const up = await p.evaluate(() => window.__copied ?? '');
  const upDoc = up && Buffer.from(up.match(/\(figh2d\)(.*?)\(\/figh2d\)/)[1], 'base64').toString('utf8');
  if (!upDoc?.includes('Para 0') || !upDoc.includes('Para 79')) fails.push("a part of the page, up to the body: the whole page wasn't copied");
  await counted('a part of the page, up to the body', [{ ok: true }]);
  p = await open('https://states.test/unpicked');
  picked = worker.evaluate(async () => self.run((await chrome.tabs.query({ url: 'https://states.test/unpicked' }))[0], { part: true }));
  await picking();
  await p.keyboard.press('Escape');
  await picked;
  await expect('a part of the page, cancelled', 'https://states.test/unpicked', p, { badge: '' });
  if (await p.evaluate(() => window.__copied)) fails.push('a part of the page, cancelled: something was copied');
  await counted('a part of the page, cancelled', []);

  p = await open('https://states.test/devtools');
  await click('https://states.test/devtools', 'await chrome.debugger.attach({ tabId: tab.id }, "1.3")');
  await expect('DevTools already open', 'https://states.test/devtools', p, { badge: '!', popup: 'already inspecting this tab' });
  await counted('DevTools already open', [{ ok: false, error: 'inspected' }]);

  // A copy with little or nothing in it isn't announced as one: why, and what to do. A page that really is tiny is.
  for (const [path, error, says, next = []] of [
    ['doc.pdf', 'pdf', 'This is a PDF'],
    ['framed', 'frame', 'Most of this page is another page shown in a frame', [['Open the framed page', 'https://framed.test/app']]],
    ['written', 'frame', 'To copy it as layers, open it in its own tab'],
    ['blank', 'near-empty', 'Lofting found only 3 layers', [['Reload this page']]],
    ['loading', 'near-empty', 'Lofting found only 4 layers', [['Reload this page']]],
    ['game', 'near-empty', 'If it draws itself as one picture', [['Reload this page']]],
    ['tiny'], ['tiny-ja'], ['tiny-picture'],
  ]) {
    const url = `https://states.test/${path}`;
    p = await open(url);
    await click(url);
    await expect(path, url, p, error ? { badge: '!', popup: says, next: next.length ? JSON.stringify(next) : '' } : { badge: '✓', notice: 'Copied.' });
    await counted(path, [error ? { ok: false, error, layers: undefined } : { ok: true }]);
    await p.close();
  }
  // Beside a page of its own, the frame is a note and a button on a copy that worked.
  p = await open('https://states.test/builder');
  await click('https://states.test/builder');
  await expect('a builder with its preview in a frame', 'https://states.test/builder', p, { badge: '✓', notice: 'Copied. Paste into Figma' });
  if (!(await page(p)).notice.includes('The page shown in a frame came out as one flat picture.')) fails.push('a builder with its preview in a frame: no word on the frame');
  let tab = context.waitForEvent('page');
  await p.getByRole('button', { name: 'Open the framed page' }).click();
  if ((await (await tab).waitForURL('https://framed.test/app').then(() => true, () => false)) !== true) fails.push("a builder with its preview in a frame: the button didn't open it");
  await counted('a builder with its preview in a frame', [{ ok: true }]);
  // The message's other buttons: a new Figma file, close, and reload. The one on the page copied for the rating is still up.
  if (!(await context.pages().find((q) => q.url() === 'https://states.test/rate').evaluate(() => document.querySelector('[data-capture-cover]')))) fails.push("a copy's message went by itself");
  tab = context.waitForEvent('page');
  await p.getByRole('button', { name: 'Open a new Figma file' }).click();
  if ((await (await tab).waitForURL('https://figma.new/').then(() => true, () => false)) !== true) fails.push("a copy's message: the button didn't open a new Figma file");
  await p.getByRole('button', { name: 'Close' }).click();
  if ((await page(p)).notice) fails.push("a copy's message: × didn't close it");
  await click('https://states.test/builder');
  await counted("a builder's second copy", [{ ok: true }]);
  await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: 'Reload this page' }).click()]);
  if ((await p.evaluate(() => 'captured' in document.documentElement.dataset))) fails.push("a copy's message: its button didn't reload the page");

  // How far a copy has got, over the page, with a word on the debugging bar.
  p = await open('https://states.test/progress');
  await p.evaluate(() => {
    window.__said = [];
    new MutationObserver(() => { const said = document.querySelector('[data-capture-cover]')?.textContent; if (said && said !== window.__said.at(-1)) window.__said.push(said); }).observe(document.documentElement, { childList: true, subtree: true });
  });
  await click('https://states.test/progress');
  const said = await p.evaluate(() => window.__said);
  for (const [i, want] of ['Step 1 of 4: loading all of the page…', 'Step 2 of 4: taking pictures, 1 of 1…', 'Step 4 of 4: turning it into layers…'].entries()) if (!said[i]?.includes(want) || !said[i].includes('"started debugging this browser" bar is how')) fails.push(`how far a copy has got: said ${JSON.stringify(said)}`);
  await counted('how far a copy has got', [{ ok: true }]);

  // A picture that never arrives: the page is copied without it, where the copy used to wait for it and fail after 3 minutes.
  p = await context.newPage();
  await p.goto('https://states.test/stalled', { waitUntil: 'domcontentloaded' });
  await click('https://states.test/stalled');
  await expect('a picture that never arrives', 'https://states.test/stalled', p, { badge: '✓', notice: 'Copied.' });
  await counted('a picture that never arrives', [{ ok: true, seconds: (n) => n < 60 }]);

  // Another extension's frame, which Chrome lets no debugger near: out for the copy and back after it, there already
  // or added part way. One that's put back each time it's taken out stops the copy, and the pop-up says why.
  for (const [path, meanwhile] of [['other-first'], ['other-late', `setTimeout(() => chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => document.dispatchEvent(new Event('late')) }), 700)`]]) {
    const url = `https://states.test/${path}`;
    p = await open(url);
    await click(url, meanwhile);
    await expect(path, url, p, { badge: '✓', notice: 'Copied.' });
    await counted(path, [{ ok: true, layers: (n) => n > 80 }]);
    const there = await worker.evaluate(async (url) => (await chrome.scripting.executeScript({ target: { tabId: (await chrome.tabs.query({ url }))[0].id }, func: () => !!chrome.dom.openOrClosedShadowRoot(document.querySelector('other-box'))?.querySelector('iframe') }))[0].result, url);
    if (!there) fails.push(`${path}: the other extension's frame wasn't put back`);
  }
  p = await open('https://states.test/other-stubborn');
  await click('https://states.test/other-stubborn');
  await expect("another extension's frame that won't stay out", 'https://states.test/other-stubborn', p, { badge: '!', popup: 'Another extension has put a frame in this page', next: '[["Reload this page"]]' });
  await counted("another extension's frame that won't stay out", [{ ok: false, error: 'extension' }]);
  await p.close();

  // What each of the browsers' refusals is, by its words and the tab's address when clicked.
  const PAGE = 'Cannot access contents of the page. Extension manifest must request permission to access the respective host.';
  const kinds = await worker.evaluate((all) => all.map(([message, url]) => cause(message, url)), [
    ['Cannot access a chrome:// URL', 'chrome://newtab/'], ['The extensions gallery cannot be scripted.', 'https://chromewebstore.google.com/'], [PAGE, 'chrome-extension://abc/options.html'], ['Frame with ID 0 is showing error page', 'https://down.test/'],
    [PAGE, 'file:///a.html'], [PAGE, 'https://a.test/'], ['This page cannot be scripted due to an ExtensionsSettings policy.', 'https://a.test/'],
    ['Missing host permission for the tab', 'https://a.test/report.PDF?page=2'], ['Missing host permission for the tab', 'https://addons.mozilla.org/'], ['gone', 'about:support'], ['gone', 'https://a.test/'],
  ]);
  if (kinds.join() !== 'browser-page,browser-page,browser-page,browser-page,file,gone,blocked,pdf,browser-page,browser-page,gone') fails.push(`why a page was refused: ${kinds}`);
  p = await open('https://states.test/disk');
  await worker.evaluate(async () => self.site((await chrome.tabs.query({ url: 'https://states.test/disk' }))[0], null));
  await expect("the whole site of a page that isn't on the web", 'https://states.test/disk', p, { badge: '!', popup: 'only from the web' });
  await counted("the whole site of a page that isn't on the web", [{ ok: false, error: 'blocked' }]);

  // The whole site, from the button's menu: each page captured in this tab, copied as one, and the tab back where it was.
  p = await open('https://site.test/');
  await worker.evaluate(async () => self.site((await chrome.tabs.query({ url: 'https://site.test/*' }))[0], true));
  await expect('the whole site', 'https://site.test/', p, { badge: '✓', notice: 'Copied 3 pages of site.test' });
  const copied = await p.evaluate(() => window.__copied ?? '');
  const merged = copied && JSON.parse(Buffer.from(copied.match(/\(figh2d\)(.*?)\(\/figh2d\)/)[1], 'base64').toString('utf8'));
  const names = merged ? merged.root.childNodes.map((page) => page.owningReactComponent) : [];
  if (names.join() !== '/,/about,/blog/1 (and 1 like it)') fails.push(`the whole site: copied the pages ${JSON.stringify(names)}`);
  if (p.url() !== 'https://site.test/') fails.push(`the whole site: the tab was left on ${p.url()}`);
  await counted('the whole site', [{ ok: true, nth: 'many', pages: 3, layers: (n) => n > 3 }]);
  // The same from the pop-up's "Copy the whole site": a real click there asks for the site and opens the chooser, whose
  // cards come from each page's HTML; its Copy copies the pages picked.
  p = await open('https://site.test/about');
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'https://site.test/about' }))[0].id);
  const popup = await context.newPage();
  await popup.goto(`${worker.url().replace(/worker\.js$/, '')}status.html?${new URLSearchParams({ tab: tabId, title: 'Copied', text: 'Copied.', site: 'https://site.test/about' })}`);
  const chooser = context.waitForEvent('page', { predicate: (pg) => pg.url().includes('/choose.html'), timeout: 30000 });
  await popup.click('#site');
  const pick = await chooser;
  await pick.waitForSelector('input[name=page]');
  await pick.waitForFunction(() => [...document.querySelectorAll('.title')].some((t) => t.textContent === '/about')); // its <title>, read from its HTML
  const cards = await pick.$$eval('input[name=page]', (bs) => bs.map((b) => `${b.value}${b.checked ? ' picked' : ''}`));
  if (cards.join() !== '/ picked,/about picked,/blog/1 picked') fails.push(`the chooser: shows ${JSON.stringify(cards)}`);
  const sum = await pick.textContent('#count');
  if (!sum.startsWith('3 pages picked · about')) fails.push(`the chooser: says "${sum}"`);
  await pick.click('#copy');
  // Home, though its pages don't link to it, /about and the blog: 3 kinds of page.
  for (let i = 0; i < 240 && (await worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId)) !== '✓'; i++) await new Promise((r) => setTimeout(r, 500));
  await expect('the whole site, from the chooser', 'https://site.test/about', p, { badge: '✓', notice: 'Copied 3 pages of site.test' });
  await counted('the whole site, from the chooser', [{ ok: true, pages: 3, week: false, month: false }]);
  await p.evaluate(() => delete window.__copied);
  await worker.evaluate(async () => self.site((await chrome.tabs.query({ url: 'https://site.test/about' }))[0], false));
  await expect('the whole site, refused', 'https://site.test/about', p, { badge: '!', popup: "needs to open the site's other pages" });
  await counted('the whole site, refused', [{ ok: false, error: 'refused', pages: 0 }]);

  // How many copies so far, from what's in storage: 0.3.7 and earlier stopped at 3, once they had asked for a rating.
  const nths = await worker.evaluate(async () => {
    const out = {};
    for (const copies of [undefined, 1, 2, 3, 4, 5, 6]) {
      await chrome.storage.local.remove(['copies', 'askRating']);
      if (copies) await chrome.storage.local.set({ copies });
      out[copies ?? 'none'] = [(await another()).nth, await rateNow(), await rateNow()].join();
    }
    return out;
  });
  const right = { none: 'first,false,false', 1: 'few,false,false', 2: 'few,true,false', 3: 'few,false,false', 4: 'few,false,false', 5: 'many,false,false', 6: 'many,false,false' };
  for (const [copies, want] of Object.entries(right)) if (nths[copies] !== want) fails.push(`a copy after ${copies}: ${nths[copies]}, not ${want} (which copy, asked for a rating, asked again)`);
  // The first copy of a week, from Monday, and of a month, in UTC days; the day of the last copy is what's in storage.
  const marks = await worker.evaluate(() => [
    ['2026-12-30', undefined], // no copy yet
    ['2026-12-30', '2026-12-30'], ['2026-12-30', '2026-12-28'], // the same day, the same week
    ['2026-12-28', '2026-12-27'], // a Monday after a Sunday
    ['2026-11-01', '2026-10-31'], // a Saturday, then a Sunday in a new month
    ['2027-01-01', '2026-12-31'], ['2027-01-04', '2027-01-03'], // a new year inside a week, and its first Monday
    ['2027-12-30', '2026-12-30'], // a year on
    ['2026-12-30', '2027-01-05'], ['2026-12-28', '2026-12-30'], // the clock set back, by a week and within one
  ].map(([today, last]) => Object.values(firsts(today, last)).map(Number).join('')).join());
  if (marks !== '11,00,00,10,01,01,10,11,00,00') fails.push(`the first copy of a week and a month: ${marks}`);
  // After the clock was set back, the next copy is judged by the new day.
  const kept2 = await worker.evaluate(async () => {
    const day = new Date().toISOString().slice(0, 10);
    const out = [];
    for (const lastCopy of ['2999-01-01', undefined, '2020-01-01']) {
      if (lastCopy) await chrome.storage.local.set({ lastCopy });
      const { week, month } = await another();
      out.push([week, month, (await chrome.storage.local.get('lastCopy')).lastCopy === day].join());
    }
    return out.join(' ');
  });
  if (kept2 !== 'false,false,true false,false,true true,true,true') fails.push(`the day of the last copy: ${kept2}`);
  // A reader who updated from 0.3.7 after two copies, one of them from this site: the whole site is offered first, then
  // they're told what the counts now say, then asked for a rating, a copy each. No count says which copy it is until then.
  const popped = () => worker.evaluate(async () => {
    const [popup] = await chrome.runtime.getContexts({ contextTypes: ['POPUP'] });
    const q = popup && new URL(popup.documentUrl).searchParams;
    const { toldCounts } = await chrome.storage.local.get('toldCounts');
    return JSON.stringify({ offers: q && ['site', 'tell', 'rate'].filter((k) => q.has(k)), says: !!q?.get('text').includes('whether it was your first this week and this month'), toldCounts });
  });
  await worker.evaluate(async () => {
    await chrome.storage.local.remove(['toldCounts', 'askRating', 'lastCopy']);
    await chrome.storage.local.set({ copies: 2 });
    await chrome.storage.session.set({ copied: { 'states.test': 1 } });
    await added({ reason: 'update', previousVersion: '0.3.7' });
  });
  for (const [path, want, nth, first] of [
    ['updated-1', { offers: ['site'], says: false }],
    ['updated-2', { offers: ['tell'], says: true, toldCounts: 2 }],
    ['updated-3', { offers: ['rate'], says: false, toldCounts: 2 }, 'few', true], // the first one counted, so it's the week's and the month's
    ['updated-4', { says: false, toldCounts: 2 }, 'many', false],
    ['updated-5', { offers: ['tell'], says: true, toldCounts: 2 }, 'many'], // 0.3.8 had told them which copy it is, and no more
    ['updated-6', { says: false, toldCounts: 2 }, 'many', true],
  ]) {
    if (path === 'updated-5') await worker.evaluate(() => Promise.all([chrome.storage.local.set({ toldCounts: true }), chrome.storage.local.remove('lastCopy')]));
    p = await open(`https://states.test/${path}`);
    await click(`https://states.test/${path}`);
    await new Promise((r) => setTimeout(r, 300)); // the pop-up notes that it was shown
    const got = await popped();
    if (got !== JSON.stringify(want)) fails.push(`${path}, after an update: the pop-up ${got}, not ${JSON.stringify(want)}`);
    await counted(`${path}, after an update`, [{ ok: true, nth, week: first, month: first }]);
    if (first === undefined && (await worker.evaluate(() => chrome.storage.local.get('lastCopy'))).lastCopy) fails.push(`${path}, after an update: the day was kept before the note`);
  }
  // The pop-up's button opens the options.
  const telling = await context.newPage();
  await telling.goto(`${worker.url().replace(/worker\.js$/, '')}status.html?${new URLSearchParams({ tab: 0, title: 'Copied', text: 'Copied.', tell: 2 })}`);
  await telling.evaluate(() => { chrome.runtime.openOptionsPage = () => (document.title = 'options opened'); });
  const buttons = await telling.$$eval('button, a', (els) => els.filter((e) => e.checkVisibility()).map((e) => e.id).join());
  if (buttons !== 'options') fails.push(`the pop-up after an update shows ${buttons}, not just the options button`);
  await telling.click('#options');
  if ((await telling.title()) !== 'options opened') fails.push("the pop-up's button doesn't open the options");
  await telling.close();
  // Storage that can't be read: the page is still copied, and nothing is counted as a first copy.
  await worker.evaluate(() => { self.get = chrome.storage.local.get; chrome.storage.local.get = async () => { throw new Error('unreadable'); }; });
  p = await open('https://states.test/unread');
  await click('https://states.test/unread');
  await expect("storage that can't be read", 'https://states.test/unread', p, { badge: '✓', notice: 'Copied.' });
  if ((await worker.evaluate(() => another())) !== undefined) fails.push("storage that can't be read: still says which copy it is");
  await worker.evaluate(() => { chrome.storage.local.get = self.get; });
  await counted("storage that can't be read", []);

  // Just added: one count and the welcome page, but not after an update; with the counts off, only the page, and neither from
  // an unpacked copy. And the page asking why when it's removed.
  await worker.evaluate(() => {
    self.opened = [];
    self.create = chrome.tabs.create;
    chrome.tabs.create = async ({ url }) => void self.opened.push(url);
    chrome.runtime.setUninstallURL = async (url) => void self.opened.push(`removed: ${url}`);
  });
  const opened = async (name, want) => {
    await new Promise((r) => setTimeout(r, 300));
    const got = await worker.evaluate(() => self.opened.splice(0));
    if (got.join() !== want.join()) fails.push(`${name}: opened ${JSON.stringify(got)}`);
  };
  for (const reason of ['update', 'chrome_update']) await worker.evaluate((reason) => added({ reason }), reason);
  await opened('an update', []);
  await counted('an update', []);
  await worker.evaluate(() => added({ reason: 'install' }));
  await opened('just added', ['https://lofting.dev/welcome/']);
  await counted('just added', [{ install: true, v: manifest.version, browser: 'chrome', ok: undefined }]);
  await worker.evaluate(() => goodbye());
  await opened('removed', [`removed: https://lofting.dev/goodbye/?v=${manifest.version}&browser=chrome`]);

  await worker.evaluate(() => chrome.storage.local.set({ counts: false })); // the options' switch, off
  await opened('the counts switched off', ['removed: ']);
  await worker.evaluate(() => added({ reason: 'install' }));
  await opened('just added with the counts off', ['https://lofting.dev/welcome/']);
  await worker.evaluate(async () => {
    const getSelf = chrome.management.getSelf;
    chrome.management.getSelf = async () => ({ installType: 'development' });
    await added({ reason: 'install' });
    chrome.management.getSelf = getSelf;
  });
  await opened('an unpacked copy just added', []);
  await worker.evaluate(() => chrome.storage.local.remove('toldCounts'));
  if (await worker.evaluate(() => tell(0, ''))) fails.push('updated with the counts off: told of a change to the counts');
  await counted('just added with the counts off', []);
  const off = await worker.evaluate(async () => { await chrome.storage.local.remove('lastCopy'); await chrome.storage.local.set({ toldCounts: 2 }); await another(); return (await chrome.storage.local.get('lastCopy')).lastCopy; });
  if (off) fails.push('a copy with the counts off: its day was kept');
  await worker.evaluate(() => { chrome.tabs.create = self.create; });

  p = await open('https://states.test/cancel');
  await click('https://states.test/cancel', 'setTimeout(() => chrome.debugger.detach({ tabId: tab.id }), 1500)');
  await expect("the debugging bar's Cancel", 'https://states.test/cancel', p, { badge: '!', popup: 'cancelled' });
  await counted('a capture with the counts switched off', []);

  p = await open('https://states.test/away');
  await click('https://states.test/away', 'setTimeout(() => chrome.tabs.update(tab.id, { url: "https://states.test/elsewhere" }), 1500)');
  await expect('the tab going to another page', 'https://states.test/elsewhere', p, { badge: '!', popup: 'went to another page' });

  p = await open('https://states.test/closed');
  await click('https://states.test/closed', 'setTimeout(() => chrome.tabs.remove(tab.id), 1500)');
  if ((await worker.evaluate(() => chrome.storage.session.get('capturing'))).capturing.length) fails.push('a closed tab is still listed as capturing');

  // The welcome page (site/welcome/) sees the copy by itself and moves on to pasting, but not for the reader's own copy.
  await context.route('https://lofting.dev/welcome/', (r) => r.fulfill({ contentType: 'text/html', body: readFileSync(`${here}../../site/welcome/index.html`, 'utf8') }));
  p = await open('https://lofting.dev/welcome/');
  const headings = () => p.$$eval('main h1, main h2', (els) => els.filter((e) => e.checkVisibility()).map((e) => e.textContent).join(', '));
  await p.evaluate(() => { getSelection().selectAllChildren(document.querySelector('h1')); document.execCommand('copy'); });
  await p.waitForTimeout(300);
  if ((await headings()) !== 'Press the Lofting button now, Then paste it into Figma') fails.push(`the welcome page, after the reader's own copy: shows ${await headings()}`);
  await click('https://lofting.dev/welcome/');
  await p.waitForTimeout(300);
  await expect('the welcome page', 'https://lofting.dev/welcome/', p, { badge: '✓', notice: 'Copied.' });
  if ((await headings()) !== 'Copied. Now paste it into Figma') fails.push(`the welcome page, copied: shows ${await headings()}`);

  p = await open('chrome://version/');
  await click('chrome://version/');
  await expect("a Chrome page, which extensions can't capture", 'chrome://version/', null, { badge: '!', popup: "Browsers don't let extensions read their own pages", next: '[["Open a page you can copy","https://lofting.dev/welcome/"]]' });
} finally {
  await context.close();
  rmSync(dir, { recursive: true, force: true });
}

// The extension's own permissions (activeTab, no <all_urls>), and two clicks on the toolbar button on one tab, through
// DevTools' Extensions.triggerAction, which runs the button as a click does and so gives activeTab. The second click
// reloads the copied tab and copies it afresh.
const real = mkdtempSync(`${tmpdir()}/check-states-real-`);
cpSync(`${here}extension`, `${real}/extension`, { recursive: true });
const shipped = await chromium.launchPersistentContext(`${real}/profile`, {
  channel: 'chromium',
  viewport: { width: 1000, height: 700 },
  args: [`--disable-extensions-except=${real}/extension`, `--load-extension=${real}/extension`, '--enable-unsafe-extension-debugging'],
});
try {
  await shipped.route('https://states.test/**', (r) => r.fulfill({ contentType: 'text/html', body }));
  const worker = shipped.serviceWorkers()[0] ?? (await shipped.waitForEvent('serviceworker'));
  const p = await shipped.newPage();
  await p.goto('https://states.test/real');
  const devtools = await shipped.browser().newBrowserCDPSession();
  const { targetInfos } = await devtools.send('Target.getTargets', { filter: [{ type: 'tab' }] });
  const targetId = targetInfos.find((t) => t.url === 'https://states.test/real').targetId;
  // Without the tabs permission, tabs.query can't match by address: the newest tab is this one.
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({})).sort((a, b) => b.id - a.id)[0].id);
  const title = () => worker.evaluate((tabId) => chrome.action.getTitle({ tabId }), tabId);
  const clicked = async () => {
    const was = 'clicked';
    await worker.evaluate((tabId) => chrome.action.setTitle({ tabId, title: 'clicked' }), tabId); // two copies say the same
    await devtools.send('Extensions.triggerAction', { id: new URL(worker.url()).host, targetId });
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const now = await title();
      if (now !== was && !now.endsWith('…') && now !== manifest.action.default_title) return now; // reloading resets the title
    }
    return 'no answer after 60 seconds';
  };
  const first = await clicked();
  if (!first.startsWith('Copied')) fails.push(`the toolbar button, with the extension's own permissions: ${first}`);
  const second = await clicked();
  if (!second.startsWith('Copied')) fails.push(`the toolbar button, clicked again on the copied tab: ${second}`);
  if ((await p.evaluate(() => performance.getEntriesByType('navigation')[0]?.type)) !== 'reload') fails.push("the toolbar button, clicked again on the copied tab: the tab wasn't reloaded");

  // A file, with Chrome's "Allow access to file URLs" off, as it is for a reader. The switch is on chrome://extensions, and
  // restarts the extension.
  writeFileSync(`${real}/disk.html`, body);
  const settings = await shipped.newPage();
  await settings.goto('chrome://extensions/');
  const restarted = shipped.waitForEvent('serviceworker');
  await settings.evaluate(async (extensionId) => {
    await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }); // or an unpacked extension stays off
    await chrome.developerPrivate.updateExtensionConfiguration({ extensionId, fileAccess: false });
  }, new URL(worker.url()).host);
  const again = await restarted;
  await new Promise((r) => setTimeout(r, 1500)); // a click any sooner is lost
  const file = await shipped.newPage();
  await file.goto(`file://${real}/disk.html`);
  const { targetInfos: tabs } = await devtools.send('Target.getTargets', { filter: [{ type: 'tab' }] });
  await devtools.send('Extensions.triggerAction', { id: new URL(worker.url()).host, targetId: tabs.find((t) => t.url === file.url()).targetId });
  let asked;
  for (let i = 0; i < 40 && !asked; i++) {
    await new Promise((r) => setTimeout(r, 250));
    asked = await again.evaluate(async () => { const [popup] = await chrome.runtime.getContexts({ contextTypes: ['POPUP'] }); return popup && Object.fromEntries(new URL(popup.documentUrl).searchParams); });
  }
  if (!asked?.text.includes('turn on "Allow access to file URLs"') || !asked.next?.includes('chrome://extensions/?id=')) fails.push(`a file, without access to files: the pop-up says ${JSON.stringify(asked)}`);
} finally {
  await shipped.close();
  rmSync(real, { recursive: true, force: true });
}
if (fails.length) {
  console.error(fails.join('\n'));
  process.exit(1);
}
console.log("ok (the extension's states): a capture, a second capture (reloaded first), a second click, the rating link once after the third copy, which copy it is (first, few, many) from every stored number and when storage can't be read, the first of a week and a month (over a Monday, a month's end, a new year and a clock set back), what the counts now say, told once to a reader who updated before any count says it, with the whole site offered first and the rating after, the count and welcome page when just added (with the counts off, only the page) and the page for when it's removed (none when the counts are off), a PDF, a page in a frame, a blank, loading or drawn page, and tiny ones that aren't called empty, the message's buttons, how far a copy has got, a picture that never arrives, another extension's frame (there first, added part way, and one that won't stay out), what each refusal is, a file without access to files, a phone width in dark mode, three widths side by side, a part of the page picked (its own count), picked up to the body, and cancelled, the counts each sends (and none when off), DevTools open, the whole site offered after a second page, copied, picked from the chooser, and refused, Cancel on the debugging bar, the tab going elsewhere or closing, a Chrome page, and two clicks on the toolbar button with the extension's own permissions");
