import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {fit, Rect, rectAt, Shot} from './camera';
import {EndCard, fitSize, Pointer, Ring, Stage, useFonts} from './Film';
import {BODY, DISPLAY} from './fonts';
import {Cut, Step} from './howto';
import {StepCaption, TitleCard} from './HowToFilm';
import {BAR, BROWSER, FIGMA, R_BOX, RESTYLE, RESTYLE_CAPTIONS, RESTYLE_DONE, RESTYLE_LAYOUT, RESTYLE_POINTER, RESTYLE_SHEET, RESTYLE_TOTAL, restyleBg, restyleCut, restyleShots, RestyleStep, RS, RSE, RT} from './restyle';
import {T} from './timeline';
import {C, DUR, EASE} from './tokens';
import {BrowserBar, Keycap, Patch, Pic, press, prog} from './ui';

/**
 * The blog post's film (src/restyle.ts): the title card, MUI's marketing page copied with the toolbar button and pasted
 * into Figma, the first prompt typed, the restyled copy wiped in over the original, the component Claude made, both
 * frames side by side, then the demo's end card. Numbered captions are the only words besides the prompt.
 */

const L = RESTYLE_LAYOUT;
type World = {w: number; h: number};

const K: Cut = (() => {
  const step = (id: RestyleStep, n?: number, lines: string[] = []): Step => ({id, n, lines, from: RS[id], dur: RSE[id] - RS[id], clips: [], capOut: RSE[id] - 7});
  const steps = [step('title'), ...RESTYLE_CAPTIONS.map((c) => step(c.id, c.n, c.lines)), step('end')];
  return {layout: L, safe: {x: 0, y: 0, w: L.width, h: L.height}, title: RESTYLE.title, sub: RESTYLE.sub, audio: restyleCut.audio, steps, step: Object.fromEntries(steps.map((s) => [s.id, s])), total: RESTYLE_TOTAL, bg: restyleBg, sheet: RESTYLE_SHEET};
})();

/** One step's footage, the camera still on each shot. */
const Scene: React.FC<{id: RestyleStep; shots: readonly Shot[]; world: World; children: (s: number, f: number) => React.ReactNode}> = ({id, shots, world, children}) => {
  const f = useCurrentFrame();
  if (f < RS[id] || f >= RSE[id]) return null;
  const v = fit(rectAt(shots, f), L.stage, world);
  return (
    <AbsoluteFill style={{background: '#1e1e1e'}}>
      <div style={{position: 'absolute', left: 0, top: 0, width: world.w, height: world.h, transformOrigin: '0 0', transform: `translate(${v.tx}px, ${v.ty}px) scale(${v.s})`}}>{children(v.s, f)}</div>
    </AbsoluteFill>
  );
};

const pad = (r: Rect, d: number): Rect => ({x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d});

/** The prompt, typed into a chat box over the canvas, in stage pixels. */
const PromptBox: React.FC = () => {
  const f = useCurrentFrame();
  if (f < RS.prompt || f >= RSE.prompt) return null;
  const n = Math.round(RESTYLE.prompt.length * prog(f, RT.typeFrom, RT.typeTo, (t) => t));
  const sent = f >= RT.send;
  const enter = prog(f, RS.prompt, RS.prompt + DUR.emphasised, EASE.emphasised);
  return (
    <div style={{position: 'absolute', inset: 0, background: `rgba(20, 22, 26, ${0.45 * enter})`}}>
      <div style={{position: 'absolute', left: 150, right: 150, bottom: 70, padding: '30px 36px 26px', background: '#fff', border: `3px solid ${C.ink}`, borderRadius: 22, boxShadow: `0 10px 0 ${C.ink}`, transform: `translateY(${(1 - enter) * 40}px)`, opacity: enter}}>
        <div style={{fontFamily: BODY, fontWeight: 600, fontSize: 24, color: '#6a6273', marginBottom: 12}}>To Claude</div>
        <div style={{fontFamily: BODY, fontSize: 34, lineHeight: 1.38, color: C.ink, minHeight: 4 * 34 * 1.38}}>
          {RESTYLE.prompt.slice(0, n)}
          {!sent && <span style={{display: 'inline-block', width: 3, height: 38, marginLeft: 2, verticalAlign: -6, background: C.ink, opacity: Math.floor(f / 8) % 2 ? 1 : 0.2}} />}
        </div>
        <div style={{position: 'absolute', right: 26, bottom: 22, width: 64, height: 64, borderRadius: 32, background: C.ink, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 34, transform: `scale(${press(f, RT.send)})`}}>↑</div>
      </div>
    </div>
  );
};

export const RestyleFilm: React.FC<{audio?: boolean}> = ({audio = true}) => {
  const f = useCurrentFrame();
  const ready = useFonts();
  const sh = restyleShots;
  const size = ready ? fitSize(K.steps.flatMap((s) => s.lines), L.caption.measure, L.caption.size) : L.caption.size;
  const badge = f < RT.click + 2 ? undefined : f < RT.copied - 5 ? {text: '…', color: '#777'} : {text: '✓', color: '#0a7d4f'};
  const wiped = prog(f, RT.wipe, RT.wiped, EASE.inOut);
  const c = R_BOX.canvas;
  return (
    <AbsoluteFill style={{background: restyleBg(f)}}>
      {audio && <Audio src={staticFile(K.audio)} />}
      {f >= RS.click && f < RS.end && (
        <Stage L={L} fixed>
          <Scene id="click" shots={sh.click} world={BROWSER}>
            {(s) => (
              <>
                <BrowserBar width={BROWSER.w} height={BAR} url={RESTYLE.url} badge={badge} pressed={press(f, RT.click)} />
                <Pic src={RESTYLE.page} y={BAR} w={2880} h={1800} />
                <Ring r={RESTYLE_DONE} s={s} at={RT.doneRing} f={f} fill={0} />
              </>
            )}
          </Scene>
          <Scene id="paste" shots={sh.paste} world={FIGMA}>
            {() => (
              <>
                <Pic src={RESTYLE.empty} w={FIGMA.w} h={FIGMA.h} />
                <Pic src={RESTYLE.landed} w={FIGMA.w} h={FIGMA.h} style={{opacity: prog(f, RT.land + 8, RT.land + 14)}} />
                {f >= RT.land && f < RT.land + 16 && (
                  <Patch src={RESTYLE.landed} full={FIGMA} r={R_BOX.frame} style={{opacity: prog(f, RT.land, RT.land + 5), transform: `scale(${0.93 + 0.07 * prog(f, RT.land, RT.land + DUR.emphasised, EASE.emphasised)})`, boxShadow: '0 30px 80px rgba(0,0,0,0.3)'}} />
                )}
              </>
            )}
          </Scene>
          <Scene id="prompt" shots={sh.prompt} world={FIGMA}>
            {() => <Pic src={RESTYLE.before} w={FIGMA.w} h={FIGMA.h} />}
          </Scene>
          <Scene id="restyle" shots={sh.restyle} world={FIGMA}>
            {(s) => (
              <>
                <Pic src={RESTYLE.before} w={FIGMA.w} h={FIGMA.h} />
                <Patch src={RESTYLE.after} full={FIGMA} r={c} style={{clipPath: `inset(0 ${(1 - wiped) * 100}% 0 0)`}} />
                {wiped > 0 && wiped < 1 && <div style={{position: 'absolute', left: c.x + c.w * wiped - 3 / s, top: c.y, width: 6 / s, height: c.h, background: C.yellow}} />}
              </>
            )}
          </Scene>
          <Scene id="component" shots={sh.component} world={FIGMA}>
            {(s) => (
              <>
                <Pic src={RESTYLE.component} w={FIGMA.w} h={FIGMA.h} />
                <Ring r={R_BOX.rows} s={s} at={RT.rowRing} f={f} fill={0} />
                <Ring r={pad(R_BOX.prop, 4)} s={s} at={RT.propRing} f={f} fill={0} />
              </>
            )}
          </Scene>
          <Scene id="side" shots={sh.side} world={FIGMA}>
            {() => <Pic src={RESTYLE.side} w={FIGMA.w} h={FIGMA.h} />}
          </Scene>
          <PromptBox />
          {f >= RS.paste + 3 && f < RT.land + 16 && (
            <div style={{position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontFamily: DISPLAY}}>
              <Keycap label="⌘ V" down={prog(f, RT.keys, RT.keys + 4) * (1 - prog(f, RT.keys + 6, RT.keys + 12))} size={96} />
            </div>
          )}
          <Pointer L={L} shots={sh.click} world={BROWSER} path={RESTYLE_POINTER} click={RT.click} hide={RT.copied - DUR.exit - 1} />
        </Stage>
      )}
      {ready && <TitleCard K={K} />}
      {ready && K.steps.map((s) => <StepCaption key={s.id} K={K} s={s} size={size} />)}
      {ready && (
        <Sequence from={RS.end} durationInFrames={RSE.end - RS.end} trimBefore={T.endIn}>
          <EndCard L={L} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

/** The poster for the post's video element, 1280x720: the title on the site's yellow beside the restyled page. */
export const RestyleThumb: React.FC = () => {
  const ready = useFonts();
  const crop = R_BOX.canvas;
  const k = Math.min(700 / crop.w, 620 / crop.h);
  return (
    <AbsoluteFill style={{background: C.yellow}}>
      {ready && (
        <div style={{position: 'absolute', left: 48, top: 0, bottom: 0, width: 470, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontFamily: DISPLAY, fontWeight: 700, fontSize: fitSize(['Redesign', 'in Figma', 'with Claude'], 450, 110), lineHeight: 1.02, letterSpacing: '-0.03em', color: C.ink}}>
          {['Redesign', 'in Figma', 'with Claude'].map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
      )}
      <div style={{position: 'absolute', left: 1280 - 40 - crop.w * k, top: (720 - crop.h * k) / 2, width: crop.w * k, height: crop.h * k, border: `3px solid ${C.ink}`, borderRadius: 16, boxShadow: `0 10px 0 ${C.ink}`, overflow: 'hidden', background: C.paper}}>
        <div style={{position: 'absolute', left: 0, top: 0, transform: `scale(${k})`, transformOrigin: '0 0'}}>
          <Patch src={RESTYLE.after} full={FIGMA} r={crop} style={{left: 0, top: 0}} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
