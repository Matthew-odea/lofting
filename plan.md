# Plan

What we're doing next and why. Update it as steps finish; delete steps once they're done and recorded elsewhere.

Only open work belongs here, a line or two each. When something is done, move it to `notes/<year>-<month>.md` under its topic, or to the package's `CHANGELOG.md` if it shipped in a release. Matt's product ideas are in `ideas.md`, and how close each site copies is in `tools/capture/QA.md`. Say who decided or suggested each thing, and when: a suggestion stays one until Matt picks it.

## Goals

- **A capture tool anyone can use:** `tools/capture` as a Chrome and Firefox extension, probably public (Matt, 17 Oct 2026). It is published under the name Lofting, which is meant to grow into a broader design-with-AI tool (Matt, 14 Nov 2026).

## 1. Extension and packages

- **Extension 0.3.7 in the stores** (Matt approved it, 28 Dec): live on Firefox. Chrome still showed 0.3.6 on 28 Dec and publishes 0.3.7 once reviewed. Opera's moderators have had 0.3.4 to 0.3.7 waiting since 19 Dec (`tools/capture/extension/store/listing.md`). 0.3.8 is written and waits for Chrome to approve 0.3.7.
- **Store uploads from the release command** (`--upload`): both stores' keys are stored and checked with a read-only call. No real upload has been made with it yet.
- **Library instances** (Matt asked, 14 Nov) wait on Figma, which has had its switch for them (`h2d_link_components`) off since 14 Nov. Linking comes back by itself if the switch does. Also watch for Figma's desktop app refusing our own layers again, as it did that morning for no known reason (`tools/capture/qa/2026-11-14-library-instances.md`).
- **Windows and Linux:** `npx lofting`'s clipboard has never been tried for real on either.

## 2. Bigger bets

Matt chose these from my suggestions, on 19 and 25 Dec 2026.

- **Converter, open (suggested):** a flex item moved with `translate` lands where it would be without it (`tools/capture/qa/2026-12-25-storybook-and-site-builders.md`). `cli/dist` and the extension need rebuilding for 0.3.8 to carry `pages.mjs`'s fix for transformed boxes on later pages (28 Dec).
- **Figma gallery:** open-licence sites as free Figma Community files (Matt chose 200 on 25 Dec; on 28 Dec the lead set quality first: about 100 or fewer, skipping one-page minimal CSS demos). 26 are live: the first 25 with a page each on lofting.dev, and VitePress with a card on `/figma-files/`. `tools/capture/gallery/sites.json` lists 85 sites: 16 more have their cards written and wait only to be published, and the rest wait to be copied (batches 3 to 5). One command copies a site and one publishes it: `cd tools/capture && FIGMA_TAB=<your Figma tab> node gallery/batch.mjs copy <slug>`, then write `gallery/pages/<slug>.json` and `.txt` and run `... publish <slug>` (10.5 minutes apart, Figma's limit). Next (suggested): re-copy the published Bootstrap files (AdminLTE, CoreUI, Tabler, Bootstrap examples) for the carets and select arrows fixed on 28 Dec, and VitePress for its hero glow. A site gets its own page only if it has about 250 words of its own to say (the lead decides).
- **Figma plugin** (swaps a paste's layers for the reader's own library components): built in `tools/figma-plugin/`, and publishing waits on Matt, below.
- **Product Hunt kit** for the plugin's launch as a new product (my suggestion): written, in `tools/figma-plugin/producthunt.md`. Matt posts it once the plugin is published.
- **GitHub Action** (Matthew-odea/lofting-action): 1.1.0 with the drift report is out (28 Dec). Reading a real published Figma library is untested, as that needs a paid plan. Whether the Action stays free is Matt's call later.
- **"Copy to Figma" buttons on docs sites** (Matt, 25 Dec): discussions are open, and a pull request follows only if a maintainer says yes. No replies by 28 Dec on shadcn-ui/ui #13367, mantinedev/mantine #9702, chakra-ui/chakra-ui #11158 and heroui-inc/heroui #7139. daisyUI's creator asked whether it works and was answered on 28 Dec (saadeghi/daisyui #4930); the fix its tabs needed is out in `lofting-button` 0.1.2.

## 3. Site and search

- **Ask Google to index** the pages left over on 26 Dec: `/framer-to-figma/`, `/wix-to-figma/`, `/wordpress-to-figma/`, `/nextjs-to-figma/`, the three Storybook files' pages and the gallery's batch 2 pages.
- **In January, check https://exporttofigma.com/pricing.** Its $29 lifetime price ends on 31 Dec 2026: update the price row and the FAQ on `/export-to-figma-alternative/`.

## Waiting on Matt

On 25 Dec Matt chose none of the items that need him (Edge, publishing the Figma plugin, Show HN and Reddit), so they wait until he picks them up.

- **Is the site's current look the brand?** He chose the icon on 15 Nov 2026; the look was left undecided (`notes/2026-11.md`, "Brand").
- **Cloudflare dashboard** (his personal account): look at the setting that blocks AI crawlers.
- **Publish the Figma plugin:** two-factor sign-in on the Figma account hello@lofting.dev (he approved it on 19 Dec), then Figma's desktop app signed in to it. Steps in `tools/figma-plugin/store.md`.
- **List the GitHub Action on GitHub Marketplace.**
- **Edge Add-ons and the VS Code Marketplace:** both need a Microsoft account for hello@lofting.dev, which stopped at Microsoft's press-and-hold human check.
- **Open VSX:** needs a GitHub sign-in as Matthew-odea.
- **Raycast:** the pull request is a draft (https://github.com/raycast/extensions/pull/35519) until someone runs the extension in Raycast and adds the screenshots and screencast.
- **Show HN and r/FigmaDesign:** need his own account and words. Points to draw on are in `tools/capture/extension/store/launch.md`, "Links and authority".
- **Directories that need his accounts:** Cursor Marketplace, Anthropic's plugin directory (needs a paid Claude plan), LobeHub and Cline (`launch.md`, "AI-built apps", "Needs Matt").
- **Mozilla:** a follow-up on the Recommended Extensions nomination of 17 Dec, from his Gmail, which was signed out in the debug Chrome on 25 Dec.

## Waiting on someone else

- **Pull requests still open on 28 Dec:** react-figma/awesome-figma #41, birobirobiro/awesome-shadcn-ui #869, mui/material-ui #50138 (Related projects) and punkpeye/awesome-mcp-servers #23738.
- **Listings with no answer recorded:** AlternativeTo (since 9 Dec), Toools.design, SaaSHub and Chrome's spotlight form (14 Dec), Sidebar (17 Dec), grok-build.directory and mcp.directory (19 Dec). uneed's free launch slot is 4 Sept 2027.
- **Reddit:** the r/FigmaDesign and r/SideProject posts are held by its spam filter, with no reply from the moderators by 14 Dec.

## Lookalike kits (Matt, 28 Dec 2026): building

- Free, open-source kits that look like well-known sites, with reference screens and a sample to copy from, for AI tools. Matt wants near-identical, and hundreds.
- Researched and tested 28 Dec. Blind judges, a page of charts "like Clay", out of 10 for looking like Clay: no help 3, the popular written guide 2, Open Design's Clay kit 3, our trial parts 7, real screens 7.5. A cheaper AI: no help 2, screens 4.5, trial parts 6. One page each, so a strong hint, not proof.
- Nobody found with real screens, near-identical parts and a sample page, free, for many companies. Open Design (https://github.com/nexu-io/open-design) is nearest, but its Clay parts don't look like Clay.
- Matt, 28 Dec, later: "make them deeper", "super useful for an agent", with design systems and key assets. Being built in `~/development/lookalike-kits` (its `FORMAT.md` says what a kit holds): Clay and Apple first. Not public until Matt has seen it.
- Suggested, not decided: ten kits that pass a blind test, plus a command that makes a kit from any address, rather than hundreds kept up by hand (2 of 5 sites checked changed their look in 2026). In its own repo, with our own code and no logos or paid fonts.

## Suggested, not decided

- **Direction: keep a team's Figma and its live product the same** (28 Dec, answering Matt's question about Anima). Plain copying is turning into a built-in: Figma's own code to canvas is on every plan, but "as flat layers, without a connection to your libraries" (https://developers.figma.com/docs/figma-mcp-server/code-to-canvas/). In order: publish the plugin that swaps in the reader's components; update an earlier copy in place and show what changed; then the drift report across a whole product, the likeliest thing to charge for. Not an app builder like Anima (from $20 a seat, against Lovable, v0 and Bolt), nor another DESIGN.md extractor (over a dozen exist). Untested: nobody has asked us for drift reports, so first a page for teams on lofting.dev with a real example, and five teams asked.
- **Measuring** (28 Dec): most of it was built that day (`site/CLAUDE.md`). Left: the extension saying whether a copy is a reader's first, which `/count` already takes.
- **More search pages** (25 Dec): whole site to Figma, logged-in page to Figma, UI audit in Figma; comparisons with Figma's code-to-canvas capture, Wireframeit and Weblify.
- **A 9:16 cut of the launch film** (28 Nov), if Shorts or Reels are wanted.

## Not chosen

Matt passed on these: r/webdev (12 Dec), Safari ($99 a year, 19 Dec), and on 25 Dec copying online without an install, a public copy API and a written plan for a paid teams tier.
