// <lofting-copy for="example-1"></lofting-copy>: a "Copy to Figma" button for a docs site. A click copies the element it
// names (an id or a CSS selector; without one, the element just before the button) into the clipboard in Figma's own
// page-capture format, so it pastes into Figma as editable layers. No extension needed.
//
// The converter (tools/capture/extension/tab.mjs, the extension's own) rewrites the page it reads, so it runs on a copy:
// a hidden frame holding the page's styles, the element's ancestors, and the element itself at the size it is drawn.
// The converter is loaded into that frame on each click, so the button costs a few kilobytes until someone clicks it.
// It fetches only what the page itself uses (its stylesheets, fonts and pictures, mostly from the browser's cache).

const FILE = 'button-converter.js';
// The converter beside this file, then lofting.dev's copy of this version's (site/build.mjs keeps each one), for a bundler
// that didn't copy it (Vite's dev server). VERSION: this package's, set by build.mjs.
const converters = [];
try {
  converters.push(typeof document !== 'undefined' && document.currentScript?.src ? new URL(FILE, document.currentScript.src).href : new URL('./button-converter.js', import.meta.url).href);
} catch {}
converters.push(`https://lofting.dev/button-converter@${VERSION}.js`);

const CSS = `
:host { display: inline-flex; width: fit-content; align-items: center; gap: 8px; font-size: var(--lofting-font-size, 13px); }
button { font: inherit; line-height: 1.4; white-space: nowrap; cursor: pointer; padding: var(--lofting-padding, 4px 10px); color: var(--lofting-color, inherit);
  background: var(--lofting-background, transparent); border: var(--lofting-border, 1px solid color-mix(in srgb, currentColor 30%, transparent));
  border-radius: var(--lofting-radius, 6px); }
button:hover { background: var(--lofting-hover-background, color-mix(in srgb, currentColor 8%, transparent)); }
button:focus-visible { outline: 2px solid var(--lofting-focus, #0d99ff); outline-offset: 2px; }
button[aria-busy="true"] { cursor: progress; }
[role="status"]:empty { display: none; }
`;

const Base = typeof HTMLElement === 'undefined' ? class {} : HTMLElement; // importable during server rendering

class LoftingCopy extends Base {
  connectedCallback() {
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><button type="button" part="button"><slot>Copy to Figma</slot></button><span part="status" role="status" aria-live="polite"></span>`;
    this.button = root.querySelector('button');
    this.status = root.querySelector('[role="status"]');
    this.button.addEventListener('click', () => this.copy());
  }

  say(text, clear) {
    clearTimeout(this.clearing);
    this.status.textContent = text;
    if (clear) this.clearing = setTimeout(() => (this.status.textContent = ''), 6000);
  }

  target() {
    const name = this.getAttribute('for');
    if (!name) return this.previousElementSibling;
    try {
      return document.getElementById(name) ?? document.querySelector(name);
    } catch {
      return null; // not an id and not a selector
    }
  }

  async copy() {
    if (this.button.getAttribute('aria-busy') === 'true') return;
    // A second click after the browser wouldn't wait for the copy: the copy is ready, and this click can write it.
    if (this.ready) {
      const html = this.ready;
      this.ready = null;
      return write(html).then(() => this.say('Copied. Paste into Figma.', true), (err) => this.say(`Couldn't copy: ${err.message}`, true));
    }
    const el = this.target();
    if (!el) return this.say(`Couldn't copy: nothing on the page matches "${this.getAttribute('for') ?? ''}".`, true);
    this.button.setAttribute('aria-busy', 'true');
    this.say('Copying…');
    const job = convert(el, this.getAttribute('name') || document.title);
    try {
      // Written within the click, with the copy to follow: browsers allow a clipboard write only straight after a click.
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': job.then((html) => new Blob([html], { type: 'text/html' })) })]);
      this.say('Copied. Paste into Figma.', true);
    } catch {
      try {
        this.ready = await job;
        this.say('Ready. Click again to copy.');
      } catch (err) {
        this.say(`Couldn't copy: ${err.message}`, true);
      }
    } finally {
      this.button.removeAttribute('aria-busy');
    }
  }
}

// The clipboard as HTML, which is what Figma reads on paste. A copy event first, which every browser allows in a click.
async function write(html) {
  const put = (e) => (e.clipboardData.setData('text/html', html), e.preventDefault());
  document.addEventListener('copy', put, { once: true, capture: true });
  const copied = document.execCommand('copy');
  document.removeEventListener('copy', put, { capture: true });
  if (!copied) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }) })]);
}

const loaded = (el) => new Promise((done) => (el.addEventListener('load', done, { once: true }), el.addEventListener('error', done, { once: true })));

// Leaves out what would run in the copy: scripts and inline handlers.
function inert(el) {
  for (const e of [el, ...el.querySelectorAll('*')]) {
    for (const { name } of [...e.attributes]) if (/^on/i.test(name)) e.removeAttribute(name);
    if (e.localName === 'script') e.setAttribute('type', 'text/plain');
  }
  return el;
}

// The element as Figma's clipboard HTML, converted in a hidden copy of the page.
async function convert(el, name) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  // In the window, so pictures load as they would on screen; under the page and see-through, so the reader never sees it.
  frame.style.cssText = `all: initial; position: fixed; left: 0; top: 0; width: ${innerWidth}px; height: ${innerHeight}px; border: 0; opacity: 0; pointer-events: none; z-index: -2147483647;`;
  document.documentElement.append(frame);
  try {
    const d = frame.contentDocument;
    d.open(); // takes this page's address, so the copy's relative links and the converter's fetches resolve as here
    d.write(document.doctype ? '<!doctype html>' : '');
    d.close();
    d.replaceChild(inert(d.importNode(document.documentElement, false)), d.documentElement);

    // The page's styles, in order: linked sheets as links (from the cache), the rest as their rules, which include any a
    // script added (CSS-in-JS).
    const head = d.documentElement.appendChild(d.createElement('head'));
    head.append(Object.assign(d.createElement('base'), { href: document.baseURI }));
    const waits = [];
    for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) {
      if (sheet.disabled) continue;
      if (sheet.ownerNode?.localName === 'link') {
        const link = head.appendChild(inert(d.importNode(sheet.ownerNode, false)));
        waits.push(loaded(link));
        continue;
      }
      const style = head.appendChild(d.createElement('style'));
      if (sheet.media.mediaText) style.media = sheet.media.mediaText;
      try {
        style.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n');
      } catch {
        style.textContent = sheet.ownerNode?.textContent ?? '';
      }
    }

    // The element's ancestors, each with its attributes, and their other children as empty boxes of the same tag, id
    // and class (inputs whole), so selectors that count siblings still match. The element itself whole, at the size it's drawn.
    let parent = d.documentElement;
    let copy;
    for (const at of [...ancestors(el), el]) {
      for (const sibling of at.parentElement === document.documentElement ? [at] : at.parentElement.children) {
        if (sibling !== at) {
          // Inputs as themselves, so CSS-only tabs (daisyUI's input:checked + .tab-content) still show the open tab.
          if (sibling.localName === 'input') {
            parent.append(inert(d.importNode(sibling, false)));
            continue;
          }
          const shell = d.createElementNS(sibling.namespaceURI, sibling.localName);
          if (sibling.id) shell.id = sibling.id;
          if (sibling.getAttribute('class')) shell.setAttribute('class', sibling.getAttribute('class'));
          parent.append(shell);
          continue;
        }
        copy = inert(d.importNode(at, at === el));
        parent.append(copy);
      }
      parent = copy;
    }
    whole(el, copy);
    for (const button of copy.querySelectorAll('lofting-copy')) button.remove();
    const size = el.offsetWidth === undefined ? el.getBoundingClientRect() : { width: el.offsetWidth, height: el.offsetHeight };
    for (const [p, v] of Object.entries({ width: `${size.width}px`, height: `${size.height}px`, 'box-sizing': 'border-box', 'min-width': '0', 'max-width': 'none', 'min-height': '0', 'max-height': 'none', flex: 'none' })) copy.style.setProperty(p, v, 'important');

    await Promise.all(waits);
    const api = await load(frame);
    await d.fonts.ready;
    await api.before();
    copy.setAttribute('data-lofting-target', '');
    api.choose('[data-lofting-target]');
    return (await api.after([name, false, null, true])).snapshot;
  } finally {
    frame.remove();
  }
}

function ancestors(el) {
  const out = [];
  for (let at = el.parentElement; at && at !== document.documentElement; at = at.parentElement) out.unshift(at); // from the body down
  return out;
}

// What cloning leaves behind: open shadow roots (web components) and what's drawn on canvases.
function whole(from, to) {
  const a = [from, ...from.querySelectorAll('*')];
  const b = [to, ...to.querySelectorAll('*')];
  a.forEach((src, i) => {
    try {
      if (src.shadowRoot) {
        const root = b[i].attachShadow({ mode: 'open' });
        const sheets = (src.shadowRoot.adoptedStyleSheets ?? []).map((s) => [...s.cssRules].map((r) => r.cssText).join('\n'));
        // shortcut: one level of shadow root; web components inside a shadow root come out as their light DOM.
        root.innerHTML = sheets.map((s) => `<style>${s}</style>`).join('') + src.shadowRoot.innerHTML;
        inert(root.host);
      }
      if (src.localName === 'canvas') b[i].getContext('2d')?.drawImage(src, 0, 0);
    } catch {} // a closed host, a canvas already in use
  });
}

// The converter, into the frame: the one beside this file, else lofting.dev's.
async function load(frame) {
  for (const src of converters) {
    const script = frame.contentDocument.head.appendChild(frame.contentDocument.createElement('script'));
    script.src = src;
    await loaded(script);
    if (frame.contentWindow.__loftingConverter) return frame.contentWindow.__loftingConverter;
    script.remove();
  }
  throw new Error("the converter didn't load. Check the page's Content-Security-Policy allows it.");
}

if (typeof customElements !== 'undefined' && !customElements.get('lofting-copy')) customElements.define('lofting-copy', LoftingCopy);
export { LoftingCopy };
