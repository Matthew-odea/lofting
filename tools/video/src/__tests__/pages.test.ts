import {describe, expect, it} from 'vitest';
import {BEAT, FPS} from '../timeline';
import {captions, FIGMA, PAGE_FILMS, PAGE_TOTAL, PT, S, shots} from '../pages';

describe('search-page films', () => {
  it('run 20 to 40 s, every step and moment on the beat grid', () => {
    expect(PAGE_TOTAL / FPS).toBeGreaterThanOrEqual(20);
    expect(PAGE_TOTAL / FPS).toBeLessThanOrEqual(40);
    for (const f of [...Object.values(S), PT.click, PT.copied, PT.keys, PT.rowRing, PT.selRing, PT.type, PT.typed]) expect(f % BEAT).toBe(0);
  });
  for (const p of Object.values(PAGE_FILMS)) {
    it(`${p.slug}: no dashes in its words, and every Figma shot inside the footage`, () => {
      for (const line of [...p.title, ...captions(p).flatMap((c) => c.lines)]) expect(line).not.toMatch(/[—–]| - /);
      const {paste, layers, edit} = shots(p);
      for (const {r} of [...paste, ...layers, ...edit]) {
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(FIGMA.w);
        expect(r.y + r.h).toBeLessThanOrEqual(FIGMA.h);
      }
    });
  }
});
