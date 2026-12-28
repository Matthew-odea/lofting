# Clips inside clips, and squeezed words at a line end (14 Nov 2026)

Moved word for word from `tools/capture/QA.md` on 28 Dec 2026; "above" and "below" are as they stood there, and its other sections are the files beside this one.

- **A drawing built from clips inside clips (14 Nov 2026, fixed by drawing it as a picture).** The lofting.dev home page's inline SVG of a ship, whose fills are clipped to the hull and then to a region, pasted as two bare rectangles of colour with the outline on top: the converter ignores `clip-path`. `page.mjs` already draws an SVG with a filter or mask as a picture; it now does the same for one with a clip inside a clip (91 layers before, 5 after, for that drawing alone). A single clip is left as vectors, since the chart and flag fixes cover those. The drawing is no longer editable shapes in Figma.
- **Squeezed words at a line end (14 Nov 2026, fixed).** Lines pasted with their last words squeezed together: "not ascr eenshot ." on the first lofting.dev draft, then "Your design system'so wn omp onent s" on its features page. First blamed on the draft's system font; wrong, the restyled site names Google fonts and still hit it.

  Cause: when a line is so full that the space it breaks at doesn't fit, `@figit/dom-to-figma`'s wrapping (`calculateWrappedLayout`) leaves that space out, but its glyphs are numbered in sequence as if nothing were missing, so every glyph after the break stood for the character before its own. `page.mjs` now counts the space back in straight after converting, before any step that reads a glyph's character number. The features page's heading pastes correctly (mean 3.3, was 3.6; home 1.3, privacy 1.7), and `check-native.mjs` passes.

  Not re-checked: the saved captures of other sites, which may have had the same fault unnoticed. Still there: the site's slightly rotated cards paste unrotated (the known limit below), and an apostrophe in a Bricolage Grotesque heading sits tight against the next letter.
