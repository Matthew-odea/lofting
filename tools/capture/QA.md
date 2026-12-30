# Capture tool QA

How close `capture.mjs` comes to each page it was tested on, and what it can't get right. Each frame was pasted into Figma, rendered 1:1 with `get_screenshot`, and compared with the page's `.png`. These are the public test sites (`screens/mui-dashboard.mjs`, `google-icons.mjs`, `tailwind.mjs`, `wikipedia.mjs`); re-run them after changing `capture.mjs`, and add the app's own sets once they've been compared the same way. The oral assessment app's screens and results live in the app repo (`project` in `tools/workspace.json`), in `research/2026-12-25-capture-qa.md`.

This page is the short version: the latest result for each site, what to know before changing the converter, and what it can't get right. Each round's faults, causes, fixes and before-and-after numbers are in `qa/`, a file a round, named by date.

## Results

The number is the mean difference a pixel (0 to 255) between the page and the Figma render, from `diff.py`. In October, frames under about 3 differed only in small ways. Live pages change between captures, so read them as a rough guide. A new round gets its own file in `qa/` and a row here.

| tested | site or batch | how close | detail in `qa/` |
| --- | --- | --- | --- |
| 13 Nov 2026 | MUI's dashboard, 3 screens (`capture.mjs`) | 1.1 to 1.2 | `2026-11-13-regression-sites.md`; what differs on each, `2026-10-18-regression-sites.md` |
| 13 Nov 2026 | Google Fonts' icons, 5 screens (`capture.mjs`) | 0.9 to 1.3 | the same two |
| 13 Nov 2026 | Tailwind, 3 screens (`capture.mjs`) | home 6.4, docs 1.4, search 1.4 | the same two |
| 13 Nov 2026 | Wikipedia, 3 screens (`capture.mjs`) | article 6.3 (at 0.73x), others 3.1 and 3.3 | the same two |
| 13 Nov 2026 | The extension's first whole pages: MUI's dashboard, Tailwind, Wikipedia's Orrery | 2.8; docs 3.5, home 8.3; 5.8 | `2026-11-11-chrome-extension.md` |
| 14 Nov 2026 | lofting.dev (`capture.mjs`) | home 1.3, privacy 1.7, features 3.3 | `2026-11-14-clips-and-squeezed-words.md`, `2026-11-15-arrows-ticks-strike-through.md` |
| 14 Nov 2026 | MUI's button page as real library instances | 98 of 98 pasted as instances | `2026-11-14-library-instances.md` |
| 15 Nov 2026 | A confirm dialog over a side sheet | 0.6 | `2026-11-15-confirm-over-side-sheet.md` |
| 15 Nov 2026 | An Expo phone app, 18 screens | 4 to 12 on the tallest, nothing out of place | `2026-11-15-expo-fonts.md` |
| 20 Nov 2026 | A whole site, 10 heavy pages in one paste | looked at, not measured | `2026-11-19-whole-site-copy.md` |
| 10 Dec 2026 | Ten complex pages | shadcn/ui 1.8, Vercel 2.6, GitHub 2.9, react.dev 5.2, Font Awesome 6.6, MDN 7.3, Wikipedia 8.9, IKEA 14.3, Stripe 15.8, Guardian 36.1 (the last three mostly because the page changed between screenshot and copy) | `2026-12-10-complex-pages.md` |
| 14 Dec 2026 | shadcn/ui's and MUI's templates | 1.6 to 3.3; MUI's blog 9.3 (random photos) | the same |
| 19 Dec 2026 | Form fields, ticks and rotated boxes | 1.5; MUI's checkboxes 2.8, text fields 3.4 | the same |
| 19 Dec 2026 | Twelve open-source templates and UI kits | 2.2 to 3.3; Ant Design Pro 5.6, then 3.9 on 26 Dec | `2026-12-19-twelve-open-source-sites.md` |
| 19 Dec 2026 | vite.dev's guide, which pasted nothing | pastes; not measured | `2026-12-19-vite-guide-no-frame.md` |
| 25 Dec 2026 | The gallery's second batch (Material Web, Element Plus, Naive UI, Shoelace, Flowbite, Dawn) | looked at, not measured | `2026-12-25-gallery-batch-2.md` |
| 25 to 28 Dec 2026 | Storybooks, site builders and gallery re-copies | Webflow 1.1, Spectrum 1.2 and 1.6, shadcn/ui 2.4, Grommet 2.5, vite.dev 3.6, shadcn-admin 3.8, Ant Design Pro 3.9, Framer 4.3, Wix 4.9, docusaurus.io 5.5 | `2026-12-25-storybook-and-site-builders.md` |

Rounds that fixed faults without a new site: `2026-10-19-glyphs-and-timers.md`, `2026-11-11-dialogs-and-offline.md`, `2026-12-06-command-line-copies.md` (serif chart labels, cookie banners) and `2026-12-25-audit-fixes.md`.

## Before you change the converter

- **There are two outputs.** `capture.mjs` writes finished Figma layers (`convert()`). The extension, the `lofting` package, the docs button and the Storybook addon copy a snapshot of the page (`snapshot.mjs`) that Figma turns into layers. A fix in `page.mjs` reaches both; one in `snapshot.mjs` reaches only the snapshot. `capture.mjs` also finds icon fonts only by name (`ICON_FONT` in `fonts.mjs`).
- **Every fix gets a case** in `check-native.mjs`'s page that fails without it.
- **Comparing.** Compare a page whose sidebar runs the window's height with a screenshot taken in a window as tall as the page. Rendering with `exportAsync` draws what a clipping frame hides on the canvas, so look at the canvas too.
- **What Figma's import does differently,** each handled in `snapshot.mjs`:
  - It paints in layer order, and obeys a `z-index` the browser ignores.
  - It trims spaces at a text's edges, and joins words where a wrapped line was split into pieces.
  - It draws no `outline` or inset ring, ignores `object-position`, and obeys `max-width` on a table cell.
  - In an SVG it reads `lab()` and `color()` as black, drops a font name in double quotes, and draws only part of an SVG file used as a picture.
- **One bad picture stops the whole paste,** with no message: its data has to be strict base64 (`2026-12-19-vite-guide-no-frame.md`).
- **Figma's desktop app drops our finished layers** when the clipboard names another site, as every Chrome copy does; it takes the snapshot. The Mac helper removes the name (`2026-11-14-library-instances.md`).
- **Test pastes that look lost** may have landed inside the frame under the middle of the view: search at any depth. The first paste into a file the desktop app has only just opened can vanish, and a copy with the app's own last `pasteID` pastes the app's copy instead (the same file).
- **Library instances:** Figma's own switch for them (`h2d_link_components`) has been off since 14 Nov 2026. The extension reads it before each copy and tags nothing while it's off.
- **Firefox** gives extensions no debugger, so scrolling panels are cut off, masked pictures may come out unmasked, and other sites' pictures can be missing (`2026-11-11-chrome-extension.md`).
- **Memory:** only panels inside a page grow the viewport, priced against free memory first. Growing it to the page's height once crashed Chrome (the same file).
- **Another extension's frame in the page** (`chrome-extension:`) keeps every debugger off the tab, and one added mid-copy drops ours, which looked like a press on Cancel. `shut()` in `extension/tab.mjs` takes such frames out for the copy, and the worker attaches again (30 Dec 2026).
- **A picture that never finishes loading** never decodes either, so anything that waits for one from the network goes through `decoded()` in `page.mjs`. Without that, a copy ran for 3 minutes and failed (30 Dec 2026).
- **A whole-site paste is one snapshot** with a page per box; each box clips, has its page's background and is its own stacking context, or parts of the page end up outside it (`2026-11-19-whole-site-copy.md`).
- **Retest without a self-check: an auto margin in a flex row** (`snapshot.mjs`, 29 Dec 2026). Chrome reports `margin-left: auto` as 0px after `prepare()`, though the box stays put, and no small page reproduces that. To retest, copy https://demos.creative-tim.com/black-dashboard/examples/dashboard.html at 1440 wide. The top bar's activity icon and avatar (the `ul.navbar-nav.ml-auto` list) must sit at the right, as on the page, not beside the page title. Or run a capture headless and check that list's node in the snapshot has `marginLeft` near 1156px.

## Known limits

These can't be fixed in `capture.mjs`, or weren't this round.

Written for `capture.mjs`'s layers (Oct and Nov 2026), with the snapshot's own limits added in Dec. The snapshot has since got past two of them: rotated, scaled and skewed boxes keep their angle, unless turned in 3D (19 Dec), and text cut short keeps its "…" (26 Dec).

- **Text is drawn in Figma's layout until edited.** Each glyph now sits where Chrome drew it, so line breaks, tabular digits and runs that start mid-line match the page. Editing a text layer in Figma lays it out again with Figma's own metrics, which can break a line in a different place.
- **Waiting timers are stopped.** Once the page has settled, the page's pending timers of a second or more, and all its intervals, are cancelled, so a state that times out (a toast, "Invite sent ✓") stays for the layers. A screen whose state only arrives on such a timer after that point is captured without it.
- **Symbols are drawn from Noto.** ⏱ ✓ → and the like come from Noto Sans Symbols or Noto Sans Symbols 2, scaled to the width Chrome gave them, so their shape differs a little from the fallback font Chrome used. A colour emoji gets Noto's one-colour glyph.
- **Ligatures that change the glyph count.** Shaping is redrawn where it keeps one glyph per character (Fira Code's `<=`, `!=`, `->`). A ligature that merges characters into one glyph (an `fi` ligature) still draws as its separate characters.
- **Native controls are drawn, not captured.** The select, radio, checkbox, date and audio layers are drawings of Chrome's controls, not the controls themselves: a styled `appearance: none` select keeps only its text, and the audio bar is a simplified player.
- **Dates use the computer's locale.** Chrome writes a date field's format in the computer's locale, and the overlay takes it from Node's, so it's right on the machine that captures, not on one whose Node and Chrome locales differ.
- **Auto-layout text sits up to 0.5px off.** Figma lays out the children of auto-layout frames itself on paste and puts some on half pixels, so their text can't be moved. Seen in table cells and chips.
- **One font per text layer, outside the symbol blocks.** Symbols get a Noto font of their own (see above), but other characters the font lacks still get no fallback: 中文 on Wikipedia is drawn as the first glyph the converter drew, or left out.
- **Variable-font optical size.** The converter lays text out in a fixed instance: Google Sans Flex at opsz 18, and Inter's text cut. Chrome picks the optical size from the font size, so at display sizes the text is wider or narrower than on the page. Seen on the Tailwind hero and the Google Fonts body text.
- **Transforms.**
  - Rotated elements that have children are drawn unrotated at their enlarged box (Tailwind's book cover and 3D card). A rotated icon button is worse: its unrotated icon is also squeezed into the rotated box.
  - Scales on elements that hold images or SVG aren't redrawn ("Sort by" on Google Fonts is inside an element that holds an SVG).
- **CSS generated content.** `open-quote` and `close-quote` can't be read from the page, so Wikipedia's quote marks are missing. `counter()` and `counters()` are worked out from the page's counter rules since 28 Dec 2026 (Eleventy's and Just the Docs' numbered lists); Tailwind's code line numbers and Wikipedia's backlink letters haven't been checked again since. `header::after` on Wikipedia moves the layout when copied, so it's left out.
- **Masks.**
  - Masks made of several layers, and radial masks, are left out. Figma masks take one layer. A glow made of a 9-layer `::before` mask comes out as a thin line or not at all.
  - An SVG `mask=` is dropped, on a path (the V in the Google Fonts footer logo) or a `<foreignObject>` (masked progress rings come out as squares of gradient; a set's `before` can redraw them as plain circles).
- **Figma can't draw these:**
  - tiled or repeating gradients (MUI LinearProgress buffer dots, the Tailwind gutter hatching);
  - `hue-rotate`, `brightness` and `saturate` filters on anything but images and SVG shapes;
  - large blurs with negative spread, which Figma draws a little darker (MUI elevation 16 and 24);
  - slivers under a pixel wide, which Chrome antialiases into a visible edge (the 1px ends of progress bars).

  Animations are captured as one frozen frame.
- **A box's shadow also falls behind what sticks out of it** (30 Dec 2026, lofting.dev/welcome/): Figma shades a frame and everything in it that isn't clipped, where a browser shades only the box. It shows with hard shadows, as a dark edge on a badge that hangs over a card.
- **Figma's import ignores some styles it's sent** (10 Dec 2026, on a test page through the snapshot): `text-shadow`, and `mix-blend-mode` (`multiply` drew as normal). The values are in the snapshot; Figma drops them.
- **Web fonts Figma doesn't have** (Stripe's Söhne, react.dev's Optimistic, MDN's code font) are drawn in a stand-in, which is wider or narrower, so inline code and links shift along their line (react.dev, MDN). The snapshot can't carry a font file.
- **Frames inside web components** stay grey boxes (MDN's live example). The screenshot that draws a frame only reaches the page's own elements.
- **A radial mask on a parent of a screenshot canvas** isn't applied to the screenshot (Stripe's developers wave keeps hard edges).
- **CSS `clip: rect()`** isn't read, so a picture cut by it shows whole (Tailwind's dark-mode demo, 13 Nov 2026).
- **Native browser parts** such as the resize grip of a `resize`-able box have no layer.
- **Vector holes.** The converter's vector network loses the hole in some paths (the Tailwind GitHub icon).
- **FILL 1 Material Symbols.** fontkit ignores the substitution that swaps in the filled glyph shapes, so two icons on Google Fonts 2 have the outlined shape.
- **Ellipsis in the MUI data grid.** Page Title cells run to the column edge without "…" (mui-dashboard). Also on Tailwind 3, where the first three highlights show only their "g": the layers hold all 8 glyphs, so Figma is clipping them. The cause isn't known yet.
- **Truncated text** is laid out again by Figma with its own truncation, sometimes as soon as it's pasted. So a cell can end a letter or two later than on the page, and a clamped paragraph's "…" follows Figma's line breaks.
- **Text without derived glyph data** makes Figma silently reject the whole paste. No payload this round had any.
- **Renders taller than 32,768px** come back scaled down. `get_screenshot` rendered Wikipedia 1-article at 1051x32768, not 1440x44928, so it was compared at 0.73x.
- **Pastes can take over 2 minutes to appear.** A 13MB paste of 32 frames took that long this round. Poll for at least 3 minutes before you decide a paste failed. When you look for new frames, compare by exact name or against the list of ids that were already there. New ids share the old ones' prefix, and that's how pastes this round were wrongly counted as failed. One paste really was lost: it came straight after a `use_figma` call. In the second pass, the first paste of each new site was lost too, and the second landed within a minute. The final batch of 14 frames, pasted 20 seconds after the last `use_figma` call, landed within 2 minutes.
