# What changed (13 Nov 2026)

Moved word for word from `tools/capture/QA.md` on 28 Dec 2026; "above" and "below" are as they stood there, and its other sections are the files beside this one. `plan.md` step 1 is now "The browser extension" in `notes/2026-11.md`.

Fixes for the small differences left after the 11 Nov paste (`plan.md` step 1), in `page.mjs`, so `capture.mjs` and the extension both get them. Each has a case in `check-native.mjs` that fails without the fix.

- **"10" read "1 0".** A table's row numbers are `tabular-nums`, and Chrome draws a tabular "1" with its own wider glyph. Our glyphs went where Chrome drew each character, but with the proportional "1", so it sat at the left of its slot. Text is now shaped with the page's own font features (`font-variant-numeric` and `font-feature-settings`), and a glyph that shaping swaps is drawn. The same fix stops a code block with `'calt' 0` getting Fira Code's ligatures, which our ligature fix had drawn anyway.
- **Bullets against the text.** Chrome draws an outside disc, circle or square as a shape, not the "•" character, starting two thirds of the font's ascent plus 8px before the line (Chromium's `ListMarker::InlineMarginsForOutside` and `RelativeSymbolMarkerRect`). The copy ended at the item's edge, against the text. It's now that shape, at that size and place: within a pixel of Chrome's on six fonts and sizes. Numbered markers still end at the edge, as in Chrome. This changes the page before the extension's snapshot too.
- **The focused close button's ring.** Moving a modal dialog to the end of the body takes the focus out of it, and with it `:focus-visible`'s outline. So does hiding all but a masked picture to screenshot it. The focused element's outline and box-shadow are now copied inline after the screenshot, so they outlast the focus. Only the ring: a focus look in other properties (a background) still goes. This changes the page before the extension's snapshot too.
- **A code block's fade as vertical bands.** The scroll cue is four background gradients, each sized (32px or 12px wide) and placed at one end, two of them `background-attachment: local`. The converter stretched them over the whole box and mixed them into one. A background of gradients that are sized or placed is now a layer per gradient, the size of its tile, cut to where backgrounds paint, under the box's children; a `local` one sits on the scrolled content, so the right-hand fade, past the box's edge, is left out. Not done (the converter's fill is kept): a picture layer, a tile that repeats into the box, lengths other than px and %, and round corners on a box that doesn't clip.
- **Icons lifted over positioned boxes** (a regression from the 11 Nov change). Going by a box's lowest z-index made a box with nothing positioned inside (every icon's SVG counts as one) lowest at infinity, so it was moved above all its siblings. On mui.com's dashboard that moved about 500 boxes across its three screens; `check-native.mjs` now has an icon under a positioned box for it. Such a box stays where it is again, as before 11 Nov.

The public regression sites, captured again with these fixes (and the 11 Nov ones), pasted and diffed (18 Oct, now):

| Site | Screen | 18 Oct | 13 Nov |
| --- | --- | --- | --- |
| mui-dashboard | 1-dashboard | 1.25 | 1.1 |
| mui-dashboard | 2-date-picker | 1.70 | 1.1 |
| mui-dashboard | 3-dark | 1.34 | 1.2 |
| google-icons | 1-symbols-outlined | 2.00 | 0.9 |
| google-icons | 2-symbols-sharp-filled | 2.08 | 0.9 |
| google-icons | 3-icons-filled | 2.81 | 1.1 |
| google-icons | 4-icons-two-tone | 2.68 | 1.3 |
| google-icons | 5-icon-detail | 2.17 | 1.0 |
| tailwind | 1-home | 7.36 | 6.4 |
| tailwind | 2-docs | 1.98 | 1.4 |
| tailwind | 3-search-open | 3.61 | 1.4 |
| wikipedia | 1-article (at 0.73x) | 8.43 | 6.3 |
| wikipedia | 2-languages | 3.26 | 3.1 |
| wikipedia | 3-page-preview | 3.76 | 3.3 |

None got worse. Live pages change between captures, so read these as a rough guide. Tailwind's home has 200px bands over 12 at 4,200-4,400px and 6,800-7,000px. One is the gutter hatching and the untilted card (known limits). The other is the dark-mode demo: the light screenshot is cut to its left half with the old CSS `clip: rect()`, which the converter ignores, and it sits in a grid cell, where Figma's layout keeps the dark one on top. So the card is all dark where the page splits it. Wikipedia 1-article's bands over 12 are near its foot (navigation boxes and footer), as before.
