// Checks the fixes for what the converter drew wrong on the oral assessment screens (the "What changed" files in qa/, Oct and Nov 2026).
//   node check-native.mjs
// It captures a made-up page with one of each case, decodes the layers and fails on the first one that comes out wrong:
// Heroicons circles and half circles, native controls, a textarea with a blank line, a dashed border, rings with a
// gap, an inside list marker, symbols, a raised menu and a webcam under a dialog, a modal <dialog> and its backdrop
// over a sticky bar with a focused button in it, a border spinner, tabular digits, an outside bullet, a code block's
// scroll cue (sized background gradients) with calt off, wrapped text, a ligature,
// a Material Symbols icon and a picture with two masks. Then it does the same through the extension (extension/), in the
// Chromium Playwright brings, with a strict CSP on the page, and checks the page snapshot the extension copies (Figma's
// own capture format, snapshot.mjs): the page's text, spaces between inline pieces, a paragraph beside a float, SVG
// brightness, the icon, the masked picture, MUI names and the page's height, and the fixes from sampling complex pages
// on 10 Dec 2026: a WebGL canvas, a frame, a stray z-index, gradient text, SVG gradients, shadow DOM, <details>, a masked
// ::before icon and a link's edge spaces.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { tmpdir } from 'node:os';
import { composeClipboardHtml, decodeFigmaData, parseClipboardHtml } from '@figit/fig-kiwi';
import { loadLibrary } from './extension/library.mjs';
import { findLibrary, linksComponents, withInstances } from './extension/figma.mjs';
import { encodeFigmaData } from '@figit/fig-kiwi';
import { fontFamily, fontSrc } from './fonts.mjs';

// A @font-face's readable file, past an old IE .eot listed first (Font Awesome 5's, so Black Dashboard's cog was blank).
const faSrc = 'url("../webfonts/fa-solid-900.eot?#iefix") format("embedded-opentype"), url("../webfonts/fa-solid-900.woff2") format("woff2"), url("../webfonts/fa-solid-900.svg#fontawesome") format("svg")';
if (fontSrc(faSrc) !== '../webfonts/fa-solid-900.woff2' || fontSrc('url("a.ttf")') !== 'a.ttf') throw new Error(`a @font-face's font file came out ${fontSrc(faSrc)}, not its .woff2`);
// A font file's name that isn't one (react.dev's Optimistic Text calls itself ".\x7f") leaves the page's own.
const named = (familyName) => fontFamily({ familyName, getName: () => undefined });
if (named('.\x7f') !== undefined || named('Inter') !== 'Inter') throw new Error(`a font file's junk name came out ${JSON.stringify(named('.\x7f'))}`);
// Google Fonts' files for a family with an optical size axis name it after the smallest size (a v0 app's DM Sans).
for (const [file, family] of [['DM Sans 9pt', 'DM Sans'], ['Newsreader 16pt', 'Newsreader'], ['Playfair 5pt SemiExpanded Light', 'Playfair'], ['Inter Display', 'Inter Display'], ['PT Sans', 'PT Sans']])
  if (named(file) !== family) throw new Error(`the font file named "${file}" came out ${JSON.stringify(named(file))}, not "${family}"`);

// A library as Figma's API describes it: one component set named after MUI's button, with its properties' ids.
const BUTTON = {
  Size: { type: 'VARIANT', variantOptions: ['Large', 'Medium', 'Small'] },
  Color: { type: 'VARIANT', variantOptions: ['Primary', 'Secondary', 'Error'] },
  State: { type: 'VARIANT', variantOptions: ['Enabled', 'Hovered', 'Focused', 'Pressed', 'Disabled'] },
  Variant: { type: 'VARIANT', variantOptions: ['Contained', 'Outlined', 'Text'] },
  'Label#11069:169': { type: 'TEXT' },
  'Start Icon#9973:33': { type: 'BOOLEAN' },
  'End Icon#9974:219': { type: 'BOOLEAN' },
  '↳ Start Icon#9975:0': { type: 'INSTANCE_SWAP' },
};
const api = async (url) => ({
  ok: true,
  status: 200,
  json: async () => (url.includes('component_sets')
    ? { meta: { component_sets: [{ key: '1d78fa5a60e798eef0263e92307d0a5d8c9463f7', name: '<Button>', node_id: '1:2' }, { key: 'x', name: 'Card / header', node_id: '1:3' }, { key: 'stack', name: '<Stack>', node_id: '1:4' }, { key: 'link', name: 'Link', node_id: '1:5' }] } }
    : { name: 'Test library', nodes: { '1:2': { document: { componentPropertyDefinitions: BUTTON } }, '1:3': { document: {} }, '1:4': { document: {} }, '1:5': { document: { componentPropertyDefinitions: { 'Text#1:1': { type: 'TEXT' } } } } } }),
});
const library = await loadLibrary('https://www.figma.com/design/AbC123/Test-library', 'token', api);
const button = library.components.Button;
if (Object.keys(library.components).join() !== 'Button,Stack,Link' || button.text !== 'Label' || JSON.stringify(button.parts) !== '{"Start Icon":"startIcon","End Icon":"endIcon"}' || button.variants.Variant?.length !== 3)
  throw new Error(`the library table came out ${JSON.stringify(library)}`);

// Finding the library by itself, from a signed-in Figma with two libraries: the one with both of the page's components
// wins, and each set's variants, text and icons come from its canvas.
{
  // A set's canvas as Figma serves it: the set, its two variants, and in each a label and an icon its properties drive
  // (the variant's own property ids, which point at the set's), the icon drawn from the canvas's one blob.
  const g = (sessionID, localID) => ({ sessionID, localID });
  const at = (guid, parent, rest) => ({ guid, phase: 'CREATED', parentIndex: { guid: parent, position: '!' }, ...rest });
  const variant = (n, size) => [
    at(g(1, n), g(1, 2), { type: 'SYMBOL', name: `Size=${size}`, componentKey: `${size}-key`, componentPropDefs: [{ id: g(5, n), parentPropDefId: g(3, 4) }, { id: g(6, n), parentPropDefId: g(3, 5) }] }),
    at(g(1, n + 1), g(1, n), { type: 'TEXT', name: 'Label', componentPropRefs: [{ defID: g(5, n), componentPropNodeField: 'TEXT_DATA' }] }),
    at(g(1, n + 2), g(1, n), { type: 'VECTOR', name: 'Icon', visible: false, componentPropRefs: [{ defID: g(6, n), componentPropNodeField: 'VISIBLE' }], vectorData: { vectorNetworkBlob: 0 } }),
  ];
  const canvas = (key) => encodeFigmaData({ type: 'NODE_CHANGES', sessionID: 0, ackID: 0, blobs: [{ bytes: new Uint8Array([7]) }], nodeChanges: [
    { guid: g(0, 0), phase: 'CREATED', type: 'DOCUMENT', name: 'Document', sourceLibraryKey: 'lk-B' },
    at(g(20000000, 2), g(0, 0), { type: 'CANVAS', name: 'Internal Only Canvas', internalOnly: true }),
    at(g(1, 2), g(20000000, 2), { type: 'FRAME', name: '<Button>', isStateGroup: true, componentKey: key,
      stateGroupPropertyValueOrders: [{ property: 'Size', values: ['Large', 'Small'] }],
      componentPropDefs: [{ id: g(3, 4), name: 'Label', type: 'TEXT' }, { id: g(3, 5), name: 'Icon?', type: 'BOOL' }] }),
    ...variant(10, 'Large'), ...variant(20, 'Small'),
  ] }).figBytes;
  const reply = (body) => ({ ok: true, status: 200, json: async () => body, arrayBuffer: async () => body });
  const figma = async (path) => {
    if (path.includes('query=Button')) return reply({ meta: { state_groups: [{ name: '<Button>', key: 'a', version: '1', library_key: 'lk-A' }, { name: 'Button', key: 'b', version: '1', library_key: 'lk-B' }] } });
    if (path.includes('query=Chip')) return reply({ meta: { state_groups: [{ name: '<Chip>', key: 'c', version: '1', library_key: 'lk-B' }] } });
    const set = /state_group\/(\w)\//.exec(path)?.[1];
    return set ? reply(canvas(set).buffer) : { ok: false, status: 404 };
  };
  const cache = {};
  const found = await findLibrary(['Button', 'Chip'], { get: figma, cache });
  const button = found?.components.Button;
  if (found?.key !== 'lk-B' || button?.key !== 'b' || button.text !== 'Label' || button.variants.Size?.join() !== 'Large,Small' || button.parts['Icon?'] !== 'icon' || Object.keys(cache).join() !== 'b@1,c@1')
    throw new Error(`finding the library by itself came out ${JSON.stringify(found)}`);
  if ((await findLibrary(['Button'], { get: async () => ({ ok: false, status: 401 }) })) !== null) throw new Error("signed out of Figma, finding the library by itself didn't give up");
  // Figma's switch for linking components, as its pages carry it (JSON inside a string).
  const page = (flag) => async () => ({ ok: true, text: async () => `{"feature_flags":"{\\"h2d_link_components\\":${flag}}"}` });
  const links = [await linksComponents({ get: page('true') }), await linksComponents({ get: page('false') }), await linksComponents({ get: async () => ({ ok: false, status: 401 }) })];
  if (links.join() !== 'true,false,false') throw new Error(`Figma's switch for linking components read as ${links}`);

  // Our layers with a button swapped for an instance of the set's Small variant, its label and icon set: the frame's own
  // layers go, the set comes along with its blob after ours, and nothing is left without a parent.
  const ours = { type: 'NODE_CHANGES', sessionID: 0, ackID: 0, blobs: [{ bytes: new Uint8Array([1]) }], nodeChanges: [
    { guid: g(0, 0), phase: 'CREATED', type: 'DOCUMENT', name: 'Document' },
    at(g(0, 1), g(0, 0), { type: 'CANVAS', name: 'Page 1' }),
    at(g(0, 2), g(0, 1), { type: 'FRAME', name: 'Button / outlined', size: { x: 80, y: 30 }, transform: { m00: 1, m01: 0, m02: 5, m10: 0, m11: 1, m12: 6 }, fillPaints: [] }),
    at(g(0, 3), g(0, 2), { type: 'TEXT', name: 'Save' }),
  ] };
  const swapped = await withInstances(composeClipboardHtml(encodeFigmaData(ours).base64), [{ guid: '0:2', assetKey: 'b', variantProps: { Size: 'Small', Label: 'Save', 'Icon?': true } }], found, { get: figma });
  const out = decodeFigmaData(parseClipboardHtml(swapped.html).fig).message;
  const node = (s, l) => out.nodeChanges.find((n) => n.guid.sessionID === s && n.guid.localID === l);
  const inst = node(0, 2);
  const ids = new Set(out.nodeChanges.map((n) => `${n.guid.sessionID}:${n.guid.localID}`));
  const overrides = (inst?.symbolData?.symbolOverrides ?? []).map((o) => `${o.guidPath.guids[0].localID}:${o.textData?.characters ?? o.visible}`).join();
  if (swapped.made !== 1 || inst?.type !== 'INSTANCE' || inst.symbolData.symbolID.localID !== 20 || inst.size.x !== 80 || inst.transform.m02 !== 5 || 'fillPaints' in inst
    || overrides !== '21:Save,22:true'
    || node(0, 3) || node(1, 22)?.vectorData.vectorNetworkBlob !== 1 || out.blobs.length !== 2 || out.nodeChanges.filter((n) => n.type === 'DOCUMENT').length !== 1
    || out.nodeChanges.some((n) => n.parentIndex && !ids.has(`${n.parentIndex.guid.sessionID}:${n.parentIndex.guid.localID}`)))
    throw new Error(`swapping a layer for a library instance came out ${JSON.stringify({ made: swapped.made, inst, nodes: out.nodeChanges.length, blobs: out.blobs.length })}`);
}

const here = new URL('.', import.meta.url).pathname;
const dir = mkdtempSync(`${tmpdir()}/native-`);
const ring = 'border:1px solid transparent;outline:2px solid transparent;box-shadow:#fff 0 0 0 2px, #0a7 0 0 0 4px';
writeFileSync(`${dir}/page.html`, `<!doctype html><link href="https://fonts.googleapis.com/css2?family=Inter&family=Fira+Code&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined" rel="stylesheet">
<link href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" rel="stylesheet">
<style>html, body { height: 100% }</style>
<body style="margin:0;font:16px Inter, sans-serif;background:rgb(254, 254, 254)">
<aside id="side" style="position:fixed;left:0;top:0;width:4px;height:100vh;background:#333"><div id="sidefill" style="height:100%"></div></aside><aside id="floatside" style="position:fixed;right:0;top:10px;width:4px;height:calc(100vh - 20px);background:#333"></aside><div style="position:fixed;top:0;left:45%;width:51%;height:50px"></div><aside id="barside" style="position:fixed;left:50%;top:60px;width:4px;height:calc(100vh - 70px);background:#333"><img id="barshot" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%274%27 height=%2710%27/%3E" style="display:block;width:4px;height:100%"></aside><nav id="affixmenu" style="position:absolute;left:30%;top:20px;width:4px;max-height:100vh;overflow:hidden"><div style="height:150vh;background:#999"></div></nav><div id="chatbox" style="position:fixed;right:20px;bottom:20px;width:4px;height:50vh;background:#333"></div><header style="position:sticky;top:0;height:0"><div id="pinframe" style="position:absolute;left:4px;top:0;width:4px;height:calc(100vh - 8px);background:#666"></div></header>
<header style="height:60px"><div style="position:relative"><div style="position:absolute;top:30px;left:20px;z-index:50;width:200px;height:80px;background:#fff">Raised menu</div></div></header>
<main style="background:#eee;padding:20px">
  <div style="position:sticky;top:0;z-index:30;background:#fafafa">Top bar</div>
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000"><path stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#c00"><path stroke-width="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636"/></svg>
  <select style="padding:0 8px;border:1px solid #888;font:14px Inter"><option>Option A</option><option selected>Option B</option></select>
  <label><input type="radio" name="r" checked> One</label><label><input type="radio" name="r"> Two</label>
  <input type="date">
  <textarea>Line one\n\nLine three</textarea>
  <textarea style="${ring}">Ringed answer</textarea>
  <div style="border:2px dashed #0a0;display:flex;gap:8px;padding:8px"><span>Drop</span><span>here</span></div>
  <button style="${ring}">Ringed</button>
  <ul style="list-style:disc inside"><li>Inside</li></ul>
  <p>Settings → Tokens ⇧</p>
  <p>Press ↵</p>
  <pre id="tabbed" style="tab-size:4">a\tb\n\tc</pre>
  <p style="white-space:pre-line;line-height:20px">First para.\n\nSecond para.</p>
  <div style="width:24px;height:24px;border-radius:50%;border:4px solid #ddd;border-top-color:#07a;transform:rotate(45deg)"></div>
  <p style="font-variant-numeric:tabular-nums">111</p>
  <p>1 row</p>
  <div style="position:relative;width:24px;height:24px"><svg width="24" height="24"><rect width="24" height="24" fill="#f0f"/></svg><div style="position:absolute;inset:0;background:#fff">Cover</div></div>
  <ul style="padding-left:40px"><li>Outside</li></ul>
  <pre class="cue" style="width:200px;overflow:auto;padding:16px;margin:0;font:13px 'Fira Code';font-feature-settings:'calt' 0">a <= b and a very long line that runs past the box</pre>
  <p style="width:60px">alpha beta gamma</p>
  <p style="font:16px 'Fira Code'">n <= 1 = 2</p>
  <style>@font-face{font-family:Bold700;font-weight:400;src:local("NoSuchFontAnywhere")}@font-face{font-family:Bold700;font-weight:700;src:local("Arial"),local("DejaVu Sans"),local("Helvetica")}</style>
  <h4 id="boldonly" style="font:700 16px Bold700, Georgia, serif">Loaded only in bold</h4>
  <p id="drawnfont" style="font:16px NoSuchFontAnywhere, 'Fira Code', monospace">Drawn in Fira Code</p>
  <span style="font:24px 'Material Symbols Outlined'">home</span>
  <span style="font:24px 'material symbols outlined'">star</span>
  <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='4'%3E%3Crect width='8' height='4' fill='red'/%3E%3C/svg%3E" style="width:80px;height:40px;mask-image:linear-gradient(to right, transparent, #000), linear-gradient(#000, transparent);mask-composite:intersect">
  <button id="mui-button" class="MuiButton-root MuiButton-outlined MuiButton-sizeSmall MuiButton-colorSecondary"><span class="MuiButton-startIcon"><svg width="16" height="16"><rect width="16" height="16"/></svg></span>Save draft</button>
  <style>:root { --bs-body-font-family: Inter }</style>
  <button id="ant-button" class="ant-btn ant-btn-default ant-btn-sm ant-btn-dangerous">Delete</button>
  <button id="bs-button" class="btn btn-outline-secondary btn-sm">Cancel</button>
  <button id="mantine-button" class="mantine-Button-root" data-variant="outline" data-size="lg">Next</button>
  <button id="shadcn-button" data-slot="button" data-variant="destructive" data-size="sm" disabled>Remove</button>
  <button id="chakra-button" class="chakra-button">Open</button>
  <div id="mui-stack" class="MuiStack-root"><button id="in-stack" class="MuiButton-root MuiButton-text">Inside</button></div>
  <p>A <a id="mui-link" class="MuiLink-root" href="#">link in a paragraph</a> stays text.</p>
  <button id="tagged" data-figma-asset-key="1d78fa5a60e798eef0263e92307d0a5d8c9463f7" data-figma-variant-props='{"Variant":"Outlined","Label":"Save"}'>Save</button>
  <p id="inline">Inline <b>bold</b> <a href="#">link</a> 4.6<span>&nbsp;</span>billion end</p>
  <p id="boxed" style="width:300px">An orrery (<span style="border-bottom:1px dotted">/ˈɒr.ə.ri/</span> <span style="display:inline-block;width:18px;height:14px;background:#36c"></span>) is a mechanical model of the Solar System that shows the planets.</p>
  <div style="width:320px"><div style="float:right;width:120px;height:140px;background:#ccc"></div><p id="beside">Words that wrap beside <a href="#">the float</a> over a few short lines of text, then stop.</p><p id="spanned">One run of words that wraps beside the float over a few short lines<sup>[1]</sup></p><p id="broken">Figma<br>FigJam<br>Figma Slides</p></div>
  <pre id="floatpre"><span>..</span> note:: one

<span>..</span> note::
   It is two</pre>
  <style>@font-face{font-family:Only400;font-weight:400;src:local("DejaVu Sans"),local("Arial"),local("Helvetica")}</style>
  <p id="only400" style="font:300 16px Only400">Light asked for, regular drawn</p><p id="fakebold" style="font:700 16px Only400">Bold made up</p>
  <style>@font-face{font-family:VarNoRange;src:url("https://cdn.jsdelivr.net/fontsource/fonts/manrope:vf@latest/latin-wght-normal.woff2") format("woff2")}</style>
  <p id="varnorange" style="font:550 16px VarNoRange">Variable, no weight range</p>
  <style>.endsli{list-style:none;margin:0;padding:0 0 0 20px;line-height:20px}.endsli li::before{content:"";position:absolute;margin:8px 0 0 -12px;width:5px;height:5px;background:#333}.endsli p{margin:0 0 12px}.endsli li>p:first-child{margin:4px 0}</style>
  <ul class="endsli"><li id="ends1"><p>One</p></li><li id="ends2"><p>Two</p></li></ul>
  <div style="display:flex;flex-direction:column;width:400px;padding:0 8px"><div id="centred" style="max-width:300px;width:100%;margin:0 auto">Centred</div></div>
  <div id="lifts" style="display:flex;flex-direction:column"><div style="position:relative;z-index:5;height:30px;background:#eee">Raised bar</div><div>Under the raised bar</div></div>
  <div id="pinned" style="width:200px;height:100px;background:url(&quot;data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='red'/%3E%3C/svg%3E&quot;) 0% 0% / cover"></div>
  <svg width="60" height="20" style="font:12px 'Helvetica Neue', Arial"><text id="label" x="0" y="15">Jan</text></svg>
  <style>.twice svg{transform:rotate(90deg)}</style><svg style="display:none"><symbol id="chev" viewBox="0 0 24 24"><svg viewBox="0 0 24 24" class="inner-chev"><polyline points="9 18 15 12 9 6" stroke="black" fill="none"/></svg></symbol></svg><span class="twice"><svg id="twice" width="16" height="16"><use href="#chev"/></svg></span>
  <svg width="24" height="24" viewBox="0 0 24 24"><path id="turned" style="rotate:90deg;transform-origin:center" d="M9 5l7 7-7 7" stroke="black" fill="none"/></svg>
  <svg width="20" height="20"><rect id="bright" width="20" height="20" fill="rgb(0, 100, 200)" style="filter:brightness(150%)"/></svg>
  <div class="MuiChip-root MuiChip-filled" style="display:inline-block">Chip</div>
  <canvas id="gl" width="50" height="30"></canvas><canvas id="blankgl" width="60" height="40"></canvas>
  <iframe srcdoc="<p>Framed</p>" style="width:70px;height:44px;border:0"></iframe>
  <div style="position:relative"><div id="stray" style="z-index:1;height:20px;background:#ddd">Stray z-index</div></div>
  <span id="gtext" style="background:linear-gradient(90deg, red, blue);-webkit-background-clip:text;background-clip:text;color:transparent;font-size:24px">Gradient text</span>
  <svg width="40" height="20"><defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="lab(50 40 20)"/><stop offset="1" stop-color="lab(50 40 20)" stop-opacity="0.1"/></linearGradient></defs><rect id="faded" width="40" height="20" fill="url(#fade)"/></svg>
  <shadow-host id="host">Slotted words</shadow-host>
  <details id="det" style="margin-left:30px"><summary style="margin-left:-20px">More</summary>Hidden</details>
  <style>.chev::before{content:"";display:inline-block;width:12px;height:12px;background:#333;mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'%3E%3Cpath d='m9 18 6-6-6-6'/%3E%3C/svg%3E")}</style>
  <span id="chev" class="chev">Next</span>
  <style>.tchev::before{content:"";display:block;width:16px;height:16px;background:#333;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='calc((100vw - 100vh) / 10)'%3E%3Cpath vector-effect='non-scaling-stroke' d='m9 18 6-6-6-6'/%3E%3C/svg%3E") 50% 50% / calc(15px + min(16px, 100%)) min(16px, 100%) no-repeat}</style>
  <span id="tchev" class="tchev" style="display:block;width:16px"></span>
  <style>.note{position:relative;padding-left:24px}.note::before{content:" ";position:absolute;left:0;top:0;width:18px;height:18px;background:rgb(145, 89, 48);mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 2 22 22H2z'/%3E%3C/svg%3E");mask-size:16px auto;mask-position:50% 50%;mask-repeat:no-repeat}</style>
  <p id="note" class="note">Warning</p>
  <div id="cell" style="width:160px">September 27, 2016<span><span>;</span><span> </span><span>10</span> <span>years ago</span></span></div>
  <style>.alt::before{content:"[" / ""}.alt::after{content:"]" / ""}</style><span id="alt" class="alt">edit</span>
  <span id="ownappend" class="alt">own</span>
  <input id="typed" placeholder="Name"><input id="hint" placeholder="Search"><input id="pass" type="password">
  <style>.tick{position:relative;display:inline-block;width:18px;height:18px;background:#1976d2}.tick::after{content:"";position:absolute;left:6px;top:2px;width:5px;height:10px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}</style>
  <span id="tick" class="tick"></span><span id="spun" style="display:inline-block;transform:rotate(90deg)"><svg id="chevron" width="24" height="12"><rect width="24" height="12"/></svg></span>
  <div style="position:relative"><div id="zero" style="position:absolute;inset:0;z-index:0;background:#fcc"></div><div style="position:relative">Over a z-index 0 background</div></div>
  <svg width="40" height="10"><path id="nodash" d="M0 5H40" stroke="#000" stroke-dasharray="0" style="stroke: color(srgb 0.0227556 0.435319 0.819751)"/></svg>
  <p id="wrapped" style="width:150px"><b>Bold</b> words that wrap over a few short lines</p>
  <i id="bi" class="bi bi-gear"></i>
  <style>#quotedsvg{width:26px;height:26px;background:rgb(139, 92, 246) url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="white"><rect width="16" height="16"/></svg>') no-repeat 50% 50%}</style><div id="quotedsvg"></div>
  <h2 id="gradline" style="width:600px;text-align:center;font:700 32px/0.9 sans-serif">Light components<br>for <span style="background:linear-gradient(90deg, red, blue);-webkit-background-clip:text;background-clip:text;color:transparent">Vue 3</span></h2>
  <style>.halfsvg svg{width:50%;height:50%}</style><span class="halfsvg" style="display:inline-flex"><i id="bihalf" class="bi bi-gear" style="font-size:20px"></i></span>
  <style>.ext::after{font-family:bootstrap-icons;content:"\\F1C5";padding-left:4px}.crumb::before{font-family:bootstrap-icons;content:"\\F285";padding-right:4px}</style>
  <p><a id="ext" class="ext">Changelog</a></p><p id="crumb" class="crumb">Kitchen Sink</p>
  <svg style="display:none"><symbol id="sym" viewBox="0 0 100 100"><rect width="100" height="100"/></symbol></svg><svg id="usesym" width="20" height="20"><use href="#sym"/></svg>
  <svg style="display:none"><svg id="symsvg" viewBox="0 0 100 100"><rect width="100" height="100"/></svg></svg><svg id="usesvg" width="20" height="20"><use href="#symsvg"/></svg><svg id="extuse" style="width:40px;height:20px"><use href="/logo.svg#full"/></svg>
  <pre style="line-height:30px;margin:0"><code id="strut" style="font-size:12px;line-height:1.4">first line
second line</code></pre>
  <h2 id="prenl" style="display:inline-flex;flex-direction:column;white-space:pre;margin:0">Two lines
<br>of heading</h2>
  <section style="display:table;width:100px;padding-top:10px"><div id="mcol"><div id="mchild" style="margin-top:20px;height:10px">Margin</div></div></section>
  <p id="emoji">Love ❤️ and ⭐ then →</p>
  <div id="stripe" style="width:40px;height:20px;background:#fff;box-shadow:inset 0 0 0 9999px rgba(0, 0, 0, 0.05)"></div>
  <svg id="usefill" width="20" height="20"><defs><linearGradient id="ufg"><stop offset="0" stop-color="#06b6d4"/><stop offset="1" stop-color="#67e8f9"/></linearGradient><path id="ufp" d="M0 0h20v20H0z"/></defs><use href="#ufp" fill="url(#ufg)"/></svg>
  <style>.dcheck{appearance:none;display:inline-grid;place-content:center;width:16px;height:16px;border:1px solid #000}.dcheck:checked::before{content:"";width:8px;height:8px;background:#000;clip-path:polygon(20% 100%, 20% 80%, 50% 80%, 50% 0%, 70% 0%, 70% 100%)}#shown{display:none}.dcheck:checked + #shown{display:block}</style>
  <input type="checkbox" class="dcheck" checked><div id="shown">Shown after a checked box</div>
  <p id="lone" style="width:130px"><code>alpha</code> <code>betabeta</code> <a href="#">gamma</a></p>
  <style>.undef :not(:defined), .undef :not(:defined) * { opacity: 0 }</style><ul class="undef"><li id="dot">Dotted ✓</li></ul>
  <style>.pill input:checked + label { background: rgb(17, 34, 51); border-radius: 40px }</style>
  <fieldset class="pill"><input type="radio" id="p1" checked style="position:absolute;width:1px;height:1px;clip:rect(0 0 0 0)"><label for="p1" id="pill">Denim</label></fieldset>
  <icon-host></icon-host><use-host></use-host><scroll-host></scroll-host><pill-host style="display:inline-flex;position:relative;padding:10px 24px"></pill-host>
  <card-host>
    <div slot="header" style="height:40px">Header Title</div>

    Slotted body text
  </card-host>
  <p style="font:medium serif"><code id="mono">bare monospace</code></p>
  <table style="border-collapse:collapse"><tr><td id="maxcell" style="max-width:50px;white-space:nowrap">a cell wider than its max-width</td></tr></table>
  <p id="standinwrap" style="width:300px;font:22px system-ui"><a href="#">Buttons</a> help people initiate actions, from
  sending an email, to sharing a document, to
  liking a post.</p>
  <div id="inputbuttons"><input type="submit" value="Send it" style="padding:6px 12px"><input type="file" style="width:300px"><input type="color" id="colourpick" value="#5856d6"><input id="fadeph" placeholder="name@example.com" style="transition:color 1s;color:#000"></div>
  <style>#fadeph::placeholder { color: rgb(120, 120, 120) }</style>
  <p id="clamp1" style="width:200px;font:14px system-ui;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden">Dear Team, I hope this email finds you well. Just a quick note.</p>
  <p id="smallcode" style="width:600px;font:14px system-ui">Set heights using classes like <code style="font-size:0.875em">.form-control-lg</code> and more.</p>
  <div id="spread" style="display:flex;justify-content:space-between;align-items:center;width:300px"><span></span><button>On</button></div>
  <h2 id="centregap" style="width:600px;text-align:center;font:700 28px Arial">PharmLand is <mark style="background:rgb(220, 235, 255);padding:0 4px">not</mark> just for pharmacists</h2>
  <p id="wrapcode" style="width:260px;font:16px/24px Arial">You can set <code style="background:rgb(238, 238, 238);padding:0 4px;font:14px monospace">one two three four five</code> of it.</p>
  <h3 id="standin2" style="font:600 26px &quot;Helvetica Neue&quot;, sans-serif;width:100px;margin:0">Build <b>fast</b></h3>
  <h3 id="standin" style="font:600 26px &quot;Helvetica Neue&quot;, sans-serif;width:125px;margin:0">December 2026</h3>
  <style>@keyframes fadein { from { opacity: 0 } to { opacity: 1 } } #slide { appearance: none; width: 200px; height: 24px } #slide::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; border-radius: 50%; background: rgb(120, 60, 220) }</style>
  <div id="fading" style="animation: fadein 30s">Fading in</div>
  <p id="w550" style="font-variation-settings:'wght' 550">Between weights</p>
  <div id="logo" style="width:20px;height:20px;transition:background-color 2s;background:rgb(255, 255, 255);mask-image:url(&quot;data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='8' fill='rgb(0,0,0)'/></svg>&quot;), none"></div>
  <svg width="0" height="0" style="position:absolute"><clipPath id="clipcircle" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></svg><img id="clipimg" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Crect width='40' height='40' fill='red'/%3E%3C/svg%3E" style="width:40px;height:40px;clip-path:url(#clipcircle)">
  <div id="calcbg" style="width:200px;height:50px;background:url(&quot;data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='20'><rect width='40' height='20' fill='teal'/></svg>&quot;) no-repeat;background-position:calc(50% + 20px) 0px;background-size:auto 10px"></div>
  <button id="closebtn" style="box-sizing:content-box;min-width:20px;min-height:20px;padding:0;border:0;color:rgb(255, 0, 0);background-color:currentcolor;mask-image:url(&quot;data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><path d='M2 2l12 12M14 2L2 14' stroke='black'/></svg>&quot;);mask-size:contain;mask-repeat:no-repeat;mask-position:center"></button>
  <input type="range" id="slide" value="50">
  <table style="border-collapse:collapse"><tr><td id="cell2" style="width:200px;border:1px solid #000;padding:4px">Short</td></tr></table>
  <div id="ring" style="box-shadow:rgb(220, 223, 230) 0px 0px 0px 1px inset;padding:4px 11px;width:100px">Activity name</div>
  <div id="wkgrad" style="background:-webkit-linear-gradient(120deg, rgb(189, 52, 254) 30%, rgb(65, 209, 255));-webkit-background-clip:text;background-clip:text;color:transparent;font:700 40px Arial">VitePress</div>
  <div id="zflow" style="position:relative;z-index:10;display:flex;flex-direction:column"><header id="zhead" style="position:sticky;top:0;z-index:50;height:64px;background:#eee">Header</header><main id="zmain" style="height:100px">Page</main></div>
  <div id="inoutline" style="outline:2px solid rgb(28, 32, 36);outline-offset:-1px;width:100px;height:20px;background:#fff">x</div>
  <label style="position:relative;display:block;width:152px;height:32px"><input type="radio" id="bareoutline" style="appearance:none;position:absolute;inset:0;margin:0;outline:2px solid rgb(28, 32, 36);outline-offset:-1px"></label>
  <button id="tightring" style="display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;padding:0;border:0;background:none;box-shadow:rgba(0, 52, 220, 0.447) 0px 0px 0px 1px inset">★</button><button id="dropshadow" style="width:32px;height:32px;box-shadow:rgba(0, 0, 0, 0.2) 0px 1px 3px 0px">★</button><button id="tworings" style="width:32px;height:32px;padding:0;border:0;background:none;box-shadow:rgba(0, 0, 255, 0.5) 0px 0px 0px 1px inset, rgb(255, 0, 0) 0px 0px 0px 1px inset">★</button>
  <div id="okring" style="box-shadow:oklch(0.92 0.004 286.32) 0px 0px 0px 1px inset;padding:4px 11px;width:100px">Search...</div>
  <div id="bgwrap" style="position:relative;height:20px"><div id="pagebg" style="position:absolute;left:0;top:0;width:50px;height:20px;z-index:0;background:rgb(9, 9, 9)"></div><div><span style="position:relative">Over the background</span></div></div>
  <form id="find" style="position:relative;width:200px"><span id="glass" style="position:absolute;left:4px;top:4px;width:10px;height:10px;background:rgb(1, 2, 3)"></span><input style="background:#fff;width:180px;padding-left:18px" placeholder="Find"></form>
  <span id="bgmask" style="display:inline-block;width:30px;height:18px;background-image:url(&quot;data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 30 18'%3E%3Cmask id='m'%3E%3Crect width='30' height='18' fill='%23fff'/%3E%3C/mask%3E%3Crect mask='url(%23m)' width='30' height='18' fill='red'/%3E%3C/svg%3E&quot;)"></span>
  <div style="background:#fff;position:relative"><div style="position:relative;z-index:0;overflow:hidden;width:40px;height:20px"><div style="height:20px"></div><img id="negimg" alt="" style="position:absolute;z-index:-1;inset:0;width:40px;height:20px" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='2'%3E%3Crect width='4' height='2' fill='green'/%3E%3C/svg%3E"></div></div>
  <div id="pickone" style="width:70px;height:20px;padding:0;background:url(&quot;data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='12'%3E%3Cpath d='M0 0h16L8 12z'/%3E%3C/svg%3E&quot;) no-repeat calc(100% - 12px) 50% / 16px 12px"></div>
  <div id="picktwo" style="width:70px;height:20px;padding:0;background:no-repeat calc(100% - 12px) 50% / 16px 12px;background-image:url(&quot;data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='12'%3E%3Cpath d='M0 0h16L8 12z'/%3E%3C/svg%3E&quot;), none"></div>
  <style>#hd::before{content:"#"}</style><h4 id="hd">Heading</h4><p id="outline">Heading</p>
  <script>new MutationObserver(() => { document.getElementById('outline').textContent = document.getElementById('hd').innerHTML; }).observe(document.getElementById('hd'), { childList: true });</script>
  <div id="glow" style="width:40px;height:40px;border-radius:50%;background-image:linear-gradient(red, blue);filter:blur(4px)"></div>
  <div id="underbody" style="position:absolute;z-index:-1;left:0;top:0;width:10px;height:10px;background:rgb(7, 8, 9)"></div>
  <div id="glowbox" style="position:relative;width:40px;height:40px;filter:blur(4px)"><div style="height:40px;background:rgb(0, 0, 255);opacity:0.5;clip-path:polygon(0% 0%, 100% 0%, 100% 40%, 0% 40%)"></div></div>
  <p>Tags <sup id="supcount">3</sup></p>
  <div id="wobbly" style="width:120px;height:40px;transition:all 30s;border:2px solid #41403e;border-radius:255px 15px 225px 15px/15px 225px 15px 255px;background:#fff">Wobbly</div>
  <p style="line-height:1.5">Check it<sup id="supnormal" style="font-size:75%;line-height:0;position:relative;vertical-align:baseline;top:-0.5em"><a href="#">2</a></sup> at the end.</p>
  <div style="position:relative;display:flex;align-items:flex-end;width:60px;height:20px;overflow:hidden"><div style="flex:1 0 0;padding-bottom:30px"></div><div id="overlay" style="flex:1 0 0;margin-left:-100%">Over</div></div>
  <style>.steps{counter-reset:step} .steps li{counter-increment:step;list-style:none} .steps li::before{content:counter(step, upper-roman) ". "} .nest{counter-reset:sec} .nest > div{counter-increment:sec} .nest > div::before{content:counters(sec, ".") " "}</style>
  <ol class="steps"><li>One</li><li id="step2">Two</li></ol>
  <div class="nest"><div>A</div><div id="sec2">B<div class="nest"><div id="sec21">C</div></div></div></div>
  <dl style="display:grid;grid-template-columns:fit-content(30%) auto"><dt id="fieldlabel" style="display:grid;grid-template-columns:max-content auto;font-weight:bold">Author<span>:</span></dt><dd>Someone</dd></dl>
  <style>.wavy{background:linear-gradient(5deg, transparent 65%, rgb(0, 113, 222) 80%, transparent 90%) repeat-x 0 90% / 4px 3px}</style><p style="width:140px"><a id="wavyone" class="wavy" href="#">One line</a> and <a id="wavytwo" class="wavy" href="#">a link that runs over two lines</a></p>
  <a id="gradchevron" href="#" style="display:block;width:100px;height:20px;background:linear-gradient(45deg, transparent 2px, rgb(200, 0, 0) 2px) no-repeat calc(100% - 4px) 50% / 6px 5px">Link</a>
  <h3><a id="cliplink" href="#" style="overflow:clip;text-overflow:ellipsis;text-decoration:underline transparent">Clipped heading</a></h3>
  <span id="caret" style="display:inline-block;width:0;height:0;border-top:6px solid rgb(10, 20, 30);border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:0"></span>
  <div id="inverted" style="width:16px;height:16px;background:url(&quot;data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'%3E%3Crect width='16' height='16' fill='black'/%3E%3C/svg%3E&quot;) 50% / 32px 32px;filter:invert(1)"></div>
  <div id="invertedimg" style="width:16px;height:16px;background:url(&quot;data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'%3E%3Crect width='16' height='16' fill='black'/%3E%3C/svg%3E&quot;);filter:invert(1)"></div>
  <img id="viewonly" alt="" style="width:30px;height:18px" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 30 18'%3E%3Crect width='30' height='18' fill='red'/%3E%3C/svg%3E">
  <div style="position:relative;height:60px;overflow:hidden;clip-path:inset(0)"><img id="parallax" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='3'%3E%3Crect width='4' height='3' fill='blue'/%3E%3C/svg%3E" style="position:fixed;left:0;top:0;width:50%;height:100vh;object-fit:cover"></div>
  <pre><code id="gridcode" style="display:grid">
<span>line one</span>
<span>line two</span>
</code></pre>
  <div id="cut" style="width:120px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">A long title the page cuts short</div>
  <style>#under { position: relative; isolation: isolate } #under::after { content: ""; position: absolute; inset: 0; z-index: -1; background: rgb(22, 23, 29) }</style><a id="under" href="#">Under the label</a>
  <div style="position:relative;z-index:2;display:flex"><div id="navrow" style="display:flex;flex-direction:column;width:300px"><span>Logo</span><div id="cta-col" style="display:flex;flex-direction:column;position:relative;z-index:5"><a id="cta" href="#">Contact</a><span>Us</span></div></div></div>
  <ul><li><a id="trail" href="#">
    About
  </a></li></ul>
</main>
<img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='3'%3E%3Crect width='4' height='3' fill='green'/%3E%3C/svg%3E" style="position:fixed;right:16px;bottom:16px;width:160px;height:120px;z-index:40">
<div style="position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.5)"><div style="margin:200px auto;width:300px;background:#fff">A dialog</div></div>
<style>#modal::backdrop{background:rgb(0 102 0 / 0.3)}</style>
<dialog id="modal" style="margin:0 0 0 auto;height:100vh;width:300px;border:0;padding:0">A modal</dialog>
<style>.cue{background:linear-gradient(to right, #eee 30%, rgb(238 238 238 / 0)) left / 32px 100% no-repeat local, linear-gradient(to left, #eee 30%, rgb(238 238 238 / 0)) right / 32px 100% no-repeat local, radial-gradient(farthest-side at 0 50%, rgb(0 0 0 / .2), transparent) left / 12px 100% no-repeat, radial-gradient(farthest-side at 100% 50%, rgb(0 0 0 / .2), transparent) right / 12px 100% no-repeat, #eee}
#upper button:focus-visible{outline:2px solid #36c;outline-offset:2px}</style>
<dialog id="upper" style="width:200px;height:100px;border:0">Upper modal <button>Close</button></dialog>
<script>
// Vue sets a prop on the element when the element has a property of that name: Vuestic's inputs pass "append" down.
Object.assign(document.getElementById('ownappend'), { append: 'icon', prepend: 'icon' });
customElements.define('shadow-host', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<b>In the shadow</b> <slot></slot>'; } });
customElements.define('icon-host', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<span style="font:24px \\'Material Symbols Outlined\\'">menu</span>'; } });
{
  const p = Object.assign(document.createElement('p'), { id: 'splitspace' });
  p.style.cssText = 'width:230px;font:16px -apple-system, system-ui, sans-serif';
  const a = Object.assign(document.createElement('a'), { href: '#', textContent: 'Apple Macintosh' });
  a.style.whiteSpace = 'nowrap';
  p.append(Object.assign(document.createElement('a'), { href: '#', textContent: 'typefaces' }), ' for the first', ' ', a, ' personal computer');
  document.body.append(p);
}
customElements.define('card-host', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<div style="display:flex;flex-direction:column;width:300px"><slot name="header" style="display:block"></slot><slot id="cardbody" style="display:block;padding:20px"></slot></div>'; } });
customElements.define('pill-host', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<div style="position:absolute;inset:0;background:rgb(127, 87, 0)"></div><button id="pilllabel" style="z-index:0;background:none;border:0;color:#fff">Filled</button>'; } });
customElements.define('use-host', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<svg style="display:none"><symbol id="shsym" viewBox="0 0 100 100"><rect width="100" height="100"/></symbol></svg><svg id="shadowuse" width="20" height="20"><use href="#shsym"/></svg>'; } });
customElements.define('scroll-host', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<div id="spanel" style="height:calc(100vh - 1500px);overflow:auto"><div style="height:300px">Panel top</div><div style="height:40px;overflow:auto"><div style="height:20000px"></div></div><p>Panel foot</p></div>'; } });
{ const gl = document.getElementById('gl').getContext('webgl', { preserveDrawingBuffer: true }); gl?.clearColor(0, 0.5, 0, 1); gl?.clear(gl.COLOR_BUFFER_BIT); }
document.getElementById('blankgl').getContext('webgl');
document.getElementById('typed').value = 'Typed after load'; document.getElementById('pass').value = 'secret';
document.getElementById('modal').showModal(); document.getElementById('upper').showModal(); document.querySelector('#upper button').focus({ focusVisible: true })</script>`);
writeFileSync(`${dir}/native-check.mjs`, `export const baseUrl = 'file://${dir}/page.html';\nexport default [{ name: 'page', path: '' }];`);

// The page through the extension: built, loaded with access to every site (a click on its button grants the tab alone,
// and a test can't click), and run by its worker. Returns our finished layers and the snapshot it copied.
let other; // the other site's server
async function throughExtension() {
  execFileSync(process.execPath, [`${here}extension/build.mjs`]);
  cpSync(`${here}extension`, `${dir}/extension`, { recursive: true });
  const manifest = JSON.parse(readFileSync(`${dir}/extension/manifest.json`, 'utf8'));
  writeFileSync(`${dir}/extension/manifest.json`, JSON.stringify({ ...manifest, host_permissions: ['<all_urls>'] }));
  const context = await chromium.launchPersistentContext(`${dir}/extension-profile`, {
    channel: 'chromium', // the headless shell can't load extensions
    viewport: { width: 1440, height: 1600 }, // the extension takes the window only, so all of the page is in it
    args: [`--disable-extensions-except=${dir}/extension`, `--load-extension=${dir}/extension`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const page = context.pages()[0] ?? (await context.newPage());
    // A page that may fetch only from itself: the extension's fetches, of fonts and Fontsource, mustn't fall under it.
    // And a picture from another site (localhost, to the page's 127.0.0.1) that doesn't let pages read it, which the
    // extension reads from the browser's cache. Only here: capture.mjs's file:// page has no other site. From a real
    // server: Playwright's routes let any page read what they serve, and keep it out of the cache.
    other = createServer((req, res) => {
      // The second, a PNG, comes back from the debugger as base64 (an SVG as text).
      if (req.url === '/evicted.png' || req.url === '/grain.png') return res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGM4w3AGghjgLABftAmRA1RMbgAAAABJRU5ErkJggg==', 'base64'));
      // A picture on the page's own site that isn't there: its 404 page mustn't go in as the picture.
      if (req.url === '/missing.png') return res.writeHead(404, { 'content-type': 'text/html' }).end('<h1>Not found</h1>');
      // Lit's logo file: an <svg> that is the id, sized by the page's CSS, of a <use> of its own symbol.
      if (req.url === '/logo.svg') return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" id="full"><symbol id="half" viewBox="0 0 100 100"><rect width="100" height="100" fill="#0a0"/></symbol><use href="#half" x="-50"/></svg>');
      if (req.url !== '/') return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end('<svg xmlns="http://www.w3.org/2000/svg" width="3" height="2"><rect width="3" height="2" fill="#c0c"/></svg>');
      const foreign = ['foreign.svg', 'evicted.png'].map((file) => `<img id="${file.split('.')[0]}" src="http://localhost:${other.address().port}/${file}" style="width:30px;height:20px">`).join('') + `<img id="squaresvg" src="http://localhost:${other.address().port}/square.svg" style="width:30px;height:30px"><div id="grain" style="width:40px;height:20px;background:#2563eb url(http://localhost:${other.address().port}/grain.png);background-blend-mode:overlay">Live</div><label id="btnlabel" style="position:relative"><input type="checkbox" checked style="position:absolute;clip:rect(0,0,0,0)"><input type="radio" checked style="position:absolute;clip-path:inset(50%)">Check</label><div id="clipz" style="position:relative;z-index:0;overflow:hidden;height:0"><div id="fixz" style="position:fixed;z-index:5;left:1426px;top:0;width:4px;height:4px;background:#0ff"></div></div><div id="clipbox" style="overflow:hidden;height:0"><div id="fixclip" style="position:fixed;z-index:5;left:1432px;top:0;width:4px;height:4px;background:#f0f"></div></div>` + '<img id="missing" src="/missing.png" style="width:30px;height:20px">';
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': `connect-src 'self' http://localhost:${other.address().port}` }).end(readFileSync(`${dir}/page.html`, 'utf8') + foreign);
    });
    await new Promise((r) => other.listen(0, '127.0.0.1', r));
    await page.goto(`http://127.0.0.1:${other.address().port}/`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const { html, snapshot, covered } = await worker.evaluate(async (library) => {
      // One of them gone from the cache, so it's fetched again and read back in small chunks, each base64 on its own.
      // The fetch obeys the page's connect-src, hence the other site in it; the page still can't read it (no CORS).
      const send = chrome.debugger.sendCommand.bind(chrome.debugger);
      chrome.debugger.sendCommand = (target, method, params) =>
        method === 'Page.getResourceContent' && params.url.includes('evicted') ? Promise.reject(new Error('evicted'))
          : send(target, method, method === 'IO.read' ? { ...params, size: 40 } : params);
      const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1/*' });
      return self.capture(tab, { layers: true, library });
    }, library);
    if (!covered) throw new Error('the extension: no picture of the window covered the page while it captured');
    writeFileSync(`${here}out/native-check/page.extension.html`, html); // beside capture.mjs's, to compare
    writeFileSync(`${here}out/native-check/page.snapshot.html`, snapshot);
    // The masked picture's left edge, which its mask fades out: opaque there, the screenshot drew something over it.
    const json = JSON.parse(Buffer.from(snapshot.match(/\(figh2d\)(.*?)\(\/figh2d\)/)[1], 'base64').toString('utf8'));
    const pictures = [];
    (function walk(n) {
      if (n.tag === 'IMG' && Math.round(n.rect.width) === 80) pictures.push(n.attributes.currentSrc);
      n.childNodes?.forEach(walk);
    })(json.root);
    maskedEdge = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const g = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d');
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 5, 1, 1).data[3];
    }, pictures[0]);
    // The picture cut to a circle by an SVG clipPath: opaque in the middle, clear in the corner.
    const clipSrc = (function find(n) { return n.attributes?.id === 'clipimg' ? n.attributes.src : n.childNodes?.map(find).find(Boolean); })(json.root);
    clipAlpha = clipSrc && (await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const g = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d');
      g.drawImage(img, 0, 0);
      return [g.getImageData(img.width / 2, img.height / 2, 1, 1).data[3], g.getImageData(1, 1, 1, 1).data[3]];
    }, clipSrc));
    copied = snapshot;
    return html;
  } finally {
    await context.close();
    other?.close();
  }
}

let copied; // the snapshot the extension put on the clipboard
let maskedEdge; // the opacity at its masked picture's left edge
let clipAlpha; // the opacity in the middle and corner of its picture cut out by a clipPath
try {
  execFileSync(process.execPath, [`${here}capture.mjs`, '--profile', `${dir}/profile`, `${dir}/native-check.mjs`], { cwd: here, stdio: 'pipe' });
  for (const [how, html] of [['capture.mjs', readFileSync(`${here}out/native-check/page.html`, 'utf8')], ['the extension', await throughExtension()]]) {
    const fail = (what) => {
      throw new Error(`${how}: ${what}`);
    };
    const { nodeChanges: nodes, blobs } = decodeFigmaData(parseClipboardHtml(html).fig).message;
    const key = (g) => `${g.sessionID}:${g.localID}`;
    const byGuid = new Map(nodes.map((n) => [key(n.guid), n]));
    const text = (re) => nodes.find((n) => re.test(n.textData?.characters ?? ''));
    const parent = (n) => n && byGuid.get(key(n.parentIndex.guid));
    const kidsOf = (p) => nodes.filter((n) => p && n.parentIndex && key(n.parentIndex.guid) === key(p.guid));
    const chain = (n) => {
      const keys = [];
      for (; n?.parentIndex; n = byGuid.get(key(n.parentIndex.guid))) keys.push(n.parentIndex.position);
      return keys;
    };
    // A vector's points, from its network blob: counts, then each vertex as a style id and two floats.
    const vertices = (n) => {
      const v = new DataView(new Uint8Array(blobs[n.vectorData.vectorNetworkBlob].bytes).buffer);
      return Array.from({ length: v.getUint32(0, true) }, (_, i) => [v.getFloat32(16 + i * 12, true), v.getFloat32(20 + i * 12, true)]);
    };
    const vectors = nodes.filter((n) => n.type === 'VECTOR');
    const circle = vectors.map((n) => n.size).find((s) => s.x > 15 && s.x < 20);
    if (!circle || Math.abs(circle.x - 18) > 1.5 || Math.abs(circle.y - 18) > 1.5) fail(`the Heroicons circle came out ${JSON.stringify(circle)}, not 18x18`);
    const half = vectors.find((n) => Math.round(n.size.x) === 24 && n.strokePaints?.[0]?.color.r > 0.7);
    if (!half || !vertices(half).some(([x, y]) => x < 0.5 && Math.abs(y - 12) < 0.5)) fail('the half circles have no point at their edge, so they stretch');
    const select = nodes.find((n) => n.name === '::select');
    const option = text(/^Option B$/);
    if (!select || !option) fail('the select has no text');
    let inset = 0;
    for (let n = option; n && n !== select; n = byGuid.get(key(n.parentIndex.guid))) inset += n.transform.m02;
    if (Math.abs(inset - 13) > 0.5) fail(`the select's text is ${inset}px in, not 13 (border, padding and Chrome's 4px)`);
    if (nodes.filter((n) => n.name === '::input').length !== 4) fail('the radios weren\'t drawn'); // and the date field's and the slider's
    if (!text(/^(dd|mm|yyyy)[/.-]/)) fail('the date field has no format');
    if (!text(/Line one\n\u00a0\nLine three/)) fail('the textarea lost its blank line');
    if (!nodes.some((n) => JSON.stringify(n.dashPattern) === '[6,4]')) fail('the dashed border came out solid');
    for (const name of ['::button', '::textarea']) if (!nodes.some((n) => n.name === name && n.strokeWeight === 2)) fail(`the ring round the ${name.slice(2)} has no gap`);
    if (!nodes.some((n) => n.name === '::marker' && n.textData?.characters === '•')) fail('the inside list marker is missing');
    if (text(/^→$/)?.fontName?.family !== 'Noto Sans Symbols') fail('→ isn\'t drawn from Noto Sans Symbols');
    if (text(/^⇧$/)?.fontName?.family !== 'Noto Sans Symbols2') fail('⇧ isn\'t drawn from Noto Sans Symbols 2, the one that has it, spelt as Figma spells it');
    if (text(/^Press ↵$/)?.fontName?.family !== 'Inter') fail('↵, in neither Noto font, didn\'t keep its own font');
    if (!chain(text(/^Raised menu$/)).some((p) => p.startsWith('~'))) fail('the raised menu still paints under the content after it');
    const [camera, dialog] = [nodes.find((n) => n.type !== 'TEXT' && Math.round(n.size?.x) === 160 && Math.round(n.size?.y) === 120), text(/^A dialog$/)];
    const top = (n) => chain(n).find((p) => p.startsWith('~'));
    if (!camera || !(top(dialog) > (top(camera) ?? ''))) fail('the webcam paints over the dialog above it');
    if (!nodes.some((n) => n.size?.x >= 1400 && n.fillPaints?.some((p) => p.color && !p.color.r && Math.round(p.color.g * 255) === 0x66))) fail('the modal dialog has no backdrop');
    if (!(top(text(/^A modal$/)) > (top(text(/^Top bar$/)) ?? ''))) fail('the sticky bar paints over the modal dialog');
    if (!(top(text(/^Upper modal$/)) > top(text(/^A modal$/)))) fail('the modal opened second paints under the first');
    if (vectors.filter((n) => n.strokePaints?.some((p) => p.color && Math.round(p.color.b * 255) === 0xaa)).length !== 1) fail('the border spinner isn\'t one coloured arc');
    const xs = text(/^111$/)?.derivedTextData.glyphs.map((g) => g.position.x) ?? [];
    if (xs.length !== 3 || Math.abs(xs[1] - xs[0] - (xs[2] - xs[1])) > 0.2 || xs[1] - xs[0] < 8) fail(`tabular digits are spaced ${xs}, not as Chrome draws them`);
    const one = (n) => n && blobs[n.derivedTextData.glyphs.find((g) => g.firstCharacter === 0).commandsBlob].bytes.join();
    if (one(text(/^111$/)) === one(text(/^1 row$/))) fail('the tabular "1" is drawn with the proportional "1", so "10" reads "1 0"');
    const bullet = nodes.find((n) => n.name === '::marker' && n.type === 'FRAME' && byGuid.get(key(n.parentIndex.guid)) === parent(text(/^Outside$/)));
    if (!bullet || !(bullet.transform.m02 + bullet.size.x <= text(/^Outside$/).transform.m02 - 8) || bullet.size.x > 8) fail(`the outside bullet is ${JSON.stringify(bullet?.size)} at ${bullet?.transform.m02}, not Chrome's dot 8px or more before the text`);
    const cue = parent(text(/^a <= b/));
    const cues = nodes.filter((n) => n.name === 'Background' && byGuid.get(key(n.parentIndex.guid)) === cue);
    if (cue.fillPaints.some((p) => p.type !== 'SOLID') || cues.length !== 3 || !cues.some((n) => Math.round(n.size.x) === 12 && Math.round(n.transform.m02) === Math.round(cue.size.x) - 12)) fail('the code block\'s scroll cue isn\'t a 32px fade and two 12px shadows, so it draws as bands');
    const magenta = nodes.find((n) => n.fillPaints?.some((p) => p.color && p.color.r === 1 && !p.color.g && p.color.b === 1));
    const covered = (n) => chain(n).reverse().join('/'); // its keys from the frame down, which sort in paint order
    if (!magenta || !(covered(magenta) < covered(parent(text(/^Cover$/))))) fail('an icon with nothing positioned in it was lifted over the positioned box that covers it');
    const lt = (n) => n && blobs[n.derivedTextData.glyphs.find((g) => g.firstCharacter === 2).commandsBlob].bytes.join();
    if (lt(text(/^a <= b/)) === lt(text(/^n <= 1 = 2$/))) fail('a code block with calt off drew Fira Code\'s <= ligature');
    if (!kidsOf(parent(text(/^Close$/))).some((n) => n.name === 'Outline')) fail('the focused button in a modal dialog lost its ring');
    if (new Set(text(/^alpha beta gamma$/)?.derivedTextData.glyphs.map((g) => g.position.y)).size < 2) fail('wrapped text came out on one line');
    const lig = text(/^n <= 1 = 2$/)?.derivedTextData.glyphs.filter((g) => g.firstCharacter === 3 || g.firstCharacter === 7).map((g) => g.commandsBlob);
    if (!lig || lig[0] === lig[1]) fail('Fira Code\'s <= isn\'t drawn as its ligature');
    const para = text(/^First para/);
    if (para?.derivedTextData?.baselines?.length !== 3) fail(`the blank line between paragraphs is gone (${para?.derivedTextData?.baselines?.length} lines, not 3)`);
    const outlines = {}; // each outline should stand for one letter; numbered wrong, the glyphs after a break sit at other letters' places
    for (const g of para.derivedTextData.glyphs) if (/\S/.test(para.textData.characters[g.firstCharacter])) (outlines[blobs[g.commandsBlob].bytes.join()] ??= new Set()).add(para.textData.characters[g.firstCharacter]);
    if (Object.values(outlines).some((s) => s.size > 1)) fail('the glyphs after a line break are numbered for the wrong characters');
    const mono = text(/^n <= 1 = 2$/)?.fontName;
    if (`${mono?.family} ${mono?.style}` !== 'Fira Code Regular') fail(`Fira Code 400 is named ${JSON.stringify(mono)}, after the name inside Google's file, which Figma lacks`);
    const icon = nodes.find((n) => n.name === 'Icon / home');
    if (!icon || text(/^home$/) || !nodes.some((n) => n.type === 'VECTOR' && byGuid.get(key(n.parentIndex.guid))?.parentIndex && chain(n).length > chain(icon).length)) fail('the Material Symbols icon isn\'t drawn as a vector');
    // Baked, it's a screenshot at least as wide as it shows (80px); unbaked, the 8px SVG drawn at 4x.
    const masked = nodes.find((n) => Math.round(n.size?.x) === 80 && Math.round(n.size?.y) === 40)?.fillPaints?.find((p) => p.type === 'IMAGE');
    if (!(new DataView(new Uint8Array(blobs[masked?.image.dataBlob]?.bytes ?? 24).buffer).getUint32(16) >= 80)) fail('the picture with two masks wasn\'t drawn through its masks');
    console.log(`ok (${how}): circles, half circles, select, radios, date, textarea, dashes, rings, marker, symbols, raised menu, webcam under the dialog, modal dialog and its focus ring, spinner, tabular digits, outside bullet, scroll cue, calt off, an icon under a positioned box, wrapping, blank lines, ligature, icon font and masked picture all drawn`);
  }
  checkSnapshot(copied);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// The snapshot the extension copies, as Figma's import will read it.
function checkSnapshot(html) {
  const fail = (what) => {
    throw new Error(`the extension's snapshot: ${what}`);
  };
  const field = (name) => html.match(new RegExp(`\\(${name}\\)(.*?)\\(/${name}\\)`))?.[1];
  const decode = (b64) => JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
  if (decode(field('figmeta') ?? 'e30=').dataType !== 'h2d') fail('its metadata doesn\'t say h2d, so Figma won\'t read it as a page');
  const doc = decode(field('figh2d') ?? fail('there\'s no snapshot in it'));
  const all = [];
  const walk = (n, up = []) => {
    all.push([n, up]);
    for (const c of n.childNodes ?? []) walk(c, [...up, n]);
  };
  walk(doc.root);
  const plain = (t) => t.replace(/\u00a0/g, ' ');
  const textOf = (n) => (n.nodeType === 3 ? n.text : (n.childNodes ?? []).map(textOf).join(''));
  const byId = (attr) => all.find(([n]) => n.attributes?.id === attr)?.[0];
  if (all.some(([n]) => n.tag === 'CANVAS' || n.text?.includes('Capturing this page'))) fail('the picture over the window is in it');
  if (doc.version !== 2 || doc.root.tag !== 'HTML') fail('it isn\'t a version 2 snapshot of the page');
  if (doc.root.rect.height !== doc.documentRect.height || doc.root.styles.height !== `${doc.documentRect.height}px`) fail('the page isn\'t its whole height, clipped');
  if (all.some(([n]) => n.rect && n.rect.y + n.rect.height > doc.documentRect.height + 1)) fail('a box runs past the bottom of the page, so Figma would grow the frame');
  const words = plain(all.filter(([n]) => n.nodeType === 3).map(([n]) => n.text).join(' '));
  for (const t of ['Raised menu', 'Top bar', 'Inside', 'First para.', 'Second para.', '111', 'A dialog', 'A modal', 'Upper modal', 'Chip']) if (!words.includes(t)) fail(`"${t}" is missing`);
  const inline = plain(textOf(byId('inline') ?? fail('the inline paragraph is missing')));
  if (inline !== 'Inline bold link 4.6 billion end') fail(`the inline pieces came out "${inline}", without their spaces`);
  const beside = byId('beside');
  if (!beside || !(parseFloat(beside.styles.width) < 300)) fail(`the paragraph beside the float is ${beside?.styles.width} wide, so Figma runs it under the float`);
  const breaks = beside.childNodes.filter((c) => c.tag === 'BR').length;
  if (!/the float over/.test(plain(textOf(beside)))) fail(`the space after a link beside the float is lost: "${plain(textOf(beside))}"`);
  if (breaks < 2) fail(`the paragraph beside the float has ${breaks} line breaks, not one per line after the first`);
  if (beside.childNodes.some((c, i) => beside.childNodes[i - 1]?.tag === 'BR' && c.nodeType === 3 && /^\u00a0/.test(c.text))) fail('a line beside the float starts with a space');
  // page.mjs puts each line of a run that shares a line with its neighbours in a span of its own, leaving no bare text.
  const broken = byId('broken');
  if (!broken || broken.childNodes.filter((c) => c.tag === 'BR').length !== 2) fail(`lines beside a float that end in their own line breaks got ${broken?.childNodes.filter((c) => c.tag === 'BR').length} breaks, not 2, so they're spaced double (Wikipedia's infobox lists)`);
  // Figma's import draws an input's value or placeholder only when told its type; a password's value stays off it.
  const [typed, hint, pass] = ['typed', 'hint', 'pass'].map(byId);
  if (typed?.attributes.type !== 'text' || typed.attributes.value !== 'Typed after load' || hint?.attributes.type !== 'text' || hint.attributes.placeholder !== 'Search') fail(`the text fields came out ${JSON.stringify([typed?.attributes, hint?.attributes])}, so Figma draws them empty`);
  if (!pass || 'value' in pass.attributes) fail('the password field\'s value is in it');
  // A rotated box goes in at its own size, with the corners it's drawn at: given its bounding box, Figma drew a
  // checkbox's tick unrotated, as an L.
  const tick = byId('tick')?.childNodes.find((c) => c.tag === 'FIGMA-PSEUDO');
  const near = (a, b) => Math.abs(a - b) < 0.5;
  const t = tick?.rect;
  if (!t?.quad || !near(t.width, 7) || !near(t.height, 12) || !near(t.quad.p1.x - t.x, 3.5 + 2.5 * Math.SQRT1_2) || !near(t.quad.p1.y - t.y, 6 - 9.5 * Math.SQRT1_2)) fail(`the checkbox's rotated tick came out ${JSON.stringify(t)}`);
  const chevron = byId('chevron');
  if (!chevron || !near(chevron.rect.width, 24) || !near(chevron.rect.height, 12) || !/width="24px"/.test(chevron.content)) fail(`an icon in a box turned 90° came out ${JSON.stringify(chevron?.rect)}, at its turned size`);
  const centred = byId('centred');
  if (centred?.styles.marginLeft !== '50px' || centred?.styles.marginRight !== '50px') fail(`a box centred with auto margins has margins ${centred?.styles.marginLeft} and ${centred?.styles.marginRight}, not 50px, so Figma sets it against the left edge (shadcn's tasks page)`);
  const room = byId('lifts')?.childNodes.find((c) => c.nodeType === 1);
  if (room?.styles.height !== '30px' || room.childNodes.length) fail(`a raised bar lifted out of its column left ${room ? `a ${room.styles.height} box` : 'nothing'} in its place, so Figma moves what's under it up (mui.com's templates)`);
  const pinned = byId('pinned');
  const photo = pinned?.childNodes.find((c) => c.tag === 'IMG');
  if (!photo || Math.round(photo.rect.y) !== Math.round(pinned.rect.y) || Math.round(photo.rect.height) !== 200 || pinned.styles.overflow !== 'hidden') fail(`a background photo pinned to the top left came out ${JSON.stringify(photo?.rect)} in ${JSON.stringify(pinned?.rect)}, not 200px tall at its top in a box that clips it, so Figma centres it (MUI's marketing template)`);
  const spanned = byId('spanned');
  if (!spanned || !(parseFloat(spanned.styles.width) < 300) || spanned.childNodes.filter((c) => c.tag === 'BR').length < 2) fail(`the paragraph beside the float whose lines are in spans is ${spanned?.styles.width} wide, with ${spanned?.childNodes.filter((c) => c.tag === 'BR').length} line breaks`);
  const turned = all.find(([n]) => n.content?.includes('id="turned"'))?.[0]?.content ?? '';
  if (!/<path[^>]*transform="rotate\(90 12 12\)"/.test(turned)) fail(`a shape inside an SVG turned by CSS (rotate: 90deg) lost its turn (Hextra's sidebar arrows): ${turned.slice(0, 300)}`);
  const twice = all.find(([n]) => n.content?.includes('inner-chev'))?.[0]?.content ?? '';
  if (!twice || /inner-chev"[^>]*transform=|transform="[^"]*"[^>]*class="inner-chev/.test(twice)) fail(`an <svg> brought out of a <use> took the page's turn for the outer SVG too, so the arrow turned twice and left its box (Furo's sidebar): ${twice.slice(0, 400)}`);
  const bright = all.find(([n]) => n.content?.includes('id="bright"'))?.[0]?.content ?? '';
  if (!/fill="rgba\(0, 150, 255, 1\)"/.test(bright) || /filter=/.test(bright)) fail('the SVG\'s brightness filter wasn\'t put into its fill');
  const label = all.find(([n]) => n.content?.includes('id="label"'))?.[0]?.content ?? '';
  if (!/<text[^>]*font-family="'Helvetica Neue', [^"]*Arial"[^>]*font-size="12px"/.test(label)) fail(`the SVG's text lost its font, so Figma draws it in a serif: ${label}`);
  if (!all.some(([n]) => n.owningReactComponent === 'Icon / home' && (n.content?.startsWith('<svg') || n.childNodes?.some((c) => c.content?.startsWith('<svg'))))) fail('the Material Symbols icon isn\'t an SVG named for it');
  if (!all.some(([n]) => n.owningReactComponent === 'Icon / star' && (n.content?.startsWith('<svg') || n.childNodes?.some((c) => c.content?.startsWith('<svg'))))) fail('a Material Symbols icon whose font is named in lower case is its name, not a picture (Lotus Docs)');
  const baked = all.find(([n]) => n.tag === 'IMG' && Math.round(n.rect.width) === 80 && Math.round(n.rect.height) === 40)?.[0];
  if (!baked?.attributes.currentSrc?.startsWith('data:image/png') || !doc.assets[baked.attributes.currentSrc]?.blob) fail('the picture with two masks isn\'t its baked screenshot, with the picture in the assets');
  // The rest of the line after a box in a paragraph is its own box, where the browser put it: Figma started it back at
  // the paragraph's left, over the first line (Wikipedia's pronunciation and audio button).
  const boxed = byId('boxed');
  const after = boxed?.childNodes.find((c) => c.tag === 'SPAN' && c.styles.whiteSpace === 'nowrap' && /^\) is a/.test(plain(textOf(c))));
  const next = boxed?.childNodes[boxed.childNodes.indexOf(after) + 1];
  if (!after || !/^\) is a/.test(plain(textOf(after))) || !(after.rect.x > boxed.rect.x + 100) || ![next, boxed.childNodes[boxed.childNodes.indexOf(after) + 2]].some((n) => n?.nodeType === 3 && Math.abs(n.rect.x - boxed.rect.x) < 1)) fail('the text after a box in a paragraph isn\'t split into the rest of its line, where the browser put it, and the lines after');
  // An MUI button, as the chosen library's button: its variants from its classes, its label and its start icon.
  const linked = byId('mui-button')?.figmaComponentMetadata;
  const want = { Variant: 'Outlined', Size: 'Small', Color: 'Secondary', State: 'Enabled', Label: 'Save draft', 'Start Icon': true, 'End Icon': false };
  const sorted = (o) => JSON.stringify(Object.fromEntries(Object.entries(o ?? {}).sort()));
  if (linked?.assetKey !== '1d78fa5a60e798eef0263e92307d0a5d8c9463f7' || sorted(linked.variantProps) !== sorted(want)) fail(`the MUI button came out as ${JSON.stringify(linked)}, not the library's outlined small secondary button`);
  // The same button from other UI libraries, from their classes and data attributes: Ant Design's sm and dangerous,
  // Bootstrap's outline, Mantine's and shadcn/ui's data-variant and data-size, Chakra's state alone.
  const others = {
    'ant-button': { Size: 'Small', Color: 'Error', State: 'Enabled', Label: 'Delete' },
    'bs-button': { Variant: 'Outlined', Color: 'Secondary', Size: 'Small', State: 'Enabled', Label: 'Cancel' },
    'mantine-button': { Variant: 'Outlined', Size: 'Large', State: 'Enabled', Label: 'Next' },
    'shadcn-button': { Color: 'Error', Size: 'Small', State: 'Disabled', Label: 'Remove' },
    'chakra-button': { State: 'Enabled', Label: 'Open' },
  };
  for (const [id, values] of Object.entries(others)) {
    const got = byId(id)?.figmaComponentMetadata;
    const { 'Start Icon': _, 'End Icon': __, ...props } = got?.variantProps ?? {};
    if (got?.assetKey !== '1d78fa5a60e798eef0263e92307d0a5d8c9463f7' || sorted(props) !== sorted(values)) fail(`#${id} came out as ${JSON.stringify(got)}, not the library's button with ${JSON.stringify(values)}`);
  }
  // Only components the instance can carry swap: not a Stack holding a button (the button inside does), not a link in
  // a paragraph.
  if (byId('mui-stack')?.figmaComponentMetadata || byId('mui-link')?.figmaComponentMetadata) fail('a Stack holding a button, or a link in a paragraph, would be swapped for an instance and lose its content');
  if (byId('in-stack')?.figmaComponentMetadata?.variantProps?.Variant !== 'Text') fail("the button inside the Stack isn't the library's button");
  // A page's design-system tags, which Figma swaps for library instances, only for Figma Make's source.
  const meta = byId('tagged')?.figmaComponentMetadata;
  if (meta?.assetKey !== '1d78fa5a60e798eef0263e92307d0a5d8c9463f7' || meta.variantProps?.Variant !== 'Outlined') fail(`the tagged button's component came out ${JSON.stringify(meta)}`);
  if (decode(field('figmeta')).source !== 'make-local') fail("a page with design-system tags isn't marked as the source Figma links components for");
  const foreign = byId('foreign');
  if (!foreign || !doc.assets[foreign.attributes.currentSrc]?.blob?.base64Blob) fail("the picture from another site, which won't let the page read it, isn't in the assets");
  if (byId('squaresvg') && byId('squaresvg').styles.objectFit !== 'contain') fail(`an SVG file of 3 by 2 in a square box isn't drawn at its own shape, so Figma crops its sides (Evergreen's logo): ${byId('squaresvg').styles.objectFit}`);
  if (!doc.assets[byId('evicted')?.attributes.currentSrc]?.blob?.base64Blob) fail("the picture from another site that was gone from the cache isn't in the assets");
  if (!byId('missing') || doc.assets[byId('missing').attributes.currentSrc]) fail('a missing picture (a 404) went in as its error page, not left out');
  const drawing = doc.assets[byId('parallax')?.attributes.currentSrc]?.blob?.type;
  if (!Object.entries(doc.assets).some(([u, a]) => u.includes('url(%23m)') && u.includes('%3C/svg%3E') && a.blob?.type === 'image/png')) fail(`a background SVG with url(#mask) inside its address went in cut short at that bracket (VitePress's feature icon): ${Object.keys(doc.assets).filter((u) => u.includes('mask')).map((u) => u.slice(-60))}`);
  const negParent = all.find(([n]) => n.childNodes?.some((c) => c.attributes?.id === 'negimg'))?.[0];
  if (!negParent || negParent.childNodes.findIndex((c) => c.nodeType === 1) !== negParent.childNodes.indexOf(byId('negimg')) || byId('negimg').styles.zIndex) fail(`a picture with z-index -1 in a box with z-index 0 isn't first in that box without its z-index, so Figma painted it under the page (Vuetify's pictures): ${JSON.stringify(byId('negimg')?.styles.zIndex)}`);
  if (textOf(byId('outline') ?? {}).includes('figma-pseudo')) fail(`a page that copies a heading's HTML into its outline as text (Rspress) copied the ::before's copy as markup: ${textOf(byId('outline')).slice(0, 80)}`);
  const pageBody = doc.root.childNodes.find((c) => c.tag === 'BODY');
  if (doc.root.styles.backgroundColor !== 'rgb(254, 254, 254)' || pageBody?.styles.backgroundColor) fail(`the body's background is the body's own fill, not the page's, so it covers a box under the body (Rspress's hero, z-index -1): ${doc.root.styles.backgroundColor}, ${pageBody?.styles.backgroundColor}`);
  if (!byId('wobbly')?.styles.backgroundImage?.startsWith('url("data:image/png') || parseFloat(byId('wobbly')?.styles.borderTopLeftRadius ?? '0') || !/,\s*0\)$|^transparent$/.test(byId('wobbly')?.styles.borderTopColor ?? 'transparent')) fail(`a box whose corners have two radii isn't drawn into a picture, so Figma, whose corners are circles, squares them (PaperCSS's hand-drawn boxes), or its square border stays: ${byId('wobbly')?.styles.backgroundImage?.slice(0, 40)} ${byId('wobbly')?.styles.borderTopLeftRadius} ${byId('wobbly')?.styles.borderTopColor}`);
  if (byId('supnormal')?.styles.display !== 'inline-block') fail("a <sup> raised by position: relative and top (normalize.css) stays in its paragraph's text, where Figma can't raise it (Hugo Coder's footnote marks)");
  if (byId('supcount')?.styles.display !== 'inline-block') fail("a <sup> stays in its paragraph's text, where Figma can't raise it, so it sits on the line (PaperMod's tag counts)");
  if (byId('overlay')?.styles.position !== 'absolute') fail("a flex item laid over its sibling by a negative margin stays in the flow, where Figma's auto layout puts it after the sibling, out of the box (Vuetify's card titles)");
  const counter = (id) => plain(textOf(byId(id)?.childNodes?.find((c) => c.tag === 'FIGMA-PSEUDO') ?? { childNodes: [] }));
  if (counter('step2') !== 'II. ' || counter('sec2') !== '2 ' || counter('sec21') !== '2.1 ') fail(`numbers a page writes with CSS counters are missing or wrong (Just the Docs' lists): ${JSON.stringify([counter('step2'), counter('sec2'), counter('sec21')])}`);
  if (byId('fieldlabel')?.styles.display !== 'flex' || byId('fieldlabel')?.styles.gridTemplateColumns) fail(`a grid of one row keeps columns as wide as its label, which wraps in Figma, whose letters come out a hair wider (Read the Docs' field lists): ${byId('fieldlabel')?.styles.display} ${byId('fieldlabel')?.styles.gridTemplateColumns}`);
  if (!/^"?Bold700/.test(byId('boldonly')?.styles.fontFamily ?? '')) fail(`a web font the page loaded only in bold isn't taken as the font it's drawn in, so another is put first (Read the Docs' Roboto Slab headings came out in Gelasio): ${byId('boldonly')?.styles.fontFamily}`);
  if (!/^"?Fira Code/.test(byId('drawnfont')?.styles.fontFamily ?? '')) fail(`text names first a font the page hasn't got, so Figma, which may have it, draws it in that : ${byId('drawnfont')?.styles.fontFamily}`);
  const wavy = all.filter(([n]) => n.attributes?.id === 'wavytwo').map(([n]) => n.styles.backgroundImage ?? '');
  if (!byId('wavyone')?.styles.backgroundImage?.startsWith('url("data:image/png') || wavy.length < 2 || !wavy.every((b) => b.startsWith('url("data:image/png'))) fail(`an inline link's small repeated gradients (a wavy underline) aren't drawn into a picture of each line, where Figma fills the link with them (PaperCSS's links came out as blue boxes): ${byId('wavyone')?.styles.backgroundImage?.slice(0, 40)} / ${wavy.map((b) => b.slice(0, 30))}`);
  if (!byId('gradchevron')?.styles.backgroundImage?.startsWith('url("data:image/png')) fail(`a small gradient the page places in a box isn't drawn into a picture, so Figma fills the whole box with it (Docsify's sidebar chevrons): ${byId('gradchevron')?.styles.backgroundImage?.slice(0, 60)}`);
  if (byId('cliplink')?.styles.overflowX || byId('cliplink')?.styles.textDecorationLine) fail("an inline link keeps overflow: clip, which CSS ignores and Figma doesn't, or an underline in a transparent colour (Docsify's headings)");
  const glowbox = byId('glowbox');
  if (!glowbox?.childNodes?.some((c) => c.tag === 'IMG' && c.attributes.currentSrc?.startsWith('data:image/png')) || glowbox.childNodes.some((c) => c.tag === 'DIV' && c.styles.visibility !== 'hidden')) fail("a blurred box of empty boxes isn't drawn, blur, clip-path and all, into a picture, so Figma fills its whole box with flat colour (Vuetify's hero)");
  const glow = byId('glow')?.childNodes?.find((c) => c.tag === 'IMG');
  if (!glow?.attributes.currentSrc?.startsWith('data:image/png') || Math.round(glow.rect.width) !== 64) fail(`a blurred glow isn't drawn, blur and all, into a picture 12px bigger each side, so it came out hard-edged (VitePress's logo): ${glow?.rect.width}`);
  const caret = byId('caret')?.childNodes?.find((n) => n.tag === 'SVG')?.content ?? '';
  if (!/<polygon[^>]*points="0,0 12,0 6,6 6,6"[^>]*fill="rgb\(10, 20, 30\)"/.test(caret)) fail(`a caret drawn with CSS borders isn't drawn as a triangle, which Figma left out (Bootstrap's dropdown caret): ${caret.slice(0, 200)}`);
  const bgOf = (n) => n?.styles?.backgroundImage?.match(/url\("((?:[^"\\]|\\.)*)"\)/)?.[1];
  if (!bgOf(byId('inverted'))?.startsWith('data:image/png')) fail(`a box's CSS filter isn't drawn into its background picture, which Figma's import ignores (Docusaurus's sidebar arrows stayed black in its dark theme): ${bgOf(byId('inverted'))?.slice(0, 40)}`);
  const invertedImg = byId('invertedimg')?.childNodes?.find((n) => n.tag === 'IMG')?.attributes.currentSrc;
  if (!invertedImg?.startsWith('data:image/png')) fail(`a box's CSS filter isn't drawn into its background picture when that becomes an <img>: ${invertedImg?.slice(0, 40)}`);
  if (doc.assets[byId('viewonly')?.attributes.currentSrc]?.blob?.type !== 'image/png') fail(`an SVG picture with only a viewBox went in as an SVG, which Figma drew blank (VitePress's feature icon): ${doc.assets[byId('viewonly')?.attributes.currentSrc]?.blob?.type}`);
  if (drawing !== 'image/png') fail(`an SVG picture went in as an SVG, which Figma draws only in part (Docusaurus's illustrations): ${drawing}`);
  // Figma's paste drops the whole page over one picture that isn't strict base64 (vite.dev's guide, 19 Dec 2026).
  for (const { url, blob } of Object.values(doc.assets)) {
    const b64 = blob?.base64Blob?.split(',')[1] ?? '';
    if (Buffer.from(b64, 'base64').toString('base64') !== b64) fail(`${url}'s picture isn't strict base64, so Figma makes no frame: …${b64.slice(-12)}`);
  }
  if (!(maskedEdge < 64)) fail(`the masked picture's left edge, faded out by its mask, came out ${maskedEdge}/255 opaque: something was drawn over it`);
  if (!all.some(([n]) => n.owningReactComponent === 'Chip / filled')) fail('the MUI chip isn\'t named "Chip / filled"');
  if (!doc.fonts.inter?.usages.length) fail('Inter isn\'t among its fonts');
  // Converter fixes from sampling complex pages (qa/2026-12-10-complex-pages.md).
  if (all.some(([n]) => /^(IMG|CANVAS)$/.test(n.tag) && Math.round(n.rect.width) === 60 && Math.round(n.rect.height) === 40)) fail('a WebGL canvas with nothing drawn went in as a clear picture, which takes the clicks in Figma (HeroUI\'s confetti canvas)');
  if (!all.some(([n]) => n.tag === 'IMG' && Math.round(n.rect.width) === 50 && Math.round(n.rect.height) === 30 && n.attributes.currentSrc?.startsWith('data:image/png'))) fail('the WebGL canvas, which the page can\'t read, isn\'t its screenshot');
  if (!all.some(([n]) => n.tag === 'IMG' && Math.round(n.rect.width) === 70 && Math.round(n.rect.height) === 44 && n.attributes.currentSrc?.startsWith('data:image/png'))) fail('the frame isn\'t its screenshot, so Figma draws a grey box');
  if (byId('stray')?.styles.zIndex) fail('a z-index on a box it doesn\'t apply to is in it, which Figma obeys (Stripe\'s hero over its header)');
  if (byId('gtext')?.styles.backgroundClip !== 'text') fail('gradient text lost background-clip: text, so Figma draws a gradient box');
  if (all.find(([n]) => n.tag === 'LI' && /Inside/.test(textOf(n)))?.[0].styles.listStyleType !== 'none') fail('a list item with its marker drawn keeps its list style, so Figma adds a second bullet');
  const faded = all.find(([n]) => n.content?.includes('id="faded"'))?.[0]?.content ?? '';
  if (!/id="faded"[^>]*fill="url\(#fade\)"|fill="url\(#fade\)"[^>]*id="faded"/.test(faded) || /lab\(/.test(faded)) fail(`the SVG's gradient fill or its lab() stops won't reach Figma: ${faded}`);
  if (!/In the shadow/.test(words) || !/Slotted words/.test(words)) fail('a web component\'s shadow root, or what the page slotted into it, is missing');
  if (byId('det')?.tag !== 'DIV') fail('a <details> goes in as one, which Figma clips, cutting what hangs out of it');
  if (!(byId('chev')?.childNodes ?? []).some((c) => c.childNodes?.some((d) => /<svg[^>]*fill="none"/.test(d.content ?? '')))) fail('the ::before icon drawn through a mask isn\'t an unfilled line icon');
  const tchev = (byId('tchev')?.childNodes ?? []).flatMap((c) => c.childNodes ?? []).map((d) => d.content ?? '').find((c) => /<svg/.test(c)) ?? '';
  if (!/<path[^>]*stroke-width="2\.25(px)?"/.test(tchev) || /vector-effect|v[wh]\b/.test(tchev)) fail(`Taiga UI's mask icon stroke, calc((100vw - 100vh) / 10) in the mask picture's own 31 by 16px, isn't 1.5px (2.25 in its 24px units): ${tchev.slice(0, 900)}`);
  if (!(byId('note')?.childNodes ?? []).some((c) => c.childNodes?.some((d) => /<svg/.test(d.content ?? '')))) fail('a ::before icon drawn through a mask, with content " ", isn\'t drawn as its SVG (VuePress\'s note icons came out as coloured squares)');
  if (doc.root.childNodes.find((c) => c.tag === 'BODY')?.styles.overflow !== 'hidden') fail("the page's body doesn't clip, so Figma's frame grows to fit what hangs past the window");
  const cell = byId('cell');
  if (!cell || !/2016; ?10 ?years ago/.test(plain(textOf(cell))) || cell.childNodes.some((c) => c.tag === 'SPAN' && !c.childNodes.length) || cell.childNodes.some((c) => c.tag === 'SPAN' && c.rect.height > 30)) fail(`a plain span over two lines is still one box, which Figma starts at the left: ${JSON.stringify(cell?.childNodes.map((c) => [c.tag, Math.round(c.rect.height), textOf(c)]))}`);
  if (all.find(([n]) => n.attributes?.id === 'fixclip')?.[1].some((up) => up.attributes?.id === 'clipbox') ?? true) fail('a fixed box inside a box with overflow: hidden and no height is still in it, which cuts it to nothing in Figma (Berry\'s and Mantis\'s sidebars)');
  if (byId('btnlabel')?.childNodes.some((c) => c.tag) ?? true) fail('inputs clipped to nothing (Bootstrap\'s .btn-check: clip: rect(0, 0, 0, 0) or clip-path: inset(50%)) are drawn over their label (Bootswatch)');
  if (all.find(([n]) => n.attributes?.id === 'fixz')?.[1].some((up) => up.attributes?.id === 'clipz') ?? true) fail('a fixed box inside a box with overflow: hidden, no height and z-index: 0 is still in it, which cuts it to nothing in Figma (Berry\'s sidebar)');
  if (!byId('grain') || byId('grain').styles.backgroundImage) fail(`a small picture tiled and blended over a box's colour (Skeleton's grain) is still there, where Figma draws it as one grey square: ${byId('grain')?.styles.backgroundImage?.slice(0, 40)}`);
  if (plain(textOf(byId('ownappend') ?? {})) !== '[own]') fail(`::before and ::after on an element whose append and prepend the page set to a string (Vuestic's inputs, through Vue) came out "${plain(textOf(byId('ownappend') ?? {}))}", not "[own]"`);
  if (plain(textOf(byId('alt') ?? {})) !== '[edit]') fail(`a ::before with alt text came out "${plain(textOf(byId('alt') ?? {}))}", not "[edit]"`);
  if (textOf(byId('trail') ?? {}) !== 'About') fail(`a link's collapsed edge spaces came out as spaces: "${textOf(byId('trail') ?? {})}"`);
  // Fixes from copying 12 open-source sites (qa/2026-12-19-twelve-open-source-sites.md).
  const body = doc.root.childNodes.find((c) => c.tag === 'BODY');
  if (!(doc.documentRect.height > doc.viewportRect.height)) fail(`the page fits the window (${doc.documentRect.height}px), so the body and sidebar cases test nothing`);
  if (Math.round(body.rect.y + body.rect.height) !== doc.documentRect.height) fail(`a body of height: 100% is ${body.rect.height}px, cut off at the window's height, so Figma hides the page below it (Ant Design Pro, Tabler)`);
  if (Math.round(byId('side')?.rect.height) !== doc.documentRect.height) fail(`a sidebar of height: 100vh stops at ${byId('side')?.rect.height}px, not the page's foot (AdminLTE)`);
  if (Math.round(byId('pinframe')?.rect.height) !== doc.documentRect.height - 8) fail(`a box in a sticky header, reaching to 8px short of the window's foot, stops at ${byId('pinframe')?.rect.height}px, not 8px short of the page's foot (Fumadocs' page frame)`);
  if (Math.round(byId('floatside')?.rect.height) !== doc.documentRect.height - 20) fail(`a fixed sidebar 10px from the window's top and foot stops at ${byId('floatside')?.rect.height}px, not 10px short of the page's foot (a floating sidebar)`);
  if (!(byId('barshot')?.rect.height < byId('barside')?.rect.height - 1)) fail(`a picture filling a fixed sidebar was stretched with it to the page's foot, ${byId('barshot')?.rect.height}px, so Figma zooms it in (Varlet's phone preview)`);
  if (Math.round(byId('barside')?.rect.height) !== doc.documentRect.height - 70) fail(`a fixed sidebar under a top bar, 10px short of the window's foot, stops at ${byId('barside')?.rect.height}px, not 10px short of the page's foot (Black Dashboard's sidebar)`);
  if (!(byId('affixmenu')?.rect.height > doc.viewportRect.height * 1.4)) fail(`a narrow box a window high near the top, clipping a menu half as tall again, stops at ${byId('affixmenu')?.rect.height}px, so Figma cuts the menu off (ng-zorro's sidebar)`);
  if (Math.round(byId('chatbox')?.rect.height) !== Math.round(doc.viewportRect.height / 2)) fail(`a chat window 20px above the window's foot, from halfway down, was stretched to ${byId('chatbox')?.rect.height}px down the page`);
  if (Math.round(byId('sidefill')?.rect.height) !== doc.documentRect.height) fail(`a box of height 100% in a sidebar of height: 100vh stops at ${byId('sidefill')?.rect.height}px, not the page's foot (SB Admin)`);
  if (textOf(byId('tabbed') ?? {}) !== 'a   b\n    c') fail(`tabs in code aren't spaces to the tab stops, so Figma draws each a space wide (Preact's code): ${JSON.stringify(textOf(byId('tabbed') ?? {}))}`);
  if (!all.some(([n]) => n.tag === 'DIV' && textOf(n) === 'Option B')) fail('a select isn\'t a box holding its chosen option, Option B, so Figma, which draws nothing inside a select, draws it empty (Oruga\'s pickers)');
  if (byId('pickone')?.styles.backgroundPositionX !== '42px') fail(`a background placed with calc(100% - 12px), which Figma reads as 0, isn't in pixels (Bootstrap's select arrow): ${byId('pickone')?.styles.backgroundPositionX}`);
  if (byId('picktwo')?.styles.backgroundPositionX !== '42px' || /none/.test(byId('picktwo')?.styles.backgroundImage)) fail(`a background of a picture and none placed with calc(), as Bootstrap 5.3's select arrow is, isn't one picture in pixels, so Figma put it at the left: ${byId('picktwo')?.styles.backgroundPositionX} ${byId('picktwo')?.styles.backgroundImage?.slice(-20)}`);
  const zero = all.find(([n]) => n.attributes?.id === 'zero');
  if (!zero || zero[0].styles.zIndex || zero[1].at(-1).tag === 'HTML' || zero[1].at(-1).tag === 'BODY') fail('a z-index 0 background was lifted, or kept its z-index, so Figma paints it over the content after it (Ant Design Pro)');
  const nodash = all.find(([n]) => n.content?.includes('id="nodash"'))?.[0]?.content ?? '';
  if (!/ d="M0 5H40"/.test(nodash)) fail(`a line with stroke-dasharray="0" lost its shape, so ApexCharts' charts come out empty (Tabler): ${nodash}`);
  if (/color\(srgb/.test(nodash)) fail(`an SVG's inline style keeps color(srgb …), which Figma draws black (Tabler's charts): ${nodash}`);
  const wrapped = plain(textOf(byId('wrapped') ?? {})).trim();
  if (wrapped !== 'Bold words that wrap over a few short lines') fail(`a run split into a span a line lost the spaces it wrapped at, so Figma joins the words (Mantine, Radix): "${wrapped}"`);
  const iconIn = (id) => byId(id)?.childNodes?.find((c) => c.tag === 'FIGMA-PSEUDO')?.childNodes?.some((c) => c.tag === 'SVG');
  if (!iconIn('ext') || !iconIn('crumb')) fail("an icon font's glyph in an ::after, or in a ::before beside text, isn't drawn in the pseudo-element's copy (PyData's external links and breadcrumbs)");
  if (!all.some(([n]) => n.owningReactComponent === 'Icon / bi-gear' && n.childNodes?.some((c) => c.content?.startsWith('<svg')))) fail("a Bootstrap Icons icon (a ::before in an icon font Figma lacks) isn't drawn as an SVG (AdminLTE)");
  const quoted = byId('quotedsvg')?.styles.backgroundImage?.match(/url\("((?:[^"\\]|\\.)*)"\)/)?.[1];
  if (byId('quotedsvg')?.styles.backgroundSize !== '16px 16px') fail(`an SVG background at its own size takes the size of the PNG it's drawn to, many times bigger, so only its middle shows (Docsify's callout star): ${byId('quotedsvg')?.styles.backgroundSize}`);
  if (!quoted || quoted.includes('\\') || !doc.assets[quoted]?.blob) fail(`a background picture whose address holds quotes keeps them escaped, so it isn't the address the picture is kept under in the assets (Docsify's callout star): ${quoted?.slice(0, 60)}`);
  const gradline = byId('gradline');
  if (!gradline?.childNodes?.some((c) => c.tag === 'SPAN' && c.styles.display === 'inline-block' && c.childNodes?.[0]?.text?.trim() === 'for')) fail(`a line's text beside gradient text isn't a layer of its own, so Figma lays it out without the gradient text (Buefy's "for" landed over "Vue 3"): ${JSON.stringify(gradline?.childNodes?.map((c) => c.tag ?? c.text))}`);
  const halfSvg = byId('bihalf')?.childNodes?.find((c) => c.tag === 'SVG');
  if (!(halfSvg?.rect.width >= 16)) fail(`an icon font's glyph is shrunk by the page's own rules for an <svg> where it's drawn (Buefy's theme switcher): ${halfSvg?.rect.width}px wide, not 20`);
  const sym = all.find(([n]) => n.content?.includes('id="usesym"'))?.[0]?.content ?? '';
  if (!/scale\(0\.2\)/.test(sym)) fail(`a <use> of a 100-unit symbol in a 20px SVG isn't scaled to fit, so Figma draws it five times too big (CoreUI's icons): ${sym}`);
  const shUse = all.find(([n]) => n.content?.includes('id="shadowuse"'))?.[0]?.content ?? '';
  if (!/scale\(0\.2\)/.test(shUse)) fail(`a <use> inside shadow DOM isn't brought out, so its shapes never arrive (Lit's docs logo, in a <lazy-svg>): ${shUse}`);
  const extUse = all.find(([n]) => n.content?.includes('id="extuse"'))?.[0]?.content ?? '';
  if (!/scale\(0\.2\)/.test(extUse) || !/<rect/.test(extUse) || /<use/.test(extUse)) fail(`a <use> of a whole SVG file in a box sized by CSS, whose own <use> points at a symbol in that file, isn't drawn (Lit's logos): ${extUse.slice(0, 400)}`);
  const symSvg = all.find(([n]) => n.content?.includes('id="usesvg"'))?.[0]?.content ?? '';
  if (!/scale\(0\.2\)/.test(symSvg) || /<svg[^>]*viewBox="0 0 100 100"/.test(symSvg)) fail(`a <use> of a 100-unit <svg> in a sprite sheet isn't scaled to fit, and Figma, which ignores a nested <svg>'s viewBox, draws it five times too big (Geekdoc's icons): ${symSvg}`);
  if (!/linear-gradient\(rgba\(0, 0, 0, 0\.05\)/.test(byId('stripe')?.styles.backgroundImage ?? '') || (byId('stripe')?.styles.boxShadow ?? 'none') !== 'none') fail(`an inset shadow spread over the whole box, which Figma draws as nothing, isn't a background colour over the box's own (Bootstrap's table stripes): ${byId('stripe')?.styles.backgroundImage} ${byId('stripe')?.styles.boxShadow}`);
  if (byId('strut')?.styles.lineHeight !== '30px') fail(`code in a <pre> with a taller line height kept its own, so Figma packed its lines tight (Just the Docs' code blocks): ${byId('strut')?.styles.lineHeight}`);
  const prenl = byId('prenl')?.childNodes.find((c) => c.nodeType === 3)?.text;
  if (prenl !== 'Two lines') fail(`preserved white space ending in a newline keeps it, and Figma gives it an empty line of its own (Nextra's headline, its second line over the text below): ${JSON.stringify(prenl)}`);
  if (byId('mcol')?.styles.marginTop !== '20px' || parseFloat(byId('mchild')?.styles.marginTop)) fail(`a first child's top margin that collapses through its box stays on the child, so Figma loses it (Lotus Docs' hero, 48px high): ${byId('mcol')?.styles.marginTop} ${byId('mchild')?.styles.marginTop}`);
  const emojiSyms = all.filter(([n, up]) => up.includes(byId('emoji')) && n.tag === 'FIGMA-SYMBOL').map(([n]) => textOf(n));
  if (emojiSyms.join() !== '→') fail(`emoji were put in Noto Sans Symbols, which draws them as black outlines (Hugoplate's heart and star), or the arrow beside them wasn't: ${JSON.stringify(emojiSyms)}`);
  const useFill = all.find(([n]) => n.content?.includes('id="usefill"'))?.[0]?.content ?? '';
  if (!/<g[^>]*>\s*<path[^>]* fill="(url\(#ufg\)|rgb\(6, 182, 212\))"/.test(useFill)) fail(`a <use fill="url(#…)"> lost its fill when brought out, so the shape came out black (the Tailwind Next.js blog's logo): ${useFill.slice(useFill.indexOf('</defs>')).replace(/ (fill-opacity|fill-rule|stroke-[a-z]+|opacity|color|visibility|stop-opacity)="[^"]*"/g, '').slice(0, 600)}`);
  const ticked = all.find(([n]) => n.tag === 'FIGMA-INPUT')?.[0];
  if (!ticked?.childNodes.some((c) => c.childNodes?.some((d) => /<polygon/.test(d.content ?? '')))) fail(`a checkbox's ::before tick (cut by a clip-path polygon) isn't drawn, so daisyUI's checkboxes come out unticked: ${JSON.stringify(ticked)?.slice(0, 300)}`);
  if (!/Shown after a checked box/.test(words)) fail('what the page shows after a checked input went missing, so daisyUI\'s tab content was lost');
  // Fixes from the gallery's second batch (qa/2026-12-25-gallery-batch-2.md).
  if (plain(textOf(byId('lone') ?? {})) !== 'alpha betabeta gamma') fail(`a space alone between two inline boxes, where the line broke, was lost, so Figma joins their words (Naive UI, Shoelace): "${plain(textOf(byId('lone') ?? {}))}"`);
  if (/Hidden/.test(textOf(byId('det') ?? {}))) fail('a closed <details> copied what it hides, which Figma draws over the text below (Element Plus, Material Web)');
  const dot = byId('dot');
  if (!dot?.childNodes.some((c) => c.tag === 'FIGMA-PSEUDO' && c.styles.opacity !== '0') || all.some(([n, up]) => up.includes(dot) && n.tag === 'FIGMA-SYMBOL' && n.styles.opacity === '0')) fail("a page's :not(:defined) rule hid our own list bullet or symbol (Shoelace)");
  const pill = byId('pill');
  if (pill?.styles.backgroundColor !== 'rgb(17, 34, 51)' || all.find(([n]) => n === pill)?.[1].at(-1).childNodes.some((c) => c.tag === 'FIGMA-PSEUDO')) fail(`a label styled by "input:checked + label" lost its pill, or its hidden radio was drawn (Shopify Dawn): ${pill?.styles.backgroundColor}`);
  if (!all.some(([n]) => n.owningReactComponent === 'Icon / menu' && n.childNodes?.some((c) => c.content?.startsWith('<svg')))) fail("a Material Symbols icon inside a web component isn't drawn (Material Web's top bar)");
  if (byId('mono')?.styles.fontSize !== '13px') fail(`<code> in bare monospace, 13px on the page, came out ${byId('mono')?.styles.fontSize} once a font was put before its family (Primer)`);
  const [navrow, cta] = [byId('navrow'), byId('cta-col')];
  if (cta?.styles.position !== 'absolute' || Math.abs(parseFloat(cta.styles.left) - (cta.rect.x - navrow.rect.x)) > 1 || byId('navrow').childNodes.includes(cta) || cta.styles.flexDirection !== 'column') fail(`a link lifted out of its row for its z-index stays in its new parent's flow, so Figma moves it (Webflow's navbar): ${JSON.stringify(cta?.styles)}`);
  if (byId('w550')?.styles.fontWeight !== '500' || !/"wght" 500/.test(byId('w550')?.styles.fontVariationSettings)) fail(`a weight of 550 between Figma's instances isn't rounded to the lighter, so Figma draws Semi Bold (Framer's Inter): ${JSON.stringify(byId('w550')?.styles)}`);
  const logo = byId('logo');
  if (logo?.styles.backgroundColor && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(logo.styles.backgroundColor)) fail(`a masked icon whose background has a transition kept its colour, so it came out a square (Docusaurus's GitHub icon): ${logo.styles.backgroundColor}`);
  if (!logo?.childNodes.some((c) => /<rect[^>]*fill="rgb\(255, 255, 255\)"/.test(c.content ?? ''))) fail(`a white box masked by an SVG of black shapes, with a second mask layer of none, came out a white square (Framer's logos): ${JSON.stringify(logo?.childNodes.map((c) => c.content?.slice(0, 200)))}`);
  const clipimg = byId('clipimg');
  if (!(clipAlpha?.[0] > 200 && clipAlpha[1] < 64)) fail(`a picture cut out by an SVG clipPath came out ${JSON.stringify(clipAlpha)} opaque in its middle and corner, not opaque and clear (React Suite's hero, blank when the clipPath's circle was hidden with the rest of the page)`);
  if (!/^data:image\/png/.test(clipimg?.attributes.src ?? '') || clipimg.styles.clipPath) fail(`a picture cut out by an SVG clipPath, which Figma ignores, isn't drawn cut out (React Suite's hero): ${clipimg?.attributes.src?.slice(0, 40)} ${clipimg?.styles.clipPath}`);
  if (byId('calcbg')?.styles.backgroundPositionX !== '110px') fail(`a background placed with calc(50% + 20px), sized auto 10px, isn't worked out in pixels, which Figma reads as 0 (USWDS's hero): ${byId('calcbg')?.styles.backgroundPositionX}`);
  const close = byId('closebtn');
  if (!close?.childNodes.some((c) => /<svg/.test(c.content ?? '')) || Math.round(close.rect.width) !== 20) fail(`a button drawn as its colour through an SVG mask, its width shrunk to fit, came out a square (Bootstrap 6's close buttons): ${JSON.stringify(close?.rect)}`);
  if (Math.round(byId('cell2')?.rect.width ?? 0) < 200) fail(`a table cell on a page with a float shrank to its text, and its borders with it (Spectrum Web Components' property tables): ${byId('cell2')?.rect.width}`);
  const find = byId('find')?.childNodes.filter((c) => c.nodeType === 1).map((c) => c.attributes?.id ?? c.tag);
  if (byId('maxcell')?.styles.maxWidth) fail(`a table cell keeps its max-width, which browsers ignore and Figma doesn't, so it stops short of its column (Element Plus's tables)`);
  const gapTexts = []; const texts = (n) => (n.nodeType === 3 ? gapTexts.push(n.text) : (n.childNodes ?? []).forEach(texts)); texts(byId('centregap') ?? {});
  if (!/\u00a0$/.test(gapTexts[0] ?? '') || !/^\u00a0/.test(gapTexts[2] ?? '')) fail(`centred text loses the spaces round a highlighted word, which Figma trims (Mantine's "PharmLand is not just"): ${JSON.stringify(gapTexts)}`);
  const sw = byId('standinwrap')?.childNodes ?? [];
  const doubled = sw.filter((c, i) => c.tag === 'BR' && i && /\n$/.test(textOf(sw[i - 1])));
  if (!sw.length || doubled.length) fail(`a line in a stand-in font ends with a newline and a line break too, so Figma double spaces it (Material Web's banner): ${JSON.stringify(sw.map((c) => c.tag ?? c.text))}`);
  if (byId('spread')?.styles.justifyContent !== 'flex-end') fail(`a space-between row whose empty first box is left out puts the box left at its start (Arco's card switches): ${byId('spread')?.styles.justifyContent}`);
  if (/\n/.test(textOf(byId('smallcode') ?? {})) || byId('smallcode')?.childNodes.some((c) => c.tag === 'BR')) fail(`smaller inline code on the same line starts a new line (CoreUI's ".form-control-lg"): ${JSON.stringify(textOf(byId('smallcode') ?? {}))}`);
  const ib = textOf(byId('inputbuttons') ?? {});
  if (!ib.includes('Send it') || !ib.includes('Choose file') || !ib.includes('No file chosen')) fail(`an input button or a file input came out without its label (CoreUI's Button tags and file inputs): ${JSON.stringify(ib)}`);
  if (!/120|0\.47/.test(byId('fadeph')?.styles.color ?? '')) fail(`a field that animates its colour kept its text colour for the placeholder, not the placeholder's grey (shadcn/ui): ${byId('fadeph')?.styles.color}`);
  const swatchOf = (n) => n?.styles?.backgroundColor === 'rgb(88, 86, 214)' || n?.childNodes?.some(swatchOf);
  if (!swatchOf(byId('inputbuttons'))) fail("a colour input came out without its colour (CoreUI's colour picker)");
  const clampText = textOf(byId('clamp1') ?? {});
  if (!/…$/.test(clampText) || clampText.length > 40 || /\n/.test(clampText)) fail(`text clamped to one line goes in whole, so Figma shows the rest or cuts it with no "…" (Nuxt UI's inbox): ${JSON.stringify(clampText)}`);
  const pillRow = all.find(([n]) => n.childNodes?.includes(byId('pilllabel')))?.[0]?.childNodes.map((c) => c.attributes?.id ?? c.styles?.position);
  if (byId('pilllabel')?.styles.position !== 'relative' || pillRow?.at(-1) !== 'pilllabel') fail(`a flex item with z-index 0 isn't positioned and last, so Figma drew the button's absolute background over its label (Material Web's filled buttons): ${JSON.stringify([byId('pilllabel')?.styles.position, pillRow])}`);
  const wrapcode = byId('wrapcode');
  const codes = (wrapcode?.childNodes ?? []).flatMap((c) => (c.tag === 'CODE' ? [c] : (c.childNodes ?? []).filter((k) => k.tag === 'CODE')));
  if (plain(textOf(wrapcode ?? {})).replace(/\s/g, '') !== 'Youcansetonetwothreefourfiveofit.' || codes.length !== 2 || codes.some((c) => c.rect.height > 30)) fail(`inline code wrapping onto a second line isn't a box a line, so Figma draws one box over the paragraph (Element Plus): ${JSON.stringify([plain(textOf(wrapcode ?? {})), codes.map((c) => [Math.round(c.rect.height), textOf(c)])])}`);
  const ring = byId('ring')?.styles ?? {};
  if (ring.borderTopWidth !== '1px' || ring.borderLeftColor !== 'rgb(220, 223, 230)' || ring.paddingLeft !== '10px' || ring.boxShadow) fail(`a field's border drawn as an inset ring, which Figma drops, isn't a border (Element Plus's fields): ${JSON.stringify([ring.borderTopWidth, ring.borderLeftColor, ring.paddingLeft, ring.boxShadow])}`);
  {
    const body = all.find(([n]) => n.nodeType === 3 && n.text?.includes('Slotted body text'))?.[0];
    const head = all.find(([n]) => n.nodeType === 3 && n.text?.includes('Header Title'))?.[0];
    if (!body || !head || body.rect.y < head.rect.y + 40) fail(`a slot's text took in the box between its text nodes, which went to another slot, and sat over it (Shoelace's card): ${JSON.stringify(body?.rect)} ${JSON.stringify(head?.rect)}`);
  }
  {
    const all = textOf(byId('splitspace') ?? {});
    if (!/first[\s\u00a0]+Apple/.test(all)) fail(`the space before a link, in a text node of its own that the line broke at, went missing ("firstApple Macintosh" on Radix Themes): ${JSON.stringify(all)}`);
  }
  if (!/one\n[ \u00a0]*\n\.\. note::\n {3}It is two/.test(plain(textOf(byId('floatpre') ?? {})))) fail(`a code block on a page with a float lost its blank lines or indents (Furo): ${JSON.stringify(textOf(byId('floatpre') ?? {}))}`);
  if (byId('varnorange')?.styles.fontWeight !== '500') fail(`a variable font declared with no weight range, at 550, should keep its weight, rounded to 500, not drop to the face's 400 (tabi's headings): ${byId('varnorange')?.styles.fontWeight}`);
  if (byId('only400')?.styles.fontWeight !== '400' || byId('fakebold')?.styles.fontWeight !== '700') fail(`text asks for a weight the page has no face for: it should keep the face the browser draws, 400 for 300 (Freelancer's Lato), and a made-up bold stays 700: ${byId('only400')?.styles.fontWeight}, ${byId('fakebold')?.styles.fontWeight}`);
  if (byId('ends2')?.rect.y - byId('ends1')?.rect.y !== 24) fail(`a ::before copied into a list item stopped its paragraph matching :first-child, so the list's items moved apart (Furo): ${byId('ends2')?.rect.y - byId('ends1')?.rect.y}px apart, not 24`);
  if (!byId('ends1')?.childNodes.some((c) => c.tag === 'FIGMA-PSEUDO')) fail("a list item's ::before bullet wasn't copied");
  if (byId('bareoutline')?.styles.borderTopWidth !== '2px') fail(`an outline round a box with nothing in or behind it is a shadow, which Figma draws from the box's fill, so not at all (Radix Themes' chosen options): ${JSON.stringify(byId('bareoutline')?.styles)}`);
  if (byId('wkgrad')?.styles.backgroundImage !== 'linear-gradient(-30deg, rgb(189, 52, 254) 30%, rgb(65, 209, 255))') fail(`a -webkit- gradient goes in as it is, which Figma's import doesn't read (VitePress's gradient heading): ${byId('wkgrad')?.styles.backgroundImage}`);
  {
    const kids = byId('zflow')?.childNodes.filter((c) => c.nodeType === 1) ?? [];
    const head = kids.findIndex((c) => c.attributes?.id === 'zhead'), main = kids.findIndex((c) => c.attributes?.id === 'zmain');
    if (head > main && byId('zhead')?.styles.position !== 'absolute') fail(`a sticky header with a z-index went below the page in the flow, moving the page up (shadcn/ui): ${kids.map((c) => c.attributes?.id ?? c.tag)}`);
  }
  if (byId('inoutline')?.styles.boxShadow !== 'rgb(28, 32, 36) 0px 0px 0px 1px') fail(`an outline pulled in over the box's edge isn't drawn, as Figma's import draws no outline (Radix Themes' chosen options): ${byId('inoutline')?.styles.boxShadow}`);
  if (byId('tightring')?.styles.borderTopWidth !== '1px' || byId('tightring')?.styles.boxShadow) fail(`an inset ring on a box with no padding isn't a border, so Figma drops it (Radix's buttons): ${JSON.stringify(byId('tightring')?.styles)}`);
  if (!/^rgba?\((12[78]), 0, (12[78])/.test(byId('tworings')?.styles.borderTopColor ?? '') || byId('tworings')?.styles.boxShadow) fail(`two inset rings over each other aren't one border of their colours blended (Radix's high-contrast buttons): ${JSON.stringify(byId('tworings')?.styles)}`);
  if (byId('okring')?.styles.borderTopWidth !== '1px' || byId('okring')?.styles.boxShadow) fail(`an inset ring in an oklch() colour isn't a border, so Figma drops it (Nuxt UI's buttons): ${JSON.stringify(byId('okring')?.styles)}`);
  const bgwrap = byId('bgwrap')?.childNodes.map((c) => c.attributes?.id ?? c.tag);
  if (bgwrap?.[0] !== 'pagebg') fail(`an absolute background went after a box in the flow holding positioned text, so it covered it (Ant Design Pro's whole page): ${JSON.stringify(bgwrap)}`);
  if (find?.at(-1) !== 'glass') fail(`an absolute icon before a field in the flow paints under the field in Figma's layer order (Spectrum's search field): ${JSON.stringify(find)}`);
  if (!byId('gridcode') || byId('gridcode').childNodes.some((c) => c.nodeType === 3 && !c.text.trim())) fail(`white space between a grid's items, which the page doesn't draw, went in as empty text layers that land outside the frame (shadcn/ui's code blocks): ${JSON.stringify(byId('gridcode')?.childNodes.map((c) => c.text ?? c.tag))}`);
  if (!/^A long title.*…$/.test(textOf(byId('cut') ?? {})) || textOf(byId('cut')).length > 25) fail(`text the page cuts short with an ellipsis went in whole, so Figma clipped it mid-letter (shadcn-admin's task titles): ${JSON.stringify(textOf(byId('cut') ?? {}))}`);
  const under = byId('under')?.childNodes.map((c) => (c.nodeType === 3 ? 'text' : c.tag));
  if (under?.at(-1) !== 'text') fail(`a ::after at z-index -1 painted over its button's label, as Figma paints in layer order (Vite's "Get Started"): ${JSON.stringify(under)}`);
  const parallax = byId('parallax');
  if (!parallax || Math.abs(parallax.rect.height - doc.viewportRect.height) > 2) fail(`a picture fixed to the window (a parallax banner) was stretched to the page's height, so it came out zoomed in (Dawn): ${JSON.stringify(parallax?.rect)}`);
  const build = textOf(byId('standin2')?.childNodes[0] ?? {});
  if (build !== 'Build\n') fail(`a heading in a system font Figma lacks, broken before a bold word, lost the break, so Figma's narrower stand-in pulled the word up (Docusaurus's "quickly"): ${JSON.stringify(build)}`);
  const standin = byId('standin');
  // One text broken where the page broke it, or (on a page with a float) a text a line.
  const lines = (standin?.childNodes ?? []).map(textOf).filter(Boolean).join('\n');
  if (lines !== 'December\n2026' || (standin.childNodes.length === 1 && standin.styles.whiteSpace !== 'pre')) fail(`a heading in a system font Figma lacks wraps where Figma's stand-in does, not where the page did (Grommet's "Decem/ber"): ${JSON.stringify([standin?.childNodes.map(textOf), standin?.styles.whiteSpace])}`);
  if ((byId('fading')?.styles.opacity ?? '1') !== '1') fail(`an animation that ends was copied half way, at opacity ${byId('fading')?.styles.opacity} (Dawn's and Wix's sections fading in)`);
  const knob = all.find(([n, up]) => n.styles?.backgroundColor === 'rgb(120, 60, 220)' && up.some((u) => u.tag === 'FIGMA-PSEUDO'))?.[0];
  const slide = byId('slide');
  if (!knob || !slide || Math.abs(knob.rect.x - (slide.rect.x + 90)) > 1) fail(`a range input's thumb, styled by the page's ::-webkit-slider-thumb rule, isn't drawn half way along (Grommet): ${JSON.stringify([knob?.rect, slide?.rect])}`);
  const spanel = byId('spanel');
  const foot = all.find(([n]) => n.nodeType === 3 && n.text === 'Panel foot')?.[0];
  if (!spanel || !foot || foot.rect.y + foot.rect.height > spanel.rect.y + spanel.rect.height + 1) fail(`a scroll panel inside a web component wasn't grown, or a fixed box inside it that scrolls further undid that (Angular Material's virtual scroll), so what's below its fold is cut off (Material Web): ${JSON.stringify([spanel?.rect, foot?.rect])}`);
  if (spanel?.rect.height > 1000) fail(`a fixed box scrolling 20,000px inside a panel grew the window past the panel's end, leaving it ${Math.round(spanel.rect.height)}px tall with nothing below its foot (Angular Material's Table page)`);
  console.log('ok (the extension\'s snapshot): whole page, text, inline spaces, text beside a float, a centred box\'s margins, a raised bar\'s room, a pinned background photo, SVG brightness, SVG text fonts, icon, masked picture, a missing picture left out, MUI names and fonts, pictures from another site (one gone from the cache), WebGL canvas, stray z-index, gradient text, list markers, SVG gradients, shadow DOM, details, masked ::before icon, a ::before with alt text, a plain span over two lines, edge spaces, text fields and rotated boxes, a window-high body and sidebar, a z-index 0 background, and a chart line\'s zero dashes and color(srgb) style, spaces where split lines wrap, an icon font\'s ::before a scaled sprite symbol and a ticked ::before checkbox, a lone wrapped space, a closed details, bullets under :not(:defined), a pill label after a hidden radio, an icon and a scroll panel in shadow DOM, and filters drawn into pictures');
}
