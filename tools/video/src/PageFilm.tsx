import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {fit, Rect, rectAt, Shot} from './camera';
import {EndCard, fitSize, Pointer, Ring, Stage, useFonts} from './Film';
import {DISPLAY} from './fonts';
import {BAR} from './footage';
import {Cut, Step} from './howto';
import {StepCaption, TitleCard} from './HowToFilm';
import {BROWSER, captions, DONE, FIGMA, PAGE_FILMS, PAGE_LAYOUT, PAGE_SHEET, PAGE_TOTAL, pageBg, PageFilm, POINTER, PT, S, SE, shots, StepId} from './pages';
import {T} from './timeline';
import {C, DUR, EASE} from './tokens';
import {BrowserBar, Keycap, Patch, Pic, press, prog} from './ui';

/**
 * A search page's film (src/pages.ts): the title card, then the app copied with the toolbar button, pasted into
 * Figma, its layers and a text layer retyped, then the demo's end card. Numbered captions are the only words.
 */

const L = PAGE_LAYOUT;
type World = {w: number; h: number};

/** The how-to's pieces want a Cut: this film's, built from its steps. */
const cutOf = (p: PageFilm): Cut => {
  const step = (id: StepId, n?: number, lines: string[] = []): Step => ({id, n, lines, from: S[id], dur: SE[id] - S[id], clips: [], capOut: SE[id] - 7});
  const steps = [step('title'), ...captions(p).map((c) => step(c.id, c.n, c.lines)), step('end')];
  return {layout: L, safe: {x: 0, y: 0, w: L.width, h: L.height}, title: p.title, audio: `audio/page-${p.slug}.wav`, steps, step: Object.fromEntries(steps.map((s) => [s.id, s])), total: PAGE_TOTAL, bg: pageBg, sheet: PAGE_SHEET};
};

/** One step's footage, the camera still on each shot. */
const Scene: React.FC<{id: StepId; shots: readonly Shot[]; world: World; children: (s: number, f: number) => React.ReactNode}> = ({id, shots: list, world, children}) => {
  const f = useCurrentFrame();
  if (f < S[id] || f >= SE[id]) return null;
  const v = fit(rectAt(list, f), L.stage, world);
  return (
    <AbsoluteFill style={{background: C.paper}}>
      <div style={{position: 'absolute', left: 0, top: 0, width: world.w, height: world.h, transformOrigin: '0 0', transform: `translate(${v.tx}px, ${v.ty}px) scale(${v.s})`}}>{children(v.s, f)}</div>
    </AbsoluteFill>
  );
};

const box = (r: Rect) => ({left: r.x, top: r.y, width: r.w, height: r.h});
const pad = (r: Rect, d: number, below = 0): Rect => ({x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d + below});

export const PageFilmView: React.FC<{slug: string; audio?: boolean}> = ({slug, audio = true}) => {
  const f = useCurrentFrame();
  const ready = useFonts();
  const p = PAGE_FILMS[slug];
  const K = cutOf(p);
  const sh = shots(p);
  const size = ready ? fitSize(K.steps.flatMap((s) => s.lines), L.caption.measure, L.caption.size) : L.caption.size;
  const badge = f < PT.click + 2 ? undefined : f < PT.copied - 5 ? {text: '…', color: '#777'} : {text: '✓', color: '#0a7d4f'};
  // The retyped text and its size label, wiped in left to right as if typed.
  const wipe = pad({...p.sel, w: Math.max(p.sel.w, p.after.w)}, 18, 70);
  const typed = prog(f, PT.type, PT.typed, (t) => t);
  return (
    <AbsoluteFill style={{background: pageBg(f)}}>
      {audio && <Audio src={staticFile(K.audio)} />}
      {f >= S.click && f < S.end && (
        <Stage L={L} fixed>
          <Scene id="click" shots={sh.click} world={BROWSER}>
            {(s) => (
              <>
                <BrowserBar width={BROWSER.w} height={BAR} url={p.url} badge={badge} pressed={press(f, PT.click)} />
                <Pic src={p.page} y={BAR} w={2880} h={1800} />
                <Ring r={DONE} s={s} at={PT.doneRing} f={f} fill={0} />
              </>
            )}
          </Scene>
          <Scene id="paste" shots={sh.paste} world={FIGMA}>
            {() => (
              <>
                <Pic src="footage/fig-draft-empty.jpg" w={FIGMA.w} h={FIGMA.h} />
                <Pic src={p.landed} w={FIGMA.w} h={FIGMA.h} style={{opacity: prog(f, PT.land + 8, PT.land + 14)}} />
                {f >= PT.land && f < PT.land + 16 && (
                  <Patch src={p.landed} full={FIGMA} r={p.frame} style={{opacity: prog(f, PT.land, PT.land + 5), transform: `scale(${0.93 + 0.07 * prog(f, PT.land, PT.land + DUR.emphasised, EASE.emphasised)})`, boxShadow: '0 30px 80px rgba(0,0,0,0.18)'}} />
                )}
              </>
            )}
          </Scene>
          <Scene id="layers" shots={sh.layers} world={FIGMA}>
            {(s) => (
              <>
                <Pic src={p.text} w={FIGMA.w} h={FIGMA.h} />
                <Ring r={p.row} s={s} at={PT.rowRing} f={f} />
                <Ring r={pad(p.sel, 6)} s={s} at={PT.selRing} f={f} fill={0} />
              </>
            )}
          </Scene>
          <Scene id="edit" shots={sh.edit} world={FIGMA}>
            {(s) => (
              <>
                <Pic src={p.text} w={FIGMA.w} h={FIGMA.h} />
                {/* The old text, its handles, the mark above it and its size label below go as typing starts. */}
                {f >= PT.type - 4 && <div style={{position: 'absolute', ...box({...pad(p.sel, 14), y: p.sel.y - 44, h: p.sel.h + 58}), background: p.under}} />}
                {f >= PT.type - 4 && <div style={{position: 'absolute', ...box({x: p.sel.x + p.sel.w / 2 - 80, y: p.sel.y + p.sel.h + 6, w: 160, h: 48}), background: p.under}} />}
                {f >= PT.type && <Patch src={p.edited} full={FIGMA} r={wipe} style={{clipPath: `inset(0 ${(1 - typed) * 100}% 0 0)`}} />}
                {f >= PT.type && f < PT.typed + 2 && <div style={{position: 'absolute', left: wipe.x + wipe.w * typed, top: p.sel.y + 6, width: 3 / s, height: p.sel.h - 12, background: C.ink}} />}
                <Pic src={p.edited} w={FIGMA.w} h={FIGMA.h} style={{opacity: prog(f, PT.typed + 4, PT.typed + 10)}} />
              </>
            )}
          </Scene>
          {f >= S.paste + 3 && f < PT.land + 16 && (
            <div style={{position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontFamily: DISPLAY}}>
              <Keycap label="⌘ V" down={prog(f, PT.keys, PT.keys + 4) * (1 - prog(f, PT.keys + 6, PT.keys + 12))} size={96} />
            </div>
          )}
          <Pointer L={L} shots={sh.click} world={BROWSER} path={POINTER} click={PT.click} hide={PT.copied - DUR.exit - 1} />
        </Stage>
      )}
      {ready && <TitleCard K={K} />}
      {ready && K.steps.map((s) => <StepCaption key={s.id} K={K} s={s} size={size} />)}
      {ready && (
        <Sequence from={S.end} durationInFrames={SE.end - S.end} trimBefore={T.endIn}>
          <EndCard L={L} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

/** The YouTube thumbnail, 1280x720: the title on the site's yellow beside the app just pasted into Figma. */
export const PageThumb: React.FC<{slug: string}> = ({slug}) => {
  const ready = useFonts();
  const p = PAGE_FILMS[slug];
  const name = p.title.join(' ').replace(/ to Figma$/, '');
  const words = p.title.length > 1 ? ['html.to.design', 'alternative,', 'free'] : [name, '→ Figma'];
  const crop = pad(p.frame, 40);
  const k = Math.min(660 / crop.w, 600 / crop.h);
  return (
    <AbsoluteFill style={{background: C.yellow}}>
      {ready && (
        <div style={{position: 'absolute', left: 48, top: 0, bottom: 0, width: 560, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontFamily: DISPLAY, fontWeight: 700, fontSize: fitSize(words, 540, 124), lineHeight: 1.02, letterSpacing: '-0.03em', color: C.ink}}>
          {words.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
      )}
      <div style={{position: 'absolute', left: 1280 - 40 - crop.w * k, top: (720 - crop.h * k) / 2, width: crop.w * k, height: crop.h * k, border: `3px solid ${C.ink}`, borderRadius: 16, boxShadow: `0 10px 0 ${C.ink}`, overflow: 'hidden', background: C.paper}}>
        <div style={{position: 'absolute', left: 0, top: 0, transform: `scale(${k})`, transformOrigin: '0 0'}}>
          <Patch src={p.landed} full={FIGMA} r={crop} style={{left: 0, top: 0}} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
