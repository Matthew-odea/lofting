import {Rect, Shot} from './camera';
import {BAR, BROWSER, BUTTON, FIGMA} from './footage';
import {HOWTO_CUTS} from './howto';
import {fade} from './timeline';
import {C} from './tokens';

/**
 * The film for the blog post /blog/redesign-a-website-in-figma-with-claude/: MUI's marketing page template copied with
 * Lofting, pasted into Figma, then restyled by Claude to a made-up brand, Larkspur. Same grammar as the search-page
 * films (src/pages.ts): a title card, numbered steps over real footage, the demo's end card. Footage: scripts/footage.mjs
 * `page restyle` (the browser) and README.md, "The restyle film" (Figma, through cdp.py). Every step starts on the
 * 120 bpm grid (15 frames), for the sound.
 */
export const RESTYLE = {
  title: ['Redesign a website', 'in Figma with Claude'],
  sub: 'Copy it with Lofting, then ask Claude to restyle it',
  url: 'mui.com/material-ui/getting-started/templates/marketing-page/',
  page: 'footage/restyle-page.jpg',
  empty: 'footage/fig-restyle-empty.jpg',
  landed: 'footage/fig-restyle-landed.jpg',
  before: 'footage/fig-restyle-before.jpg',
  after: 'footage/fig-restyle-after.jpg',
  component: 'footage/fig-restyle-component.jpg',
  side: 'footage/fig-restyle-side.jpg',
  /** The start of the first prompt given, word for word (the blog post has all five). */
  prompt: 'Duplicate the frame and restyle the copy for my brand, Larkspur. Colours: page #FAF6EF, cards #FFFDF8, primary #4B2A7B, accent #F0A830. Headings in Fraunces SemiBold, everything else in DM Sans. Fully rounded buttons and inputs, 20px corners on cards.',
};

/** The demo's 16:9 how-to layout, as the search-page films use. */
export const RESTYLE_LAYOUT = HOWTO_CUTS['16x9'].layout;
const ASPECT = RESTYLE_LAYOUT.stage.w / RESTYLE_LAYOUT.stage.h;

const STEPS = [
  {id: 'title', dur: 90},
  {id: 'click', dur: 150},
  {id: 'paste', dur: 135},
  {id: 'prompt', dur: 210},
  {id: 'restyle', dur: 180},
  {id: 'component', dur: 165},
  {id: 'side', dur: 120},
  {id: 'end', dur: 120},
] as const;
export type RestyleStep = (typeof STEPS)[number]['id'];
export const RS = Object.fromEntries(STEPS.map((s, i) => [s.id, STEPS.slice(0, i).reduce((a, x) => a + x.dur, 0)])) as Record<RestyleStep, number>;
export const RSE = Object.fromEntries(STEPS.map((s) => [s.id, RS[s.id] + s.dur])) as Record<RestyleStep, number>;
export const RESTYLE_TOTAL = RSE.end;

/** Named moments. */
export const RT = {
  click: RS.click + 60,
  copied: RS.click + 75,
  close: RS.click + 90,
  doneRing: RS.click + 105,
  keys: RS.paste + 30,
  land: RS.paste + 37,
  typeFrom: RS.prompt + 15,
  typeTo: RS.prompt + 150,
  send: RS.prompt + 165,
  wipe: RS.restyle + 45,
  wiped: RS.restyle + 90,
  rowRing: RS.component + 30,
  propRing: RS.component + 60,
} as const;

export const RESTYLE_CAPTIONS = [
  {id: 'click' as const, n: 1, lines: ['Open the page and', 'click the Lofting button.']},
  {id: 'paste' as const, n: 2, lines: ['In Figma, press ⌘V.']},
  {id: 'prompt' as const, n: 3, lines: ['Give Claude your brand:', 'colours, type and corners.']},
  {id: 'restyle' as const, n: 4, lines: ['Claude restyles every layer', 'and rewrites the words.']},
  {id: 'component' as const, n: 5, lines: ['Repeated rows become', 'one component.']},
  {id: 'side' as const, n: 6, lines: ['The original stays', 'beside it, untouched.']},
];

/** Boxes in the Figma shots (3200x2000, cdp.py at 1600x1000 and 2x). */
// The pasted frame at 15% (landed); the canvas between the two side panels; the component's rows in the layers panel
// and its Label property.
export const R_BOX = {
  frame: {x: 1583, y: 79, w: 431, h: 1719} satisfies Rect,
  canvas: {x: 880, y: 0, w: 1835, h: 1835 / ASPECT} satisfies Rect,
  rows: {x: 470, y: 1205, w: 420, h: 270} satisfies Rect,
  prop: {x: 2740, y: 308, w: 440, h: 60} satisfies Rect,
};

export const restyleShots = {
  click: [
    {f: RS.click, r: {x: 0, y: 0, w: 2880, h: 2880 / ASPECT}},
    {f: RT.close, r: {x: 1500, y: 0, w: 1380, h: 1380 / ASPECT}},
  ] satisfies Shot[],
  paste: [{f: RS.paste, r: {x: 600, y: 0, w: 2400, h: 2400 / ASPECT}}] satisfies Shot[],
  prompt: [{f: RS.prompt, r: R_BOX.canvas}] satisfies Shot[],
  restyle: [{f: RS.restyle, r: R_BOX.canvas, read: 30}] satisfies Shot[],
  component: [{f: RS.component, r: {x: 400, y: 160, w: 2800, h: 2800 / ASPECT}, read: 30}] satisfies Shot[],
  // the tops of both frames, the original on the left
  side: [{f: RS.side, r: {x: 1097, y: 40, w: 1400, h: 1400 / ASPECT}}] satisfies Shot[],
};

export const RESTYLE_POINTER = [
  {f: RS.click + 25, x: 1500, y: 1000},
  {f: RT.click - 3, x: BUTTON.x, y: BUTTON.y + 6},
];
export const RESTYLE_DONE: Rect = {x: 2740, y: 14, w: 116, h: 96};
export {BAR, BROWSER, FIGMA};

const PALETTE = [C.yellow, C.blue, C.green, C.pink];
const CUTS = STEPS.map((s, i) => ({at: RS[s.id], bg: PALETTE[i % PALETTE.length]}));
export const restyleBg = (f: number) => fade(CUTS, f);

/** For scripts/audio.ts: the length, where the end card's hit lands, and the file. */
export const restyleCut = {total: RESTYLE_TOTAL, step: {end: {from: RS.end}}, audio: 'audio/restyle.wav'};

/** The contact sheet's frames: once each step's action has played. */
export const RESTYLE_SHEET = [45, RS.click + 40, RT.copied + 10, RT.land + 30, RT.typeTo, RT.wiped + 30, RT.propRing + 30, RS.side + 60, RS.end + 60];
