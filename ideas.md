# Product ideas

Matt's ideas (14 Nov 2026), not decided or ordered.

Moved from `plan.md` on 28 Dec 2026 in the words it had there. The "Where it stands" lines were added in the move.

- **Capture that uses your team's components.** Capture a live page, but turn each element into an instance of the team's own Figma components, using the team's variables. Reddit threads say this is the gap in today's tools. Teams with a design system would pay; casual users keep using the free tools. Builds on the library-instances work in step 1.

  Where it stands (28 Dec 2026): "step 1" is "Library instances" in `notes/2026-11.md`. Built, and waiting on Figma to turn its switch back on; the Figma plugin is the other route (`plan.md`).

- **Drift report.** Regularly compare the live product with the Figma library, and list where they disagree: hard-coded colours, components that no longer match, screens using the wrong button. It was the top complaint in the Config India thread. It sells to whoever owns the design system, and doesn't depend on Figma growing or shrinking.

  Where it stands (28 Dec 2026): a first version is merged into the GitHub Action, not released (`plan.md`).

- **A Figma file that mirrors production.** Every night, capture each screen of the real app in every state (empty, error, logged in) and at each screen width, into one Figma file, so designers always start from what actually shipped. Today's capture tools take only what's on screen at that moment; reaching every state is the hard part, which also makes it hard to copy. `capture.mjs`'s screen sets and `weekly.mjs` already do this for the oral apps, from fixtures.

- **Capture a whole site** (Matt, 16 Nov 2026). Give it one address and it captures every page of the site into Figma, not just the one on screen. Nothing does this yet: `capture.mjs` takes only the pages a screen set lists by hand, and the extension takes one tab. How, all suggested: find the pages from the site's `sitemap.xml`, else by following its own links; stay on the same site; take one page per template (a shop's thousand product pages become one); stop at a page limit the reader sets; lay the frames out as a site map, one per page, named by their address. Close to the idea above, which captures one app's states on a schedule; this one is a single run across a site's pages.

  Where it stands (28 Dec 2026): built, in the extension since 0.3.0 and in the command line; how it went is in `notes/2026-11.md`, "Whole-site copying".
