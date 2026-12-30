# Changelog
What changed in each version of the Lofting browser extension. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

## 0.3.9 - 2026-12-30
### Added
- The message after a copy has buttons to open a new Figma file and to reload the page.
- While it copies, Lofting shows which of its four steps it's on, and says what the "started debugging this browser" bar is.

### Changed
- The welcome page opens for everyone who adds Lofting, also with the counts off, and is now where you make your first copy: press the button there, then paste.
- The message after a copy stays until you close it or leave the page, where it went after 10 seconds.
- When a page can't be copied, Lofting gives the actual reason and, where it can, a button for what to do next: PDFs, the browser's own pages and extension stores, and files on your computer, which copy once you allow it in the browser.
- The anonymous count for a copy that failed can say what sort of page it was, such as a PDF or a page with almost nothing on it, never which page.
- The anonymous count after each copy also says whether it was your first that week and that month, so we can add up how many people use Lofting. The date of your last copy stays on your computer. If you update from an earlier version, Lofting tells you this after a copy, before any count says it.

### Fixed
- A page that is mostly another page in a frame, such as an AI builder's preview, is no longer announced as copied when all that came out is one flat picture. Lofting says so, with a button that opens the framed page in its own tab to copy it there.
- A copy with almost nothing in it, from a blank page or one still loading, is no longer announced as copied: Lofting says how little it found and what to try.
- A page that another extension has put a frame in copies, without that frame, where Lofting refused it and blamed Chrome, or said you had cancelled. If the frame can't be taken out, Lofting says that's why.
- A page with a picture that never finishes loading copies without it, where some of these copies ran for 3 minutes and failed.
- Text in a variable font that the page declares with no weight range keeps the weight the browser draws, no longer Regular (tabi's headings, Inter at 550).
- A screenshot inside a sidebar that runs down the page, such as a phone preview of the page, keeps its height, no longer stretched and zoomed in (Varlet's docs).
- A select shows its chosen option, where Figma drew it empty (Oruga's pickers).
- Code indented with tabs keeps its indents, where Figma drew each tab a space wide (Preact's code).
- A sidebar that a script pins only once you scroll, a window high with its menu clipped, comes out with its whole menu, where Figma cut it off at the window's height (NG-ZORRO's docs).

## 0.3.8 - 2026-12-29
### Added
- A welcome page when you add Lofting, with how to make a first copy, and a page asking why when you remove it. It sends nothing until you click a reason. Neither opens if the counts are off.

### Changed
- The anonymous count after each copy also says whether it was your first, 2nd to 5th or a later one, and adding Lofting sends one count. If you update from an earlier version, Lofting tells you this after a copy, before any count says it.

### Fixed
- Submit and other input buttons, file inputs and colour inputs come out with their label or colour, no longer as empty boxes.
- Outlines set inside a box's edge, and outlines on boxes that draw nothing else (custom radio buttons), come out as the page draws them.
- Older `-webkit-` gradients come out, which Figma left blank.
- A sticky header stays in place, no longer moved up over the page below it.
- Placeholder text in fields that fade their text colour comes out grey, no longer black.
- Text in a web component's slots keeps its place, no longer joined to the next slot's text.
- A space before a link that starts a new line is kept.
- Code blocks on a page with a floated box keep their blank lines.
- Buttons whose border is drawn as an inset ring keep it when they have no padding, or more than one ring (Radix Themes).
- SVG pictures and backgrounds with only a viewBox, or with a mask or gradient named inside their address, come out as drawn, no longer blank.
- A canvas with nothing drawn on it is left out, no longer a clear picture over the page that takes every click in Figma.
- Lists whose items' bullets are drawn by the page keep their spacing, no longer spread apart (Furo).
- Pages whose own panel scrolls come out whole when a box inside it holds a long list that scrolls on its own (Angular Material's virtual scroll), no longer cut off at the window's height.
- Text set in a weight the page has no font file for keeps the weight the browser draws, no longer thinner or bolder in Figma (Lato on Start Bootstrap's themes).
- Shapes inside an SVG that the page turns with CSS keep their turn, such as the arrow of an open menu section (Hextra).
- Pictures set as a box's background keep the page's CSS filter, such as dark-theme arrows the page turns white (React Bootstrap).
- Icons drawn through a mask on a `::before` holding a space come out as their icon, no longer as a coloured square (VuePress's notes).
- Triangles drawn with CSS borders, such as Bootstrap's dropdown carets, come out, where they were missing.
- A select's arrow placed from its right edge, as Bootstrap 5 places it, stays at the right, no longer at the left.
- A sidebar the height of the window comes out the page's full height together with the box inside it that holds its background (SB Admin).
- An outline that a page writes from its headings no longer shows Lofting's own markup as text (Rspress's "On this page").
- Pictures inside a box with `z-index: 0` that the page puts behind its content come out, where they were missing (Vuetify's images).
- Icon-font icons drawn in an `::after`, or in a `::before` beside text, come out in their place, no longer missing or in the middle of the text (PyData's breadcrumbs and notes).
- A box a page pins to the window while it scrolls, such as Ant Design's Affix, comes out in its place, no longer pinned at the top over the header.
- The page's background, when a page sets it on the body, no longer covers boxes the page puts behind the body's content (Rspress's hero gradient).
- Raised and lowered text, such as a count in a `<sup>`, stays raised, where it sat on the line (PaperMod's tags).
- Content a page lays over a picture with a negative margin, such as a card's title over its photo, stays over it, where it went missing (Vuetify).
- Numbers a page writes with CSS counters, such as a numbered list's "1." and "2.", come out, where they were missing (Just the Docs, Eleventy).
- Text a page sets in a font it names first but hasn't got comes out in the font the page draws it in, not in that first font where Figma has it (Read the Docs' headings, named Gelasio, drawn in Roboto Slab).
- A label in a grid of one row, in a column as wide as itself, no longer wraps in Figma, whose letters can come out a hair wider (Read the Docs' field lists).
- Text in a web font the page loaded in only some weights keeps that font, where it was put in another (Read the Docs' headings came out in Gelasio).
- Icons in an icon font keep their size where the page has its own rules for an `<svg>` (Buefy's theme switcher drew them at half size).
- Text sharing a line with gradient text stays where it is, where Figma laid it out as if the gradient text weren't there (Buefy's hero title).
- Small repeated gradients on an inline link, such as PaperCSS's wavy underlines, are drawn into a picture of each line, where Figma filled the link with them.
- Footnote marks and other runs raised with `position: relative` and `top`, as normalize.css does it, stay raised (Hugo Coder).
- An SVG background picture at its own size keeps that size, where it took the size of the larger picture it's drawn to and showed only its middle (Docsify's callout icons).
- Boxes whose corners have two radii, such as PaperCSS's hand-drawn borders, keep their shape, where Figma, whose corners are circles, squared them.
- Material Symbols icons whose font a page names in lower case, as Lotus Docs does, are drawn, where they came out as their names ("rocket_launch").
- Icons from a font whose name ends in "Icons", such as Geekdoc's, are drawn, where they came out as their names.
- An icon that points into a sprite sheet holding `<svg>` elements, not `<symbol>`, is scaled to its box, where it came out huge and cut off (Geekdoc).
- A shape drawn by `<use fill="url(#…)">` keeps the `<use>`'s fill, where it came out black (the Tailwind Next.js blog's logo).
- Bootstrap 5.3's select arrows stay at the right of the box, where they sat at the left: the arrow's second background layer, which is empty, kept it from being placed in pixels.
- A fixed header stays over the page on a site whose body has `overflow-x: hidden`, where it was hidden under the content after it (Lotus Docs).
- An inset shadow spread over the whole box, as Bootstrap draws its striped and hovered table rows, comes out as a colour over the box's background, where it was missing.
- Emoji among symbols (⭐, ❤️) keep their colour, where they were drawn as black outlines from Noto Sans Symbols.
- A first child's top margin that collapses through its box goes on the box, as CSS lays it out, where Figma lost it and moved the content up (Lotus Docs' hero).
- A two-line heading in preserved white space, laid out as a flex box, keeps its lines together, where its second line dropped onto the text below (Nextra).
- Code in a block with a taller line height, such as Just the Docs' code blocks, keeps the block's line spacing, where Figma packed its lines tight.
- A frame a page draws inside its sticky header down to near the window's foot, such as Fumadocs' panel outline, runs to the page's foot, where it cut across the page.
- An SVG logo shown in a box of another shape keeps its own shape, as the browser draws it, where Figma cut off its sides (Evergreen).
- A fixed header and sidebar above where the page's body starts are drawn in full, where the body cut off their tops (React Spectrum).
- A page whose code sets an element's `append` or `prepend` to something else copies, where the copy stopped with an error (Vuestic Admin, through Vue).
- A small picture tiled and blended over a box's colour, such as a grain texture, is left out, where Figma drew it as one grey square in the corner (Skeleton).
- A fixed box inside boxes that clip, such as a sidebar fixed inside a nav with `overflow: hidden`, is drawn, where it was cut to nothing (Berry, Mantis).
- A checkbox or radio that a page hides by clipping it to nothing (`clip: rect(0, 0, 0, 0)` or `clip-path: inset(50%)`), as Bootstrap's toggle buttons do, is left out, where it was drawn over the button's label (Bootswatch).
- An icon drawn as a button's colour through an SVG mask, such as Bootstrap 6's close buttons, comes out as the icon, where it was a filled square (Bootswatch).
- A background picture placed with `calc()`, such as `calc(50% + 240px)`, lands where the page puts it, where Figma put it at the left (USWDS's hero).
- A picture cut out by an SVG `clip-path: url(#…)` comes out cut out, where Figma showed the whole picture (React Suite's hero).
- SVG icons and logos inside web components' shadow DOM that point at shapes elsewhere (`<use href>`) come out, no longer as empty space (Lit's logo).
- An SVG that shows a whole other SVG file, or a file whose shapes point at their own symbols, comes out, and so does one sized only by CSS, no longer drawn at zero size (Lit's logos in its header, docs and footer).
- Icon fonts whose stylesheet lists an old Internet Explorer file first (Font Awesome 5) come out, no longer as empty boxes, and so do icon fonts from another site's stylesheet that the browser had cached without permission to read (Font Awesome 5's CDN; Black Dashboard's settings cog).
- A sidebar that floats a little in from the window's top and foot runs down the whole page, as one that fills the window already did (Black Dashboard).
- A box pushed to the end of a row by an auto margin (Bootstrap's `ml-auto` navbar links) stays there, no longer moved to the row's start.
- Line icons drawn through a mask whose stroke width is set in the picture's own `vw` and `vh` (Taiga UI's icons) come out as thin lines, no longer as filled blobs or missing.
- Small gradients a page sizes and places inside a box, such as Docsify's sidebar chevrons, are drawn where they are, where Figma filled the whole box with them.
- Links in headings no longer lose their last letters, and a transparent underline stays invisible (Docsify).
- A blurred glow, such as the soft colour behind a hero's logo, keeps its blur, where it came out hard-edged or as a flat block of colour (VitePress, VuePress, Rspress, Vuetify).

## 0.3.7 - 2026-12-28
### Changed
- New store name, screenshots and listing text: "Lofting for Figma: copy any website or HTML page".

### Fixed
- Text: cut-off text keeps its "…", monospace text keeps its size, in-between font weights are kept, and a variable font is named after its family.
- Fonts Figma doesn't have, and fonts drawn with a stand-in, no longer wrap differently.
- Pictures: SVG pictures, masked logos and icons, and zoomed parallax photos come out as drawn.
- Range sliders, icons under fields, shrunk table cells, outlines and half-finished animations come out as the page shows them.
- Boxes that overlap keep the page's order, including labels under decorations and backgrounds behind positioned boxes.

## 0.3.6 - 2026-12-25
### Added
- A package for Opera.
- The optional Mac helper works with Arc, Edge, Brave and Vivaldi too.

### Changed
- figma.com is asked for a matching library only when the page uses UI-library components.
- The options and the privacy policy list exactly what each anonymous count sends.

### Fixed
- A picture read back in pieces could make Figma drop the whole paste.
- Icons drawn by any icon font (Bootstrap Icons), sprite icons (CoreUI) and icons inside web components.
- Ticks and knobs on checkboxes and toggles, typed text in inputs, and rotated boxes.
- Words joined together where a line wrapped.
- Charts whose lines came out black or missing (ApexCharts).
- Pinned sidebars and window-high pages stretch to the foot of the page.
- Copying a whole site: a bad address in a sitemap is skipped, a slow file is given up on after 15 seconds, and a sitemap with one address falls back to the site's links.

## 0.3.5 - 2026-12-19
### Added
- The extension's name and description in Korean, Japanese, Brazilian Portuguese and Spanish.

### Fixed
- Google Fonts with an optical size in their name (DM Sans 9pt) paste as the family Figma knows.
- Centred boxes, raised bars, chart label fonts and pinned background photos stay in place.

## 0.3.4 - 2026-12-14
### Added
- Copy a page at phone, tablet and desktop widths side by side, in one paste.

### Fixed
- Line breaks the page already had were doubled.
- Pages Firefox doesn't let extensions read are named in the message.

## 0.3.3 - 2026-12-10
### Added
- Copy part of the page: pick an element and copy only it.
- Copy at a phone, tablet or desktop width, or in light or dark mode, from the button's menu.
- A keyboard shortcut, Alt+Shift+L.
- Clicking the button again on a copied tab reloads it and copies it afresh.
- After the third copy, asks once for a store rating.

### Fixed
- Canvases, videos and embedded frames Figma can't draw come out as pictures.
- Pages built with web components, SVG gradients, and masked icons.
- Paragraphs beside a floated picture (Wikipedia), and balanced headings, keep their line breaks.

## 0.3.2 - 2026-12-09
### Changed
- The extension is called "Lofting for Figma: copy any website" in the stores.

## 0.3.1 - 2026-12-06
### Changed
- The privacy policy names every outside address the extension can reach.

### Fixed
- Chart labels keep their font instead of turning serif in Figma.
- Copying a whole site copies a page once when two addresses lead to it.

## 0.3.0 - 2026-11-20
### Added
- Copy the whole site: choose from previews of its pages, one of each kind, and paste them side by side, a frame per page.
- After a second page from one site, offers to copy the whole site.

## 0.2.0 - 2026-11-16
### Added
- One anonymous count per copy, with nothing from the page, and an option to turn it off.
