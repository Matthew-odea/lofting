// The extension's side in the tab: page.mjs's steps in the order capture.mjs runs them, with the fonts read from what the
// page loaded instead of from the network. worker.js injects it (built to capture.js) and runs before(), its mask
// screenshots, then after().
import { create } from 'fontkit';
import * as steps from '../page.mjs';
import { fetchFile } from '../page.mjs';
import { crop, snapshot, snapshotHtml } from '../snapshot.mjs';
import { recognise } from '../components.mjs';
import { fontFamily, fontSrc, ICON_FONT, iconGlyphs } from '../fonts.mjs';

// Each font file the page loaded, as capture.mjs reads them off the network: the family each names itself, by file name,
// and the icon fonts' bytes. The page's list of what it loaded leaves out fonts that another site's stylesheet asked for
// (Google Fonts), so take every @font-face rule, reading another site's stylesheet by fetching it, and keep the faces the
// page loaded. They come from the browser's cache. Fonts load with CORS, so the page's origin can read them.
// families: icon fonts by their CSS names, kept whatever their files call themselves.
async function pageFonts(families) {
  const rules = [];
  const read = async (sheet) => {
    let list;
    try {
      list = sheet.cssRules;
    } catch {
      try {
        const copy = new CSSStyleSheet();
        // Not from the cache: the page's <link> stored it without CORS, and a CORS fetch refuses that copy (Font Awesome 5's
        // CDN, so Black Dashboard's cog was missing), though the site shares it when asked.
        copy.replaceSync(await (await fetchFile(sheet.href, { cache: 'no-store' })).text());
        list = copy.cssRules;
      } catch {
        return; // another site's stylesheet that it won't share
      }
    }
    for (const rule of list) {
      if (rule instanceof CSSImportRule && rule.styleSheet) await read(rule.styleSheet);
      const src = rule instanceof CSSFontFaceRule && fontSrc(rule.style.getPropertyValue('src'));
      if (src) rules.push({ rule, url: new URL(src, sheet.href ?? location.href).href });
    }
  };
  for (const sheet of document.styleSheets) await read(sheet);
  const WEIGHTS = { '': '400', normal: '400', bold: '700' };
  const face = (family, range, weight, style) => [family.replace(/["']/g, ''), range || 'U+0-10FFFF', WEIGHTS[weight] ?? weight, style || 'normal'].join('|');
  const loaded = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => face(f.family, f.unicodeRange, f.weight, f.style)));
  const urls = new Map(rules.filter(({ rule: { style: s } }) => loaded.has(face(s.fontFamily, s.unicodeRange, s.fontWeight, s.fontStyle))).map((r) => [r.url, r.rule.style.fontFamily.replace(/["']/g, '')]));
  const fontNames = {};
  const iconFonts = [];
  await Promise.all([...urls].map(async ([url, family]) => {
    try {
      const bytes = new Uint8Array(await (await fetchFile(url)).arrayBuffer());
      const font = create(bytes);
      fontNames[new URL(url).pathname.split('/').pop()] = fontFamily(font);
      if (ICON_FONT.test(font.familyName) || families.has(family)) iconFonts.push({ familyName: font.familyName, family, bytes, url });
    } catch {} // a font fontkit can't read
  }));
  return { fontNames, iconFonts };
}

let fontNames;
let missing = [];

// For the worker, which grows the tab's viewport until no panel scrolls. Only panels: the snapshot takes the page's own
// scroll as it is, and growing the viewport to a long article (Wikipedia, 43,000px at 2x) ran the browser out of memory.
export const overflow = () => steps.panelOverflow();
export const viewport = () => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio });

// Pictures below the fold load once scrolled to (loading="lazy", or a script watching), and the capture takes the whole
// page, so pass down it once before anything is frozen, then wait for what started loading.
async function loadLazy() {
  for (const img of document.images) if (img.loading === 'lazy') img.loading = 'eager';
  const step = innerHeight * 0.9;
  for (let y = 0, i = 0; y < document.documentElement.scrollHeight && i < 60; y += step, i++) {
    scrollTo({ top: y, behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 120));
  }
  scrollTo({ top: 0, behavior: 'instant' });
  // The page's scroll handlers see the move back up only in the next frames, and freeze() stops those: a box pinned
  // to the window while the page scrolled stayed pinned at the top (Ant Design Vue's sidebar, through the lofting package).
  await new Promise((r) => setTimeout(r, 120));
  await Promise.all([...document.images].filter((img) => !img.complete).map((img) => new Promise((r) => {
    img.addEventListener('load', r, { once: true });
    img.addEventListener('error', r, { once: true });
    setTimeout(r, 3000);
  })));
}

// Before anything shows: is this a page to copy? Not a PDF, whose viewer no extension can read ('pdf' is worker.js's word for
// it). And a capture rewrites the page, so a second one would copy the rewritten page.
export function fresh() {
  if (document.contentType === 'application/pdf') throw new Error('pdf');
  if (document.documentElement.dataset.captured !== undefined) throw new Error('This tab was captured already. Reload it to capture it again.');
}

// Another extension's frames, such as a password manager's box: while one is in the page, Chrome keeps every other extension's
// debugger off the tab, and drops one that's there. So shut() takes them out, and any added during the capture before
// they load, and unshut() puts them back.
let theirs = [];
let guard;
export function shut() {
  let tries = 0;
  const look = (root, late) => {
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (el instanceof HTMLIFrameElement && el.src.startsWith('chrome-extension:')) {
        if (++tries > 50) return guard.disconnect(); // its extension puts it straight back each time: let the debugger's refusal say so
        if (!late || !theirs.some(([known]) => known.src === el.src)) theirs.push([el, el.parentNode, el.nextSibling]);
        el.remove();
      } else if (el instanceof HTMLElement) {
        const inside = chrome.dom.openOrClosedShadowRoot(el);
        if (inside) watch(inside);
      }
    }
  };
  const watch = (root) => {
    guard.observe(root, { childList: true, subtree: true, attributeFilter: ['src'] });
    look(root);
  };
  guard = new MutationObserver((changes) => {
    for (const { type, target, addedNodes } of changes) for (const el of type === 'attributes' ? [target] : addedNodes) if (el instanceof Element) look(el, true);
  });
  watch(document);
}
export function unshut() {
  guard?.disconnect();
  for (const [el, parent, next] of theirs.reverse()) parent.insertBefore(el, next?.parentNode === parent ? next : null);
  theirs = [];
}

// The page inside this one, when a frame fills half of what the reader sees, or of the part picked: an AI builder's
// preview, a Storybook story. A frame is copied as one picture. Its address, to open in a tab of its own, or '' when it
// has none a tab can open (one the page writes itself). Null when there's no such frame. Notes too, for after(), whether
// a drawing fills as much of the window.
let drawing = false;
export function framed() {
  const seen = (el) => {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    return Math.max(0, Math.min(right, innerWidth) - Math.max(left, 0)) * Math.max(0, Math.min(bottom, innerHeight) - Math.max(top, 0));
  };
  const half = (picked ? seen(picked) : innerWidth * innerHeight) / 2;
  const fills = (what) => half && [picked, ...(picked ?? document).querySelectorAll(what)].find((el) => el?.matches(what) && seen(el) >= half && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  drawing = !!fills('canvas, video, embed, object');
  const frame = fills('iframe, frame');
  if (!frame) return null;
  let url = frame.src;
  try {
    url = frame.contentWindow.location.href; // where it is now, if the page can say
  } catch {} // another site's
  return /^https?:/.test(url) ? url : '';
}

export async function before() {
  document.documentElement.dataset.captured = '';
  await loadLazy();
  steps.scrollToTop();
  steps.freeze();
  steps.liftDialogs();
  let iconFonts;
  const { wanted, embedded, files } = steps.findIcons(ICON_FONT.source);
  ({ fontNames, iconFonts } = await pageFonts(new Set(wanted.filter((k) => k.startsWith('fa|')).map((k) => k.split('|')[1]))));
  for (const { familyName, data } of embedded) iconFonts.push({ familyName, bytes: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) });
  missing = steps.placeIcons(iconGlyphs(wanted, iconFonts, files));
  steps.bakeDashes();
  await steps.bakeImageFilters();
  return { masks: steps.markMasks() };
}

// A picture of the window, laid over it while the capture scrolls down the page, grows it and rewrites it, so the view
// doesn't move. In the browser's top layer, above the page's own dialogs, and outside the body, which the masked
// pictures' screenshots hide. snapshot.mjs leaves it out.
let cover;
let was;
const pill = (text) => {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText = 'all: initial; position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); max-width: min(480px, calc(100vw - 32px)); padding: 10px 16px; border-radius: 8px; background: #1f1f1f; color: #fff; font: 13px/1.45 system-ui, sans-serif; white-space: pre-line; box-shadow: 0 4px 16px rgb(0 0 0 / 0.3); z-index: 2147483647;';
  return el;
};
const onTop = (el) => {
  el.dataset.captureCover = '';
  el.setAttribute('popover', 'manual');
  document.documentElement.append(el);
  el.showPopover?.();
  return el;
};
export async function coverUp([jpeg, text]) {
  was = [scrollX, scrollY, [...document.querySelectorAll('*')].filter((el) => el.scrollTop || el.scrollLeft).map((el) => [el, el.scrollLeft, el.scrollTop])];
  const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(jpeg), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }));
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [picture.width, picture.height];
  canvas.getContext('2d').drawImage(picture, 0, 0);
  canvas.style.cssText = `all: initial; display: block; width: ${innerWidth}px; height: ${innerHeight}px;`;
  cover = document.createElement('div');
  cover.style.cssText = `all: initial; position: fixed; inset: 0 auto auto 0; z-index: 2147483647; width: ${innerWidth}px; height: ${innerHeight}px; overflow: hidden; cursor: progress;`;
  cover.append(canvas, pill(text));
  cover.addEventListener('click', () => cover?.remove()); // a way out, should the worker never come back to lift it
  onTop(cover);
}
// How far the capture has got, on the cover.
export const progress = (text) => void (cover && (cover.lastChild.textContent = text));
// Back where the reader was, once the worker has put the viewport back. The page stays rewritten under it.
export function uncover() {
  alone?.remove(); // a failure part way through the masked pictures leaves the page hidden
  alone = null;
  if (!was) return;
  const [x, y, panels] = was;
  for (const [el, left, top] of panels) el.scrollTo({ left, top, behavior: 'instant' });
  scrollTo({ left: x, top: y, behavior: 'instant' });
  cover?.remove();
  [cover, was] = [null, null];
}
// What happened, over the page until it's closed or the page is left: the toolbar badge is easy to miss. buttons: each a
// label and the address it opens, or no address to reload the page.
export function notice([text, buttons]) {
  const el = pill(text);
  el.setAttribute('role', 'status');
  el.style.paddingRight = '40px'; // room for the ×
  const button = (label, css, act) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = `all: initial; cursor: pointer; outline-offset: 2px; font: 600 13px/1.45 system-ui, sans-serif; border-radius: 6px; ${css}`;
    b.addEventListener('focus', () => (b.style.outline = b.matches(':focus-visible') ? '2px solid #fff' : ''));
    b.addEventListener('blur', () => (b.style.outline = ''));
    b.addEventListener('click', act);
    return b;
  };
  const row = document.createElement('div');
  row.style.cssText = 'all: initial; display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px;';
  row.append(...buttons.map(([label, url]) => button(label, 'padding: 6px 12px; background: #ffd23f; color: #1f1f1f;', () => (url ? window.open(url, '_blank', 'noopener') : location.reload()))));
  const close = button('×', 'position: absolute; top: 6px; right: 8px; width: 24px; text-align: center; color: #fff; font-size: 18px;', () => el.remove());
  close.setAttribute('aria-label', 'Close');
  el.append(row, close);
  onTop(el);
}

// For a masked picture's screenshots: show it alone, over white or black, and say where it is on the page. Null when it
// has no size. An SVG clipPath or mask it's cut by stays visible, as a hidden shape cuts everything away (React Suite).
let alone;
export function solo([i, background]) {
  alone ??= document.head.appendChild(document.createElement('style'));
  const { left, top, width, height } = document.querySelector(`[data-solo="${i}"]`).getBoundingClientRect();
  // The screenshot draws the cover too where the picture is under it, so hide it for that one.
  const under = cover && top + scrollY < cover.offsetHeight;
  alone.textContent = `html { background: ${background} !important; } body { background: transparent !important; } body * { visibility: hidden !important; } [data-solo="${i}"], clipPath, clipPath *, mask, mask * { visibility: visible !important; }${under ? ' [data-capture-cover], [data-capture-cover] * { visibility: hidden !important; }' : ''}`;
  // Where it is on the page: the worker screenshots just that box, wherever it is.
  return width && height ? { x: left + scrollX, y: top + scrollY, width, height } : null;
}
export const unmask = async ([i, src]) => (alone?.remove(), (alone = null), src && (await steps.unmask([`[data-solo="${i}"]`, src])));

// "Copy part of the page": the reader points at a part of the page and clicks it, before the capture starts. ↑ picks the
// box around it, ↓ goes back, Esc cancels, and so does waiting 5 minutes. False when cancelled. The page sees none of
// the clicks or keys meanwhile.
let picked = null;
// The part to copy, by selector, in place of pick(): the Storybook addon's story root.
export const choose = (selector) => void (picked = document.querySelector(selector));
export function pick() {
  return new Promise((done) => {
    const box = onTop(document.createElement('div'));
    box.style.cssText = 'all: initial; position: fixed; display: none; pointer-events: none; box-sizing: border-box; border: 2px solid #0d99ff; background: rgb(13 153 255 / 0.12); z-index: 2147483647;';
    const help = onTop(pill('Click the part of the page to copy.\n↑ picks the box around it, ↓ goes back, Esc cancels.'));
    help.style.pointerEvents = 'none';
    let at = null;
    const trail = [];
    const show = (el) => {
      at = el;
      const r = el.getBoundingClientRect();
      Object.assign(box.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    };
    const swallow = (e) => (e.preventDefault(), e.stopImmediatePropagation());
    const on = {
      mousemove: (e) => {
        let el = document.elementFromPoint(e.clientX, e.clientY);
        if (el === document.documentElement) el = document.body; // below a short body
        if (el && el !== at && !el.closest('[data-capture-cover]')) (trail.length = 0), show(el);
      },
      click: (e) => (swallow(e), at && end(at)),
      keydown: (e) => {
        if (!['Escape', 'ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) return;
        swallow(e);
        if (e.key === 'Escape') end(null);
        if (e.key === 'Enter' && at) end(at);
        if (e.key === 'ArrowUp' && at?.parentElement && at !== document.body) trail.push(at), show(at.parentElement); // <html> isn't drawn as a box crop() can find
        if (e.key === 'ArrowDown' && trail.length) show(trail.pop());
      },
      scroll: () => at && show(at),
    };
    for (const type of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'keyup', 'keypress']) on[type] = swallow;
    const quit = setTimeout(() => end(null), 5 * 60 * 1000);
    function end(el) {
      clearTimeout(quit);
      for (const [type, f] of Object.entries(on)) removeEventListener(type, f, true);
      box.remove();
      help.remove();
      picked = el;
      done(!!el);
    }
    for (const [type, f] of Object.entries(on)) addEventListener(type, f, true);
  });
}

// layers: also our finished layers, of the window (true, for check-native.mjs) or of the whole page ('page', to carry a
// library's instances). tag: mark the library's components in the snapshot for Figma's own swap.
export async function after([frameName, layers, library, tag = true]) {
  alone?.remove();
  const reverted = await steps.prepare([fontNames, Intl.DateTimeFormat().resolvedOptions().locale]);
  steps.scrollToTop(); // the masked pictures' screenshots scrolled the page
  const doc = await snapshot(frameName, given, library, tag); // before convert(), which leaves marks on the page
  if (picked) crop(doc, picked);
  // Our finished layers: for check-native.mjs, and to carry a library's instances, which only they can (Figma's desktop
  // app takes them only once the helper strips Chrome's label). They fetch fonts from Fontsource. A page they fail on
  // still copies the snapshot (Tailwind's home: a blend mode the payload has no name for).
  const ours = layers && !picked ? await steps.convert([frameName, layers !== 'page']).catch(() => null) : null;
  // bare: no words in it, or only "Loading…", and no pictures but a drawing that fills the window: a page still loading, a game.
  let [words, pictures] = ['', false];
  (function read(n) {
    if (n.nodeType === 3) words += n.text;
    pictures ||= /^(img|svg|input|select|textarea)$/i.test(n.tag) || /url\(/.test(n.styles?.backgroundImage ?? '');
    n.childNodes?.forEach(read);
  })(doc.root);
  const bare = !picked && /^\s*(loading|please wait)?[\s.…]*$/i.test(words) && (drawing || !pictures);
  return { bare, html: ours?.html ?? null, instances: ours?.instances ?? [], snapshot: snapshotHtml(doc), unfetched: doc.unfetched, components: doc.components, layers: doc.count, missing, reverted: [...new Set(reverted)] };
}

// The page's elements, or the picked part's.
const inScope = () => (picked ? [picked, ...picked.querySelectorAll('*')] : [...document.querySelectorAll('*')]);

// The UI-library components on the page ("Button", "Chip"), for the worker to find a Figma library that has them.
export const componentNames = () => [...new Set(inScope().map((el) => recognise(el)?.name).filter(Boolean))];

// The UI libraries the page is built with ("MUI"), for the worker's anonymous count.
export const kits = () => [...new Set(inScope().map((el) => recognise(el)?.library).filter(Boolean))];

// Pictures from other sites, for the worker to read from the browser's cache and give back for the snapshot: some won't
// let the page read them (no CORS header). Not tried first: a refused fetch drops the picture from the cache.
export function otherSites() {
  const urls = new Set([...document.images].map((img) => img.currentSrc));
  for (const el of document.querySelectorAll('*')) for (const [, quoted, bare] of getComputedStyle(el).backgroundImage.matchAll(/url\("((?:[^"\\]|\\.)*)"\)|url\(([^)"]*)\)/g)) urls.add(new URL((quoted ?? bare).replace(/\\(.)/g, '$1'), location.href).href); // as snapshot.mjs reads them
  return [...urls].filter((url) => /^https?:/.test(url) && new URL(url).origin !== location.origin);
}
let given = {};
export const give = (blobs) => void (given = blobs);
