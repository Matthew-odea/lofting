# What changed (18 Oct 2026)

Moved word for word from `tools/capture/QA.md` on 28 Dec 2026; "above" and "below" are as they stood there, and its other sections are the files beside this one.

Fixes in `capture.mjs` for the faults that repeated across a web app's 171 screens, each checked by pasting its example screens and running `diff.py` on them (mean before → after). `node check-native.mjs` checks them all on a made-up page.

- **Circles in stroked icons.** SVG lets an arc's one-digit flags run into the next number (`a9 9 0 11-18 0`), which the converter's path parser read as ordinary numbers, so every Heroicons circle, alert, info and clock icon, and spinner, came out a stray arc. Each arc's numbers are now written out one by one. A not-found screen 0.1 → 0.0, and the icons on every other example.
- **Arrows, ticks and clocks.** The converter fetches only each font's Latin subset from Fontsource, so → ← ✓ ▸ ▾ ⏱ ⌘ drew as glyph 0 ("R" for ←) or nothing. Runs of symbols now name Noto Sans Symbols or Noto Sans Symbols 2, whichever has each character (read from its file), and a font loader fetches their symbols subset. Seen on a file upload's → arrows, a "← Back to Sign In" link and status ticks; Tailwind's ⌘K.
- **Dropdowns, radios, checkboxes, date fields and audio players.** What the browser draws inside a form control isn't in the page, so the converter drew empty boxes, and an audio player's fallback text. Each is now drawn as a layer laid over the control: the selected option and arrow, Chrome's 13px radio or checkbox, the field's format or value in the computer's locale with the calendar icon, and a player bar. A device check's input dropdown, a table's filter dropdown, and a form's radios and date field (0.4 → 0.4, with the radios and "dd/mm/yyyy, --:-- --" now drawn); a screen with a recorded answer's audio player 1.4 → 0.3.
- **Webcam preview.** A `<video>` came out black; it's now the frame it was showing, as a picture. A recording screen with a webcam preview 1.1 → 0.6.
- **Rings with a gap.** Tailwind's ring-offset is two plain rings, and the converter turned the wider one into a stroke as wide as both, covering the gap. On a box that doesn't clip it's now an outline with an offset, which the converter draws with the gap. A clipping box (an input) keeps its shadows, reordered, since Figma paints the last one on top where CSS paints the first. A camera-permission screen 1.1 → 0.6, and an email dialog's Subject field.
- **Dashed borders.** The converter cuts a dashed border into pieces, but not on an auto-layout frame, where it kept one solid stroke. That stroke is now dashed as Chrome dashes it, three widths on and two off. A dashed file drop zone 0.9 → 0.8.
- **Inside list markers.** Only outside markers were drawn; `list-inside` bullets and numbers are now drawn at the start of the first line. An upload's error list 0.9 → 0.7, and a help dialog's list.
- **The score ring's arc.** `bakeDashes` took the rotation off the box holding an SVG, not off a rotated SVG itself, so the converter dropped the turn. A results page's score ring 0.7 → 0.5.
- **Popups painting under later content.** A positioned box with a z-index stayed in its parent's frame, under whatever followed that parent. One that something later paints over is now lifted into the frame of the box it stacks in, above that frame's layers by z-index, and pinned top-left so Figma resizing its new parent doesn't move it. A help dialog 18.4 → 0.6, an account menu 1.1 → 0.5; MUI DataGrid's column separators on mui-dashboard now paint over the next header cell, as in CSS.
- **Blank lines in a textarea.** The converter lays text out by line boxes and an empty line has none; empty lines now hold a no-break space. An email dialog with blank lines in its body 1.6 → 1.0.

The table below was re-checked after these fixes, on the full recapture and paste.

How to read the table:
- **Verdict** is how the frame looks at 1:1, at a glance, next to the screenshot.
- **Diff** is the mean per-pixel difference (0–255) between the page `.png` and the Figma render, now and in the round before. Live pages change between captures, so the second number is a rough guide.
- Each file is in `out/<site>/`: `<screen>.png` is the page, `<screen>.figma.png` is the Figma render.

Every pasted frame is editable. Text is TEXT layers, icons are vectors, and photos are image fills. Nothing is flattened.

| Site | Screen | Verdict | Diff | Main remaining differences |
|---|---|---|---|---|
| mui-dashboard | 1-dashboard | minor | 1.25 / 1.32 | Page Title cells in the data grid run to the column edge with no "…". The Brazil flag is square. The USA donut slice sits about 1px off. |
| mui-dashboard | 2-date-picker | minor | 1.70 / 1.72 | As 1-dashboard. The calendar matches. |
| mui-dashboard | 3-dark | minor | 1.34 / 1.36 | As 1-dashboard. |
| google-icons | 1-symbols-outlined | minor | 2.00 / 1.92 | Google Sans Flex text is about 3% narrower and lighter, so some lines wrap differently (converter limit, optical size). "Sort by" is still drawn full size. The V in the Material Design footer logo is missing. |
| google-icons | 2-symbols-sharp-filled | minor | 2.08 / 2.01 | As 1. Two FILL 1 icons (Space Dashboard and a house) have the outlined shape (fontkit limit). |
| google-icons | 3-icons-filled | minor | 2.81 / 2.77 | As 1. |
| google-icons | 4-icons-two-tone | minor | 2.68 / 2.63 | As 1. The Two Tone icons now draw, in both tones. |
| google-icons | 5-icon-detail | minor | 2.17 / 2.12 | As 1. The selected ring, the preview icon and the 2-line clamp now match. |
| tailwind | 1-home | noticeable | 7.36 / 7.49 | The hero headline wraps onto 3 lines where the page has 2 (Inter's optical size, a converter limit). The code sample's line numbers are missing (CSS counters). The 3D card isn't tilted. The hero is JS-driven, so it froze at a slightly different moment. This is the first time this frame landed in Figma. |
| tailwind | 2-docs | minor | 1.98 / 2.02 | The GitHub icon is a black square, because the converter loses the hole in the path. The book cover isn't tilted. ⌘K shows as "TK". The gutter hatching is missing. |
| tailwind | 3-search-open | noticeable | 3.61 / 3.68 | In the first three results, the highlighted word "gradient" shows only its "g". The result icons and "esc" are blank. The hero behind the backdrop wraps as in 1-home. This is the first time this frame landed in Figma. |
| wikipedia | 1-article | noticeable | 8.43 / 8.43 | Measured at 0.73x, because Figma renders at most 32,768px. The body text now matches. The references are still messy: citation lines overlap, and the lock and ↗ icons are missing. 中文, ★ and → are missing or wrong (no fallback font). Backlink letters and quote marks are missing (CSS counters and quotes). |
| wikipedia | 2-languages | minor | 3.26 / 3.48 | The language panel now shows. 中文 and the ★ marks are missing. The ToC chevrons and the "247 languages" chevron are missing. One text run that starts mid-line overlaps "larger star system" (converter limit). |
| wikipedia | 3-page-preview | minor | 3.76 / 3.93 | As 2-languages. The card's pointer notch is missing: it's clipped to a rectangle. |
