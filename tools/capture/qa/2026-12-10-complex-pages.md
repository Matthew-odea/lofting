# Complex pages sampled (10 Dec 2026)

Moved word for word from `tools/capture/QA.md` on 28 Dec 2026; "above" and "below" are as they stood there, and its other sections are the files beside this one.

Ten public pages not tested before, captured the way the extension does it (`tab.mjs`'s steps and `snapshot.mjs`'s snapshot, in a headless Chromium at 1440 wide), pasted into Figma in Chrome, rendered 1:1 and compared with a full-page screenshot by `diff.py`. Mean difference before and after this round's fixes:

| page | before | after | what's left |
| --- | --- | --- | --- |
| GitHub pull request, files changed (facebook/react#38602) | 2.9 | 2.9 | the caret triangles drawn with CSS borders are missing; a diff hunk's blue header row stops short of the table's width |
| Stripe home (stripe.com/gb) | 17.4 | 15.8 | the Söhne font; the developers wave keeps hard edges (its parent's radial mask); the rest is the page turning dark as it scrolls, caught mid-way by the screenshot |
| React docs, useState (react.dev) | 8.8 | 5.2 | Meta's Optimistic fonts, which Figma doesn't have, so the stand-in's widths open gaps before inline code |
| shadcn/ui dashboard | 4.6 | 1.8 | |
| Vercel home | 3.7 | 2.6 | |
| MDN, box-shadow | 10.0 | 7.3 | the live example's result (a frame inside a web component); the code font |
| Guardian UK front | 38.7 | 36.1 | mostly ads and stories that changed between screenshot and capture |
| IKEA product page (BILLY) | 21.8 | 14.3 | the rest is pictures the screenshot caught before they loaded |
| Font Awesome 4 icon list | 6.6 | 6.6 | |
| Wikipedia, a long table | | | not rendered: at 37,867px it's over Figma's 32,768px export limit |
| Wikipedia article (Figma), sampled after the round above | 9.1 | 8.9 | a list inside an infobox cell got double line spacing, so "Evan Wallace" landed a row down: fixed 14 Dec, below |

Fixed, each with a case in `check-native.mjs`'s page that its snapshot checks:

- **Canvases, videos and frames came out blank or grey.** A WebGL canvas reads back blank, and a canvas drawn from another site's pictures can't be read at all (Stripe's five hero waves and its carousel). A frame is another page, which Figma draws as a grey box: the Guardian's consent dialog covered its whole first screen in grey, and its ads were grey. Each is now screenshot alone, as masked pictures already were, and put in as a picture with its own inline style (Vercel's hero fades in by an inline opacity, so it came out invisible until the style was kept).
- **Stripe's hero covered its header.** Chrome reports a `z-index` on a box it doesn't apply to (neither positioned nor a flex or grid item), and Figma's import obeys it. Figma also misorders a z-indexed box nested in plain boxes when another box sits beside it. The snapshot now leaves out a z-index that doesn't apply, and moves a z-indexed box up to its stacking context, in z order, as Chrome paints it.
- **Absolutely placed boxes inside a line** were grouped into the line's inline boxes, so they moved with it.
- **Gradient text drew as a gradient box** ("500m+" on Stripe). The snapshot's style list now has every property Figma's own capture script sends (read from `capture.js` on 10 Dec 2026), `background-clip` and `-webkit-text-fill-color` among them.
- **Double bullets** (react.dev). A list item whose marker `page.mjs` draws is sent with `list-style-type: none`, so Figma doesn't add its own.
- **react.dev's text font was named ".\x7f".** Its Optimistic Text font file calls itself that, and it was used as the family. A name that isn't one is now ignored and the page's own family stays. Figma doesn't have Optimistic Text either, so those 489 of 1,038 text layers still show Figma's missing-font warning, now under the font's real name.
- **shadcn's chart areas came out solid grey.** The SVG's gradient fills were swapped for their first stop's colour, and Chrome writes colours as `lab()`, which Figma's SVG import reads as black. The snapshot keeps the gradient and writes `lab()`, `lch()` and `color()` as `rgba()`.
- **Vercel's headings broke mid-word** ("Infrastruct / ure"). A `text-wrap: balance` heading is narrowed to its widest line so Figma breaks it in the same places, and Figma's text measures a little wider. It now gets 5% (at least 8px) of room, or 1px if that room moves a line.
- **MDN's menus, search and examples were empty.** They're web components, and neither the snapshot nor `page.mjs` looked inside shadow roots. Both now do, and a slot shows what the page put in it, as Figma's own capture does.
- **Icons drawn through a mask on a `::before` were missing,** and a line icon (`fill="none"`, `stroke="currentColor"`) was filled in, so MDN's chevrons came out as triangles.
- **A `<details>` always clips in Figma**, whatever its overflow, which cut off MDN's sidebar chevrons hung out to its left. One that doesn't clip on the page goes in as a `<div>`.
- **Collapsed spaces at a line's edge were drawn,** underlined in a link (MDN's footer links had a stray underlined space either side).
- **The frame grew past the window** (IKEA's frame was 1816px wide, to fit drawers parked off to the right). The page's root and body are sent clipping, which Figma's import needs both of.
- **Wikipedia's paragraphs beside its infobox ran across it,** with a line's last word joined to the next line's first ("prototypeand"). `page.mjs` puts each line of a run of text in a span when the run shares a line with its neighbours (references), and the snapshot only narrowed and broke a paragraph beside a float when it had bare text. A span with no attributes but a style now counts as text.
- **`[edit]` came out as `["edit]" / "`.** A `::before` or `::after` with alt text (`content: "[" / ""`) was copied as the whole value. Only the text before the alt text is drawn now; MDN's `\200b` markers were hit too.
- **Wrapped text in Wikipedia's infobox overlapped its first line** ("; 10 years ago" drew over "September"). Figma starts what's in an inline box at the box's left edge, so a plain inline box over two lines (no background, border, padding or underline) holding only boxes and spaces goes in as its boxes, each where it was drawn. A plain span left empty (its space collapsed at a line break) is left out, and a space alone in an inline box is kept where it's drawn: Figma started the text after an empty box back at the left too.
- **Lines in Wikipedia's infobox were spaced double** (14 Dec). Its lists there are lines ended by the page's own line breaks, and the snapshot added a second break at each, as it does for a paragraph beside a float. A line the page already breaks now gets no second one.
- **In Firefox, a page Firefox keeps extensions off said "Missing host permission for the tab. Reload the tab, then try again."** (14 Dec), and counted as an unknown failure; Firefox's Add-ons site is one, where people try a new add-on first. It now says Firefox doesn't let extensions capture the page, as Chrome's does. Fourteen other sites (Wikipedia, GitHub, react.dev, shadcn/ui, Vercel, MDN, MUI, YouTube, figma.com, Stripe, Apple, Hacker News, BBC News, lofting.dev) all copied in Firefox that day.
- **Four faults found copying shadcn/ui's and MUI's demo pages for Figma Community files** (14 Dec). Each frame was rendered 1:1 and diffed against its page:
  - shadcn/ui's tasks page: a box centred with auto margins was set against the left edge, moving the table 12px left and cutting off its checkboxes. Chrome reported the margin as 0px once `prepare()` had changed the page, though the box stayed centred. The snapshot now measures an auto margin from where the box sits. Mean 7.0 to 3.3; the rest is font smoothing.
  - mui.com's template pages: a toolbar with a z-index, in the page's flow, was lifted out of its column to paint on top, and Figma closed the gap, so everything under it moved up 53px. An empty box of its size now keeps its place. MUI sign-in 8.8 to 2.4, dashboard 16.4 to 2.5.
  - The charts on MUI's dashboard, drawn as pictures because of their clips inside clips, had serif labels: the picture's copy kept paint but not fonts. It keeps them now, falling back to the font's generic family, since a picture can't load web fonts.
  - The marketing template's background photo, pinned top left, came out centred: Figma ignores `object-position`. Off centre, the photo is now sized and placed in a box that clips it. Marketing page 13.3 to 1.6.
  - Still different: the blog template loads random photos on each visit (mean 9.3), and clamped text has no "…" (below).
- **Two faults found testing the Copy to Figma button** (19 Dec), both in `snapshot.mjs`, checked against Figma's own `capture.js` and in pastes into Figma in Chrome:
  - Text in an `<input>` with no `type` attribute pasted empty, its value and its placeholder both: Figma's import draws them only when told the input's type, which Figma's capture always gives. The snapshot now gives it. A password field's value no longer goes in at all (Figma's capture leaves it out too): MUI's text field page pasted a typed password as plain text. Textareas were already drawn.
  - A rotated, scaled or skewed box went in at its bounding box, and Figma then ignored its transform: a checkbox tick drawn as a rotated `::after` with two borders pasted as an L, and MUI's open sidebar section's chevron pointed right. Each such box now goes in as Figma's capture gives it: its own size and place, the corners it's drawn at (`quad`), and what's inside it in its untransformed space. A translation alone stays at its bounding box, where Figma already drew it right; 3D transforms are unchanged.
  - Mean difference: a test page of text fields and ticks 2.6 to 1.5; MUI's checkbox page 2.8 to 2.8 (its chevron now right); MUI's text field page, with text typed into its fields, 3.5 to 3.4.
- **"Copy part of the page"** (0.3.3): Wikipedia's infobox alone pasted as a 310 x 793 frame, mean 4.5 against a screenshot of the element.
