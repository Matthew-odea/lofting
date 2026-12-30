// Lofting, the extension: a click on the toolbar button captures the whole page in the tab, as Figma layers, and copies them,
// for Cmd+V in Figma. The steps run in the tab (capture.js, built from tab.mjs); the worker takes the screenshots that
// only it can, for pictures with masks.

// figma.js (figma.mjs): finding the reader's Figma library. Firefox loads it as a background script before this one.
if (typeof importScripts === 'function' && typeof __figma === 'undefined') importScripts('figma.js');
// pages.js (../pages.mjs): a site's pages, and their snapshots merged into one copy. Firefox loads it before this one too.
if (typeof importScripts === 'function' && typeof __pages === 'undefined') importScripts('pages.js');

// A call that takes longer than this fails, rather than leaving the page covered and the debugger attached: a tab sent
// to the background draws no frames, so a screenshot of it can wait for ever.
const TIMED_OUT = 'timed out';
const limit = (promise, seconds) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(TIMED_OUT)), seconds * 1000))]);

// One of tab.mjs's steps, in the tab. An error there comes back as this step's error. No result at all means the
// page it ran in is gone.
const GONE = 'gone';
const step = (tabId, name, arg, seconds = 180) =>
  limit(chrome.scripting
    .executeScript({ target: { tabId }, args: [name, arg ?? null], func: async (name, arg) => {
      try {
        return { ok: await __capture[name](arg) };
      } catch (err) {
        return { error: String(err?.message ?? err) };
      }
    } })
    .then((frames) => {
      const result = frames?.[0]?.result;
      if (!result) throw new Error(GONE);
      if ('error' in result) throw new Error(result.error);
      return result.ok;
    }), seconds);

// Just the picture's box, wherever it is on the page, at the screen's own resolution: through the debugger, which
// captureVisibleTab can't see past, and without drawing the rest of a tall page. The page needs a frame to show a change
// before a screenshot.
async function shoot(send, { x, y, width, height }, scale) {
  await new Promise((r) => setTimeout(r, 150));
  const clip = { x, y, width, height, scale };
  const { data } = await limit(send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true }), 30);
  return `data:image/png;base64,${data}`;
}

// Grow the viewport until no panel scrolls, as capture.mjs grows its window: an app that scrolls a panel, not the
// page (MUI's dashboard), showed 842px of 1,745. Panels with a fixed height don't grow with it, so stop, and undo the
// last step, as soon as growing stops helping. A real browser draws the whole viewport, which costs memory (a 43,000px
// one at 2x ran it out), so grow in steps and price each before taking it: drawn at the screen's density if the memory
// free now covers it, at 1x (a quarter of the cost; the same layout, though a page offering pictures at two resolutions
// may switch to its 1x ones) if only that fits, and not at all if neither does, with a note saying where it stopped.
const STEP = 4000;
async function grow(tabId, send, { width, height, dpr, mobile }) {
  const cost = (h, scale) => width * scale * h * scale * 4 * 2; // 4 bytes a pixel, drawn twice over
  let scale = 0; // the screen's own
  const size = (h) => limit(send('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: scale, mobile }), 30);
  let [shown, extra] = [height, await step(tabId, 'overflow')];
  while (extra > 0) {
    const next = shown + Math.min(extra, STEP);
    const { availableCapacity } = await chrome.system.memory.getInfo();
    if (cost(next, dpr) > availableCapacity) scale = 1;
    if (cost(next, 1) > availableCapacity) return `Stopped growing the page at ${shown}px, as the computer was short of memory: a panel below that is cut off.`;
    await size(next);
    await new Promise((r) => setTimeout(r, 300));
    const left = await step(tabId, 'overflow');
    if (left >= extra) {
      await size(shown); // growing didn't help: a panel with a fixed height
      break;
    }
    [shown, extra] = [next, left];
  }
  return null;
}

// A screenshot over white and one over black give the picture with its transparency: a pixel of colour c and opacity a
// shows as c·a + 255(1 - a) over white and c·a over black. capture.mjs gets this from Playwright's transparent screenshot.
async function matte([white, black], { left, top, width, height }, scale) {
  const [x, y] = [left, top].map((v) => Math.round(v * scale));
  const [w, h] = [width, height].map((v) => Math.max(1, Math.round(v * scale)));
  const crop = async (url) => {
    const g = new OffscreenCanvas(w, h).getContext('2d');
    g.drawImage(await createImageBitmap(await (await fetch(url)).blob()), -x, -y);
    return g.getImageData(0, 0, w, h);
  };
  const [over, under] = await Promise.all([white, black].map(crop));
  const [a, b] = [over.data, under.data];
  for (let i = 0; i < a.length; i += 4) {
    const alpha = Math.min(255, Math.max(0, 255 - (a[i] - b[i] + a[i + 1] - b[i + 1] + a[i + 2] - b[i + 2]) / 3));
    for (let k = 0; k < 3; k++) b[i + k] = alpha ? Math.min(255, (b[i + k] * 255) / alpha) : 0;
    b[i + 3] = alpha;
  }
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext('2d').putImageData(under, 0, 0);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(text)}`;
}

// The capture goes on the clipboard as HTML, which is what Figma reads on paste, from a copy event in the tab.
function copy(html) {
  const put = (e) => (e.clipboardData.setData('text/html', html), e.preventDefault());
  document.addEventListener('copy', put, { once: true, capture: true });
  if (document.execCommand('copy')) return;
  document.removeEventListener('copy', put, { capture: true }); // or the reader's next Cmd+C would copy the capture
  throw new Error("Chrome didn't let the capture onto the clipboard.");
}

// Firefox gives extensions no debugger. There the page isn't grown, so a panel that scrolls inside it is cut off; masked
// pictures and other sites' pictures that won't share themselves are left as they are; and the picture over the window
// is the tab's own screenshot.
const DEBUGGER = !!chrome.debugger;

// The helper on the reader's Mac (helper/install.sh), which takes Chrome's label off a copy so Figma's desktop app takes
// one carrying a library's components. Null when it isn't installed, or this browser can't reach one.
const HELPER = 'dev.lofting.capture_clipboard';
const USE_HELPER = true; // with "nativeMessaging" in manifest.json, helper/ in pack.mjs and OFFER_HELPER in options.js
const helper = (message) =>
  new Promise((resolve) => (chrome.runtime.sendNativeMessage ? chrome.runtime.sendNativeMessage(HELPER, message, (r) => resolve(chrome.runtime.lastError ? null : r)) : resolve(null)));

// The Figma library the page's components paste as: found by itself in the reader's signed-in Figma, among the libraries
// they can use, as the one with most of the page's components (figma.mjs); failing that, the one linked in the options
// (options.html, library.mjs). Null for none. What's read of each component set is kept, so a set is read once a version.
const chosenLibrary = () => chrome.storage.local.get('library').then(({ library }) => library ?? null, () => null);
async function findLibrary(tabId) {
  const names = await step(tabId, 'componentNames').catch(() => []);
  if (!names.length) return null;
  const { figmaSets: cache = {} } = await chrome.storage.local.get('figmaSets').catch(() => ({}));
  const found = await limit(__figma.findLibrary(names, { cache }), 60).catch(() => null);
  await chrome.storage.local.set({ figmaSets: cache }).catch(() => {});
  return found ?? (await chosenLibrary());
}

// layers: also our finished layers, which only check-native.mjs reads. library: a library's table, in place of the one
// found or chosen in the options. copying: false leaves the clipboard alone, for the whole site, which copies its pages
// as one.
// width: the page's width in CSS pixels, in place of the window's; theme: 'light' or 'dark', in place of the system's.
// Both through the debugger, so Chrome only, and the window itself never changes.
// part: the reader picks a part of the page first (tab.mjs's pick()), and only that is copied.
async function capture(tab, { layers = false, library, copying = true, width, theme, part = false } = {}) {
  const target = { tabId: tab.id };
  const debuggee = { tabId: tab.id };
  await chrome.scripting.executeScript({ target, files: ['capture.js'] });
  await step(tab.id, 'fresh'); // before anything shows or grows
  if (part && !(await step(tab.id, 'pick', null, 5 * 60 + 10))) throw new Error(UNPICKED);
  const kits = await step(tab.id, 'kits').catch(() => []); // for count(), before the capture rewrites the page
  const frame = await step(tab.id, 'framed').catch(() => null); // before the capture makes a picture of it
  // Meanwhile: whether components can paste as instances at all, through the helper (our own layers, without Chrome's
  // label) or Figma's own switch (the snapshot's tags), and if so, the library.
  const stripping = USE_HELPER ? helper({ ping: true }).then((r) => r?.ok === true) : Promise.resolve(false);
  // figma.com is asked only when the page has a UI library's components (kits), as the privacy policy says.
  const switched = library ? Promise.resolve(true) : kits.length ? limit(__figma.linksComponents(), 30).catch(() => false) : Promise.resolve(false);
  const linking = library ? Promise.resolve(library) : Promise.all([stripping, switched]).then(([s, w]) => (s || w ? findLibrary(tab.id) : null));
  // Commands to the debugger, attached only for the capture, as Chrome shows "started debugging this browser" meanwhile.
  // Chrome drops it when another extension adds a frame to the page, though shut() has the frame out by then: so attach
  // again, set the page's size and colours again, and repeat the command.
  let dropped = null; // Chrome's reason: 'target_closed' for that and a closed tab, not for the bar's Cancel
  const onDetach = ({ tabId }, why) => tabId === tab.id && (dropped = why);
  const set = {};
  const send = async (method, params) => {
    if (/^Emulation\.|\.enable$/.test(method)) set[method] = params;
    const ask = (m, p) => chrome.debugger.sendCommand(debuggee, m, p);
    return ask(method, params).catch(async (err) => {
      await new Promise((r) => setTimeout(r, 200)); // the reason comes after the error
      if (dropped !== 'target_closed' || !(await chrome.debugger.attach(debuggee, '1.3').then(() => true, () => false))) throw err;
      dropped = null;
      for (const [m, p] of Object.entries(set)) await ask(m, p);
      return ask(method, params);
    });
  };
  // How far it has got, on the picture over the window, with a word on the bar Chrome shows meanwhile.
  const stage = (n, doing) => `Copying this page for Figma. Step ${n} of 4: ${doing}…${DEBUGGER ? `\n${BAR}` : ''}`;
  const at = (n, doing) => step(tab.id, 'progress', stage(n, doing), 30).catch(() => {});
  const notes = [];
  try {
    if (DEBUGGER) {
      await step(tab.id, 'shut');
      chrome.debugger.onDetach.addListener(onDetach);
      await chrome.debugger.attach(debuggee, '1.3');
    }
    // A picture of the window over it, so the reader doesn't watch the capture scroll down the page. Only for show.
    const picture = DEBUGGER
      ? limit(send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }), 30).then(({ data }) => data)
      : chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 85 }).then((url) => url.split(',')[1]);
    const covered = await picture.then((data) => step(tab.id, 'coverUp', [data, stage(1, 'loading all of the page')], 30)).then(() => true, () => false);
    const mobile = !!width && width < 600; // a phone's width lays out as a phone, honouring the page's viewport tag
    if (DEBUGGER && theme) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
    if (DEBUGGER && width) {
      const { height } = await step(tab.id, 'viewport');
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 0, mobile });
    }
    if (DEBUGGER && (theme || width)) await new Promise((r) => setTimeout(r, 500)); // the page lays itself out again
    const view = { ...(await step(tab.id, 'viewport')), mobile };
    const { dpr } = view;
    if (DEBUGGER) notes.push(await grow(tab.id, send, view));
    else if ((await step(tab.id, 'overflow')) > 0) notes.push("Firefox can't enlarge the page, so a panel that scrolls inside it is cut off where it ends on screen.");
    // The page's own animation loop runs in the page's world; tab.mjs runs in the extension's, so stop it here, after
    // the page has laid itself out at the new size. And define page.mjs's own tags there (OWN_TAGS), which the
    // extension's world can't, so a page's :not(:defined) rule doesn't hide them.
    await chrome.scripting.executeScript({ target, world: 'MAIN', func: () => {
      window.requestAnimationFrame = () => 0;
      for (const tag of ['figma-pseudo', 'figma-symbol', 'figma-input']) if (!customElements.get(tag)) customElements.define(tag, class extends HTMLElement {});
    } });
    const { masks } = await step(tab.id, 'before');
    if (!DEBUGGER && masks) notes.push(`${masks} picture${masks > 1 ? 's' : ''} drawn through a mask, or drawn by the page itself (a canvas or video), may come out unmasked or blank: Firefox can't screenshot ${masks > 1 ? 'them' : 'it'} for an extension.`);
    for (let i = 0; i < (DEBUGGER ? masks : 0); i++) {
      await at(2, `taking pictures, ${i + 1} of ${masks}`);
      const shots = [];
      let box;
      for (const background of ['#fff', '#000']) {
        box = await step(tab.id, 'solo', [i, background]);
        if (!box) break; // no size, so nothing to show
        shots.push(await shoot(send, box, dpr));
      }
      await step(tab.id, 'unmask', [i, box && (await matte(shots, { left: 0, top: 0, width: box.width, height: box.height }, dpr))]);
    }
    const others = DEBUGGER ? await step(tab.id, 'otherSites') : [];
    if (others.length) await step(tab.id, 'give', await cached(send, others, (i) => at(3, `reading pictures from other sites, ${i + 1} of ${others.length}`)));
    library = await linking;
    const how = { tag: await switched, strip: await stripping };
    await at(4, 'turning it into layers');
    await new Promise((r) => setTimeout(r, 50)); // so that shows before the page is kept busy
    const result = await finish(tab, target, layers, library, how, copying);
    // Almost nothing in it: the page was another one's frame, or had no words or pictures.
    const poor = result.layers < FEW && (frame !== null ? FRAME : result.bare ? NEAR_EMPTY : null);
    return { ...result, poor, frame, notes: notes.filter(Boolean), covered, library: library?.name, kits, helper: how.strip };
  } catch (err) {
    if (dropped === 'target_closed' || /different extension/.test(err?.message)) throw new Error(await step(tab.id, 'viewport', null, 5).then(() => THEIRS, () => GONE));
    throw err;
  } finally {
    if (DEBUGGER) {
      await chrome.debugger.sendCommand(debuggee, 'Emulation.clearDeviceMetricsOverride').catch(() => {});
      if (theme) await chrome.debugger.sendCommand(debuggee, 'Emulation.setEmulatedMedia', { features: [] }).catch(() => {});
      await new Promise((r) => setTimeout(r, 100)); // the page back at its own size before it scrolls back
    }
    await step(tab.id, 'uncover', null, 30).catch(() => {});
    if (DEBUGGER) {
      await chrome.debugger.detach(debuggee).catch(() => {});
      chrome.debugger.onDetach.removeListener(onDetach);
      await step(tab.id, 'unshut', null, 30).catch(() => {});
    }
  }
}

// Pictures from another site that won't let the page read them, from the browser's cache through the debugger: the page
// has them already, so nothing is fetched again. Before after() rewrites the page, which lets the cache drop them.
async function cached(ask, urls, progress) {
  await ask('Page.enable');
  const { frameTree } = await ask('Page.getResourceTree');
  const types = new Map(frameTree.resources.map((r) => [r.url, r.mimeType]));
  const blobs = {};
  const frameId = frameTree.frame.id;
  const send = (method, params) => limit(ask(method, params), 30);
  // Gone from the cache (a long page holds many), so fetched again as DevTools does, which no site's sharing rules stop.
  const again = async (url) => {
    const { resource } = await send('Network.loadNetworkResource', { frameId, url, options: { disableCache: false, includeCredentials: true } });
    if (!resource.success) throw new Error(resource.netErrorName);
    // Each chunk comes base64-encoded on its own, so they're joined as bytes: joined as text, a chunk's padding lands
    // mid-string, and Figma's paste drops the whole page over it (vite.dev's guide, 19 Dec 2026).
    let [data, base64Encoded] = ['', false];
    for (let eof = false; !eof; ) {
      const chunk = await send('IO.read', { handle: resource.stream });
      ({ base64Encoded, eof } = chunk);
      data += base64Encoded ? atob(chunk.data) : chunk.data;
    }
    await send('IO.close', { handle: resource.stream });
    return { content: base64Encoded ? btoa(data) : data, base64Encoded };
  };
  for (const [i, url] of urls.entries()) {
    if (i % 10 === 0) await progress(i);
    try {
      const { content, base64Encoded } = await send('Page.getResourceContent', { frameId, url }).catch(() => again(url));
      const data = base64Encoded ? content : btoa(unescape(encodeURIComponent(content))); // an SVG comes back as text
      blobs[url] = { type: types.get(url) ?? '', base64Blob: `data:application/octet-stream;base64,${data}` };
    } catch {} // left out
  }
  return blobs;
}

// The clipboard gets the snapshot, which both Figma apps take from Chrome. With the helper and a library found by
// itself (whose sets can be read whole, figma.mjs), it gets our own layers with the library's instances in them instead,
// and the helper takes Chrome's label off, since Figma's desktop app drops our layers while it's on.
async function finish(tab, target, layers, library, { tag = true, strip = false } = {}, copying = true) {
  const instances = copying && strip && !!library?.versions;
  const result = await step(tab.id, 'after', [tab.title || new URL(tab.url).host, instances ? 'page' : layers, library, tag]);
  if (!copying) return { ...result, made: 0 };
  let made = 0;
  if (instances && result.html && result.instances.length) {
    try {
      const swapped = await limit(__figma.withInstances(result.html, result.instances, library), 120);
      await chrome.scripting.executeScript({ target, args: [swapped.html], func: copy });
      if ((await helper({ strip: true }))?.ok) made = swapped.made;
    } catch {} // the snapshot, below
  }
  if (!made) await chrome.scripting.executeScript({ target, args: [result.snapshot], func: copy });
  return { ...result, made };
}
self.capture = capture; // for check-native.mjs

const show = (tabId, text, color, title) =>
  Promise.all([chrome.action.setBadgeText({ tabId, text }), chrome.action.setBadgeBackgroundColor({ tabId, color }), chrome.action.setTitle({ tabId, title })]);

// A failure, or news the page couldn't show, opens the toolbar button's pop-up with it. The pop-up is set for this one
// opening (status.js puts it back), since while a tab has one, a click opens it instead of capturing. Chrome opens it
// only in the window in front; otherwise the badge's ! waits, and a click on it opens the pop-up.
// offer: what else it holds (status.js): site, a page's address, to offer to copy its whole site; rate, the store's
// reviews; tell, the options, for the reader told what the counts now say; next, from buttons(), what to do now.
async function popUp(tabId, title, text, offer) {
  await chrome.action.setPopup({ tabId, popup: `status.html?${new URLSearchParams({ tab: tabId, title, text, ...offer })}` }).catch(() => {});
  const { windowId } = await chrome.tabs.get(tabId).catch(() => ({}));
  if (windowId) await chrome.action.openPopup({ windowId }).catch(() => {});
}

// The buttons under a message, in the page (tab.mjs's notice()) or the pop-up: each a label and the address it opens, or
// none to reload the page.
const RELOADS = ['Reload this page'];
const FIGMA = ['Open a new Figma file', 'https://figma.new'];
const framePage = (url) => ['Open the framed page', url];
const buttons = (list) => (list?.length ? { next: JSON.stringify(list) } : {});

// Why a copy failed, or came out almost empty: what kind, for count(), and in words that say what happened and what to do.
const PDF = 'pdf'; // tab.mjs's fresh() says it
const FRAME = 'frame';
const NEAR_EMPTY = 'near-empty';
const THEIRS = 'extension'; // another extension's frame in the page
const FLAT = DEBUGGER ? 'one flat picture' : 'a grey box'; // what a frame comes out as: Firefox gives extensions no screenshot of one
const FEW = 20; // layers: a copy with fewer may be missing the page
const BAR = 'The "started debugging this browser" bar is how Lofting takes pictures of the page. It goes when the copy is done.';
const RELOAD = 'Reload the tab, then try again.';
const PASTE = `Paste into Figma with ${/Mac/i.test(navigator.platform) ? 'Cmd' : 'Ctrl'}+V.`;
// url: the tab's address when the button was clicked (failed(), below).
function cause(message, url = '') {
  if (message === GONE && url.startsWith('about:')) return 'browser-page'; // some of Firefox's own pages just give no answer
  if ([PDF, FRAME, NEAR_EMPTY, THEIRS, REFUSED, GONE].includes(message)) return message;
  if (message === NOT_WEB || /ExtensionsSettings policy/i.test(message)) return 'blocked';
  if (/must request permission/i.test(message) && /^file:/.test(url)) return 'file';
  if (/Missing host permission/i.test(message)) return /\.pdf$/i.test(url.split(/[?#]/)[0]) ? PDF : 'browser-page'; // Firefox's
  if (/must request permission/i.test(message) && /^https?:/.test(url)) return GONE; // read when clicked, so the tab has since gone to another site
  if (/cannot be scripted|Cannot access |must request permission|showing error page/i.test(message)) return 'browser-page';
  if (/Another debugger is already attached/i.test(message)) return 'inspected';
  if (/not attached|Detached while/i.test(message)) return 'cancelled';
  if (/No tab with id|was removed|No frame/i.test(message)) return GONE;
  if (message === TIMED_OUT) return 'timeout';
  if (message.includes('captured already')) return 'again';
  return 'other';
}
const REFUSED = 'refused';
const UNPICKED = 'unpicked'; // the reader cancelled "Copy part of the page": nothing to say
const NOT_WEB = "Lofting can copy a whole site only from the web. To copy just this page, click Lofting's button.";
const PLAIN = {
  pdf: "This is a PDF, and Lofting can only copy web pages. If there's a web page with the same content, open it and click Lofting there.",
  file: `Your browser keeps extensions out of files on your computer until you allow it. In Lofting's settings, turn on "Allow access to file URLs". Then come back to this page and click Lofting again.`,
  extension: "Another extension has put a frame in this page, and the browser won't let Lofting copy the page while it's there. Turn that extension off for this site, reload the tab, then try again.",
  'browser-page': `Browsers don't let extensions read their own pages, such as ${DEBUGGER ? 'settings and new tabs' : 'settings, new tabs and PDFs'}, or their extension stores. Open a website and click Lofting there.`,
  blocked: "This browser's settings keep Lofting off this page. If your work or school manages the browser, ask them to allow it.",
  inspected: 'DevTools, or another tool, is already inspecting this tab. Close it, then try again.',
  cancelled: `The copy was cancelled. ${BAR} ${RELOAD}`,
  gone: 'The tab was closed, or went to another page, before the copy was done.',
  timeout: `The copy stopped responding. Keep the tab in front until it's done. ${RELOAD}`,
  refused: "To copy the whole site, Lofting needs to open the site's other pages in this tab. Choose Allow when it asks.",
};
// err: capture()'s, with its result when the copy worked but holds almost nothing.
function plain(err, kind) {
  const message = String(err?.message ?? err);
  if (kind === FRAME) return `${err.part ? 'The part you picked is mostly' : 'Most of this page is'} another page shown in a frame, which copies only as ${FLAT}. That's what is on your clipboard. To copy it as layers, open ${err.frame ? 'the framed page' : 'it'} in its own tab, then click Lofting there.`;
  if (kind === NEAR_EMPTY) return `Lofting found only ${err.layers} layer${err.layers === 1 ? '' : 's'} on this page, which are on your clipboard. If the page was still loading, reload it, wait until it has finished, then click Lofting again. If it draws itself as one picture, as maps and games do, Lofting can't copy it as layers.`;
  return kind === 'again' || message === NOT_WEB ? message : PLAIN[kind] ?? `${message || 'Something went wrong.'} ${RELOAD}`;
}
// What to do about each kind, as buttons.
const nextFor = (kind, err) =>
  ({
    file: [["Open Lofting's settings", `chrome://extensions/?id=${chrome.runtime.id}`]],
    'browser-page': [['Open a page you can copy', 'https://lofting.dev/welcome/']],
    [FRAME]: err?.frame && [framePage(err.frame)],
  })[kind] || (/reload/i.test(plain(err, kind)) ? [RELOADS] : []);

// A copy that failed: counted, and said on the toolbar button and in its pop-up.
async function failed(tab, err, fields, title = "Couldn't copy this page") {
  // On a page Chrome keeps Lofting out of, the tab comes without its address, but the debugger's list of tabs has it.
  const url = tab.url ?? (await chrome.debugger?.getTargets().then((all) => all.find((t) => t.tabId === tab.id)?.url, () => undefined));
  const kind = cause(String(err?.message ?? err), url);
  count({ ok: false, error: kind, ...fields });
  const text = plain(err, kind);
  const heading = { [FRAME]: "Couldn't copy the page in the frame", [NEAR_EMPTY]: 'Almost nothing to copy' }[kind] ?? title;
  await show(tab.id, '!', '#c62828', `${heading}. ${text}`).catch(() => {});
  await popUp(tab.id, heading, text, buttons(nextFor(kind, err)));
}

// One anonymous count a capture, to lofting.dev (site/worker.js): whether it worked or what kind of failure, how big,
// which UI libraries, whether components pasted as instances, whether it's the reader's first copy, 2nd to 5th or later,
// whether it's the first of its week and month, and the version and browser. No address, title or content of the page, and
// nothing that tells one reader from another. Off in the options; in Firefox, off unless the reader left Firefox's own
// "technical and interaction data" choice on.
// Never from an unpacked copy (ours, and the checks').
const COUNT = 'https://lofting.dev/count';
async function counting() {
  if ((await chrome.management?.getSelf?.().catch(() => null))?.installType !== 'normal') return false;
  if (!DEBUGGER) return !!(await chrome.permissions.getAll()).data_collection?.includes('technicalAndInteraction');
  return (await chrome.storage.local.get('counts')).counts !== false;
}
const ABOUT = { v: chrome.runtime.getManifest().version, browser: DEBUGGER ? 'chrome' : 'firefox' };
async function count(fields) {
  try {
    if (!(await counting())) return;
    const body = JSON.stringify({ ...ABOUT, ...fields });
    await fetch(COUNT, { method: 'POST', body }); // as text/plain, so no CORS preflight and no host permission
  } catch {} // a count is never worth an error
}

// Just added, not updated: one count, unless the counts are off, and for everyone the page on lofting.dev where they make a
// first copy (site/welcome/), but not from an unpacked copy, as a check would open the live page. It says what the counts
// hold, so there's no change to tell of (tell(), below).
async function added({ reason }) {
  if (reason !== 'install') return;
  const on = await counting().catch(() => false);
  const unpacked = (await chrome.management?.getSelf?.().catch(() => null))?.installType === 'development';
  await chrome.storage.local.set({ toldCounts: TOLD }).catch(() => {});
  if (on) count({ install: true });
  if (!unpacked) await chrome.tabs.create({ url: 'https://lofting.dev/welcome/' });
}
chrome.runtime.onInstalled.addListener(added);

// The page the browser opens when Lofting is removed, which asks why (site/goodbye/). None when the counts are off, as its
// address carries the version and browser. Set each time the worker starts, and at the browser's start too: Firefox
// forgets it when it closes, and runs this script then only for onStartup.
async function goodbye() {
  const on = await counting().catch(() => false);
  await chrome.runtime.setUninstallURL(on ? `https://lofting.dev/goodbye/?${new URLSearchParams(ABOUT)}` : '');
}
goodbye();
chrome.runtime.onStartup.addListener(goodbye);
chrome.storage.local.onChanged.addListener(({ counts }) => counts && goodbye()); // the options' switch
chrome.permissions.onAdded.addListener(goodbye); // and Firefox's
chrome.permissions.onRemoved.addListener(goodbye);

// Tabs being captured, so a second click waits for the first. Kept for the session too: Chrome can stop the worker
// mid-capture, and the next one to start says so on that tab.
const capturing = new Set();
const stale = chrome.storage.session.get('capturing').then(async ({ capturing: left = [] }) => {
  for (const tabId of left) {
    await chrome.scripting.executeScript({ target: { tabId }, func: () => document.querySelectorAll('[data-capture-cover]').forEach((el) => el.remove()) }).catch(() => {});
    await show(tabId, '!', '#c62828', 'The copy stopped part way.').catch(() => {});
    await chrome.action.setPopup({ tabId, popup: `status.html?${new URLSearchParams({ tab: tabId, title: "Couldn't copy this page", text: `The copy stopped part way. ${RELOAD}`, ...buttons([RELOADS]) })}` }).catch(() => {});
  }
  await chrome.storage.session.set({ capturing: [] });
});
const remember = () => chrome.storage.session.set({ capturing: [...capturing] });

// Is a copy made today the first of its week, which starts on Monday, and of its month, given the day of the last one? Days are
// UTC, as the server's are. A last day after today means the clock was set back: not a first, as that week may have had one.
const monday = (day) => new Date(Date.parse(day) - ((new Date(day).getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
const firsts = (today, last) => ({ week: !last || monday(today) > monday(last), month: !last || today.slice(0, 7) > last.slice(0, 7) });

// One more copy that worked, for count(): nth, is it the reader's first, one of a few (2nd to 5th) or one of many; week and
// month, is it the first of each. Local storage keeps how many, up to the sixth, and the day of the last copy, which is
// never sent. A reader who updated hears of each of these from tell() before a count says it: before 0.3.8 they said none
// of it, and 0.3.8 (whose toldCounts is true) only nth. The day is kept only from then on and with the counts on, so the
// next copy still counts for its week and month. Undefined when storage can't be read or written.
const MANY = 6;
const TOLD = 2; // toldCounts, once the reader has been told all of it
async function another() {
  try {
    const on = await counting();
    const { copies: before = 0, toldCounts, lastCopy } = await chrome.storage.local.get(['copies', 'toldCounts', 'lastCopy']);
    const copies = Math.min(before + 1, MANY);
    const today = new Date().toISOString().slice(0, 10);
    const marks = on && toldCounts === TOLD;
    await chrome.storage.local.set({ copies, ...(copies === RATE_AFTER && { askRating: true }), ...(marks && { lastCopy: today }) });
    if (toldCounts) return { nth: copies === 1 ? 'first' : copies < MANY ? 'few' : 'many', ...(marks && firsts(today, lastCopy)) };
  } catch {}
}

// Once, to a reader who updated from before 0.3.9 and has the counts on: what the counts now say, and the options, to turn
// them off. status.js notes that it was shown. True if there was something to tell.
const TELL = "The anonymous count Lofting sends after each copy now says whether it was your first copy ever, 2nd to 5th or later, and whether it was your first this week and this month. That tells us how many people use Lofting, but not who they are. When a copy fails, the count now says more about why, such as that the page was a PDF or a file, but never which page it was. You can turn the counts off in Lofting's options.";
async function tell(tabId, text, next = {}) {
  const { toldCounts } = await chrome.storage.local.get('toldCounts').catch(() => ({ toldCounts: TOLD }));
  if (toldCounts === TOLD || !(await counting().catch(() => false))) return false;
  await popUp(tabId, 'Copied', `${text}\n\n${TELL}`, { tell: TOLD, ...next });
  return true;
}

// Once, after the third copy, or the next one that has no other offer to make: a link to the store's reviews, which is
// how others find Lofting. another() notes that it's due.
const RATE_AFTER = 3;
const RATE_TEXT = "Lofting is free. If it's been useful, a rating in the store helps other people find it.";
const CHROME_REVIEWS = 'https://chromewebstore.google.com/detail/bmjakekghfkgkamicoldfpnbkopfdfli/reviews';
const FIREFOX_REVIEWS = 'https://addons.mozilla.org/firefox/addon/lofting/reviews/';
async function rateNow() {
  const { askRating } = await chrome.storage.local.get('askRating').catch(() => ({}));
  return !!askRating && chrome.storage.local.remove('askRating').then(() => true, () => false);
}

// Says so over the page, with buttons. What the pop-up needs if the page couldn't show it: the buttons, or nothing.
const noticed = (tabId, text, list) => step(tabId, 'notice', [text, list], 10).then(() => ({}), () => buttons(list));

async function run(tab, options = {}) {
  await stale;
  if (capturing.has(tab.id)) return;
  capturing.add(tab.id);
  await remember();
  await show(tab.id, '…', '#777', 'Copying…');
  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 1000);
  try {
    // A tab copied already holds the rewritten page, so it's reloaded and copied afresh, as the reader would have to.
    const result = await capture(tab, options).catch(async (err) => {
      if (!String(err?.message).includes('captured already')) throw err;
      await show(tab.id, '…', '#777', 'Reloading, then copying…');
      // Firefox's activeTab lasts one page load, so after the reload the page is off limits: say to reload and click again.
      return capture(await go(tab.id), options).catch((again) => {
        throw !DEBUGGER && /Missing host permission/i.test(again?.message) ? err : again;
      });
    });
    if (result.poor) throw Object.assign(new Error(result.poor), result, { part: options.part });
    const { layers, missing, reverted, notes: limits, unfetched, components, made, library, kits, helper, frame } = result;
    count({ ok: true, ...(await another()), layers, components, instances: made, kits, helper, library: !!library, notes: limits.length, seconds: seconds() });
    const notes = [
      frame !== null && `The page shown in a frame came out as ${FLAT}. To copy it as layers, ${frame ? 'open the framed page' : 'open it'} in its own tab and click Lofting there.`,
      ...limits,
      made
        ? `${made} component${made > 1 ? 's' : ''} will paste as instances of ${library ?? 'your library'}'s components.`
        : components && `${components} component${components > 1 ? 's' : ''} will paste as ${library ?? 'library'} instances, if your Figma file has that library.`,
      missing.length && `Some icons came out as their names, not pictures: ${missing.join(', ')}.`,
      unfetched.length && `${unfetched.length} picture${unfetched.length > 1 ? 's' : ''} couldn't be read, so ${unfetched.length > 1 ? 'they were' : 'it was'} left out.`,
      reverted.length && `A few decorations were left out, as copying them moved the layout: ${reverted.join(', ')}.`,
    ].filter(Boolean);
    const text = [PASTE, ...notes, 'Lofting paused this page to copy it. Reload it to use it again.'].join('\n');
    const list = [FIGMA, ...(frame ? [framePage(frame)] : []), RELOADS];
    await show(tab.id, '✓', '#0a7d4f', `Copied ${layers} elements. ${text}`);
    const fromSite = await copiedFrom(tab.url);
    const offer = fromSite === 2 && `That's your second copy from ${__pages.host(tab.url)}. Copy the whole site? You'll see its pages and pick which to copy, into one paste.`;
    const next = await noticed(tab.id, `Copied. ${text}`, list);
    if (offer) await popUp(tab.id, 'Copied', `${text}\n\n${offer}`, { site: tab.url, ...next });
    else if (!(await tell(tab.id, text, next))) {
      if (await rateNow()) await popUp(tab.id, 'Copied', `${text}\n\n${RATE_TEXT}`, { rate: DEBUGGER ? CHROME_REVIEWS : FIREFOX_REVIEWS, ...next });
      else if (next.next) await popUp(tab.id, 'Copied', text, next);
    }
  } catch (err) {
    if (err?.message === UNPICKED) return void (await show(tab.id, '', '#777', chrome.runtime.getManifest().action.default_title).catch(() => {}));
    await failed(tab, err, { seconds: seconds() });
  } finally {
    capturing.delete(tab.id);
    await remember();
  }
}
self.run = run; // for check-native.mjs (widths(), for check-states.mjs, is global already)

chrome.action.onClicked.addListener((tab) => run(tab)); // the toolbar button, or its shortcut (manifest.json's commands)

// The whole site, from the toolbar button's right-click menu, or offered after a second page from one site: once the
// reader allows it to open the site's pages, a window (choose.html) shows the site's pages, one of each kind
// (pages.mjs), for the reader to pick from. The pages picked are captured in this tab one after another and copied as one
// paste: a frame per page, side by side, named by its address. The tab then goes back to the page it was on.
const SITE_PAGES = 10; // picked to begin with, in the chooser
const SITE = 'site';
// Also in the button's menu, in Chrome: this page at another width, or in light or dark mode.
const WIDTHS = { phone: ['Phone', 390], tablet: ['Tablet', 768], laptop: ['Laptop', 1280], desktop: ['Desktop', 1440] };
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'part', title: 'Copy part of the page', contexts: ['action'] });
  chrome.contextMenus.create({ id: SITE, title: 'Copy the whole site', contexts: ['action'] });
  if (!DEBUGGER) return;
  chrome.contextMenus.create({ id: 'width', title: 'Copy at another width', contexts: ['action'] });
  for (const [id, [name, px]] of Object.entries(WIDTHS)) chrome.contextMenus.create({ id, parentId: 'width', title: `${name} (${px}px)`, contexts: ['action'] });
  chrome.contextMenus.create({ id: SIDE_BY_SIDE, parentId: 'width', title: 'Phone, tablet and desktop, side by side', contexts: ['action'] });
  chrome.contextMenus.create({ id: 'theme', title: 'Copy in light or dark mode', contexts: ['action'] });
  chrome.contextMenus.create({ id: 'light', parentId: 'theme', title: 'Light mode', contexts: ['action'] });
  chrome.contextMenus.create({ id: 'dark', parentId: 'theme', title: 'Dark mode', contexts: ['action'] });
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab) return;
  if (info.menuItemId === 'part') return run(tab, { part: true });
  if (WIDTHS[info.menuItemId]) return run(tab, { width: WIDTHS[info.menuItemId][1] });
  if (info.menuItemId === SIDE_BY_SIDE) return widths(tab);
  if (['light', 'dark'].includes(info.menuItemId)) return run(tab, { theme: info.menuItemId });
  if (info.menuItemId !== SITE) return;
  const url = info.pageUrl || tab.url;
  if (!/^https?:/.test(url ?? '')) return site({ ...tab, url }, null);
  // Asked straight away: Firefox lets an extension ask only from the click itself, before anything else waits.
  chrome.permissions.request({ origins: [`${new URL(url).origin}/*`] }).then((ok) => choose({ ...tab, url }, ok), () => choose({ ...tab, url }, false));
});

// This page at a phone's, a tablet's and a desktop's width, as one paste: a frame per width, side by side, as for a
// whole site. Each capture rewrites the page, so the tab is reloaded before each width after the first, and at the end.
const SIDE_BY_SIDE = 'widths';
async function widths(tab) {
  await stale;
  if (capturing.has(tab.id)) return;
  capturing.add(tab.id);
  await remember();
  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 1000);
  const sizes = ['phone', 'tablet', 'desktop'].map((k) => WIDTHS[k]);
  const [htmls, kits] = [[], new Set()];
  let [layers, poor] = [0, null];
  try {
    for (const [i, [name, width]] of sizes.entries()) {
      await show(tab.id, `${i + 1}/${sizes.length}`, '#777', `Copying at a ${name.toLowerCase()}'s width…`);
      // A tab copied already is reloaded first, as for one copy.
      const result = await capture(i ? await go(tab.id) : tab, { width, copying: false }).catch(async (err) => {
        if (i || !String(err?.message).includes('captured already')) throw err;
        return capture(await go(tab.id), { width, copying: false });
      });
      if (result.poor) poor = result;
      htmls.push(result.snapshot);
      layers += result.layers;
      result.kits.forEach((k) => kits.add(k));
    }
    await go(tab.id);
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [__pages.merge(htmls, sizes.map(([name, px]) => `${name} (${px}px)`), __pages.host(tab.url))], func: copy });
    if (poor) throw Object.assign(new Error(poor.poor), poor);
    count({ ok: true, ...(await another()), layers, kits: [...kits], seconds: seconds() });
    const text = `Copied this page at ${sizes.map(([, px]) => `${px}px`).join(', ')}, side by side. ${PASTE}`;
    await show(tab.id, '✓', '#0a7d4f', text);
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['capture.js'] }).catch(() => {});
    const next = await noticed(tab.id, text, [FIGMA]);
    if (!(await tell(tab.id, text, next)) && next.next) await popUp(tab.id, 'Copied', text, next);
  } catch (err) {
    await failed(tab, err, { seconds: seconds() });
  } finally {
    capturing.delete(tab.id);
    await remember();
  }
}

// The chooser, once the reader allowed it; else why not, as for any failed copy.
async function choose(tab, allowed) {
  if (!allowed) return site(tab, allowed);
  await chrome.windows.create({ url: chrome.runtime.getURL(`choose.html?${new URLSearchParams({ tab: tab.id, url: tab.url, picked: SITE_PAGES })}`), type: 'popup', width: 1040, height: 780 });
}

// The site's pages, one of each kind: from its sitemap, else from the links on the page in the tab.
async function find(tabId, url) {
  let urls = await __pages.fromSitemaps(new URL(url).origin);
  const from = urls.length > 1 ? 'sitemap' : 'links';
  if (from === 'links') {
    // The menu's links first: the site's main pages, so they come first among pages as deep.
    const func = () => [...document.querySelectorAll('nav a[href], header a[href], [role=navigation] a[href]'), ...document.links].map((a) => a.href);
    const [frame] = await chrome.scripting.executeScript({ target: { tabId }, func });
    urls = [...urls, ...(frame?.result ?? [])];
  }
  const pages = __pages.pick([new URL('/', url).href, url, ...urls], url, 500); // home, linked or not
  return { from, found: urls.length, pages: await __pages.settle(pages, url, { credentials: 'include' }) };
}

// Sends the tab to url, or reloads it without one, and waits for the page to load, and a moment more for its scripts to
// draw it. Not for ever: one picture that never arrives keeps a page loading, and the capture copies what is there.
async function go(tabId, url) {
  let on;
  const loaded = new Promise((resolve) => chrome.tabs.onUpdated.addListener((on = (id, change) => id === tabId && change.status === 'complete' && resolve())));
  try {
    await (url ? chrome.tabs.update(tabId, { url }) : chrome.tabs.reload(tabId));
    await limit(loaded, 30).catch(() => {});
  } finally {
    chrome.tabs.onUpdated.removeListener(on);
  }
  await new Promise((r) => setTimeout(r, 1500));
  return chrome.tabs.get(tabId);
}

// How many times this browser session has copied from url's site, counting this one: on the second, the whole site is
// offered (once a site). Only the site's name is kept, in session storage, which the browser clears when it closes.
async function copiedFrom(url) {
  if (!/^https?:/.test(url ?? '')) return 0;
  const { copied = {} } = await chrome.storage.session.get('copied').catch(() => ({}));
  const site = __pages.host(url);
  copied[site] = (copied[site] ?? 0) + 1;
  await chrome.storage.session.set({ copied }).catch(() => {});
  return copied[site];
}

// The pop-up's "Copy the whole site" (status.js), with the reader's answer to the permission it asked for; the chooser
// asking for the site's pages; and the chooser's "Copy", with the pages picked.
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const { offer, find: finding, copy: copying } = message ?? {};
  const tabOf = (m) => chrome.tabs.get(m.tab).then((t) => ({ ...t, url: m.url }));
  if (offer) tabOf(offer).then((t) => choose(t, offer.allowed), () => {});
  if (copying) tabOf(copying).then((t) => site(t, true, copying.pages), () => {});
  if (finding) {
    find(finding.tab, finding.url).then(reply, (err) => reply({ error: String(err?.message ?? err) }));
    return true; // replies later
  }
});

// allowed: the reader's answer, or null for a page that isn't on the web (Chrome's own, a file). picked: the pages chosen
// in the chooser; without them, the first SITE_PAGES the site has.
async function site(tab, allowed, picked) {
  await stale;
  if (capturing.has(tab.id)) return;
  capturing.add(tab.id);
  await remember();
  await show(tab.id, '…', '#777', 'Finding the pages…');
  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 1000);
  const back = tab.url;
  let away = false; // the tab is on another of the site's pages
  try {
    if (allowed === null) throw new Error(NOT_WEB);
    if (!allowed) throw new Error(REFUSED);
    const origin = new URL(back).origin;
    const pages = picked ?? (await find(tab.id, back)).pages.slice(0, SITE_PAGES);
    // The capture needs the tab drawn, so in front of its window, and its window in front of the chooser.
    await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
    await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    const [htmls, names, skipped, thin, kits] = [[], [], [], [], new Set()];
    let layers = 0;
    for (const [i, page] of pages.entries()) {
      await show(tab.id, `${i + 1}/${pages.length}`, '#777', `Copying page ${i + 1} of ${pages.length}…`);
      try {
        away = true;
        const result = await capture(await go(tab.id, new URL(page.path, origin).href), { copying: false });
        if (result.poor) thin.push(page.path);
        htmls.push(result.snapshot);
        names.push(page.label);
        layers += result.layers;
        result.kits.forEach((k) => kits.add(k));
      } catch (err) {
        if (['cancelled', 'inspected'].includes(cause(String(err?.message ?? err)))) throw err; // the reader stopped it
        skipped.push(page.path);
      }
    }
    await go(tab.id, back);
    away = false;
    if (!htmls.length) throw new Error("None of the site's pages could be copied.");
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [__pages.merge(htmls, names, __pages.host(back))], func: copy });
    count({ ok: true, ...(await another()), pages: htmls.length, layers, kits: [...kits], seconds: seconds() });
    const text = [
      `Copied ${htmls.length} page${htmls.length > 1 ? 's' : ''} of ${__pages.host(back)}, side by side. ${PASTE}`,
      names.some((n) => n.includes(' like it)')) && 'Pages made from the same template were copied once; their frames say how many there are.',
      thin.length && `Almost nothing was found on ${thin.join(', ')}.`,
      skipped.length && `Couldn't copy ${skipped.join(', ')}.`,
    ].filter(Boolean).join('\n');
    await show(tab.id, '✓', '#0a7d4f', text);
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['capture.js'] }).catch(() => {});
    const next = await noticed(tab.id, text, [FIGMA]);
    if (!(await tell(tab.id, text, next)) && next.next) await popUp(tab.id, 'Copied', text, next);
  } catch (err) {
    if (away) await go(tab.id, back).catch(() => {});
    await failed(tab, err, { pages: 0, seconds: seconds() }, "Couldn't copy the site");
  } finally {
    capturing.delete(tab.id);
    await remember();
  }
}
self.site = site; // for check-states.mjs
