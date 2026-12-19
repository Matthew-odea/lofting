# Product Hunt kit: the Figma plugin

Drafted 19 Dec 2026, for Matt to post. Launching the plugin as its own product, after Lofting's own launch on
8 Dec 2026, is a suggestion, not decided. It needs the plugin live on Figma Community first (`store.md`), since the
link goes there. Rules as recorded in `../capture/extension/store/launch.md` ("Product Hunt", read 28 Nov 2026):
name up to 40 characters, tagline up to 60, description up to 500, gallery images 1270x760 suggested, up to 3 launch
tags, ask for feedback, never for upvotes.

- **Name (20):** Lofting Library Swap
- **Tagline (52):** Turn pasted web pages into your library's components
- **Link:** the plugin's Figma Community page, once published.
- **Logo:** `../capture/extension/store/logo-240.png` (240x240).
- **Gallery:** `producthunt/1-before-after.png`, `producthunt/2-properties.png`, `producthunt/3-whole-page.png`,
  `producthunt/4-material-3.png` (1270x760, from the real tests in `README.md`). They show MUI's free Figma kit and
  Google's Material 3 Design Kit (both CC BY 4.0); say so in the first comment.
- **Launch tags (suggested):** Design Tools, plus whatever Product Hunt offers for Figma plugins (it had no Figma tag
  when Lofting launched).
- **Pricing:** Free.

**Description (445):**

> A free Figma plugin that goes with Lofting, the extension that copies web pages into Figma. Lofting names each
> pasted layer after its component, like "Button / contained / sizeSmall". The plugin swaps those layers for instances
> of your own library's components, with the right variant, the page's text as the label, and icons where the page
> had them. Anything without a match stays as it was. One undo puts it all back. Nothing is sent anywhere.

## First comment: points for Matt to write up

- Why: pasting a real page into Figma gives you plain layers, and a designer then rebuilds them from the team's
  library by hand. Lofting already knew which component each layer was; this finishes the job.
- Figma's own paste did this for a day: on 13 Nov 2026 tagged pastes came in as library instances, and on 14 Nov
  Figma's switch for it (`h2d_link_components`) was off. A plugin doesn't depend on that switch.
- How it finds your library without a token: open the library file once and press "Remember"; it keeps the component
  keys on your computer, and any file can then bring those components in.
- What it matches: component name, then the variant from the words in the layer name (size, colour, variant), the
  label text, start and end icons. Leaves anything holding other components, pictures or several lines of text.
- Real numbers: on MUI's dashboard template, against MUI's free Figma kit, 25 layers swapped (4 buttons, 21
  checkboxes). The free kit has no Chip or Card, so those stayed layers; a full team library would cover more. Against
  Material 3's published kit, from another file, the 4 buttons swapped to Material 3 buttons with their labels.
- Libraries Lofting recognises: MUI, shadcn/ui, Ant Design, Bootstrap, Mantine, Chakra.
- Credit: the pictures use "Material UI for Figma (and MUI X)" by MUI and Google's "Material 3 Design Kit", both
  CC BY 4.0.
- Ask: which library and which components people want matched next, and where a swap came out wrong.
