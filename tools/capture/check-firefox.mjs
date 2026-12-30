// Self-check for the Firefox package: packs it, loads it in a headless Firefox through WebDriver BiDi, captures a test
// page with a link and a panel that scrolls, and checks the copy, the note about the panel and that the page is left
// as it was; then copies just its heading through "Copy part of the page"; then, with the package's own permissions,
// clicks the toolbar button twice on one tab. Needs Firefox in /Applications, or its path in FIREFOX.
//   node check-firefox.mjs        FIREFOX_PORT=9334 node check-firefox.mjs when another browser holds port 9333
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
const here = new URL('.', import.meta.url).pathname;
execFileSync(process.execPath, [`${here}extension/pack.mjs`]);
const { version } = JSON.parse(readFileSync(`${here}extension/manifest.json`, 'utf8'));
const zip = `${here}out/lofting-capture-${version}-firefox.zip`;
const ext = mkdtempSync(`${tmpdir()}/ffext-`);
execFileSync('unzip', ['-q', zip, '-d', ext]);
const real = mkdtempSync(`${tmpdir()}/ffreal-`); // the package as shipped, for the toolbar button's own permissions
execFileSync('unzip', ['-q', zip, '-d', real]);
const m = JSON.parse(readFileSync(`${ext}/manifest.json`, 'utf8'));
writeFileSync(`${ext}/manifest.json`, JSON.stringify({ ...m, host_permissions: ['<all_urls>'] }));
writeFileSync(`${ext}/worker.js`, readFileSync(`${ext}/worker.js`, 'utf8') + `
// test hook: capture a tab whose address ends #capture, and put the result on the page
chrome.tabs.onUpdated.addListener((id, info, tab) => {
  if (info.status !== 'complete' || !/#(capture|part)$/.test(tab.url ?? '')) return;
  capture(tab, { part: tab.url.endsWith('#part') }).then((r) => ({ layers: r.layers, notes: r.notes, covered: r.covered, snapshot: r.snapshot }), (e) => ({ error: String(e?.message ?? e) }))
    .then((res) => chrome.scripting.executeScript({ target: { tabId: id }, args: [JSON.stringify(res)], func: (s) => void (document.documentElement.dataset.result = s) }));
});
// and on #added: what adding, removing and updating a store install would send, open and say, with Firefox's own choice off, then on
chrome.tabs.onUpdated.addListener(async (id, info, tab) => {
  if (info.status !== 'complete' || !tab.url?.endsWith('#added')) return;
  const said = {};
  const real = [chrome.management.getSelf, chrome.permissions.getAll, chrome.tabs.create, chrome.runtime.setUninstallURL, self.fetch];
  chrome.management.getSelf = async () => ({ installType: 'normal' });
  for (const [choice, data_collection] of [['off', []], ['on', ['technicalAndInteraction']]]) {
    const did = (said[choice] = []);
    chrome.permissions.getAll = async () => ({ data_collection });
    chrome.tabs.create = async ({ url }) => did.push(url);
    chrome.runtime.setUninstallURL = async (url) => did.push('removed: ' + url);
    self.fetch = async (url, { body }) => (did.push(url + ' ' + body), new Response(null, { status: 204 }));
    await added({ reason: 'install' });
    await goodbye();
    await chrome.storage.local.remove('toldCounts'); // as for a reader who updated
    popUp = async (id, title, text, offer) => did.push('told: ' + Object.keys(offer));
    await tell(id, 'Copied.');
    await new Promise((r) => setTimeout(r, 300));
    did.sort();
  }
  [chrome.management.getSelf, chrome.permissions.getAll, chrome.tabs.create, chrome.runtime.setUninstallURL, self.fetch] = real;
  await chrome.scripting.executeScript({ target: { tabId: id }, args: [JSON.stringify(said)], func: (s) => void (document.documentElement.dataset.result = s) });
});
`);
const body = `<!doctype html><title>ff test</title><body style="margin:0;font:16px Arial"><h1>Firefox capture</h1><p>A paragraph with <a href="#">a link</a> in it.</p>
<div style="height:200px;overflow:auto;border:1px solid #999"><div style="height:900px">A panel that scrolls</div></div>
${Array.from({ length: 30 }, (_, i) => `<p>Line ${i}</p>`).join('')}</body>`;
const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\ntrailer<</Root 1 0 R>>';
const pages = { '/doc.pdf': ['application/pdf', pdf], '/framed': ['text/html', '<!doctype html><body style="margin:0"><iframe src="/app" style="border:0;width:100vw;height:100vh"></iframe>'] };
const server = createServer((req, res) => {
  const [type, text] = pages[req.url] ?? ['text/html', body];
  res.writeHead(200, { 'content-type': type }).end(text);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const profile = mkdtempSync(`${tmpdir()}/ffprof-`);
const PORT = process.env.FIREFOX_PORT || '9333';
// System access lets the check click the toolbar button from Firefox's own window, as a reader's click does.
const ff = spawn(process.env.FIREFOX ?? '/Applications/Firefox.app/Contents/MacOS/firefox', ['--headless', '--remote-debugging-port', PORT, '--profile', profile, '--no-remote'], { stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 120 && !ws; i++) { // a busy GitHub machine has taken over 20 seconds
  await sleep(500);
  try {
    ws = await new Promise((ok, no) => { const s = new WebSocket(`ws://127.0.0.1:${PORT}/session`); s.onopen = () => ok(s); s.onerror = no; });
  } catch {}
}
if (!ws) throw new Error('Firefox didn\'t answer within a minute of starting');
let n = 0;
const waiting = new Map();
ws.onmessage = (e) => { const d = JSON.parse(e.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
try {
  await send('session.new', { capabilities: {} });
  const inst = await send('webExtension.install', { extensionData: { type: 'path', path: ext } });
  if (inst.type !== 'success') throw new Error(`Firefox wouldn't load the package: ${inst.message}`);
  const { result: { contexts } } = await send('browsingContext.getTree', {});
  const context = contexts[0].context;
  await send('browsingContext.navigate', { context, url: `http://127.0.0.1:${server.address().port}/#capture`, wait: 'complete' });
  let result;
  for (let i = 0; i < 60 && !result; i++) {
    await sleep(1000);
    const r = await send('script.evaluate', { expression: 'document.documentElement.dataset.result ?? null', target: { context }, awaitPromise: false });
    result = r.result?.result?.value;
  }
  const fails = [];
  const res = result ? JSON.parse(result) : { error: 'no result on the page after 60 seconds' };
  if (res.error) fails.push(`the capture failed: ${res.error}`);
  else {
    const doc = JSON.parse(Buffer.from(res.snapshot.match(/\(figh2d\)(.*?)\(\/figh2d\)/)[1], 'base64').toString('utf8'));
    const texts = [];
    (function w(x) { if (x.nodeType === 3) texts.push(x.text); (x.childNodes || []).forEach(w); })(doc.root);
    if (doc.version !== 2 || doc.root.tag !== 'HTML') fails.push("the copy isn't a version 2 page snapshot");
    for (const t of ['Firefox capture', 'a link', 'A panel that scrolls', 'Line 29']) if (!texts.some((x) => x.includes(t))) fails.push(`"${t}" is missing from the copy`);
    if (!res.covered) fails.push('no picture of the window covered the page while it captured');
    if (!res.notes?.some((n) => n.includes('cut off'))) fails.push(`no note that the panel is cut off: ${JSON.stringify(res.notes)}`);
  }
  const after = await send('script.evaluate', { expression: 'document.querySelectorAll("[data-capture-cover]").length', target: { context }, awaitPromise: false });
  if (after.result?.result?.value !== 0) fails.push('the picture over the window was left on the page');
  // "Copy part of the page": the heading, picked with the mouse, alone in the copy.
  await send('browsingContext.navigate', { context, url: `http://127.0.0.1:${server.address().port}/part#part`, wait: 'complete' });
  let picking = false;
  for (let i = 0; i < 30 && !picking; i++) {
    await sleep(500);
    const r = await send('script.evaluate', { expression: '[...document.querySelectorAll("[data-capture-cover]")].some((e) => e.textContent.startsWith("Click the part"))', target: { context }, awaitPromise: false });
    picking = r.result?.result?.value === true;
  }
  if (!picking) fails.push("copying part of the page: the picker didn't show");
  else {
    const at = (await send('script.evaluate', { expression: 'JSON.stringify(document.querySelector("h1").getBoundingClientRect())', target: { context }, awaitPromise: false })).result.result.value;
    const { x, y } = JSON.parse(at);
    await send('input.performActions', { context, actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', x: Math.round(x + 4), y: Math.round(y + 4) }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }] }] });
    let part;
    for (let i = 0; i < 60 && !part; i++) {
      await sleep(1000);
      part = (await send('script.evaluate', { expression: 'document.documentElement.dataset.result ?? null', target: { context }, awaitPromise: false })).result?.result?.value;
    }
    const got = part ? JSON.parse(part) : { error: 'no result on the page after 60 seconds' };
    const doc = got.snapshot && JSON.parse(Buffer.from(got.snapshot.match(/\(figh2d\)(.*?)\(\/figh2d\)/)[1], 'base64').toString('utf8'));
    const words = JSON.stringify(doc?.root ?? '');
    if (got.error || !words.includes('Firefox capture') || words.includes('Line 0') || doc.documentRect.height > 60) fails.push(`copying part of the page: ${got.error ?? JSON.stringify({ size: doc.documentRect, words: words.match(/Firefox capture|Line \d+/g) })}`);
  }
  // Adding, removing and updating a store install: only the welcome page without Firefox's "technical and interaction data" choice,
  // and with it one count too, the page asking why, and a reader who updated told what the counts now say.
  await send('browsingContext.navigate', { context, url: `http://127.0.0.1:${server.address().port}/added#added`, wait: 'complete' });
  let said;
  for (let i = 0; i < 20 && !said; i++) {
    await sleep(500);
    said = (await send('script.evaluate', { expression: 'document.documentElement.dataset.result ?? null', target: { context }, awaitPromise: false })).result?.result?.value;
  }
  const wanted = JSON.stringify({ off: ['https://lofting.dev/welcome/', 'removed: '], on: [`https://lofting.dev/count {"v":"${version}","browser":"firefox","install":true}`, 'https://lofting.dev/welcome/', `removed: https://lofting.dev/goodbye/?v=${version}&browser=firefox`, 'told: tell'] });
  if (said !== wanted) fails.push(`just added, removed, then updated: ${said}`);
  // The package's own permissions (activeTab, no <all_urls>), and two clicks on the toolbar button on one tab, through
  // the button's own handler (triggerAction, which a click or the shortcut calls). activeTab lasts one page load, so the
  // second click's reload-and-retry can't reach the page: it must say to reload it, not that Firefox won't allow the page.
  await send('webExtension.uninstall', { extension: inst.result.extension });
  const shipped = await send('webExtension.install', { extensionData: { type: 'path', path: real } });
  if (shipped.type !== 'success') throw new Error(`Firefox wouldn't load the package as shipped: ${shipped.message}`);
  await send('browsingContext.navigate', { context, url: `http://127.0.0.1:${server.address().port}/twice`, wait: 'complete' });
  const window = (await send('browsingContext.getTree', { 'moz:scope': 'chrome' })).result.contexts[0].context;
  const inWindow = async (code) => (await send('script.evaluate', { expression: `(async () => {
    const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs');
    const button = ExtensionParent.apiManager.global.browserActionFor(ExtensionParent.GlobalManager.getExtension(${JSON.stringify(shipped.result.extension)}));
    ${code}
  })()`, target: { context: window }, awaitPromise: true })).result?.result?.value;
  const title = () => inWindow("return button.action.getProperty(gBrowser.selectedTab, 'title')");
  const clicked = async () => {
    const was = await title();
    await inWindow('await button.triggerAction(window)');
    for (let i = 0; i < 60; i++) {
      await sleep(1000);
      const now = await title();
      if (now !== was && !now.endsWith('…') && now !== m.action.default_title) return now; // Firefox resets the title as the tab reloads
    }
    return 'no answer after 60 seconds';
  };
  const first = await clicked();
  if (!first.startsWith('Copied')) fails.push(`the toolbar button, with the package's own permissions: ${first}`);
  const labels = (await send('script.evaluate', { expression: '[...document.querySelectorAll("[data-capture-cover] button")].map((b) => b.textContent).join()', target: { context }, awaitPromise: false })).result?.result?.value;
  if (labels !== 'Open a new Figma file,Reload this page,×') fails.push(`the message after a copy has the buttons ${labels}`);
  const second = await clicked();
  if (!second.includes('captured already. Reload it')) fails.push(`the toolbar button, clicked again on the copied tab: ${second}`);
  // A page in a frame, a PDF and one of Firefox's own pages: each says what it is. A failure's pop-up is still open when the
  // next page comes, so a click only closes it: click again.
  for (const [url, says] of [['/framed', "Couldn't copy the page in the frame."], ['/doc.pdf', 'This is a PDF'], ['about:support', "Browsers don't let extensions read their own pages"]]) {
    await send('browsingContext.navigate', { context, url: url.startsWith('/') ? `http://127.0.0.1:${server.address().port}${url}` : url, wait: 'complete' });
    await inWindow("(window.document.getElementById('customizationui-widget-panel') ?? {}).hidePopup?.()");
    let said = '';
    for (let i = 0; i < 40 && !said.includes(says); i++) {
      if (i % 10 === 0) await inWindow('await button.triggerAction(window)');
      await sleep(500);
      said = await title();
    }
    if (!said.includes(says)) fails.push(`${url}, clicked: ${said}`);
  }
  if (fails.length) {
    console.error(fails.join('\n'));
    process.exitCode = 1;
  } else console.log("ok (the Firefox package): a capture, the picture over the window, the copy's text, the note about the panel, and a part of the page, what adding, removing and updating it sends, opens and says with Firefox's data choice off and on, and two clicks on the toolbar button with the package's own permissions, the message's buttons, and what it says of a page in a frame, a PDF and Firefox's own pages");
} finally {
  ws?.close();
  ff.kill();
  server.close();
  await sleep(500); // Firefox lets go of its profile
  for (const dir of [ext, real, profile]) rmSync(dir, { recursive: true, force: true });
}
