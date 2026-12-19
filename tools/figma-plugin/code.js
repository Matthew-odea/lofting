// Lofting's Figma plugin: swaps the layers a Lofting paste names after a UI library's components ("Button / contained /
// sizeSmall", "Chip / outlined") for instances of the same components in a library: this file's own components, or a
// library the reader opened once and told the plugin to remember (figma.clientStorage keeps its component keys, and
// figma.importComponentByKeyAsync brings them in). Plain JS, no build step. The README says why it works this way.

// Words that mean the same across libraries. Kept equal to SAME in ../capture/components.mjs (test.mjs checks).
const SAME = [['small', 'sm'], ['medium', 'md'], ['large', 'lg'], ['extrasmall', 'xs'], ['extralarge', 'xl'], ['outlined', 'outline'], ['contained', 'solid', 'filled'], ['error', 'danger', 'dangerous', 'destructive']];
const alike = (word) => SAME.find((s) => s.includes(word)) ?? [word];
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
// A library's name for a component, as the page names it: "<Button>", "Inputs/Button" and "Button" are all "button".
const key = (name) => plain(name.split('/').pop().replace(/[<>]/g, ''));
// A pasted layer's component and the words after it: "Button / contained / sizeSmall" gives button, [contained, sizesmall].
// Figma's own names for plain boxes, text and shapes in a paste aren't components.
const GENERIC = /^(Container|Text|Group|Vector|Frame|Image|Rectangle|Ellipse|Line)$/;
const parse = (name) => {
  // "Button / sizeSmall:margin" is the box Figma adds around a component for its margin, not the component.
  if (!/^[A-Z][A-Za-z0-9]*( \/ |$)/.test(name) || /:margin$/.test(name)) return null;
  const [first, ...rest] = name.split(' / ');
  if (GENERIC.test(first)) return null;
  return { name: first, words: rest.map(plain) };
};
// Layers that sit inside a component without being one of their own: icons and MUI's ripple (as snapshot.mjs's leaf()).
const DECORATION = /^Icon$|Icon$|Ripple$/;
const CONTROL = /^(Checkbox|Radio|Switch)$/;
const DEFAULT_STATE = /^(enabled|default|rest|normal)$/i;

// The variant whose property values the layer's words name most, e.g. Size=Small for "sizeSmall" or "sm". A State the
// page doesn't name is taken as the resting one. Ties go to the earlier variant, which is a set's default.
function pick(variants, words) {
  const said = new Set(words.flatMap(alike));
  const score = ({ props }) => {
    let n = 0;
    for (const [prop, value] of Object.entries(props)) {
      const p = plain(prop);
      if (alike(plain(value)).some((w) => said.has(w) || said.has(p + w))) n += 1;
      else if (p === 'state' && DEFAULT_STATE.test(value)) n += 0.5;
    }
    return n;
  };
  let best = null;
  for (const v of variants) if (!best || score(v) > score(best)) best = v;
  return best;
}

// Variants are read through their set; a name starting with "." or "_" is a library's private building block.
const skip = (node) => (node.type === 'COMPONENT' && node.parent?.type === 'COMPONENT_SET') || /^[._]/.test(node.name);

// The library as { [key]: [{ props, get }] }, get() giving the variant's component. From this file's own components:
async function fromFile() {
  await figma.loadAllPagesAsync();
  const out = {};
  for (const node of figma.root.findAllWithCriteria({ types: ['COMPONENT_SET', 'COMPONENT'] })) {
    if (skip(node)) continue;
    const variants = node.type === 'COMPONENT_SET' ? node.children : [node];
    (out[key(node.name)] ??= []).push(...variants.map((v) => ({ props: v.variantProperties ?? {}, get: async () => v })));
  }
  return out;
}
// What "Remember" stores for a library file: each component's key and variant properties, which fromStored() reads back
// in another file. Only published components can be brought in by key.
async function remember() {
  await figma.loadAllPagesAsync();
  const components = {};
  for (const node of figma.root.findAllWithCriteria({ types: ['COMPONENT_SET', 'COMPONENT'] })) {
    if (skip(node)) continue;
    const variants = node.type === 'COMPONENT_SET' ? node.children : [node];
    (components[key(node.name)] ??= []).push(...variants.map((v) => ({ key: v.key, props: v.variantProperties ?? {} })));
  }
  return { name: figma.root.name, components };
}
function fromStored(library) {
  const out = {};
  for (const [k, variants] of Object.entries(library.components)) out[k] = variants.map(({ key: id, props }) => ({ props, get: () => figma.importComponentByKeyAsync(id) }));
  return out;
}

// Why a layer named after a component stays as it is, or null when an instance can carry everything in it: no other
// component inside (a Card or a Stack would lose its content), no picture, and at most one line of text (as leaf() in
// ../capture/snapshot.mjs). An icon on its own is left too, as an instance would show the library's icon, not the page's.
function why(layer) {
  const inside = layer.findAll(() => true);
  if (inside.some((n) => n.type !== 'TEXT' && parse(n.name) && !DECORATION.test(parse(n.name).name))) return 'has other components inside';
  if (inside.some((n) => Array.isArray(n.fills) && n.fills.some((f) => f.type === 'IMAGE' && f.visible !== false))) return 'has a picture';
  const texts = inside.filter((n) => n.type === 'TEXT' && n.visible && n.characters.trim());
  const line = (t) => t.absoluteBoundingBox.y + t.absoluteBoundingBox.height / 2;
  const tall = (t) => t.height > 2 * (typeof t.fontSize === 'number' ? t.fontSize : t.getRangeFontSize(0, 1));
  if (texts.some(tall) || texts.some((t) => Math.abs(line(t) - line(texts[0])) > texts[0].height / 2)) return 'has more than one line of text';
  // A checkbox's, radio's or switch's icon is the control itself, which the library draws the same.
  if (!texts.length && !CONTROL.test(parse(layer.name).name) && inside.some((n) => n.type === 'VECTOR' || /Icon/.test(n.name))) return 'is an icon';
  return null;
}

// Shows the instance's start and end icons (boolean properties such as "Start Icon") where the layer has an icon before
// or after its text. The icon itself stays the library's.
function icons(instance, layer) {
  const text = layer.findOne((n) => n.type === 'TEXT' && n.visible)?.absoluteBoundingBox;
  const marks = layer.findAll((n) => n.type === 'VECTOR' || /Icon/.test(n.name)).map((n) => n.absoluteBoundingBox).filter(Boolean);
  if (!text) return;
  const set = {};
  for (const [name, p] of Object.entries(instance.componentProperties)) {
    if (p.type !== 'BOOLEAN') continue;
    if (/(start|left).*icon/i.test(name)) set[name] = marks.some((m) => m.x + m.width <= text.x + 1);
    if (/(end|right).*icon/i.test(name)) set[name] = marks.some((m) => m.x >= text.x + text.width - 1);
  }
  if (Object.keys(set).length) instance.setProperties(set);
}

// Puts the layer's text into the instance: its first text property, else its first visible text layer. False when the
// layer has text and the instance has nowhere to put it.
async function fill(instance, text) {
  if (!text) return true;
  const prop = Object.entries(instance.componentProperties).find(([, p]) => p.type === 'TEXT');
  if (prop) return instance.setProperties({ [prop[0]]: text }), true;
  const target = instance.findOne((n) => n.type === 'TEXT' && n.visible);
  if (!target) return false;
  for (const { fontName } of target.getStyledTextSegments(['fontName'])) await figma.loadFontAsync(fontName);
  target.characters = text;
  return true;
}

// Swaps every layer under roots named after a component in library for an instance, in the same place and size.
// Returns { swapped, unmatched: { name: count } (not in the library), kept: { reason: count } }.
async function swap(roots, library) {
  const result = { swapped: 0, unmatched: {}, kept: {} };
  const count = (map, k) => (map[k] = (map[k] ?? 0) + 1);
  const visit = async (node) => {
    const found = (node.type === 'FRAME' || node.type === 'GROUP') && parse(node.name);
    if (!found) {
      if ('children' in node && node.type !== 'INSTANCE') for (const child of [...node.children]) await visit(child);
      return;
    }
    const variants = library[key(found.name)];
    if (!variants) {
      if (!DECORATION.test(found.name)) count(result.unmatched, found.name);
      if ('children' in node) for (const child of [...node.children]) await visit(child);
      return;
    }
    const reason = why(node);
    if (reason) {
      count(result.kept, `${found.name} ${reason}`);
      for (const child of [...node.children]) await visit(child);
      return;
    }
    const text = node.findAll((n) => n.type === 'TEXT' && n.visible).map((t) => t.characters.trim()).filter(Boolean).join(' ');
    let component;
    try {
      component = await pick(variants, found.words).get();
    } catch {
      return void count(result.kept, `${found.name} isn't published, so it can't come in from its library`);
    }
    const instance = component.createInstance();
    icons(instance, node);
    if (!(await fill(instance, text))) {
      instance.remove();
      return void count(result.kept, `${found.name} has text the library's component has no place for`);
    }
    const parent = node.parent;
    parent.insertChild(parent.children.indexOf(node), instance);
    if ('layoutPositioning' in node && parent.layoutMode && parent.layoutMode !== 'NONE') {
      instance.layoutPositioning = node.layoutPositioning;
      instance.layoutAlign = node.layoutAlign;
      instance.layoutGrow = node.layoutGrow;
    }
    // A library component smaller than the layer takes its size. One bigger both ways keeps its own, centred: it draws
    // padding the page kept outside the layer (MUI's 16px checkbox is 38px in its kit), and shrunk it would be cut off.
    const own = instance.width > node.width && instance.height > node.height;
    if (!own) instance.resize(Math.max(node.width, 0.01), Math.max(node.height, 0.01));
    instance.x = node.x - (instance.width - node.width) / 2;
    instance.y = node.y - (instance.height - node.height) / 2;
    if ('constraints' in node) instance.constraints = node.constraints;
    node.remove();
    result.swapped += 1;
  };
  for (const root of roots) await visit(root);
  return result;
}

const STORE = 'libraries'; // clientStorage: { [name]: remember() } for the libraries this reader remembered

if (typeof __html__ === 'string') {
  figma.showUI(__html__, { width: 320, height: 380, themeColors: true });
  const send = async () => figma.ui.postMessage({ type: 'libraries', names: Object.keys((await figma.clientStorage.getAsync(STORE)) ?? {}), selected: figma.currentPage.selection.length });
  figma.on('selectionchange', send);
  send();
  figma.ui.onmessage = async (msg) => {
    try {
      if (msg.type === 'remember') {
        figma.ui.postMessage({ type: 'busy', text: 'Reading this file’s components…' });
        const library = await remember();
        const n = Object.keys(library.components).length;
        if (!n) return figma.ui.postMessage({ type: 'done', text: 'This file has no components to remember.' });
        const all = (await figma.clientStorage.getAsync(STORE)) ?? {};
        await figma.clientStorage.setAsync(STORE, { ...all, [library.name]: library });
        figma.ui.postMessage({ type: 'done', text: `Remembered ${n} components from “${library.name}”. Open a file with a Lofting paste and choose it there. Its components must be published for other files to use them.` });
        return send();
      }
      if (msg.type === 'swap') {
        figma.ui.postMessage({ type: 'busy', text: 'Swapping…' });
        const library = msg.library ? fromStored(((await figma.clientStorage.getAsync(STORE)) ?? {})[msg.library]) : await fromFile();
        const roots = figma.currentPage.selection.length ? figma.currentPage.selection : [figma.currentPage];
        const result = await swap(roots, library);
        figma.commitUndo(); // each run is one step to undo
        figma.ui.postMessage({ type: 'result', result });
      }
      if (msg.type === 'forget') {
        const all = (await figma.clientStorage.getAsync(STORE)) ?? {};
        delete all[msg.library];
        await figma.clientStorage.setAsync(STORE, all);
        send();
      }
    } catch (err) {
      figma.ui.postMessage({ type: 'done', text: `Stopped: ${err.message}` });
    }
  };
}
