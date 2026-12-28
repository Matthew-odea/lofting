# Boxed arrows, a tick drawn as "v", and a lost strike-through (15 Nov 2026, fixed)

Moved word for word from `tools/capture/QA.md` on 28 Dec 2026; "above" and "below" are as they stood there, and its other sections are the files beside this one.

lofting.dev's home page, in its Figma copy:

- Each "→" in the page-to-clipboard diagram sat in a white box, and the "See all three close up →" button was wider. The symbol pass wrapped each arrow in a `<span>`, which the page's own `.flow span` and `a.button span` rules then styled. The wrapper is now a `figma-symbol` element, which no page rule matches.
- The table's ticks drew as "v". They are `::before` content, which the symbol pass (text nodes only) never saw. A pseudo-element made only of symbols now gets the symbol family as well.
- "Our server" lost its line. The converter knows underline only (`cssToFigmaTextDecorationMap`). `page.mjs` now sets `STRIKETHROUGH` and draws the line itself, one rect a line.

Left as they are: dashed borders paste solid (the converter's own choice, see `parseUniformDashPattern`), and apostrophes in Bricolage Grotesque headings sit tight.
