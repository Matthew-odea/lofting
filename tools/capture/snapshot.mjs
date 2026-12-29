// The page as Figma's own web-capture format ("h2d", version 2): a snapshot of the DOM that Figma's editor turns into
// layers itself. Figma's desktop app takes this from a Chrome copy; it drops our finished layers (convert()) when Chrome
// has tagged the clipboard with the page they came from, which every Chrome copy is (qa/2026-11-11-chrome-extension.md).
// Run it after page.mjs's fixes (icons drawn as SVG, dashes, masks, lifted dialogs), so Figma's import gets them too.
// Each element names its layer through owningReactComponent, which Figma's import uses before anything else.
import { fetchFile, muiName } from './page.mjs';
import { alike, linked as linkedTo, recognise } from './components.mjs';

// The styles Figma's own capture records, by their CSS names: the list in its capture script (mcp.figma.com's
// html-to-design/capture.js, read 10 Dec 2026). Recording only what it wrote on mui.com and Wikipedia lost gradient text
// (background-clip: text), text shadows and blend modes. Each element keeps the ones that differ from a plain <div>, as
// Figma's does: measured against each tag's own defaults, a <b> lost its bold and a <p> its bottom margin.
const STYLES = ['accent-color', 'backdrop-filter', 'background-attachment', 'background-blend-mode', 'background-clip',
  'background-origin', 'border-image-outset', 'border-image-repeat', 'border-image-slice', 'border-image-source',
  'border-image-width', 'clip-rule', 'color-scheme', 'column-count', 'column-fill', 'column-rule-color',
  'column-rule-style', 'column-rule-width', 'column-span', 'container-type', 'direction', 'font-feature-settings',
  'font-kerning', 'font-optical-sizing', 'font-palette', 'font-size-adjust', 'font-stretch', 'font-variation-settings',
  'grid-auto-columns', 'grid-auto-flow', 'grid-auto-rows', 'isolation', 'justify-self', 'line-break',
  'list-style-position', 'mask-mode', 'mask-origin', 'mix-blend-mode', 'order', 'outline-offset', 'stroke-dashoffset',
  'stroke-miterlimit', 'text-combine-upright', 'text-orientation', 'text-shadow', 'text-wrap-style', 'perspective',
  'perspective-origin', 'transform-style', 'translate', 'backface-visibility', 'transition-property',
  '-webkit-text-fill-color', 'will-change', 'writing-mode', 'rotate', 'scale', 'align-content', 'align-items', 'align-self', 'appearance', 'aspect-ratio', 'background-color',
  'background-image', 'background-position-x', 'background-position-y', 'background-repeat', 'background-size',
  ...['top', 'right', 'bottom', 'left'].flatMap((s) => [`border-${s}-color`, `border-${s}-style`, `border-${s}-width`]),
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
  'border-collapse', 'border-spacing', 'bottom', 'box-shadow', 'box-sizing', 'clear', 'clip', 'clip-path', 'color',
  'column-gap', 'column-width', 'contain', 'content', 'content-visibility', 'display', 'flex-basis', 'flex-direction',
  'flex-grow', 'flex-shrink', 'flex-wrap', 'float', 'font-family', 'font-size', 'font-style', 'font-weight',
  'grid-column-end', 'grid-column-start', 'grid-row-end', 'grid-row-start', 'grid-template-areas',
  'grid-template-columns', 'grid-template-rows', 'height', 'justify-content', 'justify-items', 'left', 'letter-spacing',
  'line-height', 'list-style-image', 'list-style-type', 'margin-bottom', 'margin-left', 'margin-right', 'margin-top',
  'mask-image', 'mask-position', 'mask-repeat', 'mask-size', 'max-height', 'max-width', 'min-height', 'min-width',
  'object-fit', 'opacity', 'outline-color', 'outline-style', 'outline-width', 'overflow', 'overflow-x', 'overflow-y',
  'padding-bottom', 'padding-left', 'padding-right', 'padding-top', 'position', 'quotes', 'right', 'row-gap',
  'text-align', 'text-decoration-color', 'text-decoration-line', 'text-decoration-style', 'text-indent',
  'text-overflow', 'text-transform', 'top', 'transform', 'transform-origin', 'vertical-align', 'visibility',
  'white-space', 'width', 'z-index'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'META', 'LINK', 'HEAD', 'TITLE', 'BASE']);
const camel = (p) => p.replace(/^-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase()); // -webkit-x as Figma's webkitX
// SVG paint that lives in CSS, written onto the copy as attributes so the markup draws on its own.
// A gradient's stops too: shadcn's charts colour them with a CSS variable (stop-color="var(--color-desktop)"), which
// Figma read as black, so the chart's fading area came out solid grey.
const SVG_PAINT = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap',
  'stroke-linejoin', 'stroke-dasharray', 'opacity', 'color', 'visibility', 'stop-color', 'stop-opacity'];
// Text in an SVG takes its font from the page's CSS too; without it Figma draws a chart's labels in its default serif.
const SVG_FONT = ['font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline'];

const base64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// A UI library's component (components.mjs) as the component of the same name in a Figma library, from the library's
// table (extension/library.mjs): a value for each variant property where the element's classes or data attributes name
// one ("outlined", "sizeSmall", "sm" for Small), its state, its text and which of its parts (a start icon) it has. Only
// values the library offers, as Figma drops an instance whose variant doesn't exist. Null for anything else.
// Only a component whose whole content the instance can carry swaps: one that holds no other component (icons and MUI's
// ripple aside: a Stack or an AppBar would lose everything in it), no picture (an avatar's photo), at most one line of
// text, and isn't inline (a link in a paragraph would break the paragraph's flow).
const DECORATION = /Icon$|^Icon|^TouchRipple$|Ripple$/;
const leaf = (el) => {
  if (getComputedStyle(el).display === 'inline') return false;
  if (el.querySelector('img, picture, video, canvas, iframe')) return false;
  for (const inner of el.querySelectorAll('*')) {
    const name = recognise(inner)?.name;
    if (name && !DECORATION.test(name)) return false;
  }
  // Lines from the text alone: an icon sits a little above or below it.
  const range = document.createRange();
  const boxes = [];
  for (const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); walk.nextNode(); ) {
    if (!walk.currentNode.data.trim()) continue;
    range.selectNodeContents(walk.currentNode);
    boxes.push(...[...range.getClientRects()].filter((r) => r.width && r.height));
  }
  boxes.sort((a, b) => a.top - b.top);
  return boxes.every((b, i) => !i || b.top - boxes[i - 1].top < boxes[i - 1].height / 2);
};

export function fromLibrary(el, library) {
  const found = recognise(el);
  const entry = found && library.components[found.name];
  if (!entry || !leaf(el)) return null;
  // Its text needs somewhere to go, and an icon alone is its content, which an instance shows as the library's own icon.
  const text = (() => {
    const copy = el.cloneNode(true);
    for (const icon of copy.querySelectorAll('svg, [data-icon], .material-icons, [class*="material-symbols"], .anticon')) icon.remove();
    return copy.textContent.trim();
  })();
  if (text && !entry.text) return null;
  if (!text && el.querySelector('svg, [data-icon], .material-icons, [class*="material-symbols"], .anticon')) return null;
  const said = new Set(found.words.flatMap(alike));
  const plain = (o) => o.toLowerCase().replace(/\s+/g, '');
  const variantProps = {};
  for (const [prop, options] of Object.entries(entry.variants ?? {})) {
    const p = plain(prop);
    let hit = options.find((o) => alike(plain(o)).some((w) => said.has(w) || said.has(p + w)));
    if (!hit && p === 'state') {
      const state = ['disabled', 'focused', 'selected'].find((s) => found.states[s]) ?? 'enabled';
      hit = options.find((o) => plain(o) === state) ?? (state === 'enabled' ? options.find((o) => /^(default|rest|normal)$/i.test(o)) : undefined);
    }
    if (!hit && p in found.states) hit = options.find((o) => (found.states[p] ? /^(true|yes|on)$/i : /^(false|no|off)$/i).test(o));
    if (hit) variantProps[prop] = hit;
  }
  if (entry.text && text) variantProps[entry.text] = text;
  for (const [prop, part] of Object.entries(entry.parts ?? {})) variantProps[prop] = found.part(part);
  return { assetKey: entry.key, variantProps };
}

// mark: mark the library's components in the snapshot for Figma to swap, which it does only while its switch is on
// (worker.js checks); either way they're noted for our own layers.
export async function snapshot(title = document.title, given = {}, library = null, mark = true) {
  // A plain <div> in a blank frame gives the defaults to leave out.
  const blank = document.body.appendChild(document.createElement('iframe'));
  blank.style.cssText = 'position: fixed; left: -10000px; width: 100px; height: 100px; visibility: hidden';
  const plain = blank.contentDocument.body.appendChild(blank.contentDocument.createElement('div'));
  const plainStyle = blank.contentWindow.getComputedStyle(plain);
  const def = Object.fromEntries(STYLES.map((p) => [p, plainStyle.getPropertyValue(p)]));

  let next = 0;
  const id = () => `h2d-node-${next++}`;
  const assets = {};
  const unfetched = [];
  let components = 0;
  const fonts = {};
  const pending = [];
  const ctx = document.createElement('canvas').getContext('2d');
  const [sx, sy] = [scrollX, scrollY];
  // A rotated, scaled or skewed box, as Figma's own capture gives it (capture.js, read 19 Dec 2026): its untransformed
  // rect, with the corners it's drawn at as a quad, and what's inside it in its untransformed space. Given its bounding
  // box instead, Figma ignored the transform: a checkbox tick (a ::after with two borders, rotate(45deg)) drew as an L.
  // A translation alone stays as it was, at its bounding box, where Figma draws it right.
  // shortcut: 2D only; a 3D transform keeps its bounding box, as before.
  let up = null; // the transforms of the boxes the element sits in, in the window
  const transformOf = (el, cs, width, height) => {
    if (cs.transform === 'none' && cs.rotate === 'none' && cs.scale === 'none') return null;
    try {
      const [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat);
      const px = (v, of) => (v.endsWith('%') ? (parseFloat(v) / 100) * of : parseFloat(v));
      const [tx = '0px', ty = '0px'] = cs.translate === 'none' ? [] : cs.translate.split(' ');
      const m = new DOMMatrix(`translate(${ox}px, ${oy}px) translate(${px(tx, width)}px, ${px(ty, height)}px)${cs.rotate === 'none' ? '' : ` rotate(${cs.rotate})`}${cs.scale === 'none' ? '' : ` scale(${cs.scale.split(' ').join(', ')})`}`)
        .multiply(new DOMMatrix(cs.transform === 'none' ? undefined : cs.transform)).translate(-ox, -oy);
      return m.is2D && (Math.abs(m.a - 1) > 1e-6 || Math.abs(m.b) > 1e-6 || Math.abs(m.c) > 1e-6 || Math.abs(m.d - 1) > 1e-6) ? m : null;
    } catch {
      return null; // rotate about an axis, scale in 3D
    }
  };
  // A box in the window, in the untransformed space of the boxes it sits in: its middle taken back through their
  // transforms, and its size from its bounding box where that can be solved (not at 45°, where any size fits).
  const unproject = (r) => {
    if (!up) return r;
    const mid = new DOMPoint(r.x + r.width / 2, r.y + r.height / 2).matrixTransform(up.inverse());
    const [a, b, c, d] = [up.a, up.b, up.c, up.d].map(Math.abs);
    const det = a * d - b * c;
    let { width, height } = r;
    const w = (r.width * d - r.height * c) / det;
    const h = (r.height * a - r.width * b) / det;
    if (Math.abs(det) > 1e-6 && w > 0 && h > 0) [width, height] = [w, h];
    return new DOMRect(mid.x - width / 2, mid.y - height / 2, width, height);
  };
  const rectOf = (r) => {
    r = unproject(r);
    return { x: r.x + sx, y: r.y + sy, width: r.width, height: r.height };
  };
  // An element's rect, and the transforms what's inside it sits in.
  const place = (el, cs, box) => {
    const size = el instanceof HTMLElement ? [el.offsetWidth, el.offsetHeight] : el instanceof SVGSVGElement ? [parseFloat(cs.width), parseFloat(cs.height)] : [];
    const m = size.every(Number.isFinite) && size.length && transformOf(el, cs, ...size);
    if (!m) return { rect: rectOf(box), inner: up };
    const [width, height] = size;
    const mid = up ? new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(up.inverse()) : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const half = new DOMPoint(width / 2, height / 2).matrixTransform(m);
    const [x, y] = [mid.x - half.x, mid.y - half.y];
    const corner = (px, py) => {
      const p = new DOMPoint(px, py).matrixTransform(m);
      return { x: p.x + x + sx, y: p.y + y + sy, z: 0 };
    };
    const quad = { p1: corner(0, 0), p2: corner(width, 0), p3: corner(width, height), p4: corner(0, height) };
    return { rect: { x: x + sx, y: y + sy, width, height, quad }, inner: (up ?? new DOMMatrix()).translate(x, y).multiply(m).translate(-x, -y) };
  };

  // An SVG picture went in as an SVG, which Figma's import draws only in part (Docusaurus's logo and its undraw
  // illustrations: a shape or two of each). Drawn to a PNG first, at twice its size, up to 2,048 pixels a side.
  // One with only a viewBox (VitePress's feature icons) is drawn at the viewBox's size: left as an SVG, the one with a
  // mask and blurs came out blank.
  const drawnFrom = {}; // a flattened SVG's address: its own size, which the PNG is a multiple of
  const flatten = async (blob, url) => {
    if (blob.type !== 'image/svg+xml') return blob;
    const text = await blob.text();
    const box = /<svg\b[^>]*>/.exec(text)?.[0] ?? '';
    const view = !/\swidth=/.test(box) && /\sviewBox=["']([^"']+)["']/.exec(box)?.[1].trim().split(/[\s,]+/).map(Number);
    if (view?.[2] > 0 && view[3] > 0) blob = new Blob([text.replace(/<svg\b/, `<svg width="${view[2]}" height="${view[3]}"`)], { type: blob.type });
    const src = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = src;
      await img.decode();
      const [w, h] = [img.naturalWidth, img.naturalHeight];
      if (!w || !h) return blob; // no size to draw at: as it was
      drawnFrom[url] = [w, h];
      const k = Math.min(2048 / Math.max(w, h), Math.max(2, 256 / Math.max(w, h)));
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) });
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      return (await new Promise((done) => canvas.toBlob(done, 'image/png'))) ?? blob;
    } catch {
      return blob; // the page's rules refused the picture, or the SVG wouldn't draw: as it was
    } finally {
      URL.revokeObjectURL(src);
    }
  };
  const asset = (url) => {
    if (!url || assets[url]) return;
    if (given[url]) return void (assets[url] = { url, blob: given[url] });
    assets[url] = { url, blob: null };
    pending.push(fetchFile(url).then((r) => r.blob()).then(async (blob) => {
      blob = await flatten(blob, url);
      const data = await new Promise((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.readAsDataURL(blob);
      });
      assets[url].blob = { type: blob.type, base64Blob: data.replace(/^data:[^;]*/, 'data:application/octet-stream') };
    }).catch(() => {
      // Another site's picture that won't share itself (the extension reads those from the browser's cache and gives
      // them), or one missing or never finishing: left out, and counted in the copy's note.
      delete assets[url];
      unfetched.push(url);
    }));
  };

  // The weight of the face the page has: a page that loads Lato in 400 and 700 draws `font-weight: 300` in 400, which
  // Figma, having Lato Light, drew thinner (Start Bootstrap's Freelancer). Picked as CSS does; a bold the browser makes
  // up from a lighter face stays bold, as Figma has the real one.
  const faces = new Map(); // family -> [min, max, italic][]
  for (const f of document.fonts) {
    if (f.status === 'error') continue;
    const [min, max = min] = f.weight.replace('normal', '400').replace('bold', '700').split(/\s+/).map(Number);
    const key = f.family.replace(/["']/g, '').toLowerCase();
    faces.set(key, [...(faces.get(key) ?? []), [min, max, f.style !== 'normal']]);
  }
  const faceWeight = (cs) => {
    const all = faces.get(cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase());
    const w = +cs.fontWeight;
    if (!all || /"wght"/.test(cs.fontVariationSettings)) return cs.fontWeight;
    const same = all.filter((f) => f[2] === (cs.fontStyle !== 'normal'));
    const pool = same.length ? same : all;
    if (pool.some(([a, b]) => a <= w && w <= b)) return cs.fontWeight;
    const below = pool.map((f) => f[1]).filter((b) => b < w).sort((x, y) => y - x);
    const above = pool.map((f) => f[0]).filter((a) => a > w).sort((x, y) => x - y);
    const pick = w > 500 ? above[0] ?? below[0] : w < 400 ? below[0] ?? above[0] : above.find((a) => a <= 500) ?? below[0] ?? above[0];
    if (pick === undefined || (w >= 600 && pick < 600)) return cs.fontWeight;
    // A variable font declared with no weight range is drawn in every weight all the same: tabi's headings, Inter at 550
    // in a face that says 400, came out Regular. Where the browser draws the two weights differently, keep the page's.
    const probe = document.createElement('span');
    probe.style.cssText = `position:absolute;top:0;left:0;white-space:nowrap;font:${cs.fontStyle} ${w} 40px ${cs.fontFamily}`;
    probe.textContent = 'Hamburgefonstiv 0123';
    document.body.append(probe);
    const width = probe.getBoundingClientRect().width;
    probe.style.fontWeight = pick;
    const drawn = probe.getBoundingClientRect().width !== width;
    probe.remove();
    return drawn ? cs.fontWeight : String(pick);
  };

  const font = (cs) => {
    const family = cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
    const key = family.toLowerCase();
    fonts[key] ??= { familyName: family, faces: [], usages: [] };
    const usage = { fontWeight: faceWeight(cs), fontStyle: cs.fontStyle, fontStretch: cs.fontStretch, fontSize: cs.fontSize };
    if (fonts[key].usages.some((u) => Object.keys(usage).every((k) => u[k] === usage[k]))) return;
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} "${family}"`;
    const m = ctx.measureText('Hg');
    fonts[key].usages.push({ ...usage, metrics: { fontBoundingBoxAscent: m.fontBoundingBoxAscent, fontBoundingBoxDescent: m.fontBoundingBoxDescent } });
  };

  // The whole page, from the top (the extension scrolls there first), so boxes are where the page lays them out. Leave
  // out what's wholly off it, and stop boxes at its bottom edge, or Figma grows the frame to them. An element off the
  // page stays when something inside it shows. A box with no size (display: contents, an empty span) reports the
  // page's corner, so it doesn't count.
  const page = { width: document.documentElement.scrollWidth, height: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) };
  const shows = (r) => (r.width > 0 || r.height > 0) && r.right >= 0 && r.bottom >= 0 && r.left <= page.width && r.top <= page.height;

  // The top of a piece's first and last line, kept off the snapshot, for breaking lines where the browser did.
  const lined = (node, boxes) => {
    if (boxes.length) Object.defineProperty(node, 'lines', { value: [boxes[0].top, boxes.at(-1).top, boxes.at(-1).height ?? 0] });
    return node;
  };
  // An inline box that draws nothing of its own.
  const bare = (el) => {
    const s = getComputedStyle(el);
    return s.display === 'inline' && s.position === 'static' && s.opacity === '1' && s.textDecorationLine === 'none' && s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage === 'none' && s.maskImage === 'none' &&
      ['Top', 'Right', 'Bottom', 'Left'].every((d) => !parseFloat(s[`border${d}Width`]) && !parseFloat(s[`padding${d}`]));
  };
  // Fonts Figma will have: Google's (all of them are in Figma), so those the page loads from Google, the common ones
  // sites host themselves, and the ones page.mjs puts before a system font for its widths. Any other web font (Vite's
  // APK Protocol) Figma draws in a stand-in, which wraps elsewhere: its heading overlapped the paragraph below.
  const COMMON = /^(inter|roboto|open sans|lato|poppins|montserrat|source sans 3|source sans pro|noto sans|ibm plex (sans|mono|serif)|jetbrains mono|dm sans|dm mono|manrope|nunito|nunito sans|work sans|fira (code|sans|mono)|space grotesk|space mono|outfit|plus jakarta sans|raleway|rubik|mulish|karla|barlow|figtree|onest|public sans|lexend|geist|geist mono|roboto mono|merriweather|playfair display|lora|pt sans|ubuntu|oswald|quicksand|arimo|tinos|cousine|gelasio)$/;
  // A family a page declares itself, in a stylesheet it can read, is Google's only if the file comes from Google; one
  // it can't read is Google's if the page links Google Fonts' stylesheet (Typekit's, say, is neither).
  const own = new Map(); // family -> loaded from Google
  for (const sheet of document.styleSheets) {
    try {
      for (const r of sheet.cssRules) if (r instanceof CSSFontFaceRule) {
        const f = r.style.fontFamily.replace(/["']/g, '').toLowerCase();
        own.set(f, own.get(f) || /fonts\.gstatic\.com/.test(r.style.getPropertyValue('src')));
      }
    } catch {} // another site's stylesheet
  }
  const linksGoogle = [...document.styleSheets].some((s) => /fonts\.googleapis\.com/.test(s.href ?? ''));
  const familyOf = (cs) => cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
  const loaded = new Set([...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family.replace(/["']/g, '').toLowerCase()));
  const inFigma = (f) => COMMON.test(f) || own.get(f) === true || (!own.has(f) && linksGoogle && loaded.has(f));
  const standIn = (cs) => {
    const wght = /"wght"\s+([\d.]+)/.exec(cs.fontVariationSettings)?.[1] ?? cs.fontWeight;
    return !inFigma(familyOf(cs)) || +wght % 100 !== 0 || /"opsz"/.test(cs.fontVariationSettings);
  };
  let floats, ellipsisCanvas;
  const cssAlphaOk = (c) => !/^(transparent|rgba\(.*,\s*0\))$/.test(c);
  const floatBoxes = () => (floats ??= [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).float !== 'none').map((e) => e.getBoundingClientRect()));
  const hasFloat = () => floatBoxes().length > 0;
  // A float that sits inside the box's rows and columns, which its text flows round.
  const besideFloat = (r) => floatBoxes().some((f) => f.width && f.top < r.bottom && f.bottom > r.top && f.left < r.right && f.right > r.left);

  const text = (nodes, cs) => {
    // White space alone between a flex or grid box's items isn't drawn, even under white-space: pre (shadcn/ui's code
    // blocks, a grid of line spans): sent, it became 55 empty layers outside the frame.
    if (/flex|grid/.test(cs.display) && nodes.every((n) => !/[^ \t\n\r\f]/.test(n.data))) return null;
    const range = document.createRange();
    range.setStart(nodes[0], 0);
    range.setEnd(nodes.at(-1), nodes.at(-1).length);
    if (!shows(range.getBoundingClientRect())) {
      // A space alone between two inline boxes, which the line broke at, draws nothing; left out, Figma joined the boxes'
      // words ("of typetextarea" beside Naive UI's inline code, a link's on Shoelace). A plain space, which Figma can break at.
      const [a, b] = [nodes[0].previousSibling, nodes.at(-1).nextSibling].map((n) => [...(n?.getClientRects?.() ?? [])].filter((r) => r.width > 0));
      if (nodes.some((n) => n.data.trim()) || !a.length || !b.length || !(b[0].top > a.at(-1).top + 2)) return null;
      const end = a.at(-1);
      font(cs);
      return lined({ nodeType: 3, id: id(), text: ' ', rect: rectOf(new DOMRect(end.right, end.top, 0, end.height)), lineCount: 1 }, [end]);
    }
    const boxes = [...range.getClientRects()].filter((r) => r.width > 0);
    const lines = new Set(boxes.map((r) => Math.round(r.top + r.height / 2)));
    font(cs);
    let value = nodes.map((n) => n.data).join('');
    // Figma draws a tab a space wide, so Preact's code, indented with tabs at tab-size 8, lost its indents. Spaces to the
    // next tab stop instead, counted from the start of the line in the code block.
    if (value.includes('\t') && /^(pre|pre-wrap|break-spaces)$/.test(cs.whiteSpace) && /^\d+$/.test(cs.tabSize)) {
      const size = +cs.tabSize;
      const expand = (str, col) => str.replace(/[^\n]*/g, (line, at) => {
        let out = '';
        for (const ch of line) out += ch === '\t' ? ' '.repeat(size - ((at === 0 ? col : 0) + out.length) % size) : ch;
        return out;
      });
      const before = document.createRange();
      before.setStart(nodes[0].parentElement.closest('pre, textarea') ?? nodes[0].parentElement, 0);
      before.setEnd(nodes[0], 0);
      const col = expand(before.toString().split('\n').at(-1), 0).length;
      value = expand(value, col);
    }
    // Text Figma draws in a stand-in font (a system font such as -apple-system, or Framer's Inter at weight 550 and a
    // display optical size) is wider or narrower, so Figma wrapped it elsewhere: Grommet's calendar heading broke inside
    // "December", Framer's heading took a line more. Break each line where the browser did; build() then keeps them.
    const breakable = standIn(cs) && !/^(pre|nowrap)$/.test(cs.whiteSpace);
    let broken = breakable && lines.size > 1;
    if (broken) {
      const keepSpaces = /^(pre-wrap|break-spaces)$/.test(cs.whiteSpace);
      const one = document.createRange();
      let [out, last] = ['', null];
      for (const t of nodes) {
        for (let i = 0; i < t.length; i++) {
          let ch = t.data[i];
          if (!keepSpaces && /[ \t\n\r\f]/.test(ch)) {
            ch = ch === '\n' && cs.whiteSpace === 'pre-line' ? '\n' : ' ';
            if (/[ \n]$/.test(out) || !out) continue;
          }
          one.setStart(t, i);
          one.setEnd(t, i + 1);
          const r = [...one.getClientRects()].find((b) => b.width > 0);
          if (r && last && r.top > last.top + last.height / 2 && !out.endsWith('\n')) out = / $/.test(out) ? `${out.slice(0, -1)}\n` : `${out}\n`;
          if (r) last = r;
          out += ch;
        }
      }
      value = out;
    }
    // Figma trims a text's edge spaces, which the page draws between inline pieces ("text-5xl text-white" lost its
    // gaps). A no-break space survives, and at the end of a line it draws nothing; centred text keeps its own.
    const keeps = /^pre|break-spaces/.test(cs.whiteSpace); // otherwise a run of spaces and newlines draws as one space
    // Only a space the browser draws: one it collapsed at a line's edge drew in Figma, underlined in a link (MDN's footer).
    const edge = document.createRange();
    const drawn = (node, from, to) => (edge.setStart(node, from), edge.setEnd(node, to), [...edge.getClientRects()].some((r) => r.width > 0));
    const first = nodes[0].data.length - nodes[0].data.trimStart().length;
    const last = nodes.at(-1).data.length - nodes.at(-1).data.trimEnd().length;
    // In a stand-in font that line break is kept too: Docusaurus's heading broke before its bold "quickly", and Figma,
    // in a narrower font, put the word on the line above, over the picture beside it.
    // Unless the line broke at it, with words on the other side: page.mjs puts each line of a wrapped run in a span of
    // its own (Mantine's headings and lists), and without the space Figma joined the lines' words ("componentsand"). A
    // plain space, which Figma can break at.
    const wraps = (node, ahead) => {
      let block = node.parentElement;
      while (block.parentElement && /^inline/.test(getComputedStyle(block).display)) block = block.parentElement;
      const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      walk.currentNode = node;
      let other;
      while ((other = ahead ? walk.nextNode() : walk.previousNode()) && !other.data.trim());
      if (!other) return false;
      // The whole run's lines, not the edge node's: React puts the space before a link in a text node of its own, which
      // the line broke at, so it has no box (Radix Themes' "firstApple Macintosh").
      const here = [...range.getClientRects()].filter((r) => r.width > 0);
      edge.selectNodeContents(other);
      const there = [...edge.getClientRects()].filter((r) => r.width > 0);
      // By half a line, as smaller text on the same line (CoreUI's inline code) sits a few pixels lower and started a new line.
      return here.length && there.length && (ahead ? there[0].top > here.at(-1).top + here.at(-1).height / 2 : there.at(-1).top + there.at(-1).height / 2 < here[0].top);
    };
    // Centred text too, where the space sits between inline pieces and so is drawn: Mantine's centred heading lost the
    // spaces round its highlighted "not". A centred line's own edge spaces stay as they are.
    if (!/^(start|left|justify)$/.test(cs.textAlign)) value = value.replace(/^\s+|\s+$/g, (m, at) => (!keeps && (at ? drawn(nodes.at(-1), nodes.at(-1).length - last, nodes.at(-1).length) : drawn(nodes[0], 0, first)) ? '\u00a0' : m));
    else value = value.replace(keeps ? /^ +| +$/g : /^\s+|\s+$/g, (m, at) => (keeps || (at ? drawn(nodes.at(-1), nodes.at(-1).length - last, nodes.at(-1).length) : drawn(nodes[0], 0, first)) ? '\u00a0'.repeat(keeps ? m.length : 1) : wraps(at ? nodes.at(-1) : nodes[0], !!at) ? (breakable && at ? ((broken = true), '\n') : ' ') : ''));
    // Preserved white space ending a block in a newline draws no line for it in the browser, but Figma gives it one:
    // Nextra's headline, "websites" and a newline as one flex item, then a <br>, pushed its second line over the text below.
    // shortcut: only text right in a flex or grid box, where each run is a block of its own; a newline before more
    // inline content (Furo's blank lines) is a real break. Widen it if a code block comes out a line too tall.
    if (keeps && value.length > 1 && value.endsWith('\n') && /flex|grid/.test(getComputedStyle(nodes.at(-1).parentElement).display)) value = value.slice(0, -1);
    let rect = range.getBoundingClientRect();
    // Text the page cuts short with an ellipsis (text-overflow) went in whole, and Figma clipped it mid-letter with no
    // "…" (shadcn-admin's task titles). Cut it where the browser drew the ellipsis.
    // A clamp to one line (Nuxt UI's inbox previews) wraps the rest out of sight instead, with the "…" at the first
    // line's end. shortcut: one line only; a clamp to more lines still goes in whole.
    const holder = nodes[0].parentElement;
    const clamped = cs.webkitLineClamp === '1' && cs.overflowY !== 'visible' && lines.size > 1;
    if (holder && ((cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible' && lines.size === 1) || clamped)) {
      const box = holder.getBoundingClientRect();
      const right = box.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
      if (rect.right > right + 0.5 || clamped) {
        const measure = (ellipsisCanvas ??= document.createElement('canvas').getContext('2d'));
        measure.font = cs.font;
        const room = right - measure.measureText('…').width;
        const one = document.createRange();
        let kept = '';
        const top = boxes[0].top;
        cut: for (const t of nodes) for (let i = 0; i < t.length; i++) {
          one.setStart(t, i);
          one.setEnd(t, i + 1);
          const r = [...one.getClientRects()].find((b) => b.width > 0);
          if (r && (r.right > room + 0.5 || r.top > top + r.height / 2)) break cut;
          kept += t.data[i];
        }
        value = `${kept.replace(/\s+/g, ' ').trim()}…`;
        rect = new DOMRect(rect.left, rect.top, Math.max(0, right - rect.left), clamped ? boxes[0].height : rect.height);
        if (clamped) (lines.clear(), lines.add(0), boxes.splice(1)); // one line now
      }
    }
    const node = lined({ nodeType: 3, id: id(), text: value, rect: rectOf(rect), lineCount: Math.max(1, lines.size) }, boxes);
    Object.defineProperty(node, 'dom', { value: nodes }); // for splitting it into lines
    Object.defineProperty(node, 'broken', { value: broken });
    return node;
  };

  // Figma's SVG import reads lab() and lch() as black (oklch() it reads), and Chrome gives colours that way: shadcn's
  // charts are coloured in lab(). So those go in as rgba().
  const pixel = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const srgb = (value) => value.replace(/\b(?:lab|lch|color)\([^)]*\)/g, (c) => {
    const alpha = /\/\s*([\d.]+)(%?)\s*\)$/.exec(c);
    pixel.clearRect(0, 0, 1, 1);
    pixel.fillStyle = c.replace(/\s*\/\s*[\d.]+%?\s*\)$/, ')');
    pixel.fillRect(0, 0, 1, 1);
    const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data;
    return `rgba(${r}, ${g}, ${b}, ${alpha ? (alpha[2] ? alpha[1] / 100 : +alpha[1]) : 1})`;
  });

  const svg = (el, width, height) => {
    const copy = el.cloneNode(true);
    const from = [el, ...el.querySelectorAll('*')];
    const to = [copy, ...copy.querySelectorAll('*')];
    from.forEach((src, i) => {
      const cs = getComputedStyle(src);
      for (const p of SVG_PAINT) to[i].setAttribute(p, srgb(cs.getPropertyValue(p)));
      // Its own inline style too, which wins over the attributes: ApexCharts writes the colours it read from the page
      // there, as color(srgb …) on Tabler, and its charts came out black.
      const inline = to[i].getAttribute('style');
      if (inline) to[i].setAttribute('style', srgb(inline));
      // A gradient fill page.mjs swapped for its first stop, for our own layers (shadcn's chart areas came out solid).
      for (const p of ['fill', 'stroke']) if (src.dataset?.[`${p}Url`]) to[i].setAttribute(p, src.dataset[`${p}Url`]), to[i].style.removeProperty(p);
      if (src instanceof SVGTextContentElement) {
        // Figma's SVG import drops a family name in double quotes, as Chrome gives them ("IBM Plex Sans"); single quotes work.
        for (const p of SVG_FONT) to[i].setAttribute(p, cs.getPropertyValue(p).replace(/"/g, "'"));
        font(cs);
      }
      // A shape turned by CSS (`rotate: 90deg`, a transform) as an SVG transform, which Figma's import reads: the arrow of
      // an open section in Hextra's sidebar pointed right, not down. About its transform-origin, which Chrome gives in
      // the SVG's own units. One from the transform attribute alone is there already; a translate in % is left out. Not
      // an <svg> inside the SVG, which page.mjs brings out of a <use> (Furo's arrows): the page's `.icon svg` turn then
      // matched it too, though the browser turns only the outer one, and the arrows went out of their boxes.
      const moved = [cs.rotate, cs.translate, cs.scale].some((v) => v && v !== 'none');
      if (src !== el && !(src instanceof SVGSVGElement) && (moved || (cs.transform !== 'none' && !src.hasAttribute('transform'))) && !/%/.test(cs.translate)) {
        const [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat);
        const turn = /^(-?[\d.]+)(deg|turn|rad|grad)$/.exec(cs.rotate);
        const deg = turn ? +(+turn[1] * { deg: 1, turn: 360, rad: 180 / Math.PI, grad: 0.9 }[turn[2]]).toFixed(4) : 0;
        if (cs.rotate === 'none' || turn) {
          const steps = [cs.translate !== 'none' && `translate(${cs.translate.split(' ').map(parseFloat).join(' ')})`, deg && `rotate(${deg})`,
            cs.scale !== 'none' && `scale(${cs.scale})`, cs.transform !== 'none' && cs.transform].filter(Boolean);
          const only = steps.length === 1 && deg;
          to[i].setAttribute('transform', only ? `rotate(${deg} ${ox} ${oy})` : `translate(${ox} ${oy}) ${steps.join(' ')} translate(${-ox} ${-oy})`);
          for (const p of ['transform', 'rotate', 'translate', 'scale', 'transform-origin']) to[i].style?.removeProperty(p);
        }
      }
      // Figma's SVG import ignores filters, and MUI's charts brighten every area with filter: brightness(120%), so
      // put the brightness into the paint itself.
      const bright = /^brightness\(([\d.]+)(%?)\)$/.exec(cs.filter);
      if (bright) {
        const k = bright[2] ? bright[1] / 100 : +bright[1];
        for (const p of ['fill', 'stroke']) {
          const c = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(.*)\)$/.exec(to[i].getAttribute(p) ?? '');
          if (c) to[i].setAttribute(p, `rgba(${[c[1], c[2], c[3]].map((v) => Math.min(255, Math.round(v * k))).join(', ')}, ${c[4].replace(/^,\s*/, '') || 1})`);
        }
        to[i].removeAttribute('filter');
        to[i].style?.removeProperty('filter');
      }
    });
    copy.setAttribute('width', `${width}px`);
    copy.setAttribute('height', `${height}px`);
    return copy.outerHTML;
  };

  // What's inside an element sits in its transforms, until the element is done.
  const element = (el) => {
    const outer = up;
    try {
      return build(el);
    } finally {
      up = outer;
    }
  };
  const OPPOSITE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  const unprefix = (v) => v
    .replace(/-webkit-(repeating-)?linear-gradient\(\s*(-?[\d.]+)deg/g, (m, rep, a) => `${rep ?? ''}linear-gradient(${90 - a}deg`)
    .replace(/-webkit-(repeating-)?linear-gradient\(\s*((?:top|bottom|left|right)(?:\s+(?:top|bottom|left|right))?)\s*,/g, (m, rep, sides) => `${rep ?? ''}linear-gradient(to ${sides.split(/\s+/).map((d) => OPPOSITE[d]).join(' ')},`)
    .replace(/-webkit-((?:repeating-)?radial-gradient)\(\s*((?:center|top|bottom|left|right)(?:\s+(?:center|top|bottom|left|right))?)\s*,/g, '$1(at $2,')
    .replace(/-webkit-((?:repeating-)?(?:linear|radial)-gradient)\(/g, '$1(');
  const build = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || el.dataset?.captureCover !== undefined) return null; // the extension's picture over the window
    // A box clipped to nothing at full size (Bootstrap's .btn-check inputs): Figma's import ignores clip, and drew them
    // over their buttons' labels (Bootswatch). clip works on positioned boxes only.
    if (cs.clipPath === 'inset(50%)' || (/absolute|fixed/.test(cs.position) && cs.clip === 'rect(0px, 0px, 0px, 0px)')) return null;
    const tag = el.tagName.toUpperCase();
    const styles = {};
    // A z-index only counts on a positioned box or a flex or grid item; Chrome reports it anyway, and Figma's import
    // obeys it, so a plain box's stray z-index: 1 (Stripe's hero) lifted its section's background over the header.
    const holder = el.parentElement ?? el.parentNode?.host; // a shadow root's top boxes are laid out in its host
    const zApplies = cs.position !== 'static' || /flex|grid/.test(holder ? getComputedStyle(holder).display : '');
    for (const p of STYLES) {
      if (p === 'z-index' && !zApplies) continue;
      const v = cs.getPropertyValue(p);
      // A size is the box's own, never the plain <div>'s; an inline box has none (Figma's never gives one).
      if (p === 'width' || p === 'height' ? v !== 'auto' : v !== def[p]) styles[camel(p)] = v;
    }
    // An SVG file shown in a box of another shape keeps its own shape, centred in the box (its preserveAspectRatio),
    // but Figma filled the box and cut off the sides: Evergreen's logo lost its last letter. shortcut: SVG files only,
    // not data: ones (the gallery's grey stand-ins for photos), and as if preserveAspectRatio is the default.
    if (tag === 'IMG' && cs.objectFit === 'fill' && /\.svg([?#]|$)/i.test(el.currentSrc) && el.naturalWidth && el.naturalHeight && el.clientWidth && el.clientHeight) {
      const [own, box] = [el.naturalWidth / el.naturalHeight, el.clientWidth / el.clientHeight];
      if (Math.abs(own - box) > 0.02 * box) styles.objectFit = 'contain';
    }
    // Each line starts with its block's line height (CSS's strut), so text that is all in an inline box with a smaller
    // one is still spaced at the block's: Just the Docs' code (16.8px, in a <pre> of 25.6px) came out packed tight in
    // Figma. Not a box that draws (an inline code chip), whose background would grow with it.
    if (cs.display === 'inline' && cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.backgroundImage === 'none' && !parseFloat(cs.paddingTop) && !parseFloat(cs.borderTopWidth)) {
      let block = el.parentElement;
      while (block && /^(inline|contents)$/.test(getComputedStyle(block).display)) block = block.parentElement;
      const strut = block ? parseFloat(getComputedStyle(block).lineHeight) : NaN; // shortcut: a block of line-height: normal is left as it is
      if (strut > (cs.lineHeight === 'normal' ? parseFloat(cs.fontSize) * 1.2 : parseFloat(cs.lineHeight))) styles.lineHeight = `${strut}px`;
    }
    // Figma's import reads no -webkit- gradient (VitePress's gradient "VitePress" heading was missing), so the standard
    // one: the old syntax's angle runs anticlockwise from the right, and a side is where it starts, not where it goes.
    if (styles.backgroundImage?.includes('-webkit-')) styles.backgroundImage = unprefix(styles.backgroundImage);
    // A flex or grid item with a z-index paints with the positioned boxes, in the page's order, but Figma's import paints
    // a plain box under them: Material Web's button labels (z-index 0) went under the button's absolute background.
    if (cs.position === 'static' && zApplies && cs.zIndex !== 'auto') styles.position = 'relative';
    // Chrome can report an auto margin as 0px once prepare() has changed the page, though the box still sits centred
    // (shadcn's .container on its tasks page), and Figma's import then set it against the left edge. Measure it from
    // where the box sits in its parent's content box, or in a row from the sibling beside it: Bootstrap's `ml-auto`
    // navbar list (Black Dashboard's) went to the row's start, next to the page title. shortcut: not row-reverse.
    const parent = el.parentElement && getComputedStyle(el.parentElement);
    const row = parent && /flex/.test(parent.display) && parent.flexDirection === 'row';
    if (parent && (row || /^(block|flow-root|list-item)$/.test(parent.display) || (/flex/.test(parent.display) && /column/.test(parent.flexDirection)))) {
      const map = el.computedStyleMap?.();
      const pr = el.parentElement.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const inner = { Left: pr.left + parseFloat(parent.borderLeftWidth) + parseFloat(parent.paddingLeft), Right: pr.right - parseFloat(parent.borderRightWidth) - parseFloat(parent.paddingRight) };
      const beside = (side) => {
        if (!row) return null;
        for (let e = el[side === 'Left' ? 'previousElementSibling' : 'nextElementSibling']; e; e = e[side === 'Left' ? 'previousElementSibling' : 'nextElementSibling']) {
          const s = getComputedStyle(e);
          if (s.display !== 'none' && !/absolute|fixed/.test(s.position)) return [e.getBoundingClientRect(), s];
        }
      };
      for (const side of ['Left', 'Right']) {
        if (String(map?.get(`margin-${side.toLowerCase()}`)) !== 'auto') continue;
        const [b, bs] = beside(side) ?? [];
        const gap = b ? parseFloat(parent.columnGap) || 0 : 0;
        const edge = side === 'Left' ? (b ? b.right + (parseFloat(bs.marginRight) || 0) : inner.Left) : b ? b.left - (parseFloat(bs.marginLeft) || 0) : inner.Right;
        const px = Math.max(0, side === 'Left' ? r.left - edge - gap : edge - r.right - gap);
        if (px > 0.5) styles[`margin${side}`] = `${+px.toFixed(3)}px`;
      }
    }
    // page.mjs draws each list marker as a box of its own, and Figma's import drew the item's own as well: two bullets.
    if (el.querySelector(':scope > [data-pseudo="::marker"]')) styles.listStyleType = 'none';
    // A weight between Figma's instances (Framer's Inter Variable at 550) went to the heavier one, which is wider too:
    // round it to the nearest, a tie to the lighter.
    // Nor an inset ring (Element Plus draws its fields' borders as "<colour> 0 0 0 1px inset", and they came out bare). On a
    // box with no border, one ring with no offset or blur is a border of its width, taken out of the padding to keep
    // what's inside in place.
    // A box with less padding than the ring (Radix's buttons, padded only at the sides) moves what's inside by a pixel or
    // so, rather than losing its border. Rings drawn over each other (Radix's high-contrast buttons) are one border of
    // their colours blended, as the browser draws them.
    const rings = cs.boxShadow === 'none' ? [] : cs.boxShadow.split(/,(?![^(]*\))/).map((r) => /^\s*([a-z]+\([^)]*\)|#\w+) 0px 0px 0px ([\d.]+)px inset$/.exec(r)); // any colour: Nuxt UI's are oklch()
    const sides = ['Top', 'Right', 'Bottom', 'Left'];
    if (rings.length && rings.every((r) => r && r[2] === rings[0]?.[2]) && sides.every((d) => !parseFloat(cs[`border${d}Width`]))) {
      const width = +rings[0][2];
      let colour = rings[0][1];
      if (rings.length > 1) {
        const g = document.createElement('canvas').getContext('2d');
        for (const r of [...rings].reverse()) { g.fillStyle = r[1]; g.fillRect(0, 0, 1, 1); }
        const [r, gr, b, a] = g.getImageData(0, 0, 1, 1).data;
        colour = `rgba(${r}, ${gr}, ${b}, ${+(a / 255).toFixed(3)})`;
      }
      for (const d of sides) Object.assign(styles, { [`border${d}Width`]: `${width}px`, [`border${d}Style`]: 'solid', [`border${d}Color`]: colour, [`padding${d}`]: `${Math.max(0, parseFloat(cs[`padding${d}`]) - width)}px` });
      delete styles.boxShadow;
    }
    // Browsers ignore max-width on a table cell, and Figma's import doesn't: Element Plus's API tables set 250px on every
    // cell, so the wider columns' cells stopped short of the next column, with a gap in each row's lines.
    if (cs.display === 'table-cell') delete styles.maxWidth;
    // Figma's import draws no outline (Vite's "View on GitHub" lost its ring). One that hugs the box is a shadow with no
    // blur, spread as wide as the outline; one set off from it would fill the gap, so stays an outline.
    // One pulled in over the box's edge (Radix Themes' chosen options: 2px, offset -1px) is the part outside the edge.
    const ring = parseFloat(cs.outlineWidth) + Math.min(0, parseFloat(cs.outlineOffset) || 0);
    if (cs.outlineStyle !== 'none' && ring > 0 && !(parseFloat(cs.outlineOffset) > 0) && cssAlphaOk(cs.outlineColor)) {
      const shadow = `${cs.outlineColor} 0px 0px 0px ${ring}px`;
      // A shadow takes its shape from the box's fill, so round a box with none Figma drew nothing (Radix Themes' chosen
      // options: radios with only an outline, over the option). An empty box has nothing for a border to push about,
      // so there the outline is a border as wide, inside the box: shortcut, an outline set outside moves in by its width.
      const bare = !cssAlphaOk(cs.backgroundColor) && cs.backgroundImage === 'none' && !el.children.length && !el.textContent.trim() && ['Top', 'Right', 'Bottom', 'Left'].every((k) => !parseFloat(cs[`border${k}Width`]));
      if (bare) for (const k of ['Top', 'Right', 'Bottom', 'Left']) Object.assign(styles, { [`border${k}Width`]: cs.outlineWidth, [`border${k}Style`]: cs.outlineStyle, [`border${k}Color`]: cs.outlineColor });
      else styles.boxShadow = cs.boxShadow === 'none' ? shadow : `${shadow}, ${cs.boxShadow}`;
      for (const k of ['outlineStyle', 'outlineWidth', 'outlineColor']) delete styles[k];
    }
    if (faceWeight(cs) !== cs.fontWeight) styles.fontWeight = faceWeight(cs);
    const wght = /"wght"\s+([\d.]+)/.exec(cs.fontVariationSettings)?.[1] ?? faceWeight(cs);
    if (+wght % 100) {
      styles.fontWeight = String(Math.min(900, Math.max(100, Math.round((wght - 1) / 100) * 100)));
      if (styles.fontVariationSettings) styles.fontVariationSettings = styles.fontVariationSettings.replace(/"wght"\s+[\d.]+/, `"wght" ${styles.fontWeight}`);
    }
    if (styles.webkitTextFillColor === cs.color) delete styles.webkitTextFillColor; // as Figma's: only where it isn't the text's colour
    const attributes = {};
    for (const { name, value } of el.attributes) if (!/^(class|style|on)/.test(name) && !name.startsWith('data-')) attributes[name] = value;
    const box = el.getBoundingClientRect();
    const { rect, inner } = place(el, cs, box);
    const node = { nodeType: 1, id: id(), tag, attributes, styles, rect, childNodes: [] };
    up = inner;
    // Figma's import clips a <details> whatever its overflow, which cut off MDN's sidebar chevrons, hung out to its
    // left. As a <div> it clips only when the page does.
    if (tag === 'DETAILS' && cs.overflow === 'visible') node.tag = 'DIV';
    // A select shows its chosen option, which has no box of its own and so was left out: Figma drew Oruga's size and
    // variant pickers empty. Its text goes in where Chrome draws it, centred down the box, after Chrome's 4px where the
    // select keeps its native look.
    const chosen = el instanceof HTMLSelectElement && !el.multiple && el.selectedOptions[0]?.text.trim();
    if (chosen) {
      const line = parseFloat(cs.fontSize) * 1.2;
      const left = box.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) + (cs.appearance === 'none' ? 0 : 4);
      const right = box.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
      node.childNodes.push({ nodeType: 3, id: id(), text: chosen, rect: rectOf(new DOMRect(left, box.top + (box.height - line) / 2, Math.max(0, right - left), line)), lineCount: 1 });
      // Figma's import draws nothing inside a <select>, so it goes in as a box. shortcut: a select with the browser's
      // own look loses its arrow (styled ones draw theirs as a background); give it a drawn chevron if one turns up.
      node.tag = 'DIV';
    }
    const name = el instanceof HTMLElement || el instanceof SVGElement ? muiName(el) : null;
    if (name) node.owningReactComponent = name;
    // A design-system component, as Figma's own capture reads it: Figma swaps the layer for an instance of that library
    // component on paste. data-figma-variant-props is JSON, e.g. {"Status":"In progress"}.
    const assetKey = el.getAttribute('data-figma-asset-key');
    if (assetKey) {
      let variantProps;
      try {
        variantProps = JSON.parse(el.getAttribute('data-figma-variant-props'));
      } catch {}
      node.figmaComponentMetadata = { assetKey, ...(variantProps && { variantProps }) };
      components++;
    } else if (library) {
      let linked = null;
      try {
        linked = fromLibrary(el, library);
      } catch {} // a library's property the page can't be asked about: the element stays plain layers
      if (linked) linkedTo.set(el, linked);
      if (linked && mark) (node.figmaComponentMetadata = linked), components++;
    }
    if (tag === 'SVG') {
      if (!shows(box)) return null;
      node.content = svg(el, rect.width, rect.height);
      return node;
    }
    if (el instanceof HTMLImageElement) {
      attributes.currentSrc = el.currentSrc || el.src;
      asset(attributes.currentSrc);
    }
    // Figma's import draws an input's value or placeholder only when it's told the input's type, which Figma's own
    // capture always gives: an <input> with no type attribute came out empty. A password's value stays off the
    // clipboard, as in Figma's; page.mjs puts its dots in the placeholder.
    if (el instanceof HTMLInputElement) attributes.type ??= el.type;
    if (el instanceof HTMLInputElement && el.type === 'password') delete attributes.value;
    else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) attributes.value = el.value;
    // The whole quoted address: an SVG's own url(#mask) inside one cut it short (VitePress's feature icon came out blank).
    // A quote inside one comes back escaped (\"), so the style's address wasn't the one the picture is kept under (Docsify's
    // callout star, an SVG written out with double quotes). Spelt %22, which means the same, in both.
    const address = (quoted) => new URL(quoted.replace(/\\(.)/g, '$1'), location.href).href.replace(/"/g, '%22');
    for (const [, quoted, bare] of cs.backgroundImage.matchAll(/url\("((?:[^"\\]|\\.)*)"\)|url\(([^)"]*)\)/g)) asset(quoted === undefined ? new URL(bare, location.href).href : address(quoted));
    if (styles.backgroundImage?.includes('\\')) styles.backgroundImage = styles.backgroundImage.replace(/url\("((?:[^"\\]|\\.)*)"\)/g, (_, quoted) => `url("${address(quoted)}")`);
    let run = [];
    const inline = (n) => n?.nodeType === Node.ELEMENT_NODE && /^inline/.test(getComputedStyle(n).display);
    const flush = () => {
      // Whitespace alone is a space when it sits between two inline boxes ("text-5xl text-white" lost its spaces) or
      // where the page keeps it.
      // Only spaces, tabs and newlines collapse: trim() also drops a no-break space, which Wikipedia puts alone in a
      // span ("4.6&nbsp;billion" came out "4.6billion"). A space alone in an inline box is kept too, where it's drawn: the
      // box left empty made Figma start the text after it back at the left (Wikipedia's "; 10 years ago").
      const keep = run.some((t) => /[^ \t\n\r\f]/.test(t.data)) || (run.length && (/^pre|break-spaces/.test(cs.whiteSpace) || (inline(run[0].previousSibling) && inline(run.at(-1).nextSibling)) || (inline(el) && run.length === el.childNodes.length)));
      const t = keep && text(run, cs);
      if (t) node.childNodes.push(t);
      run = [];
    };
    // What shows inside a web component is in its shadow root, and a slot there shows what the page put in it, as
    // Figma's own capture reads them: MDN's menus, search and examples are web components, and came out empty.
    const shown = el instanceof HTMLSlotElement && el.getRootNode() instanceof ShadowRoot && el.assignedNodes().length ? el.assignedNodes() : (el.shadowRoot ?? el).childNodes;
    // A closed <details> still lays out what it hides, so Chrome measures it, and it drew over the text below (Element
    // Plus, Material Web): only its summary shows.
    const summary = el instanceof HTMLDetailsElement && !el.open && el.querySelector(':scope > summary');
    let pieces; // a wrapped inline box's lines, below
    for (const child of shown) {
      if (summary !== false && child !== summary) continue;
      if (child.nodeType === Node.TEXT_NODE) {
        // A slot's text nodes can have a box between them that went to another slot, which their range then took in:
        // the text of Shoelace's card body sat over its header.
        if (run.length && run.at(-1).nextSibling !== child) flush();
        run.push(child);
        continue;
      }
      flush();
      if (child.nodeType === Node.ELEMENT_NODE && !SKIP.has(child.tagName.toUpperCase()) && child !== blank) {
        const c = element(child);
        const boxes = [...child.getClientRects()].filter((r) => r.width > 0);
        // A plain inline box over two lines holding only boxes and spaces ("; 10 years ago" in Wikipedia's infobox):
        // Figma starts what's in it at its left edge, over the first line, so its boxes go in on their own, each where it
        // was drawn.
        // An empty one, such as a span whose space the line broke at, is left out for the same reason.
        if (c && bare(child) && new Set(boxes.map((r) => Math.round(r.top))).size > 1 && c.childNodes.every((k) => k.nodeType === 1 || !k.text.trim())) node.childNodes.push(...c.childNodes);
        // An inline box that draws something (code with a background) and wraps onto a second line: one box round
        // both lines, which Figma drew over the paragraph, hiding the text before it (Element Plus's "label-position").
        // So a copy of the box a line, each round its line's text, cut open where the browser cut it.
        else if (c && boxes.length > 1 && getComputedStyle(child).display === 'inline' && c.childNodes.length === 1 && c.childNodes[0].nodeType === 3 && (pieces = perLine(c.childNodes[0])).length === boxes.length) {
          for (const [i, r] of boxes.entries()) {
            const cut = {};
            if (i) Object.assign(cut, { paddingLeft: '0px', borderLeftWidth: '0px', borderTopLeftRadius: '0px', borderBottomLeftRadius: '0px' });
            if (i < boxes.length - 1) Object.assign(cut, { paddingRight: '0px', borderRightWidth: '0px', borderTopRightRadius: '0px', borderBottomRightRadius: '0px' });
            const piece = { ...c, id: id(), styles: { ...c.styles, ...cut }, rect: rectOf(r), childNodes: [pieces[i]] };
            node.childNodes.push(lined(Object.defineProperty(Object.defineProperty(piece, 'el', { value: child }), 'box', { value: r }), [r]));
          }
        }
        else if (c && !(child.tagName === 'SPAN' && !c.childNodes.length && bare(child))) node.childNodes.push(lined(Object.defineProperty(c, 'el', { value: child }), boxes));
      }
    }
    flush();
    if (node.childNodes.some((c) => c.broken)) styles.whiteSpace = 'pre'; // its lines broken above, and none more
    // A row spread with space-between whose other boxes draw nothing, so were left out: Figma put the one left at the
    // start (Arco's card switches sat at the left of their cards). Place it where the browser did.
    const flow = node.childNodes.filter((c) => !/absolute|fixed/.test(c.styles?.position ?? ''));
    if (/flex/.test(cs.display) && !/reverse/.test(cs.flexDirection) && /^space-/.test(cs.justifyContent) && flow.length === 1) {
      const row = !/column/.test(cs.flexDirection);
      const [at, size, from, to] = row ? ['x', 'width', 'Left', 'Right'] : ['y', 'height', 'Top', 'Bottom'];
      const start = node.rect[at] + parseFloat(cs[`padding${from}`]) + parseFloat(cs[`border${from}Width`]);
      const end = node.rect[at] + node.rect[size] - parseFloat(cs[`padding${to}`]) - parseFloat(cs[`border${to}Width`]);
      const [before, after] = [flow[0].rect[at] - start, end - flow[0].rect[at] - flow[0].rect[size]];
      styles.justifyContent = Math.abs(before - after) < 2 ? 'center' : after < before ? 'flex-end' : 'flex-start';
    }
    if (!node.childNodes.length && !shows(box) && el !== document.documentElement) return null;
    // A run of text over several lines is one piece, so split it into a piece a line, where the browser broke it.
    function perLine(c) {
      if (c.nodeType !== 3 || c.lineCount < 2 || !c.dom) return [c];
      const range = document.createRange();
      const lines = [];
      for (const t of c.dom) {
        for (let i = 0; i < t.length; i++) {
          range.setStart(t, i);
          range.setEnd(t, i + 1);
          const r = [...range.getClientRects()].find((b) => b.width > 0);
          const line = lines.at(-1);
          if (r && (!line || r.top > line.top + 2)) lines.push({ top: r.top, text: t.data[i], boxes: [r] });
          else if (line) {
            line.text += t.data[i];
            if (r) line.boxes.push(r);
          }
        }
      }
      return lines.map(({ top, text, boxes }) => {
        const [left, right] = [Math.min(...boxes.map((b) => b.left)), Math.max(...boxes.map((b) => b.right))];
        const bottom = Math.max(...boxes.map((b) => b.bottom));
        const piece = { nodeType: 3, id: id(), text: text.replace(/\s+$/, '').replace(/^\s+/, ''), rect: rectOf(new DOMRect(left, top, right - left, bottom - top)), lineCount: 1 };
        return lined(piece, [{ top }]);
      }).filter((p) => p.text).map((p, i, all) => {
        // The run's own edges stay, as no-break spaces Figma won't trim: the space after a link ("a linkand").
        if (i === 0 && /^[\s\u00a0]/.test(c.text)) p.text = `\u00a0${p.text}`;
        if (i === all.length - 1 && /[\s\u00a0]$/.test(c.text)) p.text += '\u00a0';
        return p;
      });
    };
    // A box inside a paragraph (Wikipedia's pronunciation, with its dotted underline, and its audio button) becomes a
    // frame, and Figma starts the text after it back at the paragraph's left, over the first line. So the rest of the
    // box's line goes in a box of its own, where the browser put it, and the lines after it start at the left as they
    // should.
    const boxed = (c) => {
      const s = getComputedStyle(c);
      if (s.float !== 'none' || /absolute|fixed/.test(s.position) || s.display === 'none') return false; // out of the line
      return s.display !== 'inline' || /^(IMG|SVG|CANVAS|VIDEO|INPUT|SELECT|TEXTAREA|BUTTON|IFRAME)$/i.test(c.tagName) || ['borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'paddingLeft'].some((k) => parseFloat(s[k]) > 0) || s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none';
    };
    // Itself a box, or an inline element holding one (Wikipedia's pronunciation is three spans down).
    const boxy = (c) => c?.nodeType === 1 && (boxed(c) || (getComputedStyle(c).display === 'inline' && [...c.querySelectorAll('*')].some(boxed)));
    // A box out of the flow (Stripe's hero background, absolute at z-index 1) isn't on any line: wrapped in a line's box,
    // it painted over the page's header in Figma.
    const away = (c) => c?.nodeType === 1 && (/absolute|fixed/.test(getComputedStyle(c).position) || getComputedStyle(c).float !== 'none');
    if (/^(block|list-item|flow-root|table-cell|inline|inline-block)$/.test(cs.display) && node.childNodes.some((c) => boxy(c.el)) && node.childNodes.some((c) => c.nodeType === 3 || !(boxy(c.el) || away(c.el)))) {
      const union = (rects) => {
        const [x, y] = [Math.min(...rects.map((r) => r.x)), Math.min(...rects.map((r) => r.y))];
        return { x, y, width: Math.max(...rects.map((r) => r.x + r.width)) - x, height: Math.max(...rects.map((r) => r.y + r.height)) - y };
      };
      // A text run's part on the line, and the rest.
      const split = (c) => {
        const pieces = perLine(c);
        if (pieces.length < 2) return [c, null];
        const at = c.text.indexOf(pieces[0].text) + pieces[0].text.length;
        const rest = { ...pieces[1], text: c.text.slice(at).replace(/^[ \t\n]+/, ''), rect: union(pieces.slice(1).map((p) => p.rect)), lineCount: pieces.length - 1 };
        return [pieces[0], lined(rest, pieces.slice(1).map((p) => ({ top: p.lines[0] })))];
      };
      const out = [];
      let group = null;
      let mid = null; // the middle of the box's line, in the window
      const close = () => {
        // Nothing to show (the space between two boxes) needs no box.
        if (!group?.some((g) => g.nodeType !== 3 || /[^ \t\n\u00a0]/.test(g.text))) return void (group = null);
        // The paragraph's text styles, which its text would have taken from it, on a box the height of its lines.
        const inherited = Object.fromEntries(Object.entries(styles).filter(([k]) => /^(font|color$|lineHeight|letterSpacing|wordSpacing|textTransform|textShadow|direction)/.test(k)));
        const rect = union(group.map((g) => g.rect));
        const lh = parseFloat(cs.lineHeight);
        if (lh > rect.height) Object.assign(rect, { y: rect.y - (lh - rect.height) / 2, height: lh });
        out.push(Object.defineProperty({ nodeType: 1, id: id(), tag: 'SPAN', attributes: {}, styles: { ...inherited, display: 'inline-block', whiteSpace: 'nowrap' }, rect, childNodes: group }, 'ends', { value: true }));
        group = null;
      };
      for (const c of node.childNodes) {
        if (away(c.el)) {
          out.push(c);
          continue;
        }
        if (boxy(c.el)) {
          close();
          out.push(c);
          const r = c.box ?? c.el.getBoundingClientRect(); // a line's copy of a box over two lines has its own
          [mid, group] = [r.top + r.height / 2, []];
          continue;
        }
        if (!group || !c.lines || c.lines[0] > mid) {
          close();
          out.push(c);
          continue;
        }
        if (c.lines[1] <= mid) {
          group.push(c);
          continue;
        }
        const [head, rest] = c.nodeType === 3 ? split(c) : [null, c]; // an element over two lines stays whole
        if (head) group.push(head);
        close();
        if (rest) out.push(rest);
      }
      close();
      node.childNodes = out;
    }
    // Figma can't flow text round a float. On a page with floats, break each line of a paragraph where the browser did,
    // so a line beside a float keeps its words (Wikipedia's text ran under its pictures, or a line's last word wrapped
    // onto the next line's text). A paragraph wholly beside a float also takes the width its lines use, with a little
    // room over, as Figma's text measures a hair wider. Text counts in a bare span too (later given a style): page.mjs
    // puts each line of a run in one when the run shares a line with its neighbours (Wikipedia's text before its
    // references ran under its infobox).
    const runsOnly = [...el.children].every((c) => /^(inline|none|contents)/.test(getComputedStyle(c).display));
    // Not text whose lines the page breaks itself (white-space: pre): Furo's code blocks lost their blank lines.
    if (!/^inline/.test(cs.display) && runsOnly && /^(start|left|justify)$/.test(cs.textAlign) && !/^(pre|break-spaces)/.test(cs.whiteSpace) && hasFloat() && [...el.childNodes].some((c) => (c.nodeType === Node.TEXT_NODE || (c.tagName === 'SPAN' && [...c.attributes].every((a) => a.name === 'style'))) && c.textContent.trim())) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const right = Math.max(...[...range.getClientRects()].map((r) => r.right));
      const inner = box.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
      // Only a box that draws nothing of its own, beside a float: a table cell on a page with a float somewhere (the
      // Storybook docs of Spectrum Web Components) shrank to its text, and its borders with it.
      const plainBox = /^(block|flow-root|list-item)$/.test(cs.display) && /^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor) && cs.backgroundImage === 'none' && cs.boxShadow === 'none' && ['Top', 'Right', 'Bottom', 'Left'].every((d) => !parseFloat(cs[`border${d}Width`]));
      if (plainBox && besideFloat(box) && right > box.left && inner - right > 24) {
        const width = Math.min(box.width, right - box.left + Math.max(8, (right - box.left) * 0.05) + parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth));
        styles.width = `${width}px`;
        node.rect.width = width;
      }
      node.childNodes = node.childNodes.flatMap(perLine);
      // A piece starts a line when its first line is below the last line so far: a piece that wraps reports one tall box,
      // which made the piece continuing its second line look like a new one.
      const starts = [];
      let last = null;
      // A piece in a stand-in font already ends its line with a newline (text(), above): a line break after it as well
      // made two, and Material Web's and CoreUI's banners came out double spaced, their last line over the next block.
      const tail = (n) => (n?.nodeType === 3 ? n.text : n?.childNodes?.length ? tail(n.childNodes.at(-1)) : '');
      for (const [i, c] of node.childNodes.entries()) {
        if (!c.lines) continue;
        if (last !== null && c.lines[0] > last && !node.childNodes[i - 1]?.ends && node.childNodes[i - 1]?.tag !== 'BR' && !tail(node.childNodes[i - 1]).endsWith('\n')) starts.push(c); // the rest of a box's line ends its line itself, as does the page's own line break
        // Below the middle of the line so far: smaller text on the same line (CoreUI's inline code) sits a few pixels lower.
        const mid = c.lines[1] + Math.max(2, c.lines[2] / 2);
        last = last === null ? mid : Math.max(last, mid);
      }
      // A line drops the space it starts with, which a no-break space (above) wouldn't, so take it off.
      const lead = (n) => (n.nodeType === 3 ? n : n.childNodes?.find((k) => k.nodeType === 3 || k.childNodes?.length));
      for (const c of starts) {
        let t = c;
        while (t && t.nodeType !== 3) t = lead(t);
        if (t?.text.startsWith('\u00a0')) t.text = t.text.slice(1);
        node.childNodes.splice(node.childNodes.indexOf(c), 0, { nodeType: 1, id: id(), tag: 'BR', attributes: {}, styles: {}, rect: { ...c.rect, width: 0 }, childNodes: [] });
      }
    }
    // A box pinned to the window from near its top to its foot (a sidebar of height or max-height 100vh, a fixed
    // background) ends at the window's height, with the page going on below it: AdminLTE's dark sidebar stopped part
    // way down. A screenshot of the whole page lays it out at the page's height, so stretch it to the page's foot.
    // Not a picture: Dawn's banner photos, fixed to the window for a parallax, were stretched and so zoomed in.
    // Or a box laid out inside a pinned one, to a margin short of the foot: Fumadocs frames its page in a shadow drawn
    // by its sticky header's ::before, 8px short of the window's foot, and it cut across the page in Figma.
    const PICTURE = /^(IMG|VIDEO|CANVAS|SVG|PICTURE|IFRAME)$/;
    const pinned = /fixed|sticky/.test(cs.position) || (cs.position === 'absolute' && /fixed|sticky/.test(getComputedStyle(el.parentElement ?? el).position));
    const short = innerHeight - box.bottom; // the margin it keeps from the window's foot
    // Or a sidebar floating as a card a margin short of the foot (Black Dashboard's, 10px), when it fills the window's
    // height: from as near the top, or from just under a top bar. Not a chat window or toast that sits above the foot.
    const underBar = () => [...document.body.querySelectorAll('*')].some((b) => {
      if (b === el || b.contains(el) || !/fixed|sticky|absolute/.test(getComputedStyle(b).position)) return false;
      const r = b.getBoundingClientRect();
      return r.top < 10 && r.width > innerWidth / 2 && r.left < box.right && r.right > box.left && box.top - r.bottom >= -1 && box.top - r.bottom <= 2 * short + 2;
    });
    const fills = short < 2 || (short < 33 && (box.top <= short + 2 || underBar()));
    if (pinned && !PICTURE.test(tag) && page.height > innerHeight + 1 && box.top < innerHeight / 4 && short > -2 && (cs.position === 'absolute' ? short < 17 : fills)) {
      const was = node.rect.height;
      node.rect.height = page.height - box.top - Math.max(0, short);
      Object.assign(styles, { height: `${node.rect.height}px`, minHeight: '0px', maxHeight: 'none' });
      // And what fills it: SB Admin's dark sidebar is a box of height 100% inside the pinned one, and still stopped.
      const fill = (n) => {
        for (const c of n.childNodes) {
          // Not a picture in it either: Varlet's phone preview, a screenshot of its frame, was stretched and so zoomed in.
          if (c.nodeType !== 1 || PICTURE.test(c.tag) || Math.abs(c.rect.y - node.rect.y) > 1 || Math.abs(c.rect.height - was) > 1) continue;
          c.rect.height = node.rect.height;
          Object.assign(c.styles, { height: `${c.rect.height}px`, minHeight: '0px', maxHeight: 'none' });
          fill(c);
        }
      };
      fill(node);
    } else if (!PICTURE.test(tag) && /hidden|auto|scroll/.test(cs.overflowY) && box.width < innerWidth / 2 && box.top < innerHeight / 4 && (Math.abs(box.height - innerHeight) < 2 || Math.abs(box.bottom - innerHeight) < 2) && el.scrollHeight > el.clientHeight + 1) {
      // A sidebar a script pins only once you scroll (ng-zorro's affix) sits in the flow a window high, its menu clipped
      // at the window's height: Figma cut the menu off after Dropdown. Grown to its menu, within the page. Not a wide box:
      // a hero a window high hides its other slides.
      node.rect.height = Math.min(node.rect.height + el.scrollHeight - el.clientHeight, page.height - box.top);
      Object.assign(styles, { height: `${node.rect.height}px`, minHeight: '0px', maxHeight: 'none' });
    }
    // Figma's import reads no calc() in a background's place, and put Bootstrap's select arrow (calc(100% - 12px)) at
    // the left. Worked out in pixels, for one picture of a size in pixels in the padding box.
    // Bootstrap 5.3's select has a second picture that's none (url(…), none), and was left out: so the one picture.
    if (/\), none(, none)*$/.test(styles.backgroundImage ?? '')) {
      styles.backgroundImage = styles.backgroundImage.replace(/(, none)+$/, '');
      for (const k of ['backgroundPositionX', 'backgroundPositionY', 'backgroundSize', 'backgroundRepeat', 'backgroundOrigin', 'backgroundClip']) if (styles[k]) styles[k] = styles[k].split(/,\s*(?![^()]*\))/)[0]; // the first layer's
    }
    const first = (v) => v.split(/,\s*(?![^()]*\))/)[0];
    const size = first(styles.backgroundSize ?? cs.backgroundSize).split(' ');
    for (const [axis, i, box] of [['X', 0, el.clientWidth], ['Y', 1, el.clientHeight]]) {
      const [, pc, sign, px] = /^calc\(([\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(styles[`backgroundPosition${axis}`] ?? '') ?? [];
      const picture = parseFloat(size[i]);
      if (pc && box && /px$/.test(size[i] ?? '') && first(cs.backgroundOrigin) === 'padding-box' && !(styles.backgroundImage ?? '').includes('),')) styles[`backgroundPosition${axis}`] = `${((box - picture) * pc) / 100 + (sign === '-' ? -px : +px)}px`;
    }
    // A box that runs past the window's bottom (a page-length background, the body) stops at it, as Figma would grow
    // the frame to it: Wikipedia's article came out 43,080px tall.
    if (box.bottom > page.height) {
      const height = Math.max(0, page.height - Math.max(box.top, 0));
      node.rect.height = height;
      Object.assign(styles, { height: `${height}px`, minHeight: '0px', maxHeight: 'none' });
      if (box.top < page.height) styles.overflow = 'hidden';
    }
    return node;
  };

  // Figma's import gets the order wrong for a box with a z-index inside plain boxes beside other content: Stripe's hero
  // background (z-index 1, in a section after the header) painted over the header (z-index 2). In CSS such a box
  // paints in its stacking context's order, so move it there, into that context's own layers, and order those as CSS
  // paints them: negative z-index first, positive last. Not past a box that clips, which would stop clipping it.
  const stacking = (s) => s.zIndex !== 'auto' || s.opacity !== '1' || s.transform !== 'none' || s.filter !== 'none' || s.isolation === 'isolate' || s.mixBlendMode !== 'normal' || /fixed|sticky/.test(s.position) || s.maskImage !== 'none' || s.clipPath !== 'none';
  const SPACE = /^(width|height|min|max|margin|flex|align|justifySelf|grid(Row|Column)|boxSizing|order|float|clear)/; // what a box's room comes from
  const zOf = (n) => (n.nodeType === 1 && n.styles.zIndex ? +n.styles.zIndex : 0);
  const inFlow = (c) => c.nodeType !== 1 || !c.el || !/absolute|fixed/.test(getComputedStyle(c.el).position);
  // c, out of its parent's flow and into ctx's layers, drawn where it was. An empty box of its size keeps its place.
  const unflow = (c, ctx) => {
    const room = { nodeType: 1, id: id(), tag: 'DIV', attributes: {}, styles: Object.fromEntries(Object.entries(c.styles).filter(([k]) => SPACE.test(k))), rect: { ...c.rect }, childNodes: [] };
    // Left in the flow of another parent, Webflow's "Contact us" became the last item of its navbar's row and pushed
    // the logo past the frame's edge.
    const at = ctx.el ? getComputedStyle(ctx.el) : { borderLeftWidth: '0', borderTopWidth: '0' };
    // Only what places it among its old siblings: its own flex direction and alignment lay out what's inside it
    // (shadcn/ui's page wrapper, a column, became a row and pushed the page body off the frame).
    for (const k of Object.keys(c.styles)) if (/^(margin|flex(Grow|Shrink|Basis)?$|alignSelf|justifySelf|grid(Row|Column)|order|float|clear)/.test(k)) delete c.styles[k];
    Object.assign(c.styles, { position: 'absolute', left: `${c.rect.x - ctx.rect.x - parseFloat(at.borderLeftWidth)}px`, top: `${c.rect.y - ctx.rect.y - parseFloat(at.borderTopWidth)}px`, right: 'auto', bottom: 'auto' });
    return room;
  };
  const lift = (ctx) => {
    const lifted = [];
    const visit = (n, clipped) => {
      n.childNodes = n.childNodes.flatMap((c) => {
        if (c.nodeType !== 1) return [c];
        const s = c.el && getComputedStyle(c.el);
        // z-index 0 paints with the positioned boxes without one, in the page's order, so it stays where it is, without
        // it: lifted past them, or left with it (which Figma paints over its siblings), Ant Design Pro's fixed background
        // covered the whole page.
        if (c.styles.zIndex === '0') delete c.styles.zIndex;
        // A fixed box escapes the clips round it in its stacking context (a transform would start one, and hold it): the
        // sidebars of Berry and Mantis, fixed in a nav with overflow: hidden and a box 0px high, were cut to nothing.
        const free = clipped && s?.position === 'fixed';
        if (n !== ctx && (!clipped || free) && ((c.styles.zIndex && c.styles.zIndex !== 'auto') || free)) {
          lifted.push(c);
          lift(c);
          // A box in the page's flow left a gap when lifted, which Figma's auto layout closed: everything under the
          // toolbar of mui.com's template pages moved up 53px. An empty box of its size keeps its place.
          return s && /absolute|fixed/.test(s.position) ? [] : [unflow(c, ctx)];
        }
        if (s && stacking(s)) {
          // Its fixed children that its clip would cut leave it too, which only a transform would hold: Berry's sidebar is
          // fixed in a box 0px high with overflow: hidden and z-index: 0.
          const within = (g) => g.rect.x >= c.rect.x - 0.5 && g.rect.y >= c.rect.y - 0.5 && g.rect.x + g.rect.width <= c.rect.x + c.rect.width + 0.5 && g.rect.y + g.rect.height <= c.rect.y + c.rect.height + 0.5;
          if (s.overflow !== 'visible' && s.transform === 'none') {
            c.childNodes = c.childNodes.filter((g) => {
              if (g.nodeType !== 1 || !g.el || getComputedStyle(g.el).position !== 'fixed' || within(g)) return true;
              lifted.push(g);
              lift(g);
              return false;
            });
          }
          lift(c);
        }
        // The body's overflow goes to the window when the root's is visible, and clips nothing: Lotus Docs' body, with
        // overflow-x: hidden, kept its fixed header (z-index 999) under the hero.
        else visit(c, clipped || (s && s.overflow !== 'visible' && !(c.el === document.body && getComputedStyle(document.documentElement).overflow === 'visible')));
        return [c];
      });
    };
    visit(ctx, false);
    // Its own children with a z-index are in its layers already, but still in the page's order: Vite's "Get Started"
    // has a ::before at z-index -2 and an ::after at -1, which painted over its label.
    if (!lifted.length && !ctx.childNodes.some((c) => zOf(c))) return;
    const byZ = (list) => list.map((c, i) => [c, i]).sort(([a, i], [b, j]) => zOf(a) - zOf(b) || i - j).map(([c]) => c);
    // Moving a box in the flow moves where Figma's auto layout puts it: shadcn/ui's sticky header (z-index 50) went
    // below the page under it, which moved up 64px. If the order in the flow would change, those with a z-index leave it.
    const flow = ctx.childNodes.filter(inFlow);
    const taken = [];
    if (byZ(ctx.childNodes).filter(inFlow).some((c, i) => c !== flow[i])) ctx.childNodes = ctx.childNodes.map((c) => (zOf(c) && inFlow(c) ? (taken.push(c), unflow(c, ctx)) : c));
    ctx.childNodes = byZ([...ctx.childNodes, ...taken, ...lifted]);
    // In that order now, a negative z-index says nothing more, and Figma painted it under the page's backgrounds when
    // the context's own z-index 0 was dropped (above): Vuetify's pictures (z-index -1) were missing.
    for (const c of ctx.childNodes) if (zOf(c) < 0) delete c.styles.zIndex;
  };

  try {
    // A page that writes a heading's HTML into its outline as text (Rspress's "On this page") wrote prepare()'s ::before
    // copies in too, as markup, when they went in. Take that out of the text before it's read.
    for (const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); w.nextNode(); ) {
      if (w.currentNode.data.includes('<figma-pseudo')) w.currentNode.data = w.currentNode.data.replace(/<figma-pseudo\b[^>]*>[\s\S]*?<\/figma-pseudo>/g, '');
    }
    const root = element(document.documentElement);
    // A box inside one set above to keep its lines says its own white-space, should Figma pass it down: its text,
    // not broken, still wraps.
    const own = (n, pre) => {
      if (n.nodeType !== 1) return;
      if (pre && !n.styles.whiteSpace && n.childNodes.some((c) => c.nodeType === 3 && c.lineCount > 1)) n.styles.whiteSpace = 'normal';
      for (const c of n.childNodes) own(c, n.styles.whiteSpace ? n.styles.whiteSpace === 'pre' : pre);
    };
    own(root, false);
    // Figma gives a grid's columns the widths the page did, and its letters can come out a hair wider, so a label in a
    // column as wide as itself wrapped: Read the Docs' field lists put each label and its colon in a grid of one row
    // ("Cont / act"). A grid of one row with text of its own is a row of boxes, so it becomes one, where text takes the
    // width it needs.
    const oneRow = (n) => {
      if (n.nodeType !== 1) return;
      const columns = n.styles.gridTemplateColumns?.split(' ') ?? [];
      const items = n.childNodes.filter((c) => c.nodeType !== 3 || c.text.trim());
      if (n.styles.display === 'grid' && items.some((c) => c.nodeType === 3 && c.lineCount <= 1) && items.length <= columns.length && items.every((c) => Math.abs(c.rect.y - items[0].rect.y) < 1)) {
        n.styles.display = 'flex';
        for (const k of ['gridTemplateColumns', 'gridTemplateRows', 'gridAutoFlow', 'gridAutoColumns', 'gridAutoRows']) delete n.styles[k];
      }
      n.childNodes.forEach(oneRow);
    };
    oneRow(root);
    // CSS clips no inline box and draws no underline in a transparent colour. Figma did both: Docsify's heading links,
    // which say overflow: clip, were cut at the width the page gave their text, a hair narrow in Figma's letters ("Quick
    // star"), and every sidebar link was underlined.
    const inline = (n) => {
      if (n.nodeType !== 1) return;
      if (n.el && getComputedStyle(n.el).display === 'inline') for (const k of ['overflow', 'overflowX', 'overflowY', 'textOverflow']) delete n.styles[k];
      if (n.styles.textDecorationLine && /^(transparent|rgba\(.*,\s*0\)|color\(.*\/\s*0\))$/.test(n.styles.textDecorationColor ?? '')) delete n.styles.textDecorationLine;
      n.childNodes.forEach(inline);
    };
    inline(root);
    // A first child's top margin that collapses through its box (nothing between their tops) is the box's, as CSS lays
    // it out. Left on the child, Figma laid the box out from its own top and lost the margin: Lotus Docs' hero, in a
    // display: table section, came out 48px high.
    const collapse = (n) => {
      if (n.nodeType !== 1) return;
      n.childNodes.forEach(collapse);
      const first = n.childNodes.find((c) => c.nodeType === 1 || c.text?.trim());
      const m = first?.nodeType === 1 && !/absolute|fixed/.test(first.styles.position ?? '') ? parseFloat(first.styles.marginTop) : 0;
      if (m > 0 && Math.abs(first.rect.y - n.rect.y) < 0.5 && !parseFloat(n.styles.paddingTop) && !parseFloat(n.styles.borderTopWidth)) {
        n.styles.marginTop = `${Math.max(parseFloat(n.styles.marginTop) || 0, m)}px`;
        first.styles.marginTop = '0px';
      }
    };
    collapse(root);
    // A positioned box paints over the boxes in the flow after it, and Figma paints in layer order: Spectrum's search
    // field drew over its magnifying glass (absolute, before the <input>). Move an absolute box up to the next positioned
    // sibling, past the ones in the flow, which it doesn't push about. z-indexed boxes are lift()'s.
    // Says whether anything in n is positioned, which paints with them in the page's order: a box in the flow holding
    // positioned boxes keeps the held ones before it too (Ant Design Pro's fixed background covered its whole page).
    const paintOrder = (n) => {
      if (n.nodeType !== 1) return false;
      const out = [];
      let held = [];
      let any = false;
      for (const c of n.childNodes) {
        const s = c.el && getComputedStyle(c.el);
        const placed = s && (s.position !== 'static' || c.styles.position === 'relative'); // a flex item with a z-index too (above)
        const positioned = placed && /^(auto|0)$/.test(s.zIndex);
        const inside = paintOrder(c);
        any ||= inside || placed;
        if (positioned && /absolute|fixed/.test(s.position)) held.push(c);
        else {
          if (positioned || inside) (out.push(...held), (held = []));
          out.push(c);
        }
      }
      n.childNodes = [...out, ...held];
      return any;
    };
    paintOrder(root);
    lift(root);
    // A flex item laid over the one before it by a negative margin as big as itself takes no room, and Figma's auto
    // layout, which has no negative margins, put it after its sibling, out of the box: Vuetify's images hold their
    // content that way, and the title over every card's photo was gone. Place it where it is.
    const overlays = (n) => {
      if (n.nodeType !== 1) return;
      if (/flex/.test(n.styles.display ?? '')) {
        const column = /^column/.test(n.styles.flexDirection ?? '');
        for (const c of n.childNodes) {
          if (c.nodeType !== 1 || /absolute|fixed/.test(c.styles.position ?? '')) continue;
          const [a, b, size] = column ? ['marginTop', 'marginBottom', c.rect.height] : ['marginLeft', 'marginRight', c.rect.width];
          const margin = (parseFloat(c.styles[a]) || 0) + (parseFloat(c.styles[b]) || 0);
          if (margin < 0 && size + margin <= 0.5) (unflow(c, n), (n.styles.position ??= 'relative'));
        }
      }
      n.childNodes.forEach(overlays);
    };
    overlays(root);
    // The page ends at the window's edges; Figma's frame grew to fit what hangs past them (IKEA's drawers: 1816px wide).
    // Figma's import makes the frame clip only when the body clips too.
    const body = root.childNodes.find((c) => c.tag === 'BODY');
    for (const n of [root, body]) if (n) Object.assign(n.styles, { overflow: 'hidden', overflowX: 'hidden', overflowY: 'hidden' });
    // The body's background paints the whole page, under everything, when the root has none of its own. As the body's
    // fill it covered the boxes lift() put under the body (Rspress's hero gradient, z-index -1), so it goes on the root.
    const background = (n) => Object.keys(n.styles).filter((k) => k.startsWith('background'));
    if (body && !background(root).length) for (const k of background(body)) [root.styles[k]] = [body.styles[k], delete body.styles[k]];
    // A body that starts below the page's top clipped the fixed boxes above it: React Spectrum's, at 48px under its
    // fixed header, lost the header and the top of its fixed sidebar. It reaches the top, padded down by as much.
    if (body && body.rect.y > 0.5) {
      Object.assign(body.styles, { paddingTop: `${(parseFloat(body.styles.paddingTop) || 0) + body.rect.y}px`, marginTop: '0px' });
      body.rect = { ...body.rect, y: 0, height: body.rect.height + body.rect.y };
      body.styles.height = `${body.rect.height}px`;
    }
    // A body as tall as the window (height: 100%), with the page running on past it, clipped everything below the
    // window's height (Ant Design Pro, Tabler), so it reaches the page's foot.
    if (body && body.rect.y + body.rect.height < page.height) {
      body.rect.height = page.height - body.rect.y;
      Object.assign(body.styles, { height: `${body.rect.height}px`, minHeight: '0px', maxHeight: 'none' });
    }
    await Promise.all(pending);
    // A background picture at its own size (background-size: auto) took the size of the PNG an SVG was drawn to, many
    // times its own, so only its middle showed: Docsify's callout star, an outline 16px wide, drawn at 256, left the
    // circle empty. It's given its size.
    const ownSize = (n) => {
      const url = /^url\("((?:[^"\\]|\\.)*)"\)$/.exec(n.styles?.backgroundImage ?? '')?.[1];
      if (drawnFrom[url] && /^(auto|auto auto)?$/.test(n.styles.backgroundSize ?? '')) n.styles.backgroundSize = drawnFrom[url].map((v) => `${v}px`).join(' ');
      n.childNodes?.forEach(ownSize);
    };
    ownSize(root);
    const view = { x: 0, y: 0, width: innerWidth, height: innerHeight };
    const whole = { x: 0, y: 0, ...page };
    Object.assign(root.styles, { height: `${page.height}px`, overflow: 'hidden' }); // the page, clipped
    root.rect = { ...whole };
    const doc = { documentTitle: title, root, documentRect: whole, viewportRect: view, devicePixelRatio, version: 2, assets, fonts };
    Object.defineProperty(doc, 'count', { value: next, writable: true }); // elements and text runs, for the extension's message
    Object.defineProperty(doc, 'unfetched', { value: unfetched });
    Object.defineProperty(doc, 'components', { value: components, writable: true }); // both recounted by crop()
    return doc;
  } finally {
    blank.remove();
  }
}

// Only the element the reader picked and what's inside it, moved to the frame's top left: the extension's "Copy part of
// the page". Boxes lift() moved out of it, to paint in the page's order, come back into it, last. The page's own
// background stays, on the frame.
export function crop(doc, el) {
  let part;
  const lifted = [];
  const walk = (n) => {
    for (const c of n.childNodes ?? []) {
      if (c.el === el) part = c;
      else if (c.el && el.contains(c.el)) lifted.push(c);
      else walk(c);
    }
  };
  walk(doc.root);
  if (!part) throw new Error("The part you picked isn't drawn on the page, so there was nothing to copy. Try a box around it.");
  part.childNodes.push(...lifted);
  const { x, y, width, height } = part.rect;
  const shift = (n) => {
    if (n.rect) n.rect = { ...n.rect, x: n.rect.x - x, y: n.rect.y - y };
    if (n.rect?.quad) n.rect.quad = Object.fromEntries(Object.entries(n.rect.quad).map(([k, p]) => [k, { ...p, x: p.x - x, y: p.y - y }]));
    n.childNodes?.forEach(shift);
  };
  shift(part);
  // The message and the count are about the part, not the whole page.
  [doc.count, doc.components] = [0, 0];
  (function tally(n) {
    doc.count++;
    if (n.figmaComponentMetadata) doc.components++;
    n.childNodes?.forEach(tally);
  })(part);
  const box = { x: 0, y: 0, width, height };
  const body = doc.root.childNodes.find((c) => c.tag === 'BODY');
  const around = body && body !== part; // the body itself picked (↑ up to it) stays as it is
  if (around) Object.assign(body, { rect: { ...box }, childNodes: [part] });
  // Figma lays the frame out from these styles, not the boxes: the page's size, padding and the part's margins would put
  // it where it was on the page (a body that centres it with flex and auto margins, Storybook's, came out off the frame).
  if (around) Object.assign(body.styles, { width: `${width}px`, height: `${height}px`, minHeight: '0px', paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px' });
  for (const side of ['Top', 'Right', 'Bottom', 'Left']) delete part.styles?.[`margin${side}`];
  Object.assign(doc.root, { rect: { ...box }, childNodes: [body ?? part] });
  Object.assign(doc.root.styles, { width: `${width}px`, height: `${height}px` });
  return Object.assign(doc, { documentRect: { ...box }, viewportRect: { ...box } });
}

// The clipboard HTML Figma's capture writes: its metadata, then the snapshot, each base64 in a comment. Figma swaps tagged
// components for library instances only for the sources its remote config lists, which is Figma Make's own ("make-local",
// checked 13 Nov 2026), so a page with tags says it's that.
export const snapshotHtml = (doc) =>
  `<meta charset="utf-8"><span data-metadata="<!--(figmeta)${base64(JSON.stringify({ dataType: 'h2d', source: doc.components ? 'make-local' : 'mcp', capturedAtIso: new Date().toISOString() }))}(/figmeta)-->"></span>` +
  `<span data-h2d="<!--(figh2d)${base64(JSON.stringify(doc))}(/figh2d)-->"></span>`;
