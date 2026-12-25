import {describe, expect, it} from 'vitest';
import {BEAT, FPS} from '../timeline';
import {FIGMA, RESTYLE, RESTYLE_CAPTIONS, RESTYLE_TOTAL, restyleShots, RS, RT} from '../restyle';

describe('restyle film', () => {
  it('runs 30 to 45 s, every step and moment on the beat grid', () => {
    expect(RESTYLE_TOTAL / FPS).toBeGreaterThanOrEqual(30);
    expect(RESTYLE_TOTAL / FPS).toBeLessThanOrEqual(45);
    // the frame lands a few frames after the key, as in the other films
    const {land, ...moments} = RT;
    for (const f of [...Object.values(RS), ...Object.values(moments)]) expect(f % BEAT).toBe(0);
    expect(land).toBeGreaterThan(RT.keys);
  });
  it('has no dashes in its words, and every Figma shot inside the footage', () => {
    for (const line of [...RESTYLE.title, RESTYLE.sub, RESTYLE.prompt, ...RESTYLE_CAPTIONS.flatMap((c) => c.lines)]) expect(line).not.toMatch(/[—–]| - /);
    const {paste, prompt, restyle, component, side} = restyleShots;
    for (const {r} of [...paste, ...prompt, ...restyle, ...component, ...side]) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(FIGMA.w);
      expect(r.y + r.h).toBeLessThanOrEqual(FIGMA.h);
    }
  });
});
