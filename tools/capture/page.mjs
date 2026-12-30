// The capture's page side: everything that runs inside the page being captured. capture.mjs injects it as a bundle and
// calls each step through page.evaluate; the extension (extension/) runs the same bundle in the tab, so a fix lands in both.
// Each step's comment says why it's needed. Steps run in the order capture() calls them.
import { createFigmaConverter, createFontsourceLoader } from '@figit/dom-to-figma';
import { composeClipboardHtml, encodeFigmaData } from '@figit/fig-kiwi';
import { recognise, linked } from './components.mjs';
import { create as fontkitCreate } from 'fontkit';
import { fontSrc } from './fonts.mjs';

// A file the page uses, refused if it isn't there (a 404 sent an HTML error page as a picture) or doesn't finish in 15
// seconds (a live MJPEG stream never does, and held the copy until it timed out with the page rewritten).
export const fetchFile = (url, init = {}) => fetch(url, { signal: AbortSignal.timeout(15000), ...init }).then((r) => (r.ok ? r : Promise.reject(new Error(`${r.status} ${url}`))));

// Whether a picture the page asks the network for can be drawn. One that never finishes loading would be waited for until
// the extension gave up on the whole copy, after 3 minutes.
const decoded = (img) => Promise.race([img.decode().then(() => true, () => false), new Promise((r) => setTimeout(r, 5000, false))]);

// Every element in the body, and inside web components (open shadow roots) too, which document.querySelectorAll
// doesn't reach: MDN's menus, search and examples are web components, and missed every fix below.
export const OWN_TAGS = ['figma-pseudo', 'figma-symbol', 'figma-input'];

const everyElement = (root = document.body) => {
  const out = [];
  for (const el of root.querySelectorAll('*')) out.push(el, ...(el.shadowRoot ? everyElement(el.shadowRoot) : []));
  return out;
};

// Steps can scroll the page to reach a button. The converter lays every panel out from its top, so show it from the
// top: Loxo's People page scrolled past its Onboarding banner, and the layers had the banner the screenshot didn't.
// And from its left: a marketing site parked its carousel mid-track, and the layers started at the first card.
export const scrollToTop = (within) => {
  const root = within ? document.querySelector(within) : document.documentElement;
  if (!within) scrollTo(0, 0);
  for (const el of root ? [root, ...everyElement(root)] : []) if (el.scrollTop || el.scrollLeft) el.scrollTo({ top: 0, left: 0, behavior: 'instant' }); // not glided there by scroll-behavior: smooth
};

// How much more the page, or the box `within` names, would need to show without scrolling: the most any panel scrolls.
export const overflow = (within) => {
  const root = within ? document.querySelector(within) : document.documentElement;
  if (!root) return 0;
  return Math.max(within ? 0 : document.documentElement.scrollHeight - innerHeight, panelOverflow(root));
};

// The most any panel inside `root` scrolls, leaving out the page's own scroll. Each caller grows the window by that and
// gives up when it doesn't help. So once a panel has grown with the window, panels that didn't are left out: a list in a
// fixed 600px box that scrolls 130,000px (Angular Material's virtual scroll) undid growing the page's own panel.
const panelHeights = new WeakMap();
export const panelOverflow = (root = document.documentElement) => {
  const panels = [];
  for (const el of [root, ...everyElement(root)]) { // panels inside web components too
    if (el === document.documentElement || el === document.scrollingElement) continue;
    const style = getComputedStyle(el);
    // A closed menu can be a 0px, hidden box that still reports its contents' scrollHeight.
    if (el.clientHeight && style.visibility !== 'hidden' && /auto|scroll/.test(style.overflowY)) panels.push(el);
  }
  const grown = new Set(panels.filter((el) => panelHeights.has(el) && panelHeights.get(el) !== el.clientHeight));
  for (const el of panels) panelHeights.set(el, el.clientHeight);
  // And a panel inside one that still scrolls is left out until that one is shown whole: counted from the start, the
  // virtual list grew Angular Material's window to the 20,000px most, 3,700px past the page's end.
  const over = new Set(panels.filter((el) => el.scrollHeight - el.clientHeight > 2));
  const up = (el) => el.parentElement ?? el.parentNode?.host ?? null;
  const inner = (el) => { for (let a = up(el); a; a = up(a)) if (over.has(a)) return true; return false; };
  return Math.max(0, ...panels.filter((el) => (!grown.size || grown.has(el)) && !inner(el)).map((el) => el.scrollHeight - el.clientHeight));
};

// Material icons are words ("add_circle") that the icon font draws as a picture. Figma doesn't have the font, so it would
// show the word. Mark each icon with the glyph it needs, for iconGlyphs (fonts.mjs) to draw, and placeIcons to swap in.
export const findIcons = (pattern) => {
  const keys = new Set();
  for (const el of everyElement()) {
    const style = getComputedStyle(el);
    const name = el.textContent.trim();
    if (el.children.length || !name || style.display === 'none' || !new RegExp(pattern, 'i').test(style.fontFamily)) continue; // not a web component's <style>; in any case, as CSS reads font names (Lotus Docs names its "material symbols outlined")
    const family = style.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    el.dataset.icon = name;
    el.dataset.iconKey = [family, /"FILL" 1/.test(style.fontVariationSettings) ? 1 : 0, name].join('|');
    keys.add(el.dataset.iconKey);
  }
  // Font Awesome draws each icon as a ::before holding one private-use character (Loxo's <i class="fa-solid">).
  // The converter has no glyph for it and drew the first letter on the page instead: a "J" for each icon. So do other
  // icon fonts (Bootstrap Icons on AdminLTE), which Figma doesn't have either, so any ::before of one private-use
  // character counts. In an ::after, or beside text or other boxes, the glyph goes in the pseudo-element's copy
  // (prepare), laid out with what's beside it: drawn over the whole box, PyData's breadcrumb arrows landed mid-word.
  for (const el of everyElement()) {
    for (const which of ['before', 'after']) {
      const pseudo = getComputedStyle(el, `::${which}`);
      const char = /^"(.)"( \/ ".*")?$/u.exec(pseudo.content)?.[1]; // with alt text too: "\f007" / ""
      if (!char || pseudo.display === 'none' || !(/Font ?Awesome/.test(pseudo.fontFamily) || /[\uE000-\uF8FF\u{F0000}-\u{10FFFD}]/u.test(char))) continue;
      const family = pseudo.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      const key = ['fa', family, pseudo.fontWeight, char.codePointAt(0)].join('|');
      keys.add(key);
      if (which === 'after' || el.children.length || el.textContent.trim()) {
        el.dataset[which === 'before' ? 'iconBefore' : 'iconAfter'] = key;
        continue;
      }
      el.dataset.icon = [...el.classList].find((c) => /^fa-/.test(c) && !/^fa-(solid|regular|light|thin|duotone|brands|sharp|fw|2?xs|sm|lg|2?xl|\dx)$/.test(c)) ?? [...el.classList].findLast((c) => c.includes('-')) ?? 'fa';
      el.dataset.iconPseudo = '';
      el.dataset.iconKey = key;
    }
  }
  // A font the page carries in its CSS as a data: URL never comes over the network (Google's own UI icons).
  const embedded = [];
  const files = {}; // each family's font file, for two files that call themselves the same family

  for (const sheet of document.styleSheets) {
    let rules = [];
    try {
      rules = [...sheet.cssRules];
    } catch {} // another site's stylesheet
    for (const rule of rules) {
      const familyName = rule instanceof CSSFontFaceRule && rule.style.fontFamily.replace(/["']/g, '');
      const data = familyName && new RegExp(pattern, 'i').test(familyName) && /url\("?data:[^,]*;base64,([^")]+)/.exec(rule.style.getPropertyValue('src'))?.[1];
      if (data) embedded.push({ familyName, data });
      const src = familyName && fontSrc(rule.style.getPropertyValue('src'));
      if (src && !src.startsWith('data:')) files[familyName] = new URL(src, rule.parentStyleSheet.href ?? document.baseURI).href;
    }
  }
  return { wanted: [...keys], embedded, files };
};

// Swap each icon findIcons marked for its glyph. Returns the icons it couldn't draw.
export const placeIcons = (glyphs) => {
  const missing = new Set();
  // For a pseudo-element's copy (prepare): the glyph in the middle of it, over its character, which stays for its size.
  for (const el of everyElement()) {
    for (const which of ['before', 'after']) {
      const key = el.dataset?.[`icon${which === 'before' ? 'Before' : 'After'}`];
      if (!key) continue;
      const glyph = glyphs[key];
      if (!glyph) {
        missing.add('fa');
        continue;
      }
      const { fontSize, color } = getComputedStyle(el, `::${which}`);
      const [w, h] = [glyph.advance, glyph.ascent - glyph.descent].map((u) => (u * parseFloat(fontSize)) / glyph.em);
      el.dataset[`icon${which === 'before' ? 'Before' : 'After'}Svg`] = `<svg viewBox="0 ${-glyph.ascent} ${glyph.advance} ${glyph.ascent - glyph.descent}" width="${w}" height="${h}" style="position:absolute;left:50%;top:50%;width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px">${glyph.paths.map((p) => `<path fill="${color}" d="${p.d}"/>`).join('')}</svg>`;
    }
  }
  for (const el of everyElement().filter((e) => e.dataset?.iconKey)) { // in shadow roots too (Material Web's top bar)
    const glyph = glyphs[el.dataset.iconKey];
    if (!glyph) {
      missing.add(el.dataset.icon);
      continue;
    }
    if ('iconPseudo' in el.dataset) {
      // Laid over the ::before, which stays for its size, where CSS puts the glyph: its em box centred in the line.
      // prepare() doesn't copy that ::before, so the converter never sees the character.
      const { fontSize, color } = getComputedStyle(el, '::before');
      const box = el.getBoundingClientRect();
      const [w, h] = [glyph.advance, glyph.ascent - glyph.descent].map((u) => (u * parseFloat(fontSize)) / glyph.em);
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      // Its size in its style too, over the page's own rules for an <svg> there: Buefy's theme switcher drew each at half size.
      el.insertAdjacentHTML('beforeend', `<svg viewBox="0 ${-glyph.ascent} ${glyph.advance} ${glyph.ascent - glyph.descent}" width="${w}" height="${h}" style="position:absolute;left:${(box.width - w) / 2}px;top:${(box.height - h) / 2}px;width:${w}px;height:${h}px">${glyph.paths.map((p) => `<path fill="${color}" d="${p.d}"/>`).join('')}</svg>`);
      continue;
    }
    if (el instanceof SVGElement) {
      // An SVG <text> in an icon font (Loxo's <text class="material-icons">search</text>) can't hold an <svg>, so
      // that drew nothing. Draw the glyph beside it, its em box standing on the text's baseline.
      const size = parseFloat(getComputedStyle(el).fontSize);
      const [x, y] = ['x', 'y'].map((a) => parseFloat(el.getAttribute(a)) || 0);
      const fill = getComputedStyle(el).fill;
      el.insertAdjacentHTML('afterend', `<g transform="translate(${x} ${y - size}) scale(${size / glyph.em})">${glyph.paths.map((p) => `<path fill="${p.color ?? fill}" d="${p.d}"/>`).join('')}</g>`);
      el.textContent = '';
      continue;
    }
    const { fontSize, color, backgroundImage, backgroundClip } = getComputedStyle(el);
    // An icon painted with background-clip: text has a transparent colour and a gradient behind it (the
    // app's AI sparkle), so the SVG would draw nothing. Draw it opaque and mark the gradient for capture() to paint.
    const clip = backgroundClip === 'text' && /^(linear|radial|conic)-gradient\(/.test(backgroundImage) ? backgroundImage.replace(/"/g, '&quot;') : '';
    // A colour's transparency is split out later, with every other SVG's (see prepare).
    const paths = glyph.paths.map((p) => (clip ? `<path fill="#000" data-text-gradient="${clip}" d="${p.d}"/>` : `<path fill="${p.color ?? color}" d="${p.d}"/>`)).join('');
    el.innerHTML = `<svg viewBox="0 0 ${glyph.em} ${glyph.em}" width="${fontSize}" height="${fontSize}" style="display:block;width:${fontSize};height:${fontSize}">${paths}</svg>`;
  }
  return [...missing];
};

// What a ::before or ::after built from CSS counters says ("2.1 ", "IV. "), which the page's styles don't tell: Chrome
// gives back content as written, counter(step). Worked out once, for the whole page, as CSS does: a counter-reset starts
// a counter for the element's siblings after it and what they hold; a nested one hides it inside (Just the Docs' and
// Eleventy's numbered lists came out without their numbers).
let counted; // reset by each prepare()
const countersOf = (el, which) => {
  if (!counted) {
    counted = new Map();
    const stacks = new Map(); // a counter's name: its open instances, outermost first, each with the parent it's scoped to
    const pairs = (value, by) => [...value.matchAll(/([A-Za-z_][\w-]*)(?:\s+(-?\d+))?/g)].filter(([, name]) => name !== 'none').map(([, name, n]) => [name, n === undefined ? by : +n]);
    const stack = (name) => stacks.get(name) ?? stacks.set(name, []).get(name);
    const apply = (s, parent, listItem) => {
      for (const [name, n] of pairs(s.counterReset, 0)) {
        const open = stack(name);
        if (open.at(-1)?.parent === parent) open.pop(); // a sibling's, which this one replaces
        open.push({ value: n, parent });
      }
      const top = (name) => { const open = stack(name); if (!open.length) open.push({ value: 0, parent }); return open.at(-1); };
      for (const [name, n] of pairs(s.counterSet, 0)) top(name).value = n; // reset, set, then increment, as CSS does
      const increments = pairs(s.counterIncrement, 1);
      if (listItem && !increments.some(([name]) => name === 'list-item')) increments.push(['list-item', 1]);
      for (const [name, n] of increments) top(name).value += n;
    };
    const format = (n, style) => {
      const letters = (n, a) => { let out = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(a + ((n - 1) % 26)) + out; return out; };
      const roman = (n) => [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].reduce((out, [v, r]) => { for (; n >= v; n -= v) out += r; return out; }, '');
      if (style === 'none') return '';
      if (/^(disc|circle|square)$/.test(style)) return { disc: '•', circle: '◦', square: '▪' }[style];
      if (n > 0 && /^lower-(alpha|latin)$/.test(style)) return letters(n, 97);
      if (n > 0 && /^upper-(alpha|latin)$/.test(style)) return letters(n, 65);
      if (n > 0 && n < 4000 && /^(lower|upper)-roman$/.test(style)) return style === 'lower-roman' ? roman(n).toLowerCase() : roman(n);
      return style === 'decimal-leading-zero' && n >= 0 && n < 10 ? `0${n}` : String(n);
    };
    const say = (e, content) => content.replace(/"((?:[^"\\]|\\.)*)"|counters\(\s*([\w-]+)\s*,\s*"((?:[^"\\]|\\.)*)"\s*(?:,\s*([\w-]+)\s*)?\)|counter\(\s*([\w-]+)\s*(?:,\s*([\w-]+)\s*)?\)|attr\(\s*([\w-]+)\s*\)|(?:no-)?(?:open|close)-quote|\s+/g,
      (_, text, names, sep, namesStyle, name, nameStyle, attr) => (text !== undefined ? text.replace(/\\(.)/g, '$1') : names ? (stack(names).length ? stack(names) : [{ value: 0 }]).map((c) => format(c.value, namesStyle ?? 'decimal')).join(sep.replace(/\\(.)/g, '$1')) : name ? format(stack(name).at(-1)?.value ?? 0, nameStyle ?? 'decimal') : attr ? (e.getAttribute(attr) ?? '') : ''));
    const walk = (e) => {
      const s = getComputedStyle(e);
      if (s.display === 'none') return;
      apply(s, e.parentElement, s.display === 'list-item');
      const said = {};
      const pseudo = (w) => {
        const p = getComputedStyle(e, `::${w}`);
        if (p.content === 'none' || p.content === 'normal' || p.display === 'none') return;
        apply(p, e, p.display === 'list-item');
        if (/counters?\(/.test(p.content)) said[w] = say(e, p.content.replace(/\s+\/\s+(?=[^)]*$).*$/, ''));
      };
      pseudo('before');
      for (const c of e.children) walk(c);
      pseudo('after');
      if (Object.keys(said).length) counted.set(e, said);
      for (const open of stacks.values()) while (open.at(-1)?.parent === e) open.pop(); // scopes this element held end with it
    };
    walk(document.documentElement);
  }
  return counted.get(el)?.[which];
};

// Rewrite what the converter can't read into what it can, without changing how the page looks:
// - ::before and ::after become real elements with the same styles. If a copy moves anything, it's put back.
// - The converter ignores masks. A mask made of one linear or conic gradient, such as a fade at the end of a
//   table cell, is marked so it can be redrawn as a Figma mask layer. The gradient-border trick (a gradient
//   masked down to its padding) becomes a stroke. Other masked decorations are skipped, since the converter
//   would paint the whole box.
// - Text fields show what's typed in them, or their placeholder in the placeholder's colour. A placeholder that
//   types itself out is shown whole on purpose (see capture()).
// - Fonts, SVG, list markers, canvases and more, each explained where it's done.
// Returns the pseudo-elements left out because copying them moved something.
export const prepare = async ([fontNames, locale]) => {
  // Our own tags are custom-element names, which a page's ":not(:defined) { opacity: 0 }" hid, with what's in them:
  // Shoelace's list bullets and emoji. Defined, they show. The extension's world has no registry: its worker does this.
  for (const tag of OWN_TAGS) if (globalThis.customElements && !customElements.get(tag)) customElements.define(tag, class extends HTMLElement {});
  // React puts an empty comment between a bold run and the text after it ("<b>X.</b> <!-- -->See all…"). The
  // converter splits text that starts mid-line only when the node before it shares the line, and a comment shares
  // none, so the rest of the sentence was drawn from the line's start, over the bold run.
  const comments = [];
  for (const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT); walker.nextNode(); ) comments.push(walker.currentNode);
  comments.forEach((c) => c.remove());
  // Figma has no balanced wrapping (text-wrap: balance or pretty), so a heading broke as late as each line allowed:
  // "Have questions? Find / answers". Narrowed to its widest line, the box breaks there anyway. Kept only if no line moves.
  for (const el of everyElement()) {
    if (!/balance|pretty/.test(getComputedStyle(el).textWrapStyle) || !el.textContent.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = () => {
      const byTop = {};
      for (const r of range.getClientRects()) if (r.width) (byTop[Math.round(r.top)] ??= []).push(r);
      return Object.values(byTop).map((rs) => [Math.min(...rs.map((r) => r.left)), Math.max(...rs.map((r) => r.right))]);
    };
    const was = lines();
    if (was.length < 2) continue;
    const css = el.style.cssText;
    const align = getComputedStyle(el).textAlign;
    const widest = Math.max(...was.map(([l, r]) => r - l));
    // With room over, as Figma's text measures a hair wider and a box only as wide as its widest line broke that line
    // (Vercel's "Build agents on / infrastructure that / thinks like them"); with 1px over if the room moves a line.
    const moved = () => {
      const now = lines();
      return now.length !== was.length || now.some(([l, r], i) => Math.abs(l - was[i][0]) > 0.5 || Math.abs(r - was[i][1]) > 0.5);
    };
    for (const width of [Math.ceil(widest + Math.max(8, widest * 0.05)), Math.ceil(widest) + 1]) {
      el.style.cssText = css;
      el.style.maxWidth = `${width}px`;
      if (/center|right|end/.test(align)) el.style.marginLeft = 'auto';
      if (/center/.test(align)) el.style.marginRight = 'auto';
      if (!moved()) break;
      el.style.cssText = css;
    }
  }
  // A run that shares its first or last line with the run beside it, and wraps, can't be one layer: Figma starts each
  // line of a layer at its left edge, or centres each line alone. The converter splits a run that starts mid-line, but
  // not one it draws as a frame (gradient text, background-clip: text), nor one that ends mid-line, so on a marketing
  // site's phone layout "matching" was centred over "Let the". Give each line of such a run a box of its own, broken
  // where the browser broke it: a copy of its span, or a plain span. Undone if any line moves.
  {
    const range = document.createRange();
    const rects = (node) => (range.selectNodeContents(node), [...range.getClientRects()].filter((r) => r.width > 1));
    const sameLine = (a, b) => a && b && a.top < b.top + b.height / 2 && b.top + b.height / 2 < a.bottom;
    const neighbour = (node, way) => {
      let n = node[way];
      while (n?.nodeType === Node.TEXT_NODE && !n.data.trim()) n = n[way];
      return n?.nodeType === Node.TEXT_NODE || n?.nodeType === Node.ELEMENT_NODE ? n : null;
    };
    const runs = [];
    for (const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); walker.nextNode(); ) if (walker.currentNode.data.trim()) runs.push(walker.currentNode);
    for (const text of runs) {
      const parent = text.parentElement;
      if (!(parent instanceof HTMLElement) || /flex|grid/.test(getComputedStyle(parent).display)) continue;
      const ps = getComputedStyle(parent);
      const own = ps.display === 'inline' && parent.childNodes.length === 1 && !['Left', 'Right'].some((d) => parseFloat(ps[`padding${d}`]) || parseFloat(ps[`margin${d}`]) || parseFloat(ps[`border${d}Width`]));
      const box = own ? parent : text;
      const all = rects(text);
      if (new Set(all.map((r) => Math.round(r.top))).size < 2) continue;
      const [before, after] = [neighbour(box, 'previousSibling'), neighbour(box, 'nextSibling')];
      if (!(sameLine(before && rects(before).at(-1), all[0]) || sameLine(after && rects(after)[0], all.at(-1)))) continue;
      const at = (i) => (range.setStart(text, i), range.setEnd(text, i + 1), range.getBoundingClientRect());
      const starts = [];
      let top = null;
      for (let i = 0; i < text.length; i++) {
        const r = at(i);
        if (!r.width && !r.height) continue;
        if (top !== null && Math.abs(r.top - top) > r.height / 2) starts.push(i);
        top = r.top;
      }
      if (!starts.length) continue;
      const lines = [0, ...starts].map((i) => at(i));
      const whole = text.data;
      const pieces = [text];
      for (const [n, i] of starts.entries()) pieces.push(pieces.at(-1).splitText(i - (n ? starts[n - 1] : 0)));
      const boxes = pieces.map((piece, n) => {
        if (own && !n) return parent;
        const wrap = own ? parent.cloneNode(false) : document.createElement('span');
        if (own) (n === 1 ? parent : pieces[n - 1].parentElement).after(wrap);
        else piece.before(wrap);
        wrap.append(piece);
        return wrap;
      });
      if (boxes.some((b, n) => { const r = rects(b)[0]; return !r || Math.abs(r.left - lines[n].left) > 0.5 || Math.abs(r.top - lines[n].top) > 0.5; })) {
        if (own) boxes.slice(1).forEach((b) => b.remove());
        else boxes.forEach((b) => b.replaceWith(...b.childNodes));
        for (const piece of pieces.slice(1)) piece.remove();
        text.data = whole;
      }
    }
    // A one-line run beside gradient text joined the block's other text in one layer, laid out without the gradient
    // text, which the converter draws apart: Buefy's centred "for" landed over "Vue 3". In an inline-block of its own,
    // which Figma places where the page has it, it stays apart too. Undone if it moves.
    const drawnApart = (n) => n?.nodeType === Node.ELEMENT_NODE && getComputedStyle(n).backgroundClip === 'text';
    for (const text of runs) {
      const parent = text.parentElement;
      if (!text.isConnected || !(parent instanceof HTMLElement) || /flex|grid/.test(getComputedStyle(parent).display)) continue;
      if (!drawnApart(neighbour(text, 'previousSibling')) && !drawnApart(neighbour(text, 'nextSibling'))) continue;
      if (new Set(rects(text).map((r) => Math.round(r.top))).size !== 1) continue;
      const was = rects(text)[0];
      const wrap = document.createElement('span');
      text.before(wrap);
      wrap.append(text);
      // As wide as the run was, space and all, which an inline-block drops at its end.
      Object.assign(wrap.style, { display: 'inline-block', whiteSpace: 'nowrap', width: `${was.width}px`, textAlign: 'left', textIndent: '0' });
      const now = rects(text)[0];
      if (!now || Math.abs(now.left - was.left) > 0.5 || Math.abs(now.top - was.top) > 0.5) wrap.replaceWith(text);
    }
  }
  // A mask whose gradients are opaque all the way hides nothing, e.g. MUI Skeleton's wave variant uses
  // radial-gradient(white, black) to make Safari clip its rounded corners. That's no mask, not one to skip.
  const opaque = (style) =>
    cssSplit(style.maskImage).every((l) => /gradient\(/.test(l) && !cssSplit(l.slice(l.indexOf('(') + 1, -1)).some((a) => a.includes(')') && cssAlpha(a) < 1));
  const masked = (style) => style.maskImage !== 'none' && !opaque(style);
  const ring = (style) =>
    style.maskImage !== 'none' && /exclude|xor/.test(`${style.maskComposite} ${style.webkitMaskComposite}`) ? parseFloat(style.paddingTop) : 0;
  // CSS separates mask layers with commas, and the parts of each gradient too. Kept on window for capture().
  const cssSplit = (list) => {
    const parts = [''];
    let depth = 0;
    for (const c of list) {
      if (c === ',' && !depth) parts.push('');
      else parts[parts.length - 1] += c;
      depth += c === '(' ? 1 : c === ')' ? -1 : 0;
    }
    return parts.map((p) => p.trim());
  };
  const cssAlpha = (color) => +(/rgba\(.*,\s*([\d.]+)\)/.exec(color)?.[1] ?? /\/\s*([\d.]+)\)/.exec(color)?.[1] ?? 1);
  Object.assign(window, { cssSplit, cssAlpha });
  // The one mask layer that hides anything, if Figma can draw it. The solid layers are the gradient-border trick.
  const fade = (style) => {
    const layers = cssSplit(style.maskImage).filter((l) => cssSplit(l.slice(l.indexOf('(') + 1, -1)).some((a) => a.includes(')') && cssAlpha(a) < 1));
    return layers.length === 1 && /^(linear|conic)-gradient\(/.test(layers[0]) ? layers[0] : '';
  };

  // The converter draws each text layer in the first family font-family lists, fetched from Google Fonts by that
  // name, and falls back to Inter's glyphs under the same name. Pages list families it can't fetch: generic ones
  // (Wikipedia's sans-serif, which Chrome draws as Helvetica), system fonts (Arial) and private names (next/font
  // loads IBM Plex Mono as "plexMono"). Inter is wider than most, so lines re-wrapped over the next one. Put the
  // font Chrome drew first, by a name Google Fonts and Figma have: the family named inside its file, or a Google
  // font with the same widths. Chrome skips a first family that isn't installed, so nothing moves.
  const SAME_WIDTHS = { 'sans-serif': 'Arimo', helvetica: 'Arimo', arial: 'Arimo', serif: 'Tinos', times: 'Tinos', 'times new roman': 'Tinos', georgia: 'Gelasio', monospace: 'Cousine', courier: 'Cousine', 'courier new': 'Cousine' };
  const realNames = {};
  for (const sheet of document.styleSheets) {
    let rules = [];
    try {
      rules = [...sheet.cssRules];
    } catch {} // another site's stylesheet
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const alias = rule.style.fontFamily.replace(/["']/g, '');
      const file = fontSrc(rule.style.getPropertyValue('src'))?.split('/').pop();
      // Google Fonts names a weight it cuts from a variable font after the font's default instance: the apps' Fira
      // Code 400 is "Fira Code Light", which Figma lacks, so it drew a stand-in with gaps between the letters. And
      // Fontsource's variable Source Sans 3, which a page calls "Source Sans 3 Variable", is "Source Sans 3 ExtraLight"
      // inside (AdminLTE's text all came out in a missing font). The family is the name without the weight.
      const name = fontNames[file]?.replace(/ Variable$/, '').replace(/ (Thin|ExtraLight|Light|Regular|Medium|SemiBold|Bold|ExtraBold|Black)$/i, '');
      // A family split into a file per weight has names like "IBM Plex Mono Medm", so take the shortest.
      if (name && name !== alias && !(realNames[alias.toLowerCase()]?.length <= name.length)) realNames[alias.toLowerCase()] = name;
    }
  }
  const measure = document.createElement('canvas').getContext('2d');
  // A web font the page loaded counts, in whatever weights it loaded: measuring in the default weight missed Read the
  // Docs' Roboto Slab, loaded only in bold, so its headings were put in Gelasio, Georgia's stand-in.
  const loaded = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/^["']|["']$/g, '').toLowerCase()));
  const installed = (family) =>
    loaded.has(family.toLowerCase()) ||
    ['monospace', 'serif'].some((base) => {
      measure.font = `72px ${base}`;
      const without = measure.measureText('mmmmmmmmmmlli').width;
      measure.font = `72px "${family}", ${base}`;
      return measure.measureText('mmmmmmmmmmlli').width !== without;
    });
  const drawnIn = new Map(); // font-family list -> the name to put first
  // Chrome sets bare `monospace` at 13px where the size comes from the default (Primer's <code>); with a family put
  // before it, the same text is 16px. Keep each element's size as it was.
  const elements = everyElement();
  const sizes = elements.map((el) => getComputedStyle(el).fontSize);
  for (const el of elements) {
    const { fontFamily } = getComputedStyle(el);
    if (!drawnIn.has(fontFamily)) {
      const families = cssSplit(fontFamily).map((f) => f.replace(/^["']|["']$/g, ''));
      const family = families.find((f) => /^(sans-serif|serif|monospace)$/i.test(f) || installed(f));
      // Or the one drawn, when the page names first a font it hasn't got: Figma may have that one, and would draw the
      // text in a font the page never showed.
      const later = family !== families[0] && !/^(sans-serif|serif|monospace)$/i.test(family ?? '') ? family : undefined;
      drawnIn.set(fontFamily, family && (realNames[family.toLowerCase()] ?? SAME_WIDTHS[family.toLowerCase()] ?? later));
    }
    const alias = drawnIn.get(fontFamily);
    if (alias && !fontFamily.startsWith(`"${alias}"`)) el.style.fontFamily = `"${alias}", ${fontFamily}`;
  }
  elements.forEach((el, i) => getComputedStyle(el).fontSize !== sizes[i] && el.style.setProperty('font-size', sizes[i], 'important'));
  // The converter takes each font's Latin subset from Fontsource, which has no → ← ✓ ▸ ⏱ ⌘, and drew glyph 0 for
  // them: "R" for ←, nothing for → (oral-instructor 4-add-students). Chrome draws them from a fallback font. Give each
  // run of the symbol blocks a family that has it, whose own subset fontLoader fetches: Noto Sans Symbols for the
  // characters in NOTO_SYMBOLS, Noto Sans Symbols 2 for those in NOTO_SYMBOLS_2 (each read from its file). Chrome skips
  // a family it doesn't have, so nothing moves. Only the symbol blocks: Wikipedia's Chinese is in neither. Not SVG or
  // icons. A character in neither keeps its own font, which Figma falls back from: "↵" in Symbols 2 drew nothing.
  const SYMBOLS = String.raw`\u2190-\u21ff\u2300-\u23ff\u2460-\u24ff\u25a0-\u27bf\u2900-\u297f\u2b00-\u2bff`;
  // Not an emoji: one drawn as a picture (⭐, or ❤ followed by U+FE0F) keeps its font, as Figma draws emoji in colour
  // from any font, and Noto Sans Symbols drew Hugoplate's red heart and yellow star as black outlines.
  const SYMBOL = `(?:(?!\\p{Emoji_Presentation})[${SYMBOLS}](?!\\uFE0F))`;
  const SYMBOL_RUN = new RegExp(`${SYMBOL}+`, 'u');
  const NOTO_SYMBOLS = String.raw`\u2190-\u2199\u2300-\u230f\u2311-\u2315\u2317\u231c-\u231f\u2322-\u2323\u2329-\u232a\u232c-\u2335\u237c\u2380-\u2394\u2396-\u239a\u23af\u23be-\u23cd\u23d0-\u23db\u23e2-\u23e8\u2460-\u24ff\u25cc\u260a-\u260d\u2613\u2624-\u262f\u2638-\u263b\u263d-\u2653\u2669-\u267e\u2690-\u269d\u26a2-\u26a9\u26ad-\u26bc\u26ce\u26e2-\u26ff\u271d-\u2721\u2776-\u2793\u2921-\u2922`;
  const NOTO_SYMBOLS_2 = String.raw`\u21af\u21e6-\u21f0\u21f3\u2316\u2318\u231a-\u231b\u2324-\u2328\u232b\u237b\u237d-\u237f\u2394\u23ce-\u23cf\u23e9-\u23ea\u23ed-\u23ef\u23f1-\u23ff\u25a0-\u2609\u260e-\u2612\u2614-\u2623\u2630-\u2637\u263c\u2654-\u2668\u267f-\u268f\u269e-\u26a1\u26aa-\u26ac\u26bd-\u26cd\u26cf-\u26e1\u2700-\u2704\u2706-\u2709\u270b-\u271c\u2722-\u2727\u2729-\u274b\u274d\u274f-\u2753\u2756-\u2775\u2794\u2798-\u27af\u27b1-\u27be\u2b00-\u2b0d\u2b12-\u2b2f\u2b4d-\u2b73\u2b76-\u2b95\u2b97-\u2bfd\u2bff`;
  const [IN_SYMBOLS, IN_SYMBOLS_2] = [NOTO_SYMBOLS, NOTO_SYMBOLS_2].map((set) => new RegExp(`[${set}]`, 'u'));
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const runs = [];
  for (let t; (t = walker.nextNode()); ) if (SYMBOL_RUN.test(t.data) && !t.parentElement.closest('svg, [data-icon], [data-icon-pseudo]')) runs.push(t);
  for (const t of runs) {
    const { fontFamily } = getComputedStyle(t.parentElement);
    const parts = t.data.split(new RegExp(`(${SYMBOL}+)`, 'u'));
    t.replaceWith(...parts.filter(Boolean).flatMap((part) => {
      if (!SYMBOL_RUN.test(part)) return [part];
      const runs = [];
      for (const c of part) {
        const family = IN_SYMBOLS.test(c) ? 'Noto Sans Symbols' : IN_SYMBOLS_2.test(c) ? 'Noto Sans Symbols 2' : null;
        if (runs.at(-1)?.family === family) runs.at(-1).text += c;
        else runs.push({ family, text: c });
      }
      return runs.map(({ family, text }) => {
        if (!family) return text;
        // Not a <span>: a page rule such as ".flow span" then boxed each arrow (lofting.dev, 15 Nov 2026).
        const span = document.createElement('figma-symbol');
        span.style.fontFamily = `"${family}", ${fontFamily}`;
        span.textContent = text;
        return span;
      });
    }));
  }

  // Icons drawn as a background colour through an SVG mask (Wikipedia's: an empty span with
  // mask-image: url(icon.svg)). Figma can't mask with an image, so draw the SVG itself in that colour.
  const svgFiles = new Map();
  const svgText = (src) => {
    if (!svgFiles.has(src)) {
      const data = async () => {
        const [head, body] = [src.slice(0, src.indexOf(',')), src.slice(src.indexOf(',') + 1)];
        if (/;base64$/.test(head)) return atob(body);
        try {
          return decodeURIComponent(body);
        } catch {
          return body; // a bare % in it (an SVG written straight into the address)
        }
      };
      svgFiles.set(src, src.startsWith('data:') ? data() : fetchFile(src).then((r) => r.text(), () => ''));
    }
    return svgFiles.get(src);
  };
  const maskIcon = async (el, style = getComputedStyle(el)) => {
    // One picture, with any layers of none (Framer's "url(…), none"); Chrome escapes the picture's own quotes.
    const layers = cssSplit(style.maskImage).filter((l) => l !== 'none');
    const src = layers.length === 1 ? /^url\("(.+)"\)$/.exec(layers[0])?.[1]?.replace(/\\(.)/g, '$1') : null;
    // A space is empty too: VuePress's note icons are a ::before with content " ", and came out as coloured squares.
    const kept = el.textContent;
    if (!src || el.children.length || kept.trim() || !el.getBoundingClientRect().width) return;
    const text = await svgText(src).catch(() => '');
    const was = el.getBoundingClientRect();
    // In px: a box that shrinks to fit (a button) gave 100% to nothing, the SVG took its own 300px and the box grew, so
    // it stayed a square (Bootstrap 6's close buttons). An inline box has no client size, and keeps 100%.
    const fit = (size, a, b) => (size ? `${size - parseFloat(a) - parseFloat(b)}px` : '100%');
    const [w, h] = [fit(el.clientWidth, style.paddingLeft, style.paddingRight), fit(el.clientHeight, style.paddingTop, style.paddingBottom)];
    el.innerHTML = text.slice(text.indexOf('<svg'));
    const svg = el.querySelector('svg');
    if (!svg) {
      el.textContent = kept;
      return;
    }
    // A line icon (fill="none", stroke="currentColor") stays one: filled, MDN's chevrons came out as triangles.
    if (svg.getAttribute('fill') !== 'none') svg.setAttribute('fill', style.backgroundColor);
    // The mask takes only the shapes, so each is drawn in the box's colour, whatever its own: Framer's logos are paths
    // filled black, masking a white box, and came out as white squares.
    for (const shape of svg.querySelectorAll('[fill], [stroke]')) for (const p of ['fill', 'stroke']) if (shape.getAttribute(p) && !/^(none|url\()/.test(shape.getAttribute(p))) shape.setAttribute(p, style.backgroundColor);
    svg.style.cssText = `display:block;width:${w};height:${h};color:${style.backgroundColor}`;
    // Taiga UI's icons size their stroke by the mask picture's own viewport, calc((100vw - 100vh) / 10) over a picture
    // 15px wider than tall; drawn in the page, vw and vh were the window's, a 54px stroke that filled the icon.
    const strokes = [svg, ...svg.querySelectorAll('[stroke-width]')].filter((s) => /v[wh]\b/.test(s.getAttribute('stroke-width') ?? ''));
    if (strokes.length) {
      const area = el.appendChild(document.createElement('div'));
      area.style.cssText = `position:absolute;width:${was.width}px;height:${was.height}px`;
      const probe = area.appendChild(document.createElement('div'));
      const [mw, mh = mw] = style.maskSize.match(/(?:[^\s()]+|\((?:[^()]|\([^()]*\))*\))+/g) ?? [];
      Object.assign(probe.style, { width: mw, height: mh });
      const [vw, vh] = [probe.offsetWidth || was.width, probe.offsetHeight || was.height];
      for (const s of strokes) {
        probe.style.width = s.getAttribute('stroke-width').replace(/(-?[\d.]+)v([wh])\b/g, (_, n, u) => `${(n * (u === 'w' ? vw : vh)) / 100}px`);
        s.setAttribute('stroke-width', probe.offsetWidth ? probe.getBoundingClientRect().width : 0);
      }
      area.remove();
    }
    // A stroke that doesn't scale is in the page's pixels: scaled to the SVG's own units instead, for Figma.
    const scale = svg.viewBox.baseVal?.width / svg.getBoundingClientRect().width;
    if (scale > 0) for (const s of svg.querySelectorAll('[vector-effect="non-scaling-stroke"]')) {
      s.setAttribute('stroke-width', parseFloat(getComputedStyle(s).strokeWidth) * scale);
      s.removeAttribute('vector-effect');
    }
    // At once: Docusaurus's GitHub icon has a transition on its background, so it was still dark when copied, a square.
    el.style.setProperty('transition', 'none', 'important');
    el.style.setProperty('mask-image', 'none');
    el.style.backgroundColor = 'transparent';
    const now = el.getBoundingClientRect();
    if (['x', 'y', 'width', 'height'].some((k) => Math.abs(now[k] - was[k]) > 0.5)) {
      el.textContent = kept;
      el.style.removeProperty('mask-image');
      el.style.removeProperty('background-color');
    }
  };
  for (const el of everyElement()) await maskIcon(el);

  for (const el of everyElement()) {
    const style = getComputedStyle(el);
    if (ring(style)) el.dataset.ring = ring(style);
    if (fade(style)) el.dataset.mask = fade(style);
    else if (masked(style) && !ring(style) && !el.hasChildNodes()) el.dataset.skip = '';
    // The converter reads a fully transparent shadow colour as solid black. Drop those shadows.
    for (const prop of ['boxShadow', 'textShadow']) {
      if (style[prop] === 'none') continue;
      const layers = cssSplit(style[prop]);
      const kept = layers.filter((l) => cssAlpha(/(rgba?|color)\([^)]*\)/.exec(l)?.[0] ?? '') > 0);
      // An inset shadow spread past the box's middle is a colour over its background (Bootstrap's table stripes,
      // inset 0 0 0 9999px), which Figma drew as nothing: so a background picture of that colour, over the box's own.
      const over = (l) => {
        const m = /^(.+?) 0px 0px 0px ([\d.]+)px inset$/.exec(l);
        return prop === 'boxShadow' && m && +m[2] * 2 >= Math.min(el.clientWidth, el.clientHeight) && style.backgroundImage === 'none' && m[1];
      };
      const fills = kept.filter(over);
      if (fills.length) el.style.backgroundImage = fills.map((l) => `linear-gradient(${over(l)}, ${over(l)})`).join(', ');
      if (kept.length < layers.length || fills.length) el.style[prop] = kept.filter((l) => !over(l)).join(', ') || 'none';
    }
  }

  // SVG the converter misreads, rewritten into what it reads the same way:
  // - It doesn't follow <use href="#id">, so the shapes it points at never arrived. Copy them in. The id can be in a
  //   sprite sheet in another file (Jobright's /icons/sprite.svg#nav-jobs), which querySelector threw on. Its address is
  //   from the page's <base>, as the browser reads it: CoreUI's inner pages lost every icon, looked for a folder down.
  const sprites = {};
  // In shadow DOM too, where an id is looked up in its own shadow root (Lit's logos, each a <use> in a <lazy-svg>).
  // A <use> copied in from another file looks its ids up in that file, in a box of that file's own size: Lit's logo file
  // is an <svg> of two <use>s of its own symbols, and came out empty.
  const from = new Map();
  const uses = everyElement().filter((e) => e.tagName === 'use' && e.ownerSVGElement);
  for (let use; (use = uses.shift()); ) {
    const [file, id] = (use.getAttribute('href') ?? use.getAttribute('xlink:href') ?? '').split('#');
    let ref = null;
    let doc = null;
    try {
      doc = file ? await (sprites[file] ??= fetchFile(new URL(file, document.baseURI)).then((r) => r.text()).then((svg) => new DOMParser().parseFromString(svg, 'image/svg+xml'))) : from.get(use)?.doc ?? use.getRootNode();
      // No id: the whole file (Lit's footer logo); a <view>'s id: the whole file, through the view's viewBox.
      ref = id ? doc.getElementById(id) : file && doc.documentElement;
    } catch {} // a sprite sheet on another site that won't let the page fetch it
    if (!ref || ref.tagName === 'parsererror') continue;
    const seen = ref; // what gives the viewBox
    if (ref.tagName === 'view') ref = ref.ownerSVGElement ?? ref.closest('svg');
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const [x, y] = ['x', 'y'].map((a) => parseFloat(use.getAttribute(a)) || 0);
    // A <symbol> with a viewBox is drawn scaled into the <use>'s box (by default its whole <svg>): unscaled, CoreUI's
    // 512-unit icons drew far larger than their 20px boxes, so they were missing, and its logo showed one chevron.
    // Figma ignores a nested <svg>'s viewBox, so the scale goes on the group. shortcut: centred and fitted
    // (preserveAspectRatio's default); a symbol asking for another fit is drawn that way too. An <svg> in the sprite
    // sheet is drawn the same way (Geekdoc's icons, which came out huge and cut off).
    const boxed = ref.tagName === 'symbol' || ref.tagName === 'svg';
    const view = boxed && seen.getAttribute('viewBox')?.split(/[\s,]+/).map(Number);
    if (view?.length === 4 && view[2] && view[3]) {
      const own = use.ownerSVGElement;
      const vb = own.viewBox.baseVal;
      const box = from.get(use)?.box;
      const [w, h] = ['width', 'height'].map((a, i) => (use.hasAttribute(a) ? use[a].baseVal.value : box?.[i] || vb?.[a] || own[a === 'width' ? 'clientWidth' : 'clientHeight'] || own[a].baseVal.value));
      // ^ Its box as laid out, not its width attribute: Lit's logos are sized by CSS (width: inherit), and came out at scale(0).
      const k = Math.min(w / view[2], h / view[3]);
      g.setAttribute('transform', `translate(${x + (w - view[2] * k) / 2 - view[0] * k} ${y + (h - view[3] * k) / 2 - view[1] * k}) scale(${k})`);
    } else if (x || y) g.setAttribute('transform', `translate(${x} ${y})`);
    // The <use>'s own paint and style go on the group, for the shapes to take as they took them from the <use>: the
    // Tailwind Next.js blog's logo is two <use fill="url(#…)">, and came out black. Its transform goes before the place.
    for (const { name, value } of use.attributes) if (!/^((xlink:)?href|x|y|width|height|transform)$/.test(name)) g.setAttribute(name, value);
    if (use.hasAttribute('transform')) g.setAttribute('transform', `${use.getAttribute('transform')} ${g.getAttribute('transform') ?? ''}`.trim());
    for (const n of boxed ? ref.childNodes : [ref]) g.append(n.cloneNode(true));
    for (const n of g.querySelectorAll('[id]')) n.removeAttribute('id');
    const inner = [...g.querySelectorAll('use')];
    const depth = (from.get(use)?.depth ?? 0) + 1; // a <use> of its own ancestor would never end
    for (const u of inner) from.set(u, { doc: file ? doc : from.get(use)?.doc ?? use.getRootNode(), box: boxed ? view?.slice(2) : from.get(use)?.box, depth });
    if (depth < 8) uses.unshift(...inner);
    use.replaceWith(g);
  }
  // - It drops a shape whose fill or stroke is url(#…) altogether (MUI's sparkline areas). Give it the first stop's
  //   colour, and mark a linear gradient fill so capture() can paint it.
  for (const el of document.querySelectorAll('svg :is(path, rect, circle, ellipse, polygon, polyline)')) {
    for (const prop of ['fill', 'stroke']) {
      const paint = document.getElementById(/^url\("?#(.+?)"?\)$/.exec(getComputedStyle(el)[prop])?.[1]);
      if (!paint) continue;
      const stop = paint.querySelector('stop');
      el.dataset[`${prop}Url`] = `url(#${paint.id})`; // for snapshot.mjs: Figma's own import draws the gradient
      el.style[prop] = stop ? getComputedStyle(stop).stopColor : 'none';
      if (prop === 'fill' && paint.tagName === 'linearGradient') el.dataset.gradient = paint.id;
    }
  }
  // - It ignores clip paths. MUI bar charts clip each stack to a rect with rounded top corners: give the bar at
  //   the top of the stack those corners itself.
  for (const bar of document.querySelectorAll('g[clip-path] > rect')) {
    const shape = document.getElementById(/#(.+?)"?\)$/.exec(bar.parentElement.getAttribute('clip-path'))?.[1])?.children;
    const r = shape?.length === 1 && +/^M[^a]*a([\d.]+),/i.exec(shape[0].getAttribute('d'))?.[1];
    if (!r) continue;
    const clip = shape[0].getBBox();
    const { x, y, width: w, height: h } = bar.getBBox();
    if (Math.abs(y - clip.y) > 0.5) continue;
    const k = Math.min(r, h, w / 2);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    for (const a of bar.attributes) if (!/^(x|y|width|height|rx|ry)$/.test(a.name)) path.setAttribute(a.name, a.value);
    path.setAttribute('d', `M${x},${y + h}V${y + k}A${k},${k} 0 0 1 ${x + k},${y}H${x + w - k}A${k},${k} 0 0 1 ${x + w},${y + k}V${y + h}Z`);
    bar.replaceWith(path);
  }
  //   Flag icons clip their picture to a circle the same way: when the clip is one rounded rect over the whole
  //   icon, round the icon's own corners instead.
  for (const svg of document.querySelectorAll('svg[viewBox]')) {
    const id = /#(.+?)"?\)$/.exec(svg.firstElementChild?.getAttribute('clip-path') ?? '')?.[1];
    const rect = id && document.getElementById(id)?.querySelector(':scope > rect:only-child');
    const vb = svg.viewBox.baseVal;
    if (rect && rect.width.baseVal.value >= vb.width && rect.height.baseVal.value >= vb.height && rect.rx.baseVal.value) {
      svg.style.borderRadius = `${(rect.rx.baseVal.value * svg.getBoundingClientRect().width) / vb.width}px`;
    }
  }
  // - SVG lets an arc's two one-digit flags run into the next number ("a9 9 0 11-18 0"), which the converter read as
  //   11 and -18, so every Heroicons circle came out a stray arc (the alert icon on oral-student 9-not-found). And the
  //   converter sizes a path by its points, then stretches it to the box Chrome drew: a half circle that starts and
  //   ends on a diagonal has no point at its edge, so the camera-off icon on 9-camera-revoked came out 1.4 times too
  //   big and clipped square. Rewrite each path with arcs in absolute commands, its numbers one by one, and every arc
  //   split where it crosses an axis, so its outermost points are points.
  const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/;
  const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
  const numbers = (body, arc) => {
    const out = [];
    for (let rest = body, i = 0; (rest = rest.replace(/^[\s,]+/, '')); i++) {
      const m = (arc && (i % 7 === 3 || i % 7 === 4) ? /^[01]/ : NUMBER).exec(rest);
      if (!m) break;
      out.push(+m[0]);
      rest = rest.slice(m[0].length);
    }
    return out;
  };
  // An arc from (x1, y1) as one A command per stretch between axis crossings (SVG's endpoint-to-centre conversion).
  const splitArc = (x1, y1, rx, ry, rot, large, sweep, x2, y2) => {
    const whole = `A${rx} ${ry} ${rot} ${large} ${sweep} ${x2} ${y2}`;
    if (rot || !rx || !ry || (x1 === x2 && y1 === y2)) return whole;
    const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2];
    const l = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
    if (l > 1) [rx, ry] = [rx * Math.sqrt(l), ry * Math.sqrt(l)];
    const q = Math.max(0, (rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx) / (rx * rx * dy * dy + ry * ry * dx * dx));
    const f = (large === sweep ? -1 : 1) * Math.sqrt(q);
    const [cx, cy] = [(f * rx * dy) / ry + (x1 + x2) / 2, (-f * ry * dx) / rx + (y1 + y2) / 2];
    const t1 = Math.atan2((y1 - cy) / ry, (x1 - cx) / rx);
    let dt = Math.atan2((y2 - cy) / ry, (x2 - cx) / rx) - t1;
    if (!sweep && dt > 0) dt -= 2 * Math.PI;
    else if (sweep && dt < 0) dt += 2 * Math.PI;
    const cuts = [];
    for (let k = Math.ceil((Math.min(t1, t1 + dt) + 1e-9) / (Math.PI / 2)); k * (Math.PI / 2) < Math.max(t1, t1 + dt) - 1e-9; k++) cuts.push(k * (Math.PI / 2));
    if (dt < 0) cuts.reverse();
    return [...cuts.map((t) => `A${rx} ${ry} 0 0 ${sweep} ${cx + rx * Math.cos(t)} ${cy + ry * Math.sin(t)}`), `A${rx} ${ry} 0 0 ${sweep} ${x2} ${y2}`].join('');
  };
  const absolute = (d) => {
    let [x, y, sx, sy, out] = [0, 0, 0, 0, ''];
    for (const [, c, body] of d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g)) {
      const C = c.toUpperCase();
      const [rel, k, n] = [c !== C, ARGS[C], numbers(body, C === 'A')];
      if (!k) {
        out += 'Z';
        [x, y] = [sx, sy];
        continue;
      }
      for (let i = 0; i + k <= n.length; i += k) {
        const a = n.slice(i, i + k);
        if (C === 'H' || C === 'V') {
          const v = a[0] + (rel ? (C === 'H' ? x : y) : 0);
          out += `${C}${v}`;
          if (C === 'H') x = v;
          else y = v;
        } else if (C === 'A') {
          const [ex, ey] = [a[5] + (rel ? x : 0), a[6] + (rel ? y : 0)];
          out += splitArc(x, y, a[0], a[1], a[2], a[3], a[4], ex, ey);
          [x, y] = [ex, ey];
        } else {
          for (let j = 0; rel && j < k; j += 2) [a[j], a[j + 1]] = [a[j] + x, a[j + 1] + y];
          out += `${C === 'M' && i ? 'L' : C}${a.join(' ')}`; // pairs after a moveto are linetos
          [x, y] = a.slice(-2);
          if (C === 'M' && !i) [sx, sy] = [x, y];
        }
      }
    }
    return out;
  };
  for (const path of document.querySelectorAll('svg path[d]')) {
    const d = path.getAttribute('d');
    if (/[Aa]/.test(d)) path.setAttribute('d', absolute(d));
  }
  // - It keeps the viewBox's aspect ratio, so an SVG drawn with preserveAspectRatio="none" (a marketing
  //   site's hand-drawn underline, stretched under a phrase) came out short. It ignores a scale() on a <g> too, so scale
  //   the paths' own coordinates to the box. Only paths of absolute commands without arcs; others are left alone.
  for (const svg of document.querySelectorAll('svg[preserveAspectRatio="none"][viewBox]')) {
    const vb = svg.viewBox.baseVal;
    const box = svg.getBoundingClientRect();
    const shapes = [...svg.querySelectorAll('*')].filter((n) => !/^(g|title|desc)$/.test(n.tagName));
    if (!vb.width || !vb.height || !box.width || !box.height || shapes.some((n) => n.tagName !== 'path' || /[a-df-z]|A/.test(n.getAttribute('d') ?? 'x'))) continue;
    const [sx, sy] = [box.width / vb.width, box.height / vb.height];
    for (const path of shapes) {
      let command = '';
      let i = 0;
      path.setAttribute('d', path.getAttribute('d').replace(/([MLHVCSQTZ])|(-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?)/g, (_, c, n) => {
        if (c) return ((command = c), (i = 0), c);
        const x = command === 'H' || (command !== 'V' && i++ % 2 === 0);
        return x ? (n - vb.x) * sx : (n - vb.y) * sy;
      }));
    }
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    svg.removeAttribute('preserveAspectRatio');
  }
  // - A rect's ry defaults to its rx, but the converter reads a missing one as 0, so a circle came out square.
  for (const r of document.querySelectorAll('rect[rx]:not([ry]), rect[ry]:not([rx])')) {
    r.setAttribute(r.hasAttribute('rx') ? 'ry' : 'rx', r.getAttribute('rx') ?? r.getAttribute('ry'));
  }
  // - It takes a fill's or stroke's transparency from fill-opacity and stroke-opacity only, so rgba(0, 0, 0, 0.26)
  //   (a disabled arrow, an empty rating star, an inactive step) came out solid. Split the alpha out. And it colours
  //   <text> by `color`, where SVG uses `fill` (chart tick labels are grey on a near-black `color`).
  //   All read before any is written, since the opacities are inherited.
  const solid = (color) => color.replace(/^rgba\((.*),[^,]*\)$/, 'rgb($1)').replace(/\s*\/\s*[\d.]+%?\s*\)$/, ')');
  const svgPaints = [...document.body.querySelectorAll('svg, svg *')].map((el) => {
    const style = getComputedStyle(el);
    return [el, style.fill, ['fill', 'stroke'].map((p) => [p, style[p], cssAlpha(style[p]) * parseFloat(style[`${p}Opacity`])])];
  });
  for (const [el, fill, paints] of svgPaints) {
    if (/^(text|tspan)$/.test(el.tagName)) el.style.color = fill;
    for (const [p, color, alpha] of paints) {
      if (/^(rgba|oklch|oklab|color|lab|lch)\(/.test(color) && alpha < 1) {
        el.style.setProperty(p, solid(color));
        el.style.setProperty(`${p}-opacity`, alpha);
      }
    }
  }

  // An outlined input's border is a fieldset whose top edge Chrome draws through the middle of its legend,
  // 5px below the fieldset's box, where the converter put it. Without a label the legend is empty, so move the
  // box down instead. A legend with a label's notch in it is left alone: a Figma stroke can't have a gap.
  for (const legend of document.querySelectorAll('fieldset > legend')) {
    const fieldset = legend.parentElement;
    const style = getComputedStyle(fieldset);
    const drop = (legend.offsetHeight - parseFloat(style.borderTopWidth)) / 2;
    if (style.position !== 'absolute' || legend.offsetWidth > 0.5 || getComputedStyle(legend).float !== 'none' || drop <= 0) continue;
    fieldset.style.top = `${parseFloat(style.top) + drop}px`;
    legend.style.display = 'none';
  }

  // Text that wraps in a flex or grid item next to an icon: the converter takes it for text flowing on from the
  // icon, makes one layer per line, and Figma's auto-layout then lines those up in a row. Traced as a frame
  // (text straight in the box gets a span of its own, laid out the same), the text is one layer.
  for (const el of everyElement()) {
    if (!/flex|grid/.test(getComputedStyle(el).display)) continue;
    for (const child of [...el.childNodes]) {
      const only = child.childNodes?.length === 1 && child.firstChild.nodeType === Node.TEXT_NODE;
      const text = child.nodeType === Node.TEXT_NODE ? child : only ? child.firstChild : null;
      if (!text?.textContent.trim() || !child.previousSibling) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size < 2) continue;
      let item = child;
      if (child === text) {
        item = document.createElement('span');
        text.replaceWith(item);
        item.append(text);
      }
      item.dataset.flexText = '';
    }
  }

  // The converter measures a scaled element's box but keeps its unscaled font size, so MUI's shrunk floating
  // labels (scale(0.75)) came out a third too big. Scale the text instead, and keep the box where it was.
  for (const el of everyElement()) {
    const style = getComputedStyle(el);
    if (style.transform === 'none' || !/^0px 0px/.test(style.transformOrigin) || el.querySelector('svg, img')) continue;
    const m = new DOMMatrix(style.transform);
    if (m.b || m.c || m.a !== m.d || m.a === 1 || !m.a) continue;
    const was = el.getBoundingClientRect();
    const before = [el, ...el.querySelectorAll('*')].map((e) => {
      const s = getComputedStyle(e);
      return [e, e.style.cssText, parseFloat(s.fontSize), s.lineHeight, s.letterSpacing];
    });
    for (const [e, , size, line, spacing] of before) {
      e.style.transition = 'none'; // MUI animates the label's transform, which would hold the old one for 150ms
      e.style.fontSize = `${size * m.a}px`;
      if (line !== 'normal') e.style.lineHeight = `${parseFloat(line) * m.a}px`;
      if (spacing !== 'normal') e.style.letterSpacing = `${parseFloat(spacing) * m.a}px`;
    }
    el.style.transform = `translate(${m.e}px, ${m.f}px)`;
    const now = el.getBoundingClientRect();
    if (['x', 'y', 'width', 'height'].some((k) => Math.abs(now[k] - was[k]) > 0.5)) for (const [e, css] of before) e.style.cssText = css;
  }

  for (const el of everyElement()) {
    const style = getComputedStyle(el);
    // The converter keeps the line breaks and indents of the page's source, which the browser collapses to one
    // space, so "and learn how to" broke onto a line of its own. Collapse them as the browser does.
    if (/^(normal|nowrap)$/.test(style.whiteSpace)) {
      for (const t of el.childNodes) if (t.nodeType === Node.TEXT_NODE && /[\n\t\r]| {2}/.test(t.data)) t.data = t.data.replace(/[ \t\n\r]+/g, ' ');
    }
    // A one-line code sample that scrolls sideways is one text layer as wide as its box, which Figma wraps.
    // In a span of its own it's a layer as wide as the text, in a frame that clips it (see capture()).
    // Not text cut short with "…": capture() needs that text straight in the box that has text-overflow.
    if (!el.children.length && el.textContent.trim() && /^(pre|nowrap)$/.test(style.whiteSpace) && style.textOverflow !== 'ellipsis' && style.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) {
      const span = document.createElement('span');
      span.append(...el.childNodes);
      el.append(span);
    }
    // Figma's import reads no calc() in a background's place: USWDS's hero drawing, at calc(50% + 240px) and sized
    // "auto 400px", landed at the left, over the headline. Worked out in pixels, from the picture's own size.
    const bgUrl = /^url\("?([^")]+)"?\)$/.exec(style.backgroundImage)?.[1];
    if (bgUrl && /calc\(/.test(style.backgroundPositionX + style.backgroundPositionY) && style.backgroundRepeat === 'no-repeat' && style.backgroundOrigin === 'padding-box') {
      const pic = new Image();
      pic.src = bgUrl;
      if ((await decoded(pic)) && pic.naturalWidth && pic.naturalHeight) {
        const box = [el.clientWidth, el.clientHeight];
        const natural = [pic.naturalWidth, pic.naturalHeight];
        const fitted = { cover: Math.max, contain: Math.min }[style.backgroundSize];
        let drawn;
        if (fitted) drawn = natural.map((n) => n * fitted(box[0] / natural[0], box[1] / natural[1]));
        else {
          const asked = (style.backgroundSize + ' auto').split(' ').slice(0, 2).map((v, i) => (v.endsWith('%') ? (box[i] * parseFloat(v)) / 100 : v === 'auto' ? null : parseFloat(v)));
          drawn = asked.map((v, i) => v ?? (asked[1 - i] == null ? natural[i] : (asked[1 - i] * natural[i]) / natural[1 - i]));
        }
        const place = (v, i) => {
          const [, pc, sign, px] = /^calc\((-?[\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(v) ?? [];
          return pc ? `${((box[i] - drawn[i]) * pc) / 100 + (sign === '-' ? -px : +px)}px` : v;
        };
        if (drawn.every(Number.isFinite)) {
          el.style.setProperty('background-position-x', place(style.backgroundPositionX, 0), 'important');
          el.style.setProperty('background-position-y', place(style.backgroundPositionY, 1), 'important');
        }
      }
    }
    // A small picture tiled over the box's colour and blended into it (Skeleton's grain, background-blend-mode: overlay)
    // came out as one grey square in the corner, as Figma neither tiles nor blends a picture. The colour alone is closer.
    if (/^url\([^)]*\)$/.test(style.backgroundImage) && style.backgroundBlendMode !== 'normal' && style.backgroundRepeat !== 'no-repeat' && cssAlpha(style.backgroundColor)) el.style.setProperty('background-image', 'none', 'important');
    // The converter paints gradients but not background-image: url(), so a photo set as a background vanished.
    // Put it in an <img> over the box, sized and placed the same way. Gradients layered over the photo (a dark veil
    // on a marketing site's banners) go in a box over the <img>, or Figma showed the veil alone, a flat grey.
    const layers = cssSplit(style.backgroundImage);
    const url = /^url\("?([^")]+)"?\)$/.exec(layers.at(-1))?.[1];
    const veil = layers.slice(0, -1);
    // Sizes and positions are listed a layer at a time ("cover, cover"); the photo's is the last.
    const fit = { cover: 'cover', contain: 'contain', auto: 'none', 'auto auto': 'none' }[cssSplit(style.backgroundSize).at(-1)];
    if (url && fit && veil.every((l) => /gradient\(/.test(l)) && el instanceof HTMLElement && !el.children.length && !el.textContent.trim() && !/^(IMG|INPUT|TEXTAREA|SELECT|VIDEO|IFRAME)$/.test(el.tagName)) {
      const img = document.createElement('img');
      img.src = url;
      img.style.cssText = `position:absolute;inset:0;width:100%;height:100%;object-fit:${fit};object-position:${cssSplit(style.backgroundPosition).at(-1)};border-radius:inherit`;
      if (style.position === 'static') el.style.position = 'relative';
      el.style.backgroundImage = 'none';
      // Its filter goes with it, for bakeImageFilters to draw into the picture.
      if (style.filter !== 'none') [img.style.filter, el.style.filter] = [style.filter, 'none'];
      el.append(img);
      // Figma's import ignores object-position and centres the photo: MUI's marketing template pins its dashboard
      // screenshot to the top left, so the sidebar came out cut off. Off centre, size and place the photo in a box that
      // clips it. shortcut: positions in % or px only ("left 10px top 5px" stays centred).
      const at = cssSplit(style.backgroundPosition).at(-1).split(' ');
      if (fit !== 'none' && at.join(' ') !== '50% 50%' && at.every((v) => /^-?[\d.]+(%|px)$/.test(v)) && (await decoded(img))) {
        const [w, h] = [el.clientWidth, el.clientHeight];
        const scale = (fit === 'cover' ? Math.max : Math.min)(w / img.naturalWidth, h / img.naturalHeight);
        const [dw, dh] = [img.naturalWidth * scale, img.naturalHeight * scale];
        const [left, top] = at.map((v, i) => (v.endsWith('%') ? (([w, h][i] - [dw, dh][i]) * parseFloat(v)) / 100 : parseFloat(v)));
        Object.assign(img.style, { inset: 'auto', left: `${left}px`, top: `${top}px`, width: `${dw}px`, height: `${dh}px`, objectFit: 'fill', borderRadius: '0' });
        el.style.overflow = 'hidden';
      }
      if (veil.length) {
        const over = document.createElement('div');
        over.style.cssText = `position:absolute;inset:0;border-radius:inherit;background-image:${veil.join(',')}`;
        el.append(over);
      }
    }
  }

  // What the browser draws itself inside a form control isn't in the page, so the converter drew empty boxes: a
  // select's text and arrow (oral-student 2-device-check), radio buttons and checkboxes, a date field's
  // "dd/mm/yyyy" and calendar (oral-instructor 3-create), and an audio player's controls, where it drew the
  // fallback text instead (oral-student 3-recorded). Draw each as a positioned sibling laid exactly over it.
  const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const overlay = (el, css, html = '', box = el.getBoundingClientRect()) => {
    const o = document.createElement('figma-pseudo');
    o.dataset.pseudo = `::${el.tagName.toLowerCase()}`;
    o.style.cssText = `position:absolute;left:0;top:0;margin:0;width:${box.width}px;height:${box.height}px;box-sizing:border-box;pointer-events:none;${css}`;
    o.innerHTML = html;
    el.before(o); // not after: the page's "input:checked + label" rules style what follows it (Shopify Dawn's pills)
    const at = o.getBoundingClientRect();
    o.style.left = `${box.left - at.left}px`;
    o.style.top = `${box.top - at.top}px`;
  };
  const textCss = (s) => `display:flex;align-items:center;font-style:${s.fontStyle};font-weight:${s.fontWeight};font-size:${s.fontSize};font-family:${s.fontFamily};letter-spacing:${s.letterSpacing};color:${s.color};padding:0 ${parseFloat(s.paddingRight) + parseFloat(s.borderRightWidth)}px 0 ${parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth)}px`;
  // Not one hidden for screen readers only, 1px or clipped to nothing (Dawn's and Bootstrap's buttons drawn from labels).
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.clip !== 'rect(0px, 0px, 0px, 0px)' && s.clipPath !== 'inset(50%)' && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  };
  // A ring with an offset (Tailwind's ring-offset) is two plain rings, the offset colour under the ring colour. The
  // converter made the wider one a stroke as wide as both, covering the gap (oral-student 9-camera-revoked, the
  // written answer on 3-timeout-sent). Draw the ring as a box of its own round the element, gap and all, and drop
  // both rings.
  for (const el of everyElement()) {
    const s = getComputedStyle(el);
    if (s.boxShadow === 'none' || s.display === 'contents' || el.getClientRects().length !== 1) continue;
    const layers = cssSplit(s.boxShadow);
    const rings = layers.map((l) => /^(.*\))\s+0px 0px 0px ([\d.]+)px$/.exec(l)).filter((r) => r && cssAlpha(r[1]) > 0).sort((a, b) => a[2] - b[2]);
    if (rings.length < 2 || !(+rings.at(-2)[2] > 0)) continue;
    const [inner, outer] = rings.slice(-2);
    const d = +outer[2];
    const b = el.getBoundingClientRect();
    const corners = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((c) => (parseFloat(s[`border${c}Radius`]) ? `${parseFloat(s[`border${c}Radius`]) + d}px` : '0')).join(' ');
    overlay(el, `border:${d - inner[2]}px solid ${outer[1]};border-radius:${corners}`, '', { left: b.left - d, top: b.top - d, width: b.width + 2 * d, height: b.height + 2 * d });
    el.style.boxShadow = layers.filter((l) => !rings.some((r) => r[0] === l)).join(', ') || 'none';
  }
  // A spinner made of a round box with one border side coloured (border-t-transparent), turning, came out a full
  // ring: the converter gives a round frame one stroke colour (oral-student 2-loading). Draw each coloured side as its
  // quarter of the ring, turned as far as the paused spin had turned it, and take the turn and the border off.
  const SIDES = ['Top', 'Right', 'Bottom', 'Left'];
  for (const el of everyElement()) {
    const s = getComputedStyle(el);
    const w = parseFloat(s.borderTopWidth);
    const colours = SIDES.map((side) => s[`border${side}Color`]);
    const [W, H] = [el.offsetWidth, el.offsetHeight];
    if (!w || el.children.length || el.textContent.trim() || W !== H || new Set(colours).size === 1) continue;
    if (SIDES.some((side) => parseFloat(s[`border${side}Width`]) !== w || s[`border${side}Style`] !== 'solid') || ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].some((c) => parseFloat(s[`border${c}Radius`]) < W / 2 - 0.5)) continue;
    const m = s.transform === 'none' ? new DOMMatrix() : new DOMMatrix(s.transform);
    const turn = Math.atan2(m.b, m.a);
    const [c, r] = [W / 2, (W - w) / 2];
    const at = (t) => `${c + r * Math.cos(t)} ${c + r * Math.sin(t)}`;
    const arcs = colours.map((colour, i) => {
      if (!cssAlpha(colour)) return '';
      const mid = ((i - 1) * Math.PI) / 2 + turn; // top is -90deg in SVG's y-down turn
      return `<path d="${absolute(`M${at(mid - Math.PI / 4)}A${r} ${r} 0 0 1 ${at(mid + Math.PI / 4)}`)}" fill="none" stroke="${colour}" stroke-width="${w}"/>`; // split at the axes, as above
    }).join('');
    for (const a of el.getAnimations()) a.cancel();
    el.style.setProperty('transform', 'none', 'important');
    el.style.borderColor = 'transparent';
    if (s.position === 'static') el.style.position = 'relative';
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:${-w}px;top:${-w}px">${arcs}</svg>`;
  }
  // Positioned where Chrome draws them, measured: the text 4px inside the padding, and an 8px arrow 5px inside the
  // border on the right. Not as a flex row: Figma's auto-layout set the text 12px right (oral-instructor 6-monitor).
  for (const select of document.querySelectorAll('select')) {
    const s = getComputedStyle(select);
    if (select.multiple || select.size > 1 || !shown(select)) continue;
    const native = s.appearance !== 'none';
    const [bl, br, bt, bb] = ['Left', 'Right', 'Top', 'Bottom'].map((side) => parseFloat(s[`border${side}Width`]));
    const [left, right] = [bl + parseFloat(s.paddingLeft) + (native ? 4 : 0), br + (native ? 5 + 8 + 4 : parseFloat(s.paddingRight))];
    const inner = select.getBoundingClientRect().height - bt - bb;
    const font = `font-style:${s.fontStyle};font-weight:${s.fontWeight};font-size:${s.fontSize};font-family:${s.fontFamily};letter-spacing:${s.letterSpacing};color:${s.color}`;
    const text = `<span style="position:absolute;left:${left}px;right:${right}px;top:${bt}px;height:${inner}px;line-height:${inner}px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;${font}">${esc(select.selectedOptions[0]?.textContent ?? '')}</span>`;
    const arrow = native ? `<svg width="8" height="5" viewBox="0 0 8 5" style="position:absolute;right:${br + 5}px;top:${bt + (inner - 5) / 2}px"><path d="M.5 .5l3.5 3.5 3.5-3.5" fill="none" stroke="${s.color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>` : '';
    overlay(select, '', text + arrow);
  }
  // Chrome's own controls, 13px: a grey ring, or when checked a blue ring round a dot (radio) or a blue box with a
  // white tick (checkbox), in accent-color when the page sets one.
  for (const input of document.querySelectorAll('input[type=radio], input[type=checkbox]')) {
    const s = getComputedStyle(input);
    if (s.appearance === 'none' || !shown(input)) continue;
    const accent = s.accentColor === 'auto' ? '#0075ff' : s.accentColor;
    const radio = input.type === 'radio';
    const svg = radio
      ? input.checked ? `<circle cx="6.5" cy="6.5" r="6" fill="#fff" stroke="${accent}"/><circle cx="6.5" cy="6.5" r="3.5" fill="${accent}"/>` : '<circle cx="6.5" cy="6.5" r="6" fill="#fff" stroke="#767676"/>'
      : input.checked ? `<rect x=".5" y=".5" width="12" height="12" rx="2" ry="2" fill="${accent}" stroke="${accent}"/><path d="M3.5 6.8l2 2 4-4.6" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` : '<rect x=".5" y=".5" width="12" height="12" rx="2" ry="2" fill="#fff" stroke="#767676"/>';
    overlay(input, 'display:flex;align-items:center;justify-content:center', `<svg width="13" height="13" viewBox="0 0 13 13">${svg}</svg>`);
  }
  // A range input's track and thumb are the browser's own parts, so a slider came out missing (Grommet, daisyUI's price
  // slider). Draw them from the page's rules for ::-webkit-slider-runnable-track and ::-webkit-slider-thumb, which
  // getComputedStyle can't read, in the order the page lists them (shortcut: not by specificity), or as Chrome draws its
  // own when the page has none.
  const partCss = (el, part) => {
    let css = '';
    const read = (rules) => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule ? matchMedia(rule.conditionText).matches : rule instanceof CSSSupportsRule || rule instanceof CSSLayerBlockRule) read(rule.cssRules);
        else if (rule instanceof CSSStyleRule && rule.selectorText.includes(part)) {
          const hit = cssSplit(rule.selectorText).some((sel) => {
            if (!sel.includes(part) || /:(hover|focus|active)/.test(sel)) return false;
            try {
              return el.matches(sel.replace(part, '').trim() || '*');
            } catch {
              return false;
            }
          });
          if (hit) css += rule.style.cssText;
        }
      }
    };
    for (const sheet of [...document.styleSheets, ...(el.getRootNode().adoptedStyleSheets ?? [])]) {
      try {
        read(sheet.cssRules);
      } catch {} // another site's stylesheet
    }
    return css;
  };
  for (const input of document.querySelectorAll('input[type=range]')) {
    if (!shown(input)) continue;
    const s = getComputedStyle(input);
    const accent = s.accentColor === 'auto' ? '#0075ff' : s.accentColor;
    const [min, max] = [+(input.min || 0), +(input.max || 100)];
    const at = max > min ? Math.min(1, Math.max(0, (+input.value - min) / (max - min))) : 0;
    const { width: W, height: H } = input.getBoundingClientRect();
    const own = s.appearance === 'none';
    const track = own ? partCss(input, '::-webkit-slider-runnable-track') : '';
    const thumb = own ? partCss(input, '::-webkit-slider-thumb') : '';
    if (own && !track && !thumb) continue; // styled some other way, which the copy of its box keeps
    const pct = `${(at * 100).toFixed(2)}%`;
    overlay(input, '', `<div style="height:4px;border-radius:2px;background:linear-gradient(to right, ${accent} ${pct}, #efefef ${pct});box-shadow:inset 0 0 0 1px #b2b2b2;${track};position:absolute;left:0;right:0;width:auto;margin:0;top:50%;transform:translateY(-50%)"></div>` +
      `<div style="width:16px;height:16px;border-radius:50%;background:${accent};${thumb};position:absolute;margin:0;transform:none"></div>`);
    const o = input.previousElementSibling;
    const knob = o.lastElementChild;
    const k = knob.getBoundingClientRect();
    Object.assign(knob.style, { left: `${at * (W - k.width)}px`, top: `${(H - k.height) / 2}px` });
  }
  // A date or time field shows its format until filled, and then the value. Chrome writes both in the computer's
  // locale (dd/mm/yyyy here), not the page's (en-US), so the locale comes from Node, which reads the same setting.
  const DATE_TYPES = { date: 'date', 'datetime-local': 'both', time: 'time', month: 'month' };
  const fieldText = (input) => {
    const kind = DATE_TYPES[input.type];
    const value = input.value && new Date(input.type === 'time' ? `1970-01-01T${input.value}` : input.value);
    const parts = (opts) => new Intl.DateTimeFormat(locale, opts).formatToParts(value || new Date(2000, 0, 1, 13)).map((p) =>
      value ? p.value : { day: 'dd', month: 'mm', year: 'yyyy', hour: '--', minute: '--', dayPeriod: '--' }[p.type] ?? p.value).join('');
    const date = { day: '2-digit', month: '2-digit', year: 'numeric' };
    const time = { hour: '2-digit', minute: '2-digit' };
    return kind === 'both' ? parts({ ...date, ...time }) : parts(kind === 'time' ? time : kind === 'month' ? { month: 'long', year: 'numeric' } : date);
  };
  const calendar = (c) => `<svg width="13" height="14" viewBox="0 0 13 14" style="flex:none;margin-left:auto"><path d="M1.5 3h10v10h-10z" fill="none" stroke="${c}"/><path d="M1 2.5h11v2.5H1z" fill="${c}"/><path d="M3.5 .5v2M9.5 .5v2" stroke="${c}"/></svg>`;
  for (const input of document.querySelectorAll('input[type=date], input[type=datetime-local], input[type=time], input[type=month]')) {
    const s = getComputedStyle(input);
    if (!shown(input)) continue;
    overlay(input, textCss(s), `<span style="white-space:pre">${esc(fieldText(input))}</span>${input.type === 'time' ? '' : calendar(s.color)}`);
    input.removeAttribute('placeholder');
  }
  const clock = (t) => (Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00');
  for (const audio of document.querySelectorAll('audio[controls]')) {
    if (!shown(audio)) continue;
    const time = `${clock(audio.currentTime)}${Number.isFinite(audio.duration) && audio.duration ? ` / ${clock(audio.duration)}` : ''}`;
    overlay(audio, 'display:flex;align-items:center;gap:16px;padding:0 20px;border-radius:999px;background:#f1f3f4;font:13px Arimo, Arial, sans-serif;color:#000',
      `<svg width="12" height="14" viewBox="0 0 12 14" style="flex:none"><path d="M1 1l10 6-10 6z"/></svg><span>${time}</span><span style="flex:1;height:4px;border-radius:2px;background:#c4c7c5"></span>` +
      '<svg width="18" height="16" viewBox="0 0 18 16" style="flex:none"><path d="M1 5.5h3.5L9 1.5v13l-4.5-4H1z"/><path d="M12 4.5a5 5 0 0 1 0 7M14.5 2a8.5 8.5 0 0 1 0 12" fill="none" stroke="#000" stroke-width="1.6"/></svg>');
    audio.replaceChildren(); // its fallback text, which the browser never shows; the box stays, so the layout does
  }
  // A video (the webcam preview on oral-student 3-recording) came out black: show the frame it's on, as a picture.
  for (const video of document.querySelectorAll('video')) {
    if (video.readyState < 2 || !shown(video)) continue;
    try {
      const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
      canvas.getContext('2d').drawImage(video, 0, 0);
      const img = new Image();
      img.src = canvas.toDataURL('image/jpeg', 0.85);
      const s = getComputedStyle(video);
      const { width, height } = video.getBoundingClientRect();
      img.className = video.className;
      img.style.cssText = `${video.style.cssText};display:${s.display === 'inline' ? 'inline-block' : s.display};width:${width}px;height:${height}px;object-fit:${s.objectFit};object-position:${s.objectPosition}`;
      video.replaceWith(img);
    } catch {} // a video from another site, which the page can't read
  }

  // Figma has no SVG filters (blur, noise) or masks, and the converter drew their shapes bare: a marketing site's soft
  // wave washes came out hard and solid. Draw each such SVG as a picture, as Chrome renders it. The same goes for a
  // clip inside a clip, which the converter ignores: a drawing built from clipped fills (a ship, half drawn and half
  // built) came out as bare rectangles of colour. A single clip is left alone: the chart and flag fixes above cover those. One that lets its
  // blur spill past its box (overflow: visible) is drawn with a margin, if it's positioned, so the margin moves nothing.
  const PAINT = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'stop-color', 'stop-opacity', 'flood-color', 'flood-opacity', 'mix-blend-mode', 'visibility', 'display', 'color',
    // Its text too, or a chart's labels came out in the picture's default serif (MUI's dashboard template). shortcut: a
    // picture can't load the page's web fonts, so they fall back to the family's generic (sans-serif); embed the font
    // files if that shows.
    'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline'];
  for (const svg of document.body.querySelectorAll('svg')) {
    const box = svg.getBoundingClientRect();
    if (!svg.querySelector('filter, mask, [clip-path] [clip-path]') || svg.parentElement.closest('svg') || !box.width || !box.height) continue;
    const style = getComputedStyle(svg);
    const spill = style.overflow === 'visible' && /absolute|fixed/.test(style.position);
    const [mx, my] = spill ? [box.width / 2, box.height / 2] : [0, 0];
    const copy = svg.cloneNode(true);
    const from = [svg, ...svg.querySelectorAll('*')];
    [copy, ...copy.querySelectorAll('*')].forEach((c, i) => {
      const s = getComputedStyle(from[i]);
      c.removeAttribute('class');
      c.setAttribute('style', PAINT.map((p) => `${p}:${s.getPropertyValue(p)}`).join(';'));
    });
    Object.entries({ x: mx, y: my, width: box.width, height: box.height, overflow: 'visible' }).forEach(([k, v]) => copy.setAttribute(k, v));
    const outer = `<svg xmlns="http://www.w3.org/2000/svg" width="${box.width + 2 * mx}" height="${box.height + 2 * my}">${new XMLSerializer().serializeToString(copy)}</svg>`;
    const picture = new Image();
    picture.src = `data:image/svg+xml,${encodeURIComponent(outer)}`;
    try {
      await picture.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(box.width + 2 * mx), height: Math.ceil(box.height + 2 * my) });
      canvas.getContext('2d').drawImage(picture, 0, 0);
      const img = new Image();
      img.src = canvas.toDataURL();
      await img.decode();
      img.setAttribute('class', svg.getAttribute('class') ?? '');
      img.style.cssText = `display:${style.display === 'inline' ? 'inline-block' : style.display};width:${canvas.width}px;height:${canvas.height}px;max-width:none;margin:${-my}px ${-mx}px;transform:${style.transform};opacity:${style.opacity}`;
      svg.replaceWith(img);
      const now = img.getBoundingClientRect();
      if (Math.abs(now.left + mx - box.left) > 1 || Math.abs(now.top + my - box.top) > 1) img.replaceWith(svg);
    } catch {} // an SVG that won't draw as a picture keeps its layers
  }

  // The converter has no canvas support. A canvas the page drew itself can be shown as a picture of it.
  for (const canvas of document.querySelectorAll('canvas')) {
    try {
      const img = new Image();
      img.src = canvas.toDataURL();
      const { width, height } = canvas.getBoundingClientRect();
      img.className = canvas.className;
      img.style.cssText = `${canvas.style.cssText};display:${getComputedStyle(canvas).display};width:${width}px;height:${height}px`; // its own style kept: Vercel's fades in by an inline opacity
      canvas.replaceWith(img);
    } catch {} // drawn from another site, so it can't be read
  }

  // A copy added as a child stops the page's :first-child and :last-child rules matching the children either side of it
  // (Furo's `li > p:first-child { margin-bottom: .25rem }`), which moved the rest of a list down. When an insert moves
  // the element, its children, its parent or what follows, the end children get back each property that changed.
  const ends = (el) => [...new Set([el.firstElementChild, el.lastElementChild])].filter((e) => e && e.tagName !== 'FIGMA-PSEUDO');
  const styleOf = (e) => { const s = getComputedStyle(e); return new Map([...s].map((p) => [p, s.getPropertyValue(p)])); };
  const rects = (els) => els.flatMap((e) => { const { x, y, width, height } = e.getBoundingClientRect(); return [x, y, width, height]; });
  const same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.5); // copied sizes are rounded
  const keepEnds = (outer, insert, remove) => {
    const [kids, near] = [ends(outer), [outer.parentElement, outer.nextElementSibling].filter(Boolean)];
    const watched = [outer, ...outer.children, ...near].filter((e) => e.tagName !== 'FIGMA-PSEUDO');
    const was = rects(watched);
    insert();
    if (!kids.length || same(rects(watched), was)) return;
    remove();
    const before = kids.map(styleOf);
    insert();
    kids.forEach((e, i) => { const s = getComputedStyle(e); for (const [p, v] of before[i]) if (s.getPropertyValue(p) !== v) e.style.setProperty(p, v, 'important'); });
  };

  // List markers (1. / a. / •) are ::marker boxes, which the converter doesn't draw. Add each as a copy, ending
  // at the item's left edge, where Chrome draws an outside marker, or at the start of its first line for an inside
  // one (oral-instructor 4-csv-error). An item holding something positioned is left alone, as making the item its
  // containing block would move that.
  const MARKERS = { disc: '•', circle: '◦', square: '▪' };
  for (const li of document.body.querySelectorAll('li')) {
    const s = getComputedStyle(li);
    const counted = /^(decimal|lower-alpha|lower-latin|upper-alpha|upper-latin)$/.test(s.listStyleType);
    if (s.display !== 'list-item' || !(counted || MARKERS[s.listStyleType]) || s.listStyleImage !== 'none') continue;
    if (s.position === 'static' && [...li.querySelectorAll('*')].some((e) => /absolute|fixed/.test(getComputedStyle(e).position))) continue;
    const items = [...li.parentElement.children].filter((e) => e.tagName === 'LI');
    const n = li.hasAttribute('value') ? li.value : (li.parentElement.start ?? 1) + items.indexOf(li);
    const letter = (base) => String.fromCharCode(base + ((n - 1) % 26));
    const text = MARKERS[s.listStyleType] ?? `${/lower/.test(s.listStyleType) ? letter(97) : /upper/.test(s.listStyleType) ? letter(65) : n}. `;
    const copy = document.createElement('figma-pseudo');
    const inside = s.listStylePosition === 'inside';
    // Chrome draws an outside bullet as a shape, not the character, starting two thirds of the font's ascent plus 8px
    // before the line (ListMarker::InlineMarginsForOutside and RelativeSymbolMarkerRect), so ending at the item's edge
    // it sat against the text (oral-instructor's "2 rows need fixing"). A number does end at the edge.
    const bullet = !inside && MARKERS[s.listStyleType];
    if (bullet) {
      const g = document.createElement('canvas').getContext('2d');
      g.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const ascent = Math.round(g.measureText('x').fontBoundingBoxAscent);
      const [third, top] = [Math.floor((ascent * 2) / 3), Math.floor((3 * (ascent - Math.floor((ascent * 2) / 3))) / 2)];
      const size = Math.floor((third + 1) / 2);
      // From the top of the first line's text, which sits an ascent above the baseline the marker shares.
      const walk = document.createTreeWalker(li, NodeFilter.SHOW_TEXT, (t) => (/\S/.test(t.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP));
      const range = document.createRange();
      const first = walk.nextNode() && (range.selectNodeContents(walk.currentNode), range.getClientRects()[0]);
      const line = first ? first.top - li.getBoundingClientRect().top - parseFloat(s.borderTopWidth) : parseFloat(s.paddingTop);
      const shape = { disc: 'border-radius:50%;background:currentColor', circle: 'border-radius:50%;border:1px solid currentColor', square: 'background:currentColor' }[s.listStyleType];
      copy.style.cssText = `position:absolute;box-sizing:border-box;left:${parseFloat(s.paddingLeft) + parseFloat(s.textIndent) - third - 7}px;top:${line + top}px;width:${size}px;height:${size}px;${shape}`;
    } else {
      copy.style.cssText = inside
        ? `position:absolute;left:${parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth) + parseFloat(s.textIndent)}px;top:${parseFloat(s.paddingTop) + parseFloat(s.borderTopWidth)}px;white-space:pre`
        : 'position:absolute;right:100%;top:0;white-space:pre';
      copy.textContent = text;
    }
    copy.dataset.pseudo = '::marker';
    if (s.position === 'static') li.style.position = 'relative';
    keepEnds(li, () => Element.prototype.prepend.call(li, copy), () => copy.remove());
  }

  counted = undefined;
  // Both of an element's copies go in together: the copied sizes are what the browser worked out
  // with both pseudo-elements present, so one copy next to the other original can lay out differently.
  const copies = new Map();
  for (const el of everyElement()) {
    for (const which of ['before', 'after']) {
      const style = getComputedStyle(el, `::${which}`);
      if (style.content === 'none' || style.content === 'normal' || style.display === 'none') continue;
      if (which === 'before' && 'iconPseudo' in el.dataset) continue; // drawn as an SVG (see drawIcons)
      const icon = /^url\("[^"]+\.svg[^"]*"\)$|^url\("data:image\/svg/.test(style.maskImage); // MDN's menu chevrons
      if (masked(style) && !ring(style) && !fade(style) && !icon) continue;
      const copy = document.createElement('figma-pseudo');
      for (const prop of style) copy.style.setProperty(prop, style.getPropertyValue(prop));
      copy.textContent = /^"((?:[^"\\]|\\.)*)"(?: \/ .*)?$/.exec(style.content)?.[1] ?? countersOf(el, which) ?? ''; // without alt text: "[" / "" (Wikipedia's [edit])
      // The symbol pass above only sees text nodes: a tick in a ::before drew as "v" (lofting.dev's table).
      const symbolFamily = [IN_SYMBOLS, IN_SYMBOLS_2].findIndex((set) => copy.textContent && [...copy.textContent].every((c) => set.test(c)));
      if (symbolFamily >= 0) copy.style.fontFamily = `"Noto Sans Symbols${symbolFamily ? ' 2' : ''}", ${style.fontFamily}`;
      // Figma ignores clip-path, so a tick cut from a square by a polygon (daisyUI's checkbox) drew as the whole
      // square. Draw the polygon instead, in the square's colour.
      const corners = /^polygon\(([\d.%\s,]+)\)$/.exec(style.clipPath)?.[1];
      if (corners && !copy.textContent && style.backgroundImage === 'none') {
        Object.assign(copy.style, { clipPath: 'none', backgroundColor: 'transparent', boxShadow: 'none' });
        copy.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="display:block;width:100%;height:100%"><polygon points="${corners.replace(/%/g, '')}" fill="${style.backgroundColor}"/></svg>`;
      }
      copy.dataset.pseudo = `::${which}`;
      if (ring(style)) copy.dataset.ring = ring(style);
      if (fade(style)) copy.dataset.mask = fade(style);
      copies.set(el, [...(copies.get(el) ?? []), { which, copy }]);
    }
  }
  const hide = document.createElement('style');
  hide.textContent = '[data-no-before]::before, [data-no-after]::after { content: none !important; }';
  document.head.append(hide);
  for (const root of new Set([...copies.keys()].map((el) => el.getRootNode()))) if (root instanceof ShadowRoot) root.append(hide.cloneNode(true));
  const reverted = [];
  for (const [el, pair] of copies) {
    // Its parent and what follows too: a child's margin can move them and not it (Furo's lists).
    const near = [el.parentElement, el.nextElementSibling].filter(Boolean);
    const boxes = (e) => rects([e, ...[...e.children].filter((c) => c.tagName !== 'FIGMA-PSEUDO'), ...near]);
    const was = boxes(el);
    // What's inside an <input> isn't drawn, so a ::before copied there went nowhere: daisyUI's ticks and its toggles'
    // knobs, so its checkboxes came out unticked and its toggles off. A box with the input's styles stands in for it.
    let host = el;
    if (el instanceof HTMLInputElement && /^(checkbox|radio)$/.test(el.type)) {
      host = document.createElement('figma-input');
      const style = getComputedStyle(el);
      for (const prop of style) host.style.setProperty(prop, style.getPropertyValue(prop));
      el.before(host); // not after: the page's styles may show what follows a checked input (daisyUI's tabs)
      el.style.setProperty('display', 'none', 'important');
    }
    const insert = () => {
      for (const { which, copy } of pair) {
        el.setAttribute(`data-no-${which}`, '');
        // Element's own methods: Vue sets a prop of the same name on the element (Vuestic's inputs pass "append" down).
        if (which === 'before') Element.prototype.prepend.call(host, copy);
        else Element.prototype.append.call(host, copy);
      }
    };
    if (host === el) keepEnds(el, insert, () => pair.forEach(({ which, copy }) => (copy.remove(), el.removeAttribute(`data-no-${which}`))));
    else insert();
    if (same(boxes(host), was)) {
      for (const { copy } of pair) if (copy.style.maskImage !== 'none') await maskIcon(copy);
      // An icon font's character (placeIcons): its glyph over it, the character kept, unseen, for its size.
      for (const { which, copy } of pair) {
        const glyph = el.dataset[`icon${which === 'before' ? 'Before' : 'After'}Svg`];
        if (!glyph) continue;
        copy.style.color = 'transparent';
        if (getComputedStyle(copy).position === 'static') copy.style.position = 'relative';
        copy.insertAdjacentHTML('beforeend', glyph);
      }
      continue;
    }
    if (host !== el) (host.remove(), el.style.removeProperty('display'));
    for (const { which, copy } of pair) {
      copy.remove();
      el.removeAttribute(`data-no-${which}`);
      reverted.push(`${[...el.classList].find((c) => c.startsWith('Mui')) ?? el.tagName.toLowerCase()}::${which}`);
    }
  }

  // Figma's import draws only a text field's value: an <input type="submit"> came out an empty button, and a file input
  // lost its "Choose file" button and "No file chosen" (CoreUI's Buttons and Form controls). A box with the input's
  // styles stands in, holding the label, and for a file input a box with the button's own styles. A colour input came
  // out white (CoreUI's colour picker): its swatch, in the chosen colour, is drawn from the page's rules or Chrome's.
  for (const el of document.querySelectorAll('input[type=submit], input[type=button], input[type=reset], input[type=file], input[type=color]')) {
    const style = getComputedStyle(el);
    if (style.display === 'none') continue;
    const host = document.createElement('figma-input');
    for (const prop of style) host.style.setProperty(prop, style.getPropertyValue(prop));
    if (el.type === 'file') {
      const button = document.createElement('span');
      const own = getComputedStyle(el, '::file-selector-button');
      for (const prop of own) button.style.setProperty(prop, own.getPropertyValue(prop));
      button.style.display = 'inline-block';
      button.textContent = el.multiple ? 'Choose files' : 'Choose file';
      host.append(button, el.files?.length ? [...el.files].map((f) => f.name).join(', ') : 'No file chosen');
    } else if (el.type === 'color') {
      const wrapper = document.createElement('span');
      wrapper.style.cssText = `display:block;box-sizing:border-box;width:100%;height:100%;padding:4px 2px;${partCss(el, '::-webkit-color-swatch-wrapper')}`;
      const swatch = document.createElement('span');
      swatch.style.cssText = `display:block;box-sizing:border-box;width:100%;height:100%;border:1px solid #777;${partCss(el, '::-webkit-color-swatch')};background:${el.value}`;
      wrapper.append(swatch);
      host.append(wrapper);
    } else host.textContent = el.value || { submit: 'Submit', reset: 'Reset' }[el.type] || '';
    el.before(host);
    el.style.setProperty('display', 'none', 'important');
  }
  for (const el of document.querySelectorAll('input, textarea')) {
    if (DATE_TYPES[el.type]) continue; // drawn over above
    if (el.value && !/checkbox|radio|hidden|range|color|file|submit|button|image/.test(el.type)) {
      // The converter lays text out by its line boxes, and an empty line has none, so an email's blank lines went
      // (oral-instructor 6-invite-modal). A no-break space keeps the line, and its glyph is dropped below.
      el.setAttribute('placeholder', el.type === 'password' ? '•'.repeat(el.value.length) : el.value.replace(/^$/gm, '\u00a0'));
    } else if (el.placeholder) {
      const placeholder = getComputedStyle(el, '::placeholder');
      el.style.setProperty('transition', 'none', 'important'); // shadcn/ui's fields animate their colour, which held it at black
      el.style.color = `color-mix(in srgb, ${placeholder.color} ${placeholder.opacity * 100}%, transparent)`;
    }
  }
  // The same in text that keeps its line breaks: a blank line between feedback paragraphs (whitespace-pre-line) shifted
  // every glyph after it, and Figma drew the rest as scattered letters (oral-student results-long-feedback).
  for (const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); walker.nextNode(); ) {
    const t = walker.currentNode;
    if (t.data.includes('\n\n') && /^(pre|pre-wrap|pre-line|break-spaces)$/.test(getComputedStyle(t.parentElement).whiteSpace)) t.data = t.data.replace(/\n(?=\n)/g, '\n ');
  }
  // A triangle drawn with borders, on a box with nothing inside and a transparent border beside a coloured one
  // (Bootstrap's dropdown caret, GitHub's): Figma draws each border as a rectangle, and the caret was missing. Draw the
  // borders as an SVG over the box instead, each side the shape the browser paints.
  for (const el of everyElement()) {
    if (!(el instanceof HTMLElement) || el.children.length || el.textContent.trim() || (el.clientWidth && el.clientHeight)) continue;
    const s = getComputedStyle(el);
    const [t, r, b, l] = ['top', 'right', 'bottom', 'left'].map((k) => ({ w: parseFloat(s.getPropertyValue(`border-${k}-width`)), c: s.getPropertyValue(`border-${k}-color`), solid: s.getPropertyValue(`border-${k}-style`) === 'solid' }));
    const seen = [t, r, b, l].filter((x) => x.w && cssAlpha(x.c) > 0);
    const [W, H] = [el.offsetWidth, el.offsetHeight];
    if (!W || !H || !seen.length || seen.some((x) => !x.solid) || ![t, r, b, l].some((x) => x.w && !cssAlpha(x.c))) continue;
    const [x0, y0, x1, y1] = [l.w, t.w, W - r.w, H - b.w];
    const shapes = [[t, `0,0 ${W},0 ${x1},${y0} ${x0},${y0}`], [r, `${W},0 ${W},${H} ${x1},${y1} ${x1},${y0}`], [b, `0,${H} ${W},${H} ${x1},${y1} ${x0},${y1}`], [l, `0,0 0,${H} ${x0},${y1} ${x0},${y0}`]];
    if (s.position === 'static') el.style.position = 'relative';
    el.style.setProperty('border-color', 'transparent', 'important');
    el.insertAdjacentHTML('beforeend', `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:${-l.w}px;top:${-t.w}px">${shapes.filter(([x]) => seen.includes(x)).map(([x, p]) => `<polygon points="${p}" fill="${x.c}"/>`).join('')}</svg>`);
  }
  // Corners with two radii (border-radius: 255px 15px 225px 15px / 15px 225px 15px 255px, PaperCSS's hand-drawn boxes)
  // came out square, as Figma's corners are circles. Draw the box's background and border, each corner the ellipse the
  // browser paints, into a picture as its background; only a box with no background picture and one solid border.
  for (const el of everyElement()) {
    if (!(el instanceof HTMLElement)) continue;
    const s = getComputedStyle(el);
    const radii = ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => s.getPropertyValue(`border-${c}-radius`).split(' '));
    if (!radii.some((r) => r.length === 2 && r[0] !== r[1]) || s.backgroundImage !== 'none' || s.display === 'inline') continue;
    const sides = ['top', 'right', 'bottom', 'left'].map((k) => [s.getPropertyValue(`border-${k}-width`), s.getPropertyValue(`border-${k}-style`), s.getPropertyValue(`border-${k}-color`)].join(' '));
    const bw = parseFloat(s.borderTopWidth);
    if (new Set(sides).size > 1 || (bw && s.borderTopStyle !== 'solid')) continue;
    const [W, H] = [el.offsetWidth, el.offsetHeight];
    if (!W || !H || W * H > 4e6) continue;
    const len = (v, ref) => (v.endsWith('%') ? (parseFloat(v) / 100) * ref : parseFloat(v));
    let [tl, tr, br, bl] = radii.map(([x, y = x]) => [len(x, W), len(y, H)]);
    const f = Math.min(1, W / (tl[0] + tr[0]), W / (bl[0] + br[0]), H / (tl[1] + bl[1]), H / (tr[1] + br[1])); // as CSS scales radii that overlap
    const i = bw / 2;
    [tl, tr, br, bl] = [tl, tr, br, bl].map(([x, y]) => [Math.max(0, x * f - i), Math.max(0, y * f - i)]);
    const d = `M${i + tl[0]},${i}L${W - i - tr[0]},${i}A${tr[0]},${tr[1]} 0 0 1 ${W - i},${i + tr[1]}L${W - i},${H - i - br[1]}A${br[0]},${br[1]} 0 0 1 ${W - i - br[0]},${H - i}L${i + bl[0]},${H - i}A${bl[0]},${bl[1]} 0 0 1 ${i},${H - i - bl[1]}L${i},${i + tl[1]}A${tl[0]},${tl[1]} 0 0 1 ${i + tl[0]},${i}Z`;
    const fill = cssAlpha(s.backgroundColor) > 0 ? s.backgroundColor : 'none';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H * 2}" viewBox="0 0 ${W} ${H}"><path d="${d}" fill="${fill}"${bw ? ` stroke="${s.borderTopColor}" stroke-width="${bw}"` : ''}/></svg>`;
    try {
      const drawn = new Image();
      drawn.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await drawn.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: W * 2, height: H * 2 });
      canvas.getContext('2d').drawImage(drawn, 0, 0);
      // At once: PaperCSS's buttons ease every change, so their square border was still there when copied.
      const look = { transition: 'none', 'background-image': `url("${canvas.toDataURL()}")`, 'background-size': '100% 100%', 'background-position': '0px 0px', 'background-repeat': 'no-repeat', 'background-origin': 'border-box', 'background-clip': 'border-box', 'background-color': 'transparent', 'border-color': 'transparent', 'border-radius': '0px' };
      for (const [k, v] of Object.entries(look)) el.style.setProperty(k, v, 'important');
    } catch {}
  }
  // Figma's import puts a raised or lowered run (<sup>, <sub>) into its paragraph's text, where a range can't be raised:
  // PaperMod's tag counts sat on the line, and so did Hugo Coder's footnote marks, raised by position: relative and top,
  // as normalize.css does. As an inline block it's a layer of its own, at its place; only a run on one line, as a block
  // can't wrap. Undone if its text moves.
  for (const el of everyElement()) {
    const s = getComputedStyle(el);
    const raised = (/^(super|sub|-?[\d.]+(px|%|em))$/.test(s.verticalAlign) && s.verticalAlign !== '0px') || (s.position === 'relative' && (parseFloat(s.top) || parseFloat(s.bottom)));
    if (s.display !== 'inline' || !raised || !el.textContent.trim() || el.getClientRects().length !== 1 || [...el.querySelectorAll('*')].some((c) => getComputedStyle(c).display !== 'inline')) continue;
    const was = el.getClientRects()[0];
    el.style.display = 'inline-block';
    const range = document.createRange();
    range.selectNodeContents(el);
    const now = range.getBoundingClientRect();
    if (Math.abs(now.left - was.left) > 0.5 || Math.abs(now.top - was.top) > 0.5) el.style.display = '';
  }
  // Figma fills a box with each gradient whatever size and place the page gives it, and repeats none: Docsify's sidebar
  // chevrons, two 6px gradients at the right, filled every link with grey stripes. Draw such backgrounds into a picture
  // of the box (its padding box, as backgrounds are placed from there).
  for (const el of everyElement()) {
    if (!(el instanceof HTMLElement)) continue;
    const s = getComputedStyle(el);
    // Not a scroll cue (backgrounds attached to the scrolling content), which the converter draws as fades and shadows.
    if (!s.backgroundImage.includes('gradient(') || s.backgroundImage.includes('url(') || s.backgroundAttachment.includes('local')) continue;
    if (s.backgroundSize.split(/,\s*/).every((size) => /^(auto|auto auto|100% 100%|cover)$/.test(size)) && !s.backgroundImage.includes('repeating-')) continue;
    // An inline box broken over lines paints each line's part apart, which one picture can't: Figma filled each part with
    // the gradients (PaperCSS's wavy link underlines came out as blue boxes), so those go.
    const parts = s.display === 'inline' ? el.getClientRects() : null;
    if (parts && parts.length !== 1) {
      el.style.setProperty('background-image', 'none', 'important');
      continue;
    }
    const [w, h] = parts ? [Math.round(parts[0].width), Math.round(parts[0].height)] : [el.clientWidth, el.clientHeight];
    if (!w || !h || w * h > 4e6) continue;
    const look = ['background-image', 'background-size', 'background-position', 'background-repeat', 'background-origin', 'padding'].map((k) => `${k}:${s.getPropertyValue(k)}`).join(';').replace(/"/g, "'");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" style="box-sizing:border-box;width:${w}px;height:${h}px;${look}"></div></foreignObject></svg>`;
    try {
      const drawn = new Image();
      drawn.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await drawn.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
      canvas.getContext('2d').drawImage(drawn, 0, 0);
      const png = canvas.toDataURL();
      for (const [k, v] of Object.entries({ 'background-image': `url("${png}")`, 'background-size': '100% 100%', 'background-position': '0px 0px', 'background-repeat': 'no-repeat', 'background-origin': 'padding-box', 'background-clip': 'padding-box' })) el.style.setProperty(k, v, 'important');
    } catch {}
  }
  // A blurred box with nothing in it (the glow behind VitePress's, VuePress's and Rspress's logos) came out hard-edged,
  // as Figma's import takes no filter. Draw it, blur and all, into a picture over it, through an SVG of its background.
  const wide = document.documentElement.scrollWidth;
  const LOOK = ['background-image', 'background-color', 'background-size', 'background-position', 'background-repeat', 'border-radius', 'clip-path'];
  for (const el of everyElement()) {
    // Boxes with nothing in them but other empty boxes: Vuetify's is a box of colour, cut by a clip-path, inside the blurred one.
    if (!(el instanceof HTMLElement) || el.textContent.trim() || el.querySelector('img, svg, video, canvas, iframe, picture, input')) continue;
    const s = getComputedStyle(el);
    const blur = parseFloat(/^blur\(([\d.]+)px\)$/.exec(s.filter)?.[1]);
    if (!blur) continue;
    const parts = [el, ...el.querySelectorAll('*')].map((p) => [p, getComputedStyle(p)]).filter(([, ps]) => ps.display !== 'none' && ps.visibility !== 'hidden');
    if (parts.length > 20 || parts.some(([, ps]) => ps.backgroundImage.includes('url(')) || !parts.some(([, ps]) => ps.backgroundImage !== 'none' || cssAlpha(ps.backgroundColor))) continue;
    const [w, h, pad] = [el.offsetWidth, el.offsetHeight, Math.ceil(3 * blur)];
    if (!w || !h) continue;
    const box = el.getBoundingClientRect();
    // Each at its place in the blurred box, with the opacity it has inside it: the box's own stays on the box.
    const opacity = (p) => (p === el ? 1 : parseFloat(getComputedStyle(p).opacity) * opacity(p.parentElement));
    const divs = parts.map(([p, ps]) => {
      const r = p.getBoundingClientRect();
      return `<div style="position:absolute;left:${r.left - box.left}px;top:${r.top - box.top}px;width:${r.width}px;height:${r.height}px;opacity:${opacity(p)};${LOOK.map((k) => `${k}:${ps.getPropertyValue(k)}`).join(';').replace(/"/g, "'")}"></div>`;
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${w}px;height:${h}px">${divs.join('')}</div></foreignObject></svg>`;
    try {
      const drawn = new Image();
      drawn.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await drawn.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: w + 2 * pad, height: h + 2 * pad });
      const context = canvas.getContext('2d');
      context.filter = s.filter;
      context.drawImage(drawn, pad, pad);
      const picture = Object.assign(new Image(), { alt: '', src: canvas.toDataURL() }); // throws where the browser won't read it back
      picture.style.cssText = `position:absolute;left:${-pad - parseFloat(s.borderLeftWidth)}px;top:${-pad - parseFloat(s.borderTopWidth)}px;width:${w + 2 * pad}px;height:${h + 2 * pad}px;max-width:none`;
      if (s.position === 'static') el.style.position = 'relative';
      el.style.setProperty('background', 'none', 'important');
      el.style.setProperty('filter', 'none', 'important');
      for (const [p] of parts.slice(1)) p.style.setProperty('visibility', 'hidden', 'important');
      el.append(picture);
      if (document.documentElement.scrollWidth > wide) el.style.overflow = 'hidden'; // its blur past the page's edge made the page wider (Rspress's hero)
      await picture.decode();
    } catch {}
  }
  await bakeImageFilters();
  return reverted;
};

// The converter ignores stroke-dashoffset, doesn't scale stroke-dasharray with the viewBox, and draws a rotated
// element that has children at its enlarged bounding box, without the rotation. MUI's CircularProgress draws its
// arc as one dash of a circle inside a rotated box, so every spinner came out as a too-big dashed ring. Redraw
// each dashed stroke as a path of just its visible dashes, then take the rotation off boxes that hold only such
// paths and circles, which look the same at any angle.
export const bakeDashes = () => {
  const turned = (el) => {
    const { transform } = getComputedStyle(el);
    if (transform === 'none') return false;
    const m = new DOMMatrix(transform);
    return !!(m.b || m.c);
  };
  // A pattern of zeros draws a solid line, as CSS says: ApexCharts gives every chart line stroke-dasharray="0", and
  // drawn as dashes of nothing Tabler's charts came out empty.
  const dashed = [...document.querySelectorAll('svg *')].filter((s) => s instanceof SVGGeometryElement && getComputedStyle(s).strokeDasharray.split(/[\s,]+/).some((d) => parseFloat(d) > 0));
  const drawn = dashed.map((s) => {
    const style = getComputedStyle(s);
    const length = s.getTotalLength();
    const dashes = style.strokeDasharray.split(/[\s,]+/).map(parseFloat);
    if (dashes.length % 2) dashes.push(...dashes);
    const period = dashes.reduce((a, b) => a + b, 0);
    const ctm = s.getScreenCTM();
    const runs = [];
    let at = -((((parseFloat(style.strokeDashoffset) || 0) % period) + period) % period);
    for (let i = 0; period > 0 && at < length; at += dashes[i], i = (i + 1) % dashes.length) {
      const [a, b] = [Math.max(at, 0), Math.min(at + dashes[i], length)];
      if (i % 2 || b <= a) continue;
      const n = Math.ceil(b - a) + 1;
      runs.push(Array.from({ length: n + 1 }, (_, k) => s.getPointAtLength(a + ((b - a) * k) / n).matrixTransform(ctm)));
    }
    return { s, runs };
  });
  const still = (el) => [...el.querySelectorAll('*')].every((c) => c.closest('svg') && (!(c instanceof SVGGeometryElement) || c.tagName === 'circle' || dashed.includes(c)));
  const hosts = new Set(
    // The turn can be on the <svg> itself (the score ring on oral-student 4-results is a -rotate-90 svg) or its box.
    dashed.flatMap((s) => {
      const host = [s.closest('svg'), s.closest('svg')?.parentElement].find((e) => e && turned(e));
      return host && still(host) ? [host] : [];
    }),
  );
  for (const host of hosts) {
    for (const a of host.getAnimations()) a.cancel();
    host.style.setProperty('transition', 'none'); // the determinate spinner animates its turn, which would hold it for 300ms
    host.style.setProperty('transform', 'none', 'important');
  }
  for (const { s, runs } of drawn) {
    // The points are already in the parent's space, so the path drops the shape's own transform. A shape in a
    // <mask> or <clipPath> is drawn in the space of its nearest drawn ancestor, which is what has getScreenCTM.
    let parent = s.parentNode;
    while (!parent.getScreenCTM) parent = parent.parentNode;
    const back = parent.getScreenCTM().inverse();
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    for (const { name, value } of s.attributes) if (!/^(cx|cy|r|rx|ry|x|y|x1|y1|x2|y2|points|d|width|height|pathLength|transform)$/.test(name)) path.setAttribute(name, value);
    const xy = (p) => p.matrixTransform(back);
    path.setAttribute('d', runs.map((pts) => `M${pts.map((p) => `${xy(p).x.toFixed(2)} ${xy(p).y.toFixed(2)}`).join('L')}`).join(''));
    path.style.cssText += ';stroke-dasharray:none;stroke-dashoffset:0;animation:none;transform:none';
    s.replaceWith(path);
  }
};

// The converter ignores CSS filters on images, so the dark theme's logo (a black PNG with filter: invert(1))
// came out black. Draw each filtered image through its filter into a PNG and show that instead. The same for a box drawn
// by its background picture alone: Docusaurus's sidebar arrows are black SVGs its dark theme inverts, and came out black
// on the dark sidebar (React Bootstrap). prepare() runs it again for the boxes it makes (::before copies, photos).
const throughFilter = async (src, filter) => {
  const blob = await (await fetchFile(src)).blob();
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = /svg/.test(blob.type) ? 4 : 1; // an SVG drawn larger, to stay sharp when Figma scales it
    const canvas = Object.assign(document.createElement('canvas'), { width: img.naturalWidth * k, height: img.naturalHeight * k });
    if (!canvas.width || !canvas.height) throw new Error('no size');
    const context = canvas.getContext('2d');
    context.filter = filter;
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL();
  } finally {
    URL.revokeObjectURL(url);
  }
};
export const bakeImageFilters = async () => {
  for (const img of document.images) {
    const { filter } = getComputedStyle(img);
    if (filter === 'none' || !img.currentSrc) continue;
    try {
      Object.assign(img, { loading: 'eager', srcset: '', src: await throughFilter(img.currentSrc, filter) }); // a lazy one out of view never decodes
      img.style.filter = 'none';
      await img.decode();
    } catch {} // another site's image the page may show but not read
  }
  for (const el of everyElement()) {
    const { filter, backgroundImage } = getComputedStyle(el);
    const src = filter !== 'none' && /^url\("(.+)"\)$/.exec(backgroundImage)?.[1].replace(/\\(.)/g, '$1');
    if (!src || el.children.length || el.textContent.trim() || el instanceof HTMLImageElement) continue;
    try {
      el.style.backgroundImage = `url("${await throughFilter(src, filter)}")`;
      el.style.filter = 'none';
    } catch {}
  }
};

// Figma can fade a frame with one gradient mask and nothing more, so a picture masked any other way was left out
// (a marketing site's illustration fades out on all four sides through two masks). Screenshot it alone, with
// everything else hidden, and show that instead. markMasks numbers them; unmask shows a screenshot in one's place.
// The same goes for a canvas or video prepare() can't read into a picture: a WebGL canvas reads back blank once drawn
// (Stripe's hero wave), and one drawn from another site's pictures, or another site's video, won't read at all. And
// for a frame, another page, which Figma draws as a grey box.
const unreadable = (el) => {
  try {
    if (el instanceof HTMLIFrameElement) return true; // another page, which Figma draws as a grey box (the Guardian's consent dialog)
    if (el instanceof HTMLCanvasElement) return !el.getContext('2d') || !el.toDataURL();
    if (el.readyState < 2) return true; // not loaded: its poster, if it has one, is what shows
    const g = document.createElement('canvas').getContext('2d');
    g.drawImage(el, 0, 0, 1, 1);
    g.getImageData(0, 0, 1, 1);
    return false;
  } catch {
    return true;
  }
};
export const markMasks = () => {
  let n = 0;
  for (const el of document.querySelectorAll('img, canvas, video, iframe')) {
    if (!el.getBoundingClientRect().width || getComputedStyle(el).visibility === 'hidden') continue;
    // Or cut out by an SVG clipPath, which Figma ignores: React Suite's hero picture came out as the black square it's cut from.
    const cut = (s) => s.maskImage !== 'none' || s.clipPath.startsWith('url(');
    if (el instanceof HTMLImageElement ? cut(getComputedStyle(el)) : unreadable(el)) el.dataset.solo = n++;
  }
  return n;
};

export const unmask = async ([solo, src]) => {
  let img = document.querySelector(solo);
  const made = !(img instanceof HTMLImageElement);
  if (made) {
    // A canvas, video or frame becomes a picture of itself, the same size and where it was; put back if that moves it.
    const el = img;
    const s = getComputedStyle(el);
    const { left, top, width, height } = el.getBoundingClientRect();
    img = new Image();
    img.className = el.className;
    img.style.cssText = `${el.style.cssText};${['position', 'top', 'right', 'bottom', 'left', 'margin', 'z-index', 'opacity', 'border-radius', 'grid-area', 'align-self', 'justify-self', 'flex'].map((p) => `${p}:${s.getPropertyValue(p)}`).join(';')};display:${s.display === 'inline' ? 'inline-block' : s.display};width:${width}px;height:${height}px;max-width:none;transform:none`;
    el.replaceWith(img);
    const now = img.getBoundingClientRect();
    if (Math.abs(now.left - left) > 1 || Math.abs(now.top - top) > 1) return void img.replaceWith(el);
  }
  Object.assign(img, { loading: 'eager', srcset: '', src });
  Object.assign(img.style, { maskImage: 'none', webkitMaskImage: 'none', clipPath: 'none', objectFit: 'fill' });
  await img.decode();
  // A canvas with nothing drawn on it (HeroUI's, fixed over the whole window for confetti) is left out: a clear picture
  // over the page took every click in Figma.
  if (made && img.naturalWidth) {
    const g = new OffscreenCanvas(img.naturalWidth, img.naturalHeight).getContext('2d');
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, img.naturalWidth, img.naturalHeight).data;
    let i = 3;
    while (i < px.length && !px[i]) i += 4;
    if (i >= px.length) img.remove();
  }
};

// Then stop everything moving, so the screenshot and the layers show the same moment. The AI search box's
// shimmer turns a little on every animation frame, and the layers are read a few seconds after the screenshot.
export const freeze = () => {
  window.requestAnimationFrame = () => 0;
  // One that ends is taken to its end, as a reader who waited would see it: paused, sections fading in as the page
  // scrolled came out half faded (Dawn, Wix). One that runs for ever (a spinner) stops where it is.
  for (const animation of document.getAnimations()) {
    try {
      if (animation.timeline instanceof DocumentTimeline && Number.isFinite(animation.effect?.getComputedTiming().endTime) && animation.playbackRate > 0) animation.finish();
      else animation.pause();
    } catch {} // one Chrome won't move (a scroll timeline that isn't running) stays as drawn
  }
  for (const id of window.__timers ?? []) clearTimeout(id); // clears intervals too: they share one list of ids
  window.__timers?.clear();
};

// A modal <dialog> paints in the browser's top layer, above everything, over its ::backdrop, and the converter sees
// neither: every dialog and side sheet lost its dim, and the top bar drew over a sheet's title. Move each to the end
// of the body, fixed where it showed and above everything, with a box for its backdrop under it. Leaving the top
// layer restarts its CSS animations, so each is put back where it was paused. Two open at once (the extension dialog
// over the student sheet) keep the browser's order: a dialog's backdrop hit-tests as the dialog, so the dialogs met at
// its centre are the ones above it. A dialog under another is inert, so it isn't met itself.
export const liftDialogs = () => {
  const modals = [...document.querySelectorAll('dialog')].filter((d) => d.matches(':modal'));
  const above = (d) => {
    const { left, top, width, height } = d.getBoundingClientRect();
    const met = [...new Set(document.elementsFromPoint(left + width / 2, top + height / 2).map((el) => el.closest('dialog')).filter(Boolean))];
    return met.includes(d) ? met.indexOf(d) : met.length;
  };
  const order = modals.map((d) => [d, above(d)]).sort((a, b) => b[1] - a[1]);
  // Moving a dialog takes the focus out of it, as does hiding all but a masked picture to screenshot it (capture.mjs),
  // and with the focus went the ring (the Add students sheet's close button). Keep the ring, inline, so it outlasts
  // the focus. shortcut: only the ring; a focused look in other properties (a background) still goes with the focus.
  const focused = document.activeElement;
  if (focused && focused !== document.body) {
    const s = getComputedStyle(focused);
    for (const p of ['outline-color', 'outline-style', 'outline-width', 'outline-offset', 'box-shadow']) focused.style.setProperty(p, s.getPropertyValue(p));
  }
  // Measure them all before moving any: moving a dialog takes a modal one inside it (a confirm opened from a side
  // sheet) out of the top layer too, and it then drew at the sheet's foot, with no backdrop.
  const seen = order.map(([d]) => ({
    rect: d.getBoundingClientRect(),
    scrolled: [d, ...d.querySelectorAll('*')].filter((el) => el.scrollTop || el.scrollLeft).map((el) => [el, el.scrollTop, el.scrollLeft]),
    paused: document.getAnimations().filter((a) => d.contains(a.effect?.target)).map((a) => [a.effect.target, a.animationName, a.currentTime]),
    backdrop: getComputedStyle(d, '::backdrop'),
  })).map(({ backdrop: { backgroundColor, backgroundImage }, ...rest }) => ({ ...rest, backgroundColor, backgroundImage }));
  for (const [i, [d]] of order.entries()) {
    const { rect: { left, top, width, height }, scrolled, paused, backgroundColor, backgroundImage } = seen[i];
    const backdrop = document.createElement('div');
    Object.assign(backdrop.style, { position: 'fixed', inset: '0', zIndex: String(2147483000 + 2 * i), backgroundColor, backgroundImage });
    document.body.append(backdrop, d);
    Object.assign(d.style, { position: 'fixed', inset: 'auto', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, maxWidth: 'none', maxHeight: 'none', margin: '0', zIndex: String(2147483001 + 2 * i) });
    for (const [el, y, x] of scrolled) el.scrollTo(x, y);
    for (const a of document.getAnimations()) {
      if (a.playState === 'paused') continue;
      const was = paused.find(([target, name]) => target === a.effect?.target && name === a.animationName);
      // One with no match had finished (the dialog's fade-in), and restarted would draw its first frame.
      if (!was) a.cancel();
      else (a.pause(), (a.currentTime = was[2]));
    }
  }
};

// Name each layer after its MUI component, e.g. "Button / contained / sizeMedium",
// so designers can read the layers and a later pass can swap them for library instances.
export const muiName = (el) => {
  if (el.dataset.icon) return `Icon / ${el.dataset.icon}`;
  if (el.dataset.layer) return el.dataset.layer; // the phone app's pages name each view after its component
  if (el.dataset.pseudo) return el.dataset.pseudo;
  const roots = [...el.classList].filter((c) => /^Mui\w+-root$/.test(c));
  if (!roots.length) {
    // Another UI library's component (components.mjs): "Button / outline / sm".
    const found = recognise(el);
    return found && [found.name, ...new Set(found.words)].slice(0, 4).join(' / ');
  }
  const prefix = roots.at(-1).slice(0, -'-root'.length);
  const modifiers = [...el.classList]
    .filter((c) => c.startsWith(`${prefix}-`) && c !== `${prefix}-root`)
    .map((c) => c.slice(prefix.length + 1));
  return [prefix.slice(3), ...new Set(modifiers)].slice(0, 4).join(' / ');
};

export const convert = async ([frameName, windowOnly]) => {
  const root = document.body;
  // The app positions everything over the body, so the body itself is 0px tall. Figma would stack that
  // empty box in the middle of the frame and, when a drawer turns off scrolling, clip everything to it.
  root.style.minHeight = `${innerHeight}px`;
  // A screen that doesn't grow shows only the window, so leave out what's wholly below it: a 900px screen of a
  // 45,000px article was 21,000 layers, and slow to paste. Keep the ancestors of anything positioned that shows
  // in the window: Wikipedia's language panel hangs off a <div> at the end of the page.
  const keep = new Set();
  for (const el of windowOnly ? everyElement() : []) {
    if (/absolute|fixed/.test(getComputedStyle(el).position) && el.getBoundingClientRect().top < innerHeight) for (let a = el; a; a = a.parentElement) keep.add(a);
  }
  // The first box below keeps its place, without what's in it: left out, it let Figma's auto-layout re-centre what's
  // above it (a marketing site's hero, on its menu screens, came out 16px low).
  const out = (el) => el && !keep.has(el) && el.getBoundingClientRect().top >= innerHeight;
  const below = (el) => windowOnly && out(el) && out(el.parentElement);
  // Screen-reader-only labels (a 1px box that clips) draw nothing, but Figma doesn't clip a text layer to its box.
  // A display: contents box is 0px too, and can still report overflow: hidden (it wraps Pin's whole profile).
  const srOnly = (el, style) => {
    if (style.display === 'contents') return false;
    if (style.clipPath === 'inset(50%)' || (/absolute|fixed/.test(style.position) && style.clip === 'rect(0px, 0px, 0px, 0px)')) return true; // clipped to nothing at full size (Bootstrap's .btn-check)
    const { width, height } = el.getBoundingClientRect();
    return width <= 1 && height <= 1 && (style.overflow !== 'visible' || style.clip !== 'auto' || style.clipPath !== 'none');
  };
  // The Noto Sans Symbols runs from prepare(): their glyphs are in Fontsource's "symbols" subset, not "latin".
  const [latin, symbols] = [createFontsourceLoader(), createFontsourceLoader({ subset: 'symbols' })];
  const converter = createFigmaConverter({
    trace: true,
    fontLoader: (request) => (/^Noto Sans Symbols/i.test(request.family) ? symbols : latin)(request),
    // The converter draws what the browser doesn't: the copies MUI lays out to measure chips (visibility: hidden),
    // rows behind "Show more" (content-visibility: hidden), a Select's native input (opacity 0), a Slider's
    // value label (scaled to nothing), screen-reader labels, and SVG clip paths and gradients, as black shapes.
    classify: (el, kind) => {
      const style = getComputedStyle(el);
      const m = style.transform === 'none' ? null : new DOMMatrix(style.transform);
      const flat = m && m.a * m.d - m.b * m.c === 0;
      const gone = style.display !== 'contents' && !el.checkVisibility({ visibilityProperty: true }); // display: contents has no box, but its children do
      // An opacity-0 box in the flow still takes its room (the Job page's disabled left tab-scroll button), and the
      // converter gives its layer opacity 0, so only positioned ones are left out.
      const hidden = gone || (style.opacity === '0' && /absolute|fixed/.test(style.position)) || flat || srOnly(el, style);
      // A zero-width space (MUI's InputAdornment span, a button's content: "\200b") draws nothing, but the converter
      // has no glyph for it and drew glyph 0, the first letter on the page: a "V" over three icons.
      const blank = !el.children.length && /^[\u200b-\u200d\u2060\ufeff]+$/.test(el.textContent);
      if ('skip' in el.dataset || hidden || blank || below(el) || el.closest('svg :is(defs, clipPath, mask, linearGradient, radialGradient, pattern)')) return 'skip';
      return 'flexText' in el.dataset ? 'frame' : kind;
    },
    // Pages serve photos at 2-3x, often as WebP, which the converter re-encodes as full-size PNGs: Tailwind's home
    // page came to 6.6MB and never landed in Figma. Keep each picture at the size it's shown (the render is
    // compared 1:1), as a JPEG unless it has transparency.
    imageLoader: async ({ src }) => {
      const blob = await (await fetchFile(src)).blob();
      try {
        const bitmap = await createImageBitmap(blob);
        const shown = [...document.images].filter((i) => i.currentSrc === src || i.src === src).map((i) => i.getBoundingClientRect());
        const scale = Math.max(0, ...shown.map((r) => Math.max(r.width / bitmap.width, r.height / bitmap.height)));
        const k = scale ? Math.min(1, scale * devicePixelRatio) : 1;
        const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
        const g = canvas.getContext('2d');
        g.imageSmoothingQuality = 'high'; // the default, 'low', roughened small wordmarks in logos
        g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const px = g.getImageData(0, 0, canvas.width, canvas.height).data;
        let opaque = true;
        for (let i = 3; i < px.length && opaque; i += 4) opaque = px[i] === 255;
        const out = await canvas.convertToBlob(opaque ? { type: 'image/jpeg', quality: 0.85 } : { type: 'image/png' });
        return { bytes: await out.arrayBuffer(), mimeType: out.type };
      } catch {
        // An SVG, which Figma doesn't take as an image fill, so the face placeholder came out plain grey. Draw it
        // as a PNG, at 4x its own size.
        if (blob.type === 'image/svg+xml') {
          try {
            const img = new Image();
            img.src = URL.createObjectURL(blob);
            await img.decode();
            const canvas = new OffscreenCanvas((img.naturalWidth || 40) * 4, (img.naturalHeight || 40) * 4);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            const png = await canvas.convertToBlob({ type: 'image/png' });
            return { bytes: await png.arrayBuffer(), mimeType: 'image/png' };
          } catch {}
        }
        return { bytes: await blob.arrayBuffer(), mimeType: blob.type }; // a format a canvas can't read
      }
    },
  });
  // The whole page when it isn't window-only: the extension doesn't grow the window to the page (capture.mjs does).
  const height = windowOnly ? innerHeight : Math.max(innerHeight, document.documentElement.scrollHeight);
  const res = await converter.convert({ element: root, width: innerWidth, height, name: frameName });
  for (const node of res.document.nodeChanges) {
    // When a line is so full that the space it breaks at doesn't fit, the converter leaves that space out but
    // numbers the glyphs as if nothing were missing, so every glyph after it stood for the character before its
    // own and Figma drew the words squeezed ("system'so wn omp onent s"). A left-out space is one that would
    // start the next line: count it back in.
    const chars = node.textData?.characters;
    const glyphs = node.derivedTextData?.glyphs;
    const lines = node.derivedTextData?.baselines;
    if (glyphs && lines?.length > 1 && glyphs.length < chars.length) {
      const shift = [];
      const offsets = [...(node.derivedTextData.logicalIndexToCharacterOffsetMap ?? [])];
      const fixed = lines.map((l) => ({ ...l }));
      let skip = 0;
      for (const line of fixed) {
        for (let i = line.firstCharacter; i < line.endCharacter; i++) shift[i] = skip;
        line.firstCharacter += skip;
        line.endCharacter += skip;
        if (line !== fixed.at(-1) && chars[line.endCharacter] === ' ' && chars[line.endCharacter - 1] !== ' ') {
          offsets.splice(line.endCharacter, 0, line.width);
          line.endCharacter++;
          skip++;
        }
      }
      if (skip === chars.length - glyphs.length) {
        for (const g of glyphs) g.firstCharacter += shift[g.firstCharacter] ?? skip;
        node.derivedTextData.baselines = fixed;
        if (node.derivedTextData.logicalIndexToCharacterOffsetMap) node.derivedTextData.logicalIndexToCharacterOffsetMap = offsets;
      }
    }
  }

  // The converter paints every radial gradient as if centred and sized to the corners. Work out the ellipse
  // CSS actually draws, as a Figma gradient transform: box coordinates (0-1) to a unit circle at (0.5, 0.5).
  // Also returns the length of the gradient ray, which stop positions are measured along.
  const radialTransform = (css, w, h) => {
    const m = /^radial-gradient\((?:(circle|ellipse)\s*)?([^,]*?)\s*(?:\bat ([^,]+))?,/.exec(css);
    if (!m) return null;
    const KEYWORDS = { left: '0%', top: '0%', center: '50%', right: '100%', bottom: '100%' };
    const px = (v, of) => (v.endsWith('%') ? (parseFloat(v) / 100) * of : parseFloat(v));
    const at = (m[3] ?? 'center center').trim().split(/\s+/).map((v) => KEYWORDS[v] ?? v);
    if (at.length > 2) return null;
    const [cx, cy] = [px(at[0], w), px(at[1] ?? '50%', h)];
    const size = m[2].trim() || 'farthest-corner';
    const sides = { x: [cx, w - cx], y: [cy, h - cy] };
    let rx, ry;
    if (/^(closest|farthest)-(side|corner)$/.test(size)) {
      const pick = size.startsWith('closest') ? Math.min : Math.max;
      [rx, ry] = [pick(...sides.x), pick(...sides.y)];
      if (m[1] === 'circle') rx = ry = size.endsWith('side') ? pick(rx, ry) : Math.hypot(rx, ry);
      else if (size.endsWith('corner')) [rx, ry] = [rx * Math.SQRT2, ry * Math.SQRT2];
    } else {
      const lengths = size.split(/\s+/);
      [rx, ry] = [px(lengths[0], w), px(lengths[1] ?? lengths[0], h)];
    }
    if (!(rx > 0 && ry > 0)) return null;
    const [sx, sy] = [(0.5 * w) / rx, (0.5 * h) / ry];
    return { ray: rx, transform: { m00: sx, m01: 0, m02: 0.5 - (cx / w) * sx, m10: 0, m11: sy, m12: 0.5 - (cy / h) * sy } };
  };

  const key = (g) => (typeof g === 'string' ? g : `${g.sessionID}:${g.localID}`);
  const find = (path) => (path === ':scope' ? root : root.querySelector(path));
  const elements = new Map();
  const texts = new Map(); // text layer -> [the DOM text it came from, the box the converter measured]
  for (const entry of res.trace.entries) {
    const [, owner, index] = /^(.*)::text\[(\d+)\]$/.exec(entry.domPath) ?? [];
    const el = find(owner ?? entry.domPath);
    if (owner) {
      if (el?.childNodes[index]) texts.set(key(entry.guid), [el.childNodes[index], entry.rect]);
    } else if (el) {
      elements.set(key(entry.guid), el);
      const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
      if (entry.kind === 'text' && text) texts.set(key(entry.guid), [text, entry.rect]);
    }
  }
  const byGuid = new Map(res.document.nodeChanges.map((n) => [key(n.guid), n]));
  // The converter knows underline only, so struck-through text lost its line. Draw it through the middle of the
  // lowercase letters, one rect a line, the way the converter draws underlines.
  for (const [guid, [text]] of texts) {
    const node = byGuid.get(guid);
    let el = text.parentElement;
    while (el && !getComputedStyle(el).textDecorationLine.includes('line-through')) el = el.parentElement;
    if (!el || !node?.derivedTextData?.baselines || node.textDecoration) continue;
    node.textDecoration = 'STRIKETHROUGH';
    const size = node.fontSize;
    node.derivedTextData.decorations = [{ styleID: 0, rects: node.derivedTextData.baselines.map((l) => ({ x: l.position.x, y: l.position.y - size * 0.3, w: l.width, h: Math.max(1, size / 14) })) }];
  }
  // The converter names weight 600 "SemiBold" for every family, but Figma spells Inter's "Semi Bold" (and "Extra
  // Bold", "Extra Light"), so it drew Inter in a stand-in: wider, and its "→" came out as "U".
  for (const n of res.document.nodeChanges) {
    for (const f of [n.fontName, ...(n.derivedTextData?.fontMetaData ?? []).map((m) => m.key)]) {
      if (f?.family === 'Inter') f.style = f.style.replace(/^(Semi|Extra)(Bold|Light)/, '$1 $2');
    }
  }
  // A text layer takes the opacity of the element its text sits in. When that element is a frame of its own,
  // the frame has the opacity already, so Figma applied it twice: a 0.7 tab label came out at 0.49.
  const framed = new Set(res.trace.entries.filter((e) => !e.domPath.includes('::text')).map((e) => e.domPath));
  for (const entry of res.trace.entries) {
    const owner = /^(.*)::text\[\d+\]$/.exec(entry.domPath)?.[1];
    const node = byGuid.get(key(entry.guid));
    if (framed.has(owner) && node?.type === 'TEXT') node.opacity = 1;
  }

  // Chrome puts every baseline on a whole pixel: it rounds the font's ascent and descent, rounds the
  // half-leading down, and draws on the nearest pixel. The converter keeps the fractions, and Figma draws the
  // text where the payload's own baselines say, rounded to a whole pixel within the layer. So text came out
  // up to a pixel lower or higher, depending on font size and line height. Put each line's baseline where the
  // browser drew it instead. The browser's box around a line of text starts one rounded ascent above its
  // baseline; an empty inline-block sits on the baseline, which gives the ascent for each font.
  // style.font is '' whenever a longhand the shorthand can't express is set (font-variant-numeric: tabular-nums),
  // and a probe given '' measured the body's font instead, so copy the longhands that size the glyphs.
  const FONT = ['fontStyle', 'fontWeight', 'fontStretch', 'fontSize', 'fontFamily', 'fontVariationSettings', 'fontOpticalSizing'];
  const setFont = (el, style) => FONT.forEach((p) => (el.style[p] = style[p]));
  const ascents = new Map();
  const ascent = (style) => {
    const font = FONT.map((p) => style[p]).join('|');
    if (!ascents.has(font)) {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;top:0;left:0;white-space:nowrap';
      setFont(probe, style);
      probe.style.lineHeight = 'normal';
      probe.innerHTML = 'x<span style="display:inline-block"></span>';
      document.body.append(probe);
      const range = document.createRange();
      range.selectNodeContents(probe.firstChild);
      ascents.set(font, probe.lastChild.getBoundingClientRect().bottom - range.getBoundingClientRect().top);
      probe.remove();
    }
    return ascents.get(font);
  };
  const parent = (n) => byGuid.get(key(n.parentIndex.guid));
  // Where a layer sits on the page, across (m02) or down (m12).
  const offset = (node, m) => {
    let at = root.getBoundingClientRect()[m === 'm02' ? 'left' : 'top'];
    for (let n = node; n && parent(n)?.type !== 'CANVAS'; n = parent(n)) at += n.transform[m];
    return at;
  };
  // Figma places the children of auto-layout frames itself, so only a free layer can be moved.
  const free = (node) => !parent(node)?.stackMode || parent(node).stackMode === 'NONE' || node.stackPositioning === 'ABSOLUTE';
  // The converter places a position: fixed box that sits nearer the window's bottom against its parent's bottom
  // edge, not the window's. Hung off a 0px box, a chat launcher went 82px above the frame and a
  // messages popup over its header. Put each where the browser drew it, before the text pass
  // below measures from these positions.
  for (const [guid, el] of elements) {
    const node = byGuid.get(guid);
    if (!node?.transform || node.transform.m01 || node.transform.m10 || !free(node) || getComputedStyle(el).position !== 'fixed') continue;
    const { left, top } = el.getBoundingClientRect();
    node.transform.m02 += left - offset(node, 'm02');
    node.transform.m12 += top - offset(node, 'm12');
    // Pinned to the bottom, it moved again when Figma resized its parent: a marketing site's chat button, on its menus.
    Object.assign(node, { horizontalConstraint: 'MIN', verticalConstraint: 'MIN' });
  }
  // Fonts as the converter loaded them, opened for shaping, and a glyph's outline in the converter's blob format:
  // an opcode per command, then its points as little-endian floats in ems.
  const shapers = new Map();
  const shaper = (node, style) => {
    const request = { family: node.fontName.family, weight: +style.fontWeight || 400, italic: style.fontStyle === 'italic' };
    const k = JSON.stringify(request);
    if (!shapers.has(k)) shapers.set(k, (/^Noto Sans Symbols/i.test(request.family) ? symbols : latin)(request).then((f) => fontkitCreate(new Uint8Array(f.bytes))).catch(() => null));
    return shapers.get(k);
  };
  const OPCODES = { closePath: 0, moveTo: 1, lineTo: 2, quadraticCurveTo: 3, bezierCurveTo: 4 };
  const glyphBytes = (commands, unitsPerEm) => {
    const bytes = [];
    const float = new DataView(new ArrayBuffer(4));
    for (const { command, args } of commands) {
      bytes.push(OPCODES[command]);
      for (const v of args) {
        float.setFloat32(0, v / unitsPerEm, true);
        bytes.push(...new Uint8Array(float.buffer));
      }
    }
    return bytes.length ? bytes : [0];
  };
  // A "…" in a text's font, drawn by the converter: the glyph, with its outline added to this payload, and its width.
  const ellipsis = async (style) => {
    const dots = document.createElement('div');
    dots.style.cssText = 'position:absolute;top:0;left:0;white-space:nowrap';
    setFont(dots, style);
    dots.textContent = '…';
    document.body.append(dots);
    const { width } = dots.getBoundingClientRect();
    const drawn = await converter.convert({ element: dots, width: 100, height: 100 });
    dots.remove();
    const glyph = drawn.document.nodeChanges.find((n) => n.type === 'TEXT')?.derivedTextData.glyphs[0];
    if (!glyph) return { width };
    res.document.blobs.push(drawn.document.blobs[glyph.commandsBlob]);
    return { width, glyph: { ...glyph, commandsBlob: res.document.blobs.length - 1 } };
  };
  for (const [guid, [text, rect]] of texts) {
    const node = byGuid.get(guid);
    const lines = node?.type === 'TEXT' ? node.derivedTextData?.baselines : null;
    if (!lines?.length) continue;
    const style = getComputedStyle(text.parentElement);
    const range = document.createRange();
    range.selectNodeContents(text);
    // The line this layer starts on: a line split into several layers has one layer per line.
    const first = [...range.getClientRects()].sort((a, b) => Math.abs(a.top - rect.y) - Math.abs(b.top - rect.y))[0];
    if (!first) continue;
    // The converter reads line-height: normal as 1.2 times the font size; the browser uses the font's own.
    if (style.lineHeight === 'normal') node.lineHeight.value = first.height;
    let baseline = Math.round(first.top + ascent(style)) - offset(node, 'm12');
    // Move a free layer by the fraction, so the baseline sits on a whole pixel in the layer and Figma's rounding
    // leaves it alone. Layers in auto-layout frames stay up to half a pixel off when Figma puts them between pixels.
    if (free(node)) {
      node.transform.m12 += baseline - Math.round(baseline);
      baseline = Math.round(baseline);
    }
    const { glyphs, decorations = [] } = node.derivedTextData;
    const moves = lines.map((line, i) => {
      const by = baseline + i * node.lineHeight.value - line.position.y;
      line.position.y += by;
      line.lineY = i * node.lineHeight.value;
      line.lineHeight = node.lineHeight.value;
      for (const g of glyphs) if (g.firstCharacter >= line.firstCharacter && g.firstCharacter < line.endCharacter) g.position.y += by;
      return { y: line.position.y - by, by };
    });
    for (const r of decorations.flatMap((d) => d.rects ?? [])) {
      r.y += moves.reduce((a, b) => (Math.abs(b.y - r.y) < Math.abs(a.y - r.y) ? b : a)).by; // the line it underlines
    }
    // Run last for each layer (see the calls below), so the nudges in between don't move these glyphs a second time.
    const place = async () => {
      const glyphs = node.derivedTextData.glyphs; // a truncated layer's, after the "…" went in
      // Figma draws these glyphs where the converter put them, by its own font's widths: digits set in tabular-nums came
      // out proportional, so "27.3 /30" opened a gap (oral-instructor 7-results), and a symbol drawn from a fallback font
      // ran over the space after it ("⏱180 m" on 5-question-editor). Put each glyph where Chrome drew its character, and
      // shrink a symbol wider than Chrome's to Chrome's width.
      // React writes "{done} / {total} answered" as several text nodes in a row, which the converter makes one layer.
      const chars = node.textData.characters;
      const nodes = [text];
      for (let n = text.nextSibling; n?.nodeType === Node.TEXT_NODE; n = n.nextSibling) nodes.push(n);
      const lower = nodes.map((t) => t.data).join('').toLowerCase();
      const spot = (i, end) => {
        for (const t of nodes) {
          if (i < t.data.length || (end && i === t.data.length)) return [t, i];
          i -= t.data.length;
        }
        return [nodes.at(-1), nodes.at(-1).data.length];
      };
      const starts = [];
      for (let s = lower.indexOf(chars.toLowerCase()); chars && s >= 0; s = lower.indexOf(chars.toLowerCase(), s + 1)) starts.push(s);
      const charRect = (i, n = 1) => {
        range.setStart(...spot(i, false));
        range.setEnd(...spot(i + n, true));
        const rects = [...range.getClientRects()];
        return rects.find((r) => r.width) ?? rects[0] ?? null;
      };
      const start = starts.map((s) => [s, charRect(s)]).filter(([, r]) => r).sort(([, a], [, b]) => Math.hypot(a.left - rect.x, a.top - rect.y) - Math.hypot(b.left - rect.x, b.top - rect.y))[0]?.[0];
      // On the line Chrome put it on, too: Chrome wrapped "4 / 4 answered" onto two lines where the converter's
      // text was a little wider than the box but within its slack, so it kept one (oral-instructor 6-monitor).
      // A layer whose characters can't all be found where it was drawn is left alone.
      // In text that keeps its line breaks the converter has fewer glyphs than characters (no glyph for some breaks, one
      // stand-in for a run of them) but numbers them one per character, so every glyph after the first break was put at
      // another character's place: a code block lost its indents, feedback paragraphs scattered (oral-student
      // results-long-feedback). Number each by its outline instead: the next character drawn with that outline.
      const fontForShapes = start !== undefined && glyphs.length !== chars.length && /\n/.test(chars) && (await shaper(node, style));
      if (fontForShapes) {
        const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        const shapes = new Map();
        for (const ch of new Set(chars)) {
          const h = hex(glyphBytes(fontForShapes.glyphForCodePoint(ch.codePointAt(0)).path.commands, fontForShapes.unitsPerEm));
          (shapes.get(h) ?? shapes.set(h, new Set()).get(h)).add(ch);
        }
        const numbers = [];
        for (let g = 0, i = 0; g < glyphs.length && i < chars.length; g++, i++) {
          const could = shapes.get(hex(res.document.blobs[glyphs[g].commandsBlob].bytes));
          while (could && i < chars.length && !could.has(chars[i])) i++; // an outline no character has is the stand-in
          numbers.push(i);
        }
        if (numbers.length === glyphs.length && numbers.at(-1) < chars.length) {
          glyphs.forEach((g, k) => (g.firstCharacter = numbers[k]));
          // A break draws nothing, but its stand-in has an outline.
          node.derivedTextData.glyphs = glyphs.filter((g) => chars[g.firstCharacter] !== '\n');
        }
      }
      if (start !== undefined && style.direction !== 'rtl') {
        const [left, top] = [offset(node, 'm02'), offset(node, 'm12')];
        const placed = glyphs.map((g) => {
          const ch = String.fromCodePoint(chars.codePointAt(g.firstCharacter));
          const r = charRect(start + g.firstCharacter, ch.length);
          if (!r) return /\s/.test(ch) ? 'space' : null; // a space Chrome collapsed draws nothing, so it can stay
          return r.top >= top - node.lineHeight.value && r.bottom <= top + node.size.y + node.lineHeight.value && { g, ch, r };
        });
        if (placed.every(Boolean)) {
          for (const { g, ch, r } of placed.filter((p) => p !== 'space')) {
            g.position.x = r.left - left;
            g.position.y = Math.round(r.top + ascent(style)) - top;
            if (/\p{S}/u.test(ch) && g.advance * g.fontSize > r.width + 0.5) g.fontSize *= r.width / (g.advance * g.fontSize);
          }
          const lines = new Set(placed.filter((p) => p !== 'space').map(({ r }) => Math.round(r.top))).size;
          if (lines > 1 && node.textAutoResize === 'WIDTH_AND_HEIGHT') node.textAutoResize = 'HEIGHT'; // wrap at this width when edited
        }
      }
      // Chrome shapes text with the font's contextual alternates and ligatures, which the converter turns off, so Fira
      // Code's "<=" drew as "<" and "=" (oral-instructor 4-add-students). Where shaping swaps glyphs but keeps one per
      // character, draw the swapped ones. With the page's own features: tabular-nums gives a "1" its own wider glyph,
      // so drawn proportional in a tabular slot "10" read "1 0" (oral-instructor's Add students rows), and a code
      // block that turns calt off ("'calt' 0") keeps its "->" as two glyphs.
      const font = style.fontVariantLigatures === 'none' ? null : await shaper(node, style);
      const points = [...chars];
      const NUMERIC = { 'tabular-nums': 'tnum', 'proportional-nums': 'pnum', 'lining-nums': 'lnum', 'oldstyle-nums': 'onum', 'slashed-zero': 'zero', ordinal: 'ordn' };
      const features = Object.fromEntries(style.fontVariantNumeric.split(' ').filter((v) => NUMERIC[v]).map((v) => [NUMERIC[v], true]));
      for (const [, tag, v] of style.fontFeatureSettings.matchAll(/"(\w{4})"\s*(\w*)/g)) features[tag] = !/^(0|off)$/.test(v);
      const run = font?.layout(chars, features);
      if (run?.glyphs.length === points.length) {
        const at = new Map(points.map((c, i) => [points.slice(0, i).join('').length, i])); // UTF-16 offset -> character
        for (const g of glyphs) {
          const i = at.get(g.firstCharacter);
          const shapedGlyph = i !== undefined && run.glyphs[i];
          if (!shapedGlyph || shapedGlyph.id === font.glyphForCodePoint(points[i].codePointAt(0)).id) continue;
          res.document.blobs.push({ bytes: glyphBytes(shapedGlyph.path.commands, font.unitsPerEm) });
          g.commandsBlob = res.document.blobs.length - 1;
        }
      }
    };

    // text-overflow: ellipsis cuts the line short with "…" where its box ends. The converter sizes the layer to
    // the whole text, so Figma showed all of it, or clipped it mid-letter. Figma's truncation does the same
    // job as the ellipsis, on a layer as wide as the box. But Figma draws the payload's glyphs until the text is
    // next edited, so also swap the glyphs that don't fit for a "…", drawn by the converter in the same font.
    // text-overflow belongs to the block that clips, not to an inline span the text sits in (a date range on the
    // one portal's Jobs list is a span in a table cell).
    let box = text.parentElement;
    while (box.parentElement && getComputedStyle(box).display === 'inline') box = box.parentElement;
    const boxStyle = getComputedStyle(box);
    if (boxStyle.textOverflow === 'ellipsis' && box.scrollWidth > box.clientWidth) {
      node.size.x = box.getBoundingClientRect().left + box.clientLeft + box.clientWidth - parseFloat(boxStyle.paddingRight) - rect.x;
      Object.assign(node, { textAutoResize: 'NONE', textTruncation: 'ENDING', maxLines: 1 });
      const { glyph, width } = await ellipsis(style);
      const cut = glyphs.findIndex((g) => g.position.x + g.advance * node.fontSize > node.size.x - width);
      if (glyph && cut >= 0) {
        const { position, firstCharacter } = glyphs[cut];
        glyphs.splice(cut, Infinity, { ...glyph, position: { ...position }, firstCharacter });
      }
      await place();
      continue;
    }

    // Across. The converter trims a text's leading space but puts the layer where the space starts, so " is the"
    // after a bold word came out as "Systemis the", and MUI's " *" after a label touched it. An element's text can
    // start with a text node that is only a space (MUI's asterisk is " ", "*"). Start at the first character drawn.
    const walk = document.createTreeWalker(text.parentElement, NodeFilter.SHOW_TEXT);
    walk.currentNode = text;
    let [shown, at] = text.nodeType === Node.TEXT_NODE ? [text, text.data.search(/\S/)] : [];
    while (at < 0 && (shown = walk.nextNode())) at = shown.data.search(/\S/);
    if (shown && at >= 0 && (shown !== text || at > 0)) {
      const ink = document.createRange();
      ink.setStart(shown, at);
      ink.setEnd(shown, at + 1);
      const char = ink.getClientRects()[0];
      const dx = char && Math.abs(char.top - first.top) < 2 ? char.left - rect.x : 0; // 0 where the browser collapsed it
      if (dx > 0.1 && dx < node.fontSize && free(node) && lines.length === 1) {
        node.transform.m02 += dx;
        node.size.x -= dx;
      } else if (dx > 0.1 && dx < node.fontSize) {
        lines[0].position.x += dx;
        for (const g of glyphs) if (g.firstCharacter < lines[0].endCharacter) g.position.x += dx;
      }
    }
    // And the converter lines centred and right-aligned text up in a box 2-3px wider than the layer (room it
    // keeps for Figma's own line breaking), so button labels sat a pixel right and numbers in a column two.
    // Text too long for its box starts at the left, as in CSS.
    // A one-line layer exactly as wide as its text (a flex item that hugs it) leaves Figma no room when it measures
    // the text a hair wider as it lays it out again: it wrapped half the Branch Selector's names onto a second line.
    if (lines.length === 1 && node.textAlignHorizontal === 'LEFT' && node.size.x - lines[0].width < 1) node.textAutoResize = 'WIDTH_AND_HEIGHT';
    const align = { CENTER: 0.5, RIGHT: 1 }[node.textAlignHorizontal];
    for (const line of align ? lines : []) {
      const bx = Math.max(0, node.size.x - line.width) * align - line.position.x;
      line.position.x += bx;
      for (const g of glyphs) if (g.firstCharacter >= line.firstCharacter && g.firstCharacter < line.endCharacter) g.position.x += bx;
      for (const r of decorations.flatMap((d) => d.rects ?? [])) if (Math.abs(r.y - line.position.y) < line.lineHeight) r.x += bx;
    }

    // -webkit-line-clamp cuts a paragraph off after so many lines. The converter drew every line, whatever the box.
    // The clamp can sit on a wrapper round the paragraph (job cards that clamp a flow-root Box).
    const wrapper = box.parentElement;
    const clamp = parseInt(style.webkitLineClamp) || (wrapper?.children.length === 1 ? parseInt(getComputedStyle(wrapper).webkitLineClamp) : NaN);
    if (clamp > 0 && lines.length > clamp) {
      const end = lines[clamp - 1].endCharacter;
      node.derivedTextData.baselines = lines.slice(0, clamp);
      const kept = (node.derivedTextData.glyphs = glyphs.filter((g) => g.firstCharacter < end));
      node.size.y = clamp * node.lineHeight.value;
      Object.assign(node, { textAutoResize: 'NONE', textTruncation: 'ENDING', maxLines: clamp });
      // CSS ends the last line with "…", cutting what doesn't fit before it, or after the last word if it all fits.
      const { glyph, width } = await ellipsis(style);
      const from = lines[clamp - 1].firstCharacter;
      const cut = kept.findIndex((g) => g.firstCharacter >= from && g.position.x + g.advance * node.fontSize > node.size.x - width);
      let i = cut >= 0 ? cut : kept.length;
      while (i > 0 && !/\S/.test(node.textData.characters[kept[i - 1].firstCharacter])) i--; // straight after the last word
      const prev = kept[i - 1];
      if (glyph && prev) {
        const position = { ...prev.position, x: prev.position.x + prev.advance * node.fontSize };
        kept.splice(i, Infinity, { ...glyph, position, firstCharacter: kept[i]?.firstCharacter ?? prev.firstCharacter });
      }
    } else await place(); // not a clamped paragraph, whose "…" stands on a character Chrome hides
  }

  // Figma draws an angular gradient round the middle of the layer as if the layer were square, from the top
  // (the converter turns it a quarter so the stops line up). CSS sweeps round the box in pixels, starting at
  // `from`. So undo the stretch and turn it by `from`: (p, q) = the point turned back by `from`, in pixels
  // scaled to fit, then the converter's quarter turn (p, q) -> (1 - q, p).
  const conicTransform = (turn, w, h) => {
    const rad = (turn * Math.PI) / 180;
    const s = Math.max(w, h);
    const [a, b, c, d] = [(w / s) * Math.cos(rad), (h / s) * Math.sin(rad), -(w / s) * Math.sin(rad), (h / s) * Math.cos(rad)];
    return { m00: -c, m01: -d, m02: 0.5 + 0.5 * (c + d), m10: a, m11: b, m12: 0.5 - 0.5 * (a + b) };
  };
  // The `from` angle of a centred conic gradient, or null for anything else.
  const conicFrom = (css) => {
    const m = /^conic-gradient\((?:from ([-\d.]+)deg)?([^,]*)/.exec(css);
    return m && !/\bat\b/.test(m[2]) ? parseFloat(m[1] ?? 0) : null;
  };

  // Colours as Figma wants them, 0-1 sRGB. A canvas converts any CSS colour, oklch included; the alpha is read
  // separately, since a canvas pixel only keeps 8 bits of the colour behind a faint alpha.
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgb = (color) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color.replace(/^rgba\((.*),[^,]*\)$/, 'rgb($1)').replace(/\s*\/\s*[\d.]+%?\s*\)$/, ')');
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data;
    return { r: r / 255, g: g / 255, b: b / 255 };
  };

  // A linear, conic or radial gradient as a Figma paint. A mask only uses how transparent it is, so a mask's
  // stops can stay black; a fill keeps its colours.
  // Figma blends stops in sRGB only. CSS blends in oklab unless told otherwise ("to right in oklch longer hue"),
  // and leaves that default out of the computed value, except for legacy colours (rgb(), hex), blended in sRGB.
  const INTERPOLATION = /\bin\s+([a-z0-9-]+(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?)/;
  const gradientArgs = (css) => {
    const args = cssSplit(css.slice(css.indexOf('(') + 1, -1));
    const first = args[0].includes(')') && !INTERPOLATION.test(args[0]) ? '' : args.shift();
    const legacy = args.every((a) => /^(rgba?\(|#|[a-z]+(\s|$))/i.test(a));
    return { args, first, space: INTERPOLATION.exec(first)?.[1] ?? (legacy ? 'srgb' : 'oklab'), srgb: legacy && !INTERPOLATION.test(first) };
  };
  const gradientPaint = (css, { width: w, height: h }, colours = false) => {
    if (!/gradient\(/.test(css)) return null; // a layer can be none or a url(): Pin puts none after a gradient
    const { args, first, space, srgb } = gradientArgs(css);
    const geometry = first.replace(INTERPOLATION, '').trim();
    const conic = css.startsWith('conic');
    const radial = css.startsWith('radial') && radialTransform(css, w, h);
    if (css.startsWith('radial') && !radial) return null;
    const turn = conic ? conicFrom(css) : ({ 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270 }[geometry] ?? (parseFloat(geometry) || 180));
    if (turn == null) return null;
    const rad = (turn * Math.PI) / 180;
    const line = radial ? radial.ray : Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
    // Stop positions can be lengths, percentages or calc(); a box as wide as the gradient line measures them.
    const ruler = document.createElement('div');
    ruler.style.cssText = `position:absolute;visibility:hidden;width:${line}px`;
    ruler.append(document.createElement('div'));
    document.body.append(ruler);
    const stops = args.map((arg) => {
      const [, color, at] = /^([a-z-]+\([^)]*\)|[a-z]+)\s*(.*)$/i.exec(arg) ?? [, arg, ''];
      ruler.firstChild.style.width = at;
      const position = !at ? null : conic ? parseFloat(at) / (at.endsWith('%') ? 100 : 360) : ruler.firstChild.getBoundingClientRect().width / line;
      return { css: color, color: { ...(colours ? rgb(color) : { r: 0, g: 0, b: 0 }), a: cssAlpha(color) }, position };
    });
    ruler.remove();
    // Stops without a position share out the space between their neighbours, as in CSS.
    stops[0].position ??= 0;
    stops.at(-1).position ??= 1;
    for (let i = 1; i < stops.length; i++) {
      let j = i;
      while (stops[j].position == null) j++;
      stops[i].position ??= stops[i - 1].position + (stops[j].position - stops[i - 1].position) / (j - i + 1);
    }
    // So between each pair of stops, add fifteen more, mixed by the browser in the gradient's own colour space.
    // Even "in srgb" blends colours outside sRGB before clamping them, which two clamped stops can't reproduce.
    let paintStops = stops;
    if (colours && !srgb) {
      const probe = document.createElement('div');
      document.body.append(probe);
      paintStops = stops.slice(1).flatMap((to, i) => {
        const from = stops[i];
        return Array.from({ length: 16 }, (_, j) => {
          probe.style.color = `color-mix(in ${space}, ${from.css} ${100 - (j * 100) / 16}%, ${to.css})`;
          const mixed = getComputedStyle(probe).color;
          return { color: { ...rgb(mixed), a: cssAlpha(mixed) }, position: from.position + (j / 16) * (to.position - from.position) };
        });
      });
      paintStops.push(stops.at(-1));
      probe.remove();
    }
    const [m00, m01] = [(w * Math.sin(rad)) / line, (-h * Math.cos(rad)) / line]; // as the converter does
    // Figma's stops end at the edge, CSS's can go past it (a marketing site's panel ends at 103%), so
    // stretch the gradient to the last stop and bring the stops in to match.
    const past = radial ? Math.max(1, ...paintStops.map((s) => s.position)) : 1;
    if (past > 1) {
      paintStops = paintStops.map((s) => ({ ...s, position: s.position / past }));
      const t = radial.transform;
      radial.transform = { m00: t.m00 / past, m01: 0, m02: 0.5 - (0.5 - t.m02) / past, m10: 0, m11: t.m11 / past, m12: 0.5 - (0.5 - t.m12) / past };
    }
    const transform = radial
      ? radial.transform
      : conic
        ? conicTransform(turn, w, h)
        : { m00, m01, m02: 0.5 - 0.5 * (m00 + m01), m10: -m01, m11: m00, m12: 0.5 - 0.5 * (m00 - m01) };
    // CSS fades to a transparent stop in its neighbour's colour; Figma fades to the stop's own, which for
    // "transparent" is black, so a lavender glow came out grey. Give it each neighbour's.
    if (colours) {
      paintStops = paintStops.flatMap((s, i, all) => {
        if (s.color.a > 0) return [s];
        const near = [all[i - 1], all[i + 1]].filter((n) => n?.color.a > 0);
        return near.length ? near.map((n) => ({ ...s, color: { ...n.color, a: 0 } })) : [s];
      });
    }
    const type = radial ? 'GRADIENT_RADIAL' : conic ? 'GRADIENT_ANGULAR' : 'GRADIENT_LINEAR';
    return { type, stops: paintStops.map(({ color, position }) => ({ color, position })), opacity: 1, visible: true, blendMode: 'NORMAL', transform };
  };

  // Figma has alpha masks: a layer marked as a mask hides whatever is above it in the same frame, wherever the
  // mask is transparent. A masked element gets one at the bottom of its frame, and its own fill and stroke
  // move onto a layer above that, so the mask covers them too, as CSS masks the whole element.
  let nextId = Math.max(...res.document.nodeChanges.map((n) => n.guid.localID)) + 1;
  const addLayer = (frame, position, props) =>
    res.document.nodeChanges.push({
      guid: { sessionID: 0, localID: nextId++ },
      phase: 'CREATED',
      parentIndex: { guid: frame.guid, position }, // sorts before the converter's "0", "1", ...
      type: 'RECTANGLE',
      stackPositioning: 'ABSOLUTE', // so an auto-layout frame doesn't line it up with the children
      visible: true,
      opacity: 1,
      size: { ...frame.size },
      transform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 },
      ...props,
    });
  // Background gradients sized or placed inside their box came out stretched over the whole box, mixed into one:
  // a code block's scroll cue (a 32px fade at each end, kept still by background-attachment, over a 12px shadow) drew
  // as vertical bands (oral-instructor's Student questions, long code block). A Figma fill covers its whole layer, so
  // each gradient becomes a layer the size of its tile, cut to where backgrounds paint. Returns, top layer first, each
  // one's paint and rectangle in the box (null for one wholly outside), or null where that can't be worked out: a
  // picture, a tile that repeats into the box, a length that isn't px or %, round corners on a box that doesn't clip.
  const backgroundTiles = (node, el, s, box, layers) => {
    if (!layers.every((l) => l === 'none' || /^(linear|radial|conic)-gradient\(/.test(l)) || s.transform !== 'none') return null;
    if (node.frameMaskDisabled !== false && ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].some((c) => parseFloat(s[`border${c}Radius`]))) return null;
    const list = (p) => cssSplit(s[p]);
    const [sizes, xs, ys, repeats, origins, clips, attached] = ['backgroundSize', 'backgroundPositionX', 'backgroundPositionY', 'backgroundRepeat', 'backgroundOrigin', 'backgroundClip', 'backgroundAttachment'].map(list);
    const [bt, br, bb, bl, pt, pr, pb, pl] = ['borderTop', 'borderRight', 'borderBottom', 'borderLeft'].map((b) => parseFloat(s[`${b}Width`])).concat(['Top', 'Right', 'Bottom', 'Left'].map((p) => parseFloat(s[`padding${p}`])));
    const areas = {
      'border-box': { x: 0, y: 0, w: box.width, h: box.height },
      'padding-box': { x: bl, y: bt, w: box.width - bl - br, h: box.height - bt - bb },
      'content-box': { x: bl + pl, y: bt + pt, w: box.width - bl - br - pl - pr, h: box.height - bt - bb - pt - pb },
    };
    const len = (v, ref) => (/^-?[\d.]+px$/.test(v) ? parseFloat(v) : /^-?[\d.]+%$/.test(v) ? (parseFloat(v) / 100) * ref : NaN);
    const place = (v, free) => {
      const [, edge, rest] = /^(?:(left|right|top|bottom)\s+)?(.+)$/.exec(v);
      return /right|bottom/.test(edge) ? free - len(rest, free) : len(rest, free);
    };
    const tiles = layers.map((css, i) => {
      const at = (a) => a[i % a.length];
      const origin = areas[at(origins)];
      const clip = areas[at(clips)];
      if (!origin || !clip) return undefined; // background-clip: text
      const area = { local: { ...origin, x: origin.x - el.scrollLeft, y: origin.y - el.scrollTop, w: origin.w + el.scrollWidth - el.clientWidth, h: origin.h + el.scrollHeight - el.clientHeight }, fixed: { x: -box.left, y: -box.top, w: innerWidth, h: innerHeight } }[at(attached)] ?? origin;
      const size = at(sizes);
      const [sw, sh = 'auto'] = /^(cover|contain)$/.test(size) ? ['auto'] : size.split(' ');
      const [w, h] = [sw === 'auto' ? area.w : len(sw, area.w), sh === 'auto' ? area.h : len(sh, area.h)];
      const t = { x: area.x + place(at(xs), area.w - w), y: area.y + place(at(ys), area.h - h), w, h };
      if (Object.values(t).some(Number.isNaN)) return undefined;
      const repeat = { 'repeat-x': ['repeat', 'no-repeat'], 'repeat-y': ['no-repeat', 'repeat'] }[at(repeats)] ?? [...at(repeats).split(' '), at(repeats)].slice(0, 2);
      if ((repeat[0] !== 'no-repeat' && (t.x > clip.x || t.x + t.w < clip.x + clip.w)) || (repeat[1] !== 'no-repeat' && (t.y > clip.y || t.y + t.h < clip.y + clip.h))) return undefined;
      const r = { x: Math.max(t.x, clip.x), y: Math.max(t.y, clip.y) };
      Object.assign(r, { w: Math.min(t.x + t.w, clip.x + clip.w) - r.x, h: Math.min(t.y + t.h, clip.y + clip.h) - r.y });
      if (css === 'none' || r.w <= 0 || r.h <= 0) return null;
      const paint = gradientPaint(css, { width: t.w, height: t.h }, true);
      if (!paint) return undefined;
      // The paint's transform maps the tile's 0-1 box; the layer's is the rectangle's, which sits inside the tile.
      const [ax, ay, cx, cy] = [r.w / t.w, r.h / t.h, (r.x - t.x) / t.w, (r.y - t.y) / t.h];
      const m = paint.transform;
      paint.transform = { m00: m.m00 * ax, m01: m.m01 * ay, m02: m.m00 * cx + m.m01 * cy + m.m02, m10: m.m10 * ax, m11: m.m11 * ay, m12: m.m10 * cx + m.m11 * cy + m.m12 };
      return { paint, r };
    });
    return tiles.includes(undefined) ? null : tiles;
  };
  // The converter places an SVG shape at its box but measures the shape by the points of its path, and splits
  // each arc into equal pieces, so an arc across an axis lost its outermost point: the donut's 35% slice came
  // out 11px narrower and 11px left. These are the points it used (absolute commands only; d3 writes those).
  const pathPoints = (d) => {
    if (/[a-df-z]/.test(d)) return null;
    const points = [];
    let [x, y, sx, sy] = [0, 0, 0, 0];
    for (const [, c, list] of d.matchAll(/([A-Z])([^A-Z]*)/g)) {
      const n = (list.match(/-?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/gi) ?? []).map(Number);
      const step = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }[c];
      if (!step) [x, y] = [sx, sy];
      for (let i = 0; step && i + step <= n.length; i += step) {
        const a = n.slice(i, i + step);
        const [nx, ny] = c === 'H' ? [a[0], y] : c === 'V' ? [x, a[0]] : a.slice(-2);
        if (c === 'A' && a[0] && a[1] && !a[2]) {
          // The arc's centre, as SVG defines it, then the ends of the converter's pieces (arcToBezier).
          let [rx, ry] = [a[0], a[1]];
          const [dx, dy] = [(x - nx) / 2, (y - ny) / 2];
          const l = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
          if (l > 1) [rx, ry] = [rx * Math.sqrt(l), ry * Math.sqrt(l)];
          const q = Math.max(0, (rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx) / (rx * rx * dy * dy + ry * ry * dx * dx));
          const f = (a[3] === a[4] ? -1 : 1) * Math.sqrt(q);
          const [cx, cy] = [(f * rx * dy) / ry, (-f * ry * dx) / rx];
          const t1 = Math.atan2((dy - cy) / ry, (dx - cx) / rx);
          let dt = Math.atan2((-dy - cy) / ry, (-dx - cx) / rx) - t1;
          if (!a[4] && dt > 0) dt -= 2 * Math.PI;
          else if (a[4] && dt < 0) dt += 2 * Math.PI;
          const pieces = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)));
          for (let k = 1; k < pieces; k++) {
            const t = t1 + (k * dt) / pieces;
            points.push([cx + (x + nx) / 2 + rx * Math.cos(t), cy + (y + ny) / 2 + ry * Math.sin(t)]);
          }
        }
        points.push([nx, ny]);
        [x, y] = [nx, ny];
        if (c === 'M' && !i) [sx, sy] = [x, y];
      }
    }
    return points;
  };
  // An SVG linearGradient in the shape's own box (the default) as a Figma paint: Figma's transform maps the
  // layer's 0-1 box to a line from (0, 0.5) to (1, 0.5), and an SVG gradient stretches with the box the same way.
  const svgGradientPaint = (grad, style) => {
    if (!grad || grad.getAttribute('gradientUnits') === 'userSpaceOnUse' || grad.hasAttribute('gradientTransform')) return null;
    const at = (name, fallback) => {
      const v = grad.getAttribute(name) ?? fallback;
      return parseFloat(v) / (v.endsWith('%') ? 100 : 1);
    };
    const [x1, y1, x2, y2] = [at('x1', '0%'), at('y1', '0%'), at('x2', '100%'), at('y2', '0%')];
    const [vx, vy] = [x2 - x1, y2 - y1];
    const l = vx * vx + vy * vy;
    if (!l) return null;
    const stops = [...grad.querySelectorAll('stop')].map((s) => {
      const { stopColor, stopOpacity } = getComputedStyle(s);
      const offset = s.getAttribute('offset') ?? '0';
      return { color: { ...rgb(stopColor), a: cssAlpha(stopColor) * stopOpacity }, position: parseFloat(offset) / (offset.endsWith('%') ? 100 : 1) };
    });
    const transform = { m00: vx / l, m01: vy / l, m02: -(vx * x1 + vy * y1) / l, m10: -vy / l, m11: vx / l, m12: 0.5 - (vx * y1 - vy * x1) / l };
    return stops.length && { type: 'GRADIENT_LINEAR', stops, opacity: +style.fillOpacity, visible: true, blendMode: 'NORMAL', transform };
  };
  const kids = new Map();
  for (const c of res.document.nodeChanges) if (c.parentIndex) kids.set(key(c.parentIndex.guid), [...(kids.get(key(c.parentIndex.guid)) ?? []), c]);
  // A frame's children were measured where its flip put them, and flipping the frame would move them again.
  const mirror = (n, fx, fy) => {
    for (const c of kids.get(key(n.guid)) ?? []) {
      if (fx) c.transform.m02 = n.size.x - c.transform.m02 - c.size.x;
      if (fy) c.transform.m12 = n.size.y - c.transform.m12 - c.size.y;
      mirror(c, fx, fy);
    }
  };

  let renamed = 0;
  const instances = []; // layers to swap for a library's components: the snapshot's matches (components.mjs)
  for (const node of res.document.nodeChanges) {
    const el = node.guid && elements.get(key(node.guid));
    if (!el) continue;
    if (linked.has(el)) instances.push({ guid: key(node.guid), ...linked.get(el) });
    const n = muiName(el);
    if (n) {
      node.name = n;
      if (!el.dataset.pseudo && !el.dataset.icon) renamed += 1;
    }
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (node.type === 'VECTOR') {
      const grad = el.dataset.gradient && svgGradientPaint(document.getElementById(el.dataset.gradient), style);
      if (grad) node.fillPaints = [grad];
      const clipped = el.dataset.textGradient && gradientPaint(el.dataset.textGradient, box, true);
      if (clipped) node.fillPaints = [clipped];
      // It ignores filter: brightness(), which MUI charts put on every area. A solid or gradient fill can take it.
      const bright = +(/^brightness\(([\d.]+)\)$/.exec(style.filter)?.[1] ?? 1);
      for (const p of bright === 1 ? [] : [...(node.fillPaints ?? []), ...(node.strokePaints ?? [])]) {
        for (const c of p.color ? [p.color] : (p.stops ?? []).map((s) => s.color)) for (const ch of 'rgb') c[ch] = Math.min(1, c[ch] * bright);
      }
      const points = el.tagName === 'path' && /A/.test(el.getAttribute('d')) && pathPoints(el.getAttribute('d'));
      const bb = points?.length && el.getBBox();
      if (bb?.width) {
        const s = box.width / bb.width;
        node.transform.m02 += (Math.min(...points.map((p) => p[0])) - bb.x) * s;
        node.transform.m12 += (Math.min(...points.map((p) => p[1])) - bb.y) * s;
      }
    }
    // The converter applies CSS transforms to leaf elements only. A flip or half turn of a whole element (an
    // expand chevron) keeps its box, so it can go on the frame.
    const t = style.transform !== 'none' && new DOMMatrix(style.transform);
    if (t && node.type === 'FRAME' && node.transform.m00 === 1 && node.transform.m11 === 1 && !t.b && !t.c && Math.abs(t.a) === 1 && Math.abs(t.d) === 1 && (t.a < 0 || t.d < 0)) {
      mirror(node, t.a < 0, t.d < 0);
      Object.assign(node.transform, { m00: t.a, m11: t.d });
      if (t.a < 0) node.transform.m02 += node.size.x;
      if (t.d < 0) node.transform.m12 += node.size.y;
    }
    // The converter clips only overflow: hidden. auto, scroll and clip clip too (a carousel, a wide table).
    if (node.type === 'FRAME' && [style.overflowX, style.overflowY].some((o) => o !== 'visible')) node.frameMaskDisabled = false;
    // Figma ignores a shadow's spread on a frame that doesn't clip, so a marketing site's tight card shadows (spread
    // -26px) came out big and dark. Clip a frame whose contents stay inside it, as clipping then hides nothing.
    if (node.type === 'FRAME' && node.effects?.some((e) => e.spread) && el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) node.frameMaskDisabled = false;
    // Nor does it read clip-path. For a polygon, clip to its body: a notch (a popup's pointer) is lost.
    if (node.type === 'FRAME' && style.clipPath.startsWith('polygon(')) {
      const ys = cssSplit(style.clipPath.slice(8, -1)).map((p) => p.trim().split(/\s+(?![^(]*\))/)[1]);
      const ruler = document.createElement('div');
      ruler.style.cssText = `position:absolute;height:${box.height}px`;
      ruler.append(document.createElement('div'));
      document.body.append(ruler);
      const px = ys.map((y) => ((ruler.firstChild.style.cssText = `position:absolute;top:${y}`), ruler.firstChild.offsetTop));
      ruler.remove();
      const tops = [...new Set(px)].sort((a, b) => a - b);
      const top = px.filter((y) => y === tops[0]).length === 1 ? tops[1] : tops[0];
      if (top > 0 && top < node.size.y) {
        node.transform.m12 += top;
        node.size.y -= top;
        node.frameMaskDisabled = false;
        for (const c of kids.get(key(node.guid)) ?? []) c.transform.m12 -= top;
      }
    }
    // A zero-offset, unblurred inset shadow is a border (a selected tile's ring), which Figma drew nothing of.
    const inset = node.effects?.findIndex((e) => e.type === 'INNER_SHADOW' && !e.radius && !e.offset?.x && !e.offset?.y && e.spread > 0) ?? -1;
    if (inset >= 0 && !node.strokePaints?.length) {
      const [e] = node.effects.splice(inset, 1);
      node.strokePaints = [{ type: 'SOLID', color: { ...e.color, a: 1 }, opacity: e.color.a, visible: true, blendMode: 'NORMAL' }];
      Object.assign(node, { strokeWeight: e.spread, strokeAlign: 'INSIDE' });
    }
    const layers = style.backgroundImage === 'none' ? [] : cssSplit(style.backgroundImage);
    const radial = node.fillPaints?.find((p) => p.type === 'GRADIENT_RADIAL');
    const angular = node.fillPaints?.find((p) => p.type === 'GRADIENT_ANGULAR');
    const sized = node.type === 'FRAME' && layers.length && !(/^(auto(, |$))+$/.test(style.backgroundSize) && /^(0% 0%(, |$))+$/.test(style.backgroundPosition)) && backgroundTiles(node, el, style, box, layers);
    if (sized) {
      node.fillPaints = (node.fillPaints ?? []).filter((p) => p.type === 'SOLID');
      sized.forEach((t, i) => t && addLayer(node, `"${String(sized.length - i).padStart(3, '0')}`, { name: 'Background', fillPaints: [t.paint], size: { x: t.r.w, y: t.r.h }, transform: { m00: 1, m01: 0, m02: t.r.x, m10: 0, m11: 1, m12: t.r.y } }));
    } else if (layers.length > 1 && /^(auto(, |$))+$/.test(style.backgroundSize)) {
      // The converter paints one layer of a layered background, and mixes up the rest. Figma stacks fills
      // too, but bottom first, where CSS lists the top layer first.
      const paints = layers.map((l) => gradientPaint(l, box, true));
      if (paints.every(Boolean)) node.fillPaints = [...(node.fillPaints ?? []).filter((p) => p.type === 'SOLID'), ...paints.reverse()];
    } else if (layers.length === 1 && /^auto( auto)?$/.test(style.backgroundSize) && !/^(repeating-|url)/.test(layers[0]) && node.fillPaints?.some((p) => p.type.startsWith('GRADIENT')) && !gradientArgs(layers[0]).srgb && gradientPaint(layers[0], box, true)) {
      // A one-layer gradient in modern colours (oklch): paint it here too, for the colour space.
      node.fillPaints = [...node.fillPaints.filter((p) => p.type === 'SOLID'), gradientPaint(layers[0], box, true)];
    } else if (radial && layers.length === 1) {
      // The converter measures the stops along its own radius, not the one CSS draws, so a ring came out of place.
      const paint = /^auto( auto)?$/.test(style.backgroundSize) && gradientPaint(layers[0], box, true);
      if (paint) node.fillPaints = [...node.fillPaints.filter((p) => p.type === 'SOLID'), paint];
      else radial.transform = radialTransform(layers[0], box.width, box.height)?.transform ?? radial.transform;
    } else if (angular && layers.length === 1 && conicFrom(layers[0]) != null) {
      angular.transform = conicTransform(conicFrom(layers[0]), box.width, box.height);
    }
    // The converter ignores mix-blend-mode. Figma's blend modes have the same names, bar two.
    const blend = style.mixBlendMode;
    if (blend !== 'normal') node.blendMode = { 'plus-lighter': 'LINEAR_DODGE', 'plus-darker': 'LINEAR_BURN' }[blend] ?? blend.toUpperCase().replace('-', '_');
    if (el.dataset.ring) {
      node.strokePaints = node.fillPaints ?? [];
      node.fillPaints = [];
      node.strokeWeight = +el.dataset.ring;
      node.strokeAlign = 'INSIDE';
      // Chrome draws boxes on whole pixels. Left between two, a 1px gradient border came out as a pale 2px line.
      if (free(node)) for (const m of ['m02', 'm12']) node.transform[m] += Math.round(offset(node, m)) - offset(node, m);
    }
    if (el.dataset.mask && node.type === 'FRAME') {
      if (node.fillPaints?.length || node.strokePaints?.length) {
        const paint = Object.entries(node).filter(([k]) => /^(fillPaints|stroke|cornerRadius|rectangle.*Radi|cornerSmoothing)/.test(k));
        addLayer(node, '"', { name: 'Fill', ...Object.fromEntries(paint) });
        Object.assign(node, { fillPaints: [], strokePaints: [] });
      }
      addLayer(node, '!', { name: 'Mask', mask: true, maskType: 'ALPHA', fillPaints: [gradientPaint(el.dataset.mask, box)] });
      // Figma doesn't mask a frame that clips, so the rounded cards in a marketing site's carousel kept hard
      // edges where the page fades them. An unclipped frame round the children, above the mask, gets masked.
      const inside = (kids.get(key(node.guid)) ?? []).filter((c) => !c.mask && c.name !== 'Fill');
      if (inside.some((c) => c.type === 'FRAME')) {
        addLayer(node, '$', { type: 'FRAME', name: 'Masked', fillPaints: [], frameMaskDisabled: true });
        const wrap = res.document.nodeChanges.at(-1);
        for (const c of inside) c.parentIndex = { ...c.parentIndex, guid: wrap.guid };
        kids.set(key(wrap.guid), inside);
        kids.set(key(node.guid), (kids.get(key(node.guid)) ?? []).filter((c) => !inside.includes(c)).concat(wrap));
        if (node.stackMode && node.stackMode !== 'NONE') Object.assign(node, { stackPrimarySizing: 'FIXED', stackCounterSizing: 'FIXED' });
      }
    }
  }
  // The converter numbers each frame's children "0", "1", ... "10", but Figma orders layers by comparing these
  // as text, so "10" came before "2", and in an auto-layout frame the 11th child on jumped up the list.
  for (const { parentIndex: p } of res.document.nodeChanges) if (/^\d+$/.test(p?.position)) p.position = p.position.padStart(6, '0');
  // The frame is the window. When the body is taller (an app that scrolls the window, not a panel), the converter
  // doesn't make the body fill the frame, and the frame has no sizing of its own, so Figma grew it to hug the body:
  // 3,746px of mostly empty page. Fix the frame's height and make the body fill it, as on every other site.
  const frame = res.document.nodeChanges.find((n) => n.type === 'FRAME' && parent(n)?.type === 'CANVAS');
  Object.assign(frame, { stackPrimarySizing: 'FIXED', stackCounterSizing: 'FIXED' });
  for (const n of kids.get(key(frame.guid)) ?? []) Object.assign(n, { stackChildPrimaryGrow: 1, stackPrimarySizing: 'FIXED' });
  const zOf = (style) => (style.zIndex === 'auto' ? 0 : +style.zIndex);
  // The z-indexes a box's positioned descendants paint at among its siblings. One that starts a stacking context
  // keeps its own descendants' z-indexes inside it: counting them lifted Loxo Source's full-page view, which holds a
  // raised menu, over an upgrade dialog opened after it.
  const layerZ = (e) =>
    [...e.children].flatMap((c) => {
      const s = getComputedStyle(c);
      if (s.position === 'static') return layerZ(c);
      return s.zIndex !== 'auto' || /fixed|sticky/.test(s.position) ? [zOf(s)] : [zOf(s), ...layerZ(c)];
    });
  const bare = (s) => s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage === 'none' && s.boxShadow === 'none' && !['Top', 'Right', 'Bottom', 'Left'].some((side) => parseFloat(s[`border${side}Width`]));
  const positionedOnly = (e) =>
    bare(getComputedStyle(e)) &&
    [...e.childNodes].every((c) => (c.nodeType === Node.TEXT_NODE ? !c.data.trim() : c.nodeType !== Node.ELEMENT_NODE || getComputedStyle(c).position !== 'static' || positionedOnly(c)));
  for (const node of res.document.nodeChanges) {
    // The converter's CSS outline ring overhangs its frame, but in an auto-layout frame Figma laid it out as the
    // first child and pushed the real children down by the ring's height.
    if (node.name === 'Outline' && parent(node)?.stackMode && parent(node).stackMode !== 'NONE') node.stackPositioning = 'ABSOLUTE';
    // The converter has no glyph for a no-break space and falls back to glyph blob 0, the first letter it drew,
    // so "© 2026" showed as "©T2026T". A space draws nothing, so drop its glyph.
    const chars = node.textData?.characters;
    const glyphs = node.derivedTextData?.glyphs;
    if (glyphs && glyphs.length === chars?.length) node.derivedTextData.glyphs = glyphs.filter((g) => !/[\u00a0\u2007\u202f]/.test(chars[g.firstCharacter]));
    // The converter shapes text in Google Fonts' Latin subset, which has no "\u2192", and drew the first glyph instead (a
    // "U" on a marketing site's buttons). Left unshaped, the layer is shaped by Figma, in the whole font.
    if (glyphs && /[^\u0000-\u024f\u2000-\u206f\u20ac\u2122\u2191\u2193\u2212\u2215]/.test(chars)) delete node.derivedTextData;
    const el = node.guid && elements.get(key(node.guid));
    if (!el || !/^\d+$/.test(node.parentIndex?.position)) continue;
    const style = getComputedStyle(el);
    // CSS paints a negative z-index child under its in-flow siblings, but the converter stacks it above them, so an
    // open dialog came out under its backdrop (MUI's Backdrop is z-index: -1 in the modal), and a code highlight
    // covered its text. '#' sorts after the mask layers ('!' and '"') and before '000000'.
    if (free(node) && style.position !== 'static' && zOf(style) < 0) node.parentIndex.position = `#${node.parentIndex.position}`;
    // The converter also puts non-positioned children first. An empty static <div> holding a positioned popup (a
    // portal, like Wikipedia's language panel at the end of the page) then sat under a positioned sibling, the page
    // container, which CSS paints below the popup. Move it up to just after the siblings that paint below it.
    // So is a static box that paints nothing and holds only positioned boxes: each Loxo button is a positioned white
    // background, then a static box round the positioned label, which CSS paints over the background.
    const { width, height } = el.getBoundingClientRect();
    if (style.position !== 'static' || !el.children.length || (width && height && !positionedOnly(el))) continue;
    // Its lowest layer: a sheet's body holds a sticky table header at z-index 10, and lifted by that, the whole body
    // went over the sheet's footer, which comes later at z 0 (oral-instructor add-students-csv-problems).
    // Nothing positioned inside (an icon's SVG, which counts as holding only positioned boxes) leaves it where it is.
    const z = Math.min(...layerZ(el));
    if (!(z >= 0 && z < Infinity)) continue;
    const siblings = kids.get(key(node.parentIndex.guid)) ?? [];
    const under = siblings.filter((n) => {
      const sibling = n !== node && elements.get(key(n.guid));
      const s = sibling && getComputedStyle(sibling);
      const earlier = sibling && sibling.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING; // ties go by page order
      return s && (s.position === 'static' || zOf(s) < z || (zOf(s) === z && earlier));
    });
    const last = under.map((n) => n.parentIndex.position).sort().at(-1);
    // In an auto-layout frame the order is also the flow, so only move past layers that are out of it (Loxo's
    // button backgrounds are).
    const at = node.parentIndex.position;
    const reorders = !free(node) && siblings.some((n) => n !== node && n.stackPositioning !== 'ABSOLUTE' && n.parentIndex.position > at && n.parentIndex.position <= last);
    if (last > at && !reorders) node.parentIndex.position = `${last}5`; // "000004" < "0000045" < "000005"
  }
  // A display: contents element has no box, so the converter gave it a 0px frame at the page's corner. In an
  // auto-layout frame, Figma moved that frame to its place in the flow, and its children with it: Loxo Source's
  // filters came out 110px too low. As in CSS, its children belong to its parent, so move them there. Innermost
  // first, so each lands in the nearest real box. Not one holding a mask layer, which would mask its new siblings.
  const gone = new Set();
  const reflow = new Set();
  for (const node of [...res.document.nodeChanges].reverse()) {
    const el = node.guid && elements.get(key(node.guid));
    const children = kids.get(key(node.guid)) ?? [];
    if (!el || !node.parentIndex || getComputedStyle(el).display !== 'contents' || children.some((c) => c.mask)) continue;
    for (const child of children) {
      child.parentIndex = { ...child.parentIndex, guid: node.parentIndex.guid, position: node.parentIndex.position + child.parentIndex.position };
      child.transform = { ...child.transform, m02: child.transform.m02 + node.transform.m02, m12: child.transform.m12 + node.transform.m12 };
      kids.get(key(node.parentIndex.guid))?.push(child);
    }
    gone.add(node);
    reflow.add(parent(node));
  }
  res.document.nodeChanges = res.document.nodeChanges.filter((n) => !gone.has(n));
  // The converter worked out those parents' gaps from the 0px frame's position (Loxo's filters had a gap of -113px),
  // so work them out again from where the children now are.
  for (const p of reflow) {
    if (!p || gone.has(p) || !p.stackMode || p.stackMode === 'NONE') continue;
    const [m, size, start] = p.stackMode === 'VERTICAL' ? ['m12', 'y', 'stackVerticalPadding'] : ['m02', 'x', 'stackHorizontalPadding'];
    const flow = (kids.get(key(p.guid)) ?? []).filter((c) => !gone.has(c) && c.stackPositioning !== 'ABSOLUTE').sort((a, b) => (a.parentIndex.position < b.parentIndex.position ? -1 : 1));
    const gaps = flow.slice(1).map((c, i) => c.transform[m] - (flow[i].transform[m] + flow[i].size[size])).sort((a, b) => a - b);
    if (gaps.length) p.stackSpacing = gaps[gaps.length >> 1];
    if (flow.length) p[start] = flow[0].transform[m];
  }
  // The converter cuts a dashed border into pieces, but not on an auto-layout frame, where it keeps one solid stroke:
  // the drop zone on oral-instructor 4-csv-drag. Dash that stroke as Chrome does, three widths on and two off.
  for (const [guid, el] of elements) {
    const node = byGuid.get(guid);
    const s = getComputedStyle(el);
    if (node?.strokeWeight && !node.dashPattern && ['Top', 'Right', 'Bottom', 'Left'].every((side) => s[`border${side}Style`] === 'dashed')) {
      node.dashPattern = [3 * node.strokeWeight, 2 * node.strokeWeight];
    }
  }
  // CSS paints a positioned box with a z-index in its nearest stacking context, but the converter keeps it in its
  // parent's frame, under whatever comes after that parent: the help window on oral-student 3-help sat under the
  // page's cards, and the account menu on oral-instructor 2-account-menu under two buttons. Lift each absolute or
  // fixed one that something later in the page overlaps into the frame of the box it stacks in, above that frame's
  // other layers by z-index; the rest keep their place, so the layers stay where a designer looks for them. Not
  // past a box that clips, which would show what CSS hides.
  const stacks = (e) => {
    const s = getComputedStyle(e);
    return e === root || /fixed|sticky/.test(s.position) || (s.zIndex !== 'auto' && (s.position !== 'static' || /flex|grid/.test(getComputedStyle(e.parentElement).display))) ||
      +s.opacity < 1 || s.transform !== 'none' || s.filter !== 'none' || s.isolation === 'isolate' || s.mixBlendMode !== 'normal' || /paint|layout|strict|content/.test(s.contain);
  };
  const nodeOf = new Map([...elements].map(([guid, el]) => [el, byGuid.get(guid)]).filter(([, n]) => n && !gone.has(n)));
  const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  // Only what paints over it counts: MUI's outlined inputs have a transparent fieldset over their icons.
  const paints = (e, box) => {
    const s = getComputedStyle(e);
    return meets(box, e.getBoundingClientRect()) && (cssAlpha(s.backgroundColor) > 0 || s.backgroundImage !== 'none' || /^(IMG|svg)$/.test(e.tagName));
  };
  const covered = (el, host) => {
    const box = el.getBoundingClientRect();
    for (let a = el; a && a !== host; a = a.parentElement) {
      for (let s = a.nextElementSibling; s; s = s.nextElementSibling) if ([s, ...s.querySelectorAll('*')].some((e) => paints(e, box))) return true;
    }
    return false;
  };
  const candidates = [];
  for (const [el, node] of nodeOf) {
    const s = getComputedStyle(el);
    if (!/absolute|fixed/.test(s.position) || zOf(s) <= 0 || !node.parentIndex || node.transform?.m01 || node.transform?.m10) continue;
    let host = el.parentElement;
    let clipped = false;
    for (; host && !stacks(host); host = host.parentElement) clipped ||= getComputedStyle(host).overflow !== 'visible';
    if (clipped || !host) continue;
    let frame = host;
    while (frame && !nodeOf.has(frame)) frame = frame.parentElement;
    const into = frame && nodeOf.get(frame);
    if (into) candidates.push({ el, node, host, into, z: zOf(s), box: el.getBoundingClientRect(), lift: into !== parent(node) && covered(el, host) });
  }
  // A lifted box goes above everything in its new frame but the boxes lifted with it, so one that should paint above it
  // has to come too: the webcam on oral-student 4-submit-unanswered, lifted out from under the dialog's backdrop,
  // went over the dialog, which nothing covers.
  for (let more = true; more; ) {
    more = false;
    for (const c of candidates) {
      if (c.lift || c.into === parent(c.node)) continue;
      if (candidates.some((l) => l.lift && l.host === c.host && l.z <= c.z && meets(l.box, c.box))) more = c.lift = true;
    }
  }
  for (const { node, into, z, lift } of candidates) {
    const position = `~${String(z).padStart(6, '0')}${node.parentIndex.position}`; // '~' sorts after every other key
    if (lift) {
      const [x, y] = [offset(node, 'm02') - offset(into, 'm02'), offset(node, 'm12') - offset(into, 'm12')];
      const from = kids.get(key(node.parentIndex.guid));
      from?.splice(from.indexOf(node), 1);
      kids.set(key(into.guid), [...(kids.get(key(into.guid)) ?? []), node]);
      node.parentIndex = { guid: into.guid, position };
      // Pinned top-left: the converter pins a fixed backdrop to the bottom, and the body it now sits in is one Figma
      // shrinks to the window, which moved the invite dialog on oral-instructor 6-invite-modal 403px up.
      Object.assign(node, { transform: { ...node.transform, m02: x, m12: y }, horizontalConstraint: 'MIN', verticalConstraint: 'MIN' });
      if (into.stackMode && into.stackMode !== 'NONE') node.stackPositioning = 'ABSOLUTE';
    } else if (into === parent(node) && free(node)) node.parentIndex = { ...node.parentIndex, position };
  }
  // Fontsource and Figma spell this family differently, and Figma drew its runs in nothing: the top bar's "⌘K" showed
  // "K". Last, as the font loaders above need Fontsource's spelling.
  for (const n of res.document.nodeChanges) {
    for (const f of [n.fontName, ...(n.derivedTextData?.fontMetaData ?? []).map((m) => m.key)]) if (f?.family === 'Noto Sans Symbols 2') f.family = 'Noto Sans Symbols2';
  }
  return {
    html: composeClipboardHtml(encodeFigmaData(res.document).base64),
    layers: res.document.nodeChanges.length,
    renamed,
    instances,
  };
};
