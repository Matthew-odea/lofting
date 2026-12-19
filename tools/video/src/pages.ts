import {Rect, Shot} from './camera';
import {BROWSER, BUTTON, FIGMA} from './footage';
import {HOWTO_CUTS} from './howto';
import {fade} from './timeline';
import {C} from './tokens';

/**
 * Short films for the site's search pages (site/<slug>/), one a page, each copying the app or page that page shows:
 * Lovable's Taskly, v0's SalesOps Dashboard, Bolt's Vantage and MUI's sign-in template. Same grammar as the how-to:
 * a title card, four numbered steps over real footage, the demo's end card. Footage: scripts/footage.mjs `page`
 * (the browser, with the real extension) and README.md, "Search-page films" (Figma, through cdp.py in a draft).
 * Every step starts on the 120 bpm grid (15 frames), for the sound.
 */
export type PageFilm = {
  slug: string;
  /** The title card and thumbnail's words. */
  title: string[];
  /** Step 1's caption, naming the app. */
  open: string[];
  url: string;
  /** Footage: the page before the click, and three Figma shots (3200x2000): just pasted, a text layer selected, retyped. */
  page: string;
  landed: string;
  text: string;
  edited: string;
  /** In the Figma shots: the pasted frame, the selected text's box, its row in the layers panel, the box after retyping. */
  frame: Rect;
  sel: Rect;
  row: Rect;
  after: Rect;
  /** The colour behind the text, which covers it as it's retyped. */
  under: string;
};

const ROW = (y: number): Rect => ({x: 131, y, w: 749, h: 45});
const film = (slug: string, title: string[], open: string[], url: string, frame: Rect, sel: Rect, rowY: number, afterW: number, under: string): PageFilm => ({
  slug,
  title,
  open,
  url,
  page: `footage/${slug}-page.jpg`,
  landed: `footage/fig-${slug}-landed.jpg`,
  text: `footage/fig-${slug}-text.jpg`,
  edited: `footage/fig-${slug}-edited.jpg`,
  frame,
  sel,
  row: ROW(rowY),
  after: {...sel, w: afterW},
  under,
});

// Boxes from the shots: Figma at 58% after the paste (frame 1440 wide, so 1678 footage pixels, centred at y 940), then
// zoom 150% on the text. Widths after retyping from Figma's size label (106, 119, 171 and 255 at 150% and 2x).
export const PAGE_FILMS: Record<string, PageFilm> = Object.fromEntries(
  [
    film('lovable', ['Lovable to Figma'], ['Open your Lovable app and', 'click the Lofting button.'], 'to-do-list-app-88b22efa.lovable.app', {x: 960, y: 415, w: 1678, h: 1048}, {x: 1038, y: 968, w: 801, h: 63}, 1158, 318, '#ffffff'),
    film('v0', ['v0 to Figma'], ['Open your v0 app and', 'click the Lofting button.'], 'v0-sales-operations-dashboard.vercel.app', {x: 960, y: 274, w: 1678, h: 1330}, {x: 1027, y: 964, w: 342, h: 72}, 1350, 357, '#050608'),
    film('bolt', ['Bolt to Figma'], ['Open your Bolt app and', 'click the Lofting button.'], 'template-vantage-dashboard.bolt.host', {x: 960, y: 176, w: 1678, h: 1528}, {x: 1996, y: 952, w: 324, h: 96}, 1670, 513, '#f6f7f9'),
    film('muisignin', ['A free html.to.design', 'alternative'], ['Open any page and', 'click the Lofting button.'], 'mui.com/material-ui/getting-started/templates/sign-in/', {x: 960, y: 416, w: 1678, h: 1048}, {x: 1628, y: 922, w: 339, h: 156}, 902, 765, '#ffffff'),
  ].map((p) => [p.slug, p]),
);

/** The demo's 16:9 how-to layout: the window a little lower, for two lines of caption and the number. */
export const PAGE_LAYOUT = HOWTO_CUTS['16x9'].layout;
const ASPECT = PAGE_LAYOUT.stage.w / PAGE_LAYOUT.stage.h;

/** The beats, in frames from the start of the film. */
const STEPS = [
  {id: 'title', dur: 75},
  {id: 'click', dur: 150},
  {id: 'paste', dur: 150},
  {id: 'layers', dur: 165},
  {id: 'edit', dur: 150},
  {id: 'end', dur: 120},
] as const;
export type StepId = (typeof STEPS)[number]['id'];
export const S = Object.fromEntries(STEPS.map((s, i) => [s.id, STEPS.slice(0, i).reduce((a, x) => a + x.dur, 0)])) as Record<StepId, number>;
export const SE = Object.fromEntries(STEPS.map((s) => [s.id, S[s.id] + s.dur])) as Record<StepId, number>;
export const PAGE_TOTAL = SE.end;

/** Named moments. */
export const PT = {
  click: S.click + 60,
  copied: S.click + 75,
  close: S.click + 90,
  doneRing: S.click + 105,
  keys: S.paste + 30,
  land: S.paste + 37,
  rowRing: S.layers + 30,
  selRing: S.layers + 45,
  type: S.edit + 30,
  typed: S.edit + 60,
} as const;

/** Captions for steps 1 to 4, each with its step. */
export const captions = (p: PageFilm) => [
  {id: 'click' as const, n: 1, lines: p.open},
  {id: 'paste' as const, n: 2, lines: ['In Figma, press ⌘V.', "On Windows it's Ctrl+V."]},
  {id: 'layers' as const, n: 3, lines: ['It pastes as a frame of', 'layers you can edit.']},
  {id: 'edit' as const, n: 4, lines: ['Every word is still text.']},
];

const clampY = (cy: number, h: number) => Math.max(0, Math.min(FIGMA.h - h, cy - h / 2));
/** A rect of the stage's shape, `w` wide, centred on (cx, cy), kept inside the Figma shot. */
const around = (cx: number, cy: number, wide: number): Rect => {
  const w = Math.min(wide, FIGMA.w);
  const h = w / ASPECT;
  return {x: Math.max(0, Math.min(FIGMA.w - w, cx - w / 2)), y: clampY(cy, h), w, h};
};

/** Each step's shots: the camera holds on one, and in step 1 cuts close on the toolbar button once it ticks. */
export const shots = (p: PageFilm) => {
  const right = Math.max(p.sel.x + p.sel.w, p.after.x + p.after.w);
  const layersW = p.sel.x + p.sel.w + 120 - 100;
  const editCx = (p.sel.x + right) / 2;
  return {
    click: [
      {f: S.click, r: {x: 0, y: 0, w: 2880, h: 2880 / ASPECT}},
      {f: PT.close, r: {x: 1500, y: 0, w: 1380, h: 1380 / ASPECT}},
    ] satisfies Shot[],
    paste: [{f: S.paste, r: around(p.frame.x + p.frame.w / 2, p.frame.y + p.frame.h / 2, Math.max(p.frame.w + 300, (p.frame.h + 160) * ASPECT))}] satisfies Shot[],
    layers: [{f: S.layers, r: {...around(100 + layersW / 2, (p.row.y + p.sel.y) / 2, layersW), x: 100}, read: 26}] satisfies Shot[],
    edit: [{f: S.edit, r: around(editCx, p.sel.y + p.sel.h / 2, Math.max(1500, right - p.sel.x + 500))}] satisfies Shot[],
  };
};

export const POINTER = [
  {f: S.click + 25, x: 1500, y: 1000},
  {f: PT.click - 3, x: BUTTON.x, y: BUTTON.y + 6},
];
export const DONE: Rect = {x: 2740, y: 14, w: 116, h: 96};
export {BROWSER, FIGMA};

/** The background: the site's colours, one a step, easing on each cut. */
const PALETTE = [C.yellow, C.blue, C.green, C.pink];
const CUTS = STEPS.map((s, i) => ({at: S[s.id], bg: PALETTE[i % PALETTE.length]}));
export const pageBg = (f: number) => fade(CUTS, f);

/** For scripts/audio.ts: the length, where the end card's hit lands, and the file. */
export const pageCut = (slug: string) => ({total: PAGE_TOTAL, step: {end: {from: S.end}}, audio: `audio/page-${slug}.wav`});

/** The contact sheet's frames: once each step's action has played. */
export const PAGE_SHEET = [40, S.click + 40, PT.copied + 10, PT.doneRing + 30, PT.land + 30, PT.selRing + 40, PT.type + 15, PT.typed + 30, S.end + 60];
