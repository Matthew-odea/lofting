# Lofting Library Swap, a Figma plugin

Swaps the layers in a Lofting paste that are named after a UI library's components ("Button / contained / sizeSmall",
"Checkbox / colorPrimary") for instances of the same components from a Figma library. Each instance goes where the
layer was, at its size, with the variant its name describes, the layer's text as its label, and its start or end icon
switched on where the page had one. Anything without a match stays as it is. One undo puts a whole run back.

Figma used to do this itself on paste (the `h2d_link_components` flag, see
`../capture/qa/2026-11-14-library-instances.md`), until it switched that off on 14 Nov 2026.

## Files

- `manifest.json`, `code.js`, `ui.html`: the plugin, plain JS with no build step. `id` in the manifest is empty
  until Figma assigns one (when importing in the desktop app or at publishing).
- `test.mjs`: `node tools/figma-plugin/test.mjs` checks the matching (names, words, variants) and that its list of
  words that mean the same matches `../capture/components.mjs`.
- `store.md` and `store/`: the Figma Community listing. `producthunt.md` and `producthunt/`: a Product Hunt kit.

## Trying it

Figma's docs: "Plugin development and testing requires the Figma desktop app"
(https://developers.figma.com/docs/plugins/plugin-quickstart-guide/). In the desktop app: Plugins, Development,
Import plugin from manifest, and pick `manifest.json`. Then:

1. Open your library file and choose **Remember this file as a library**.
2. Open a file with a Lofting paste, select the pasted frame (or nothing, for the whole page), choose the library and
   **Swap to instances**. "This file" uses the file's own components, which needs no remembering.

## How it gets at the library's components

Checked against Figma's plugin and REST docs on 19 Dec 2026.

- `figma.teamLibrary` has only `getAvailableLibraryVariableCollectionsAsync` and `getVariablesInLibraryCollectionAsync`:
  variables, no components (https://developers.figma.com/docs/plugins/api/figma-teamlibrary/).
- `figma.importComponentByKeyAsync(key)` "loads a component node from the team library" and is rejected "if there is
  no published component with that key". Nothing in the plugin API lists a library's components, so a plugin needs
  the keys from somewhere (https://developers.figma.com/docs/plugins/api/figma/).
- The REST API lists them (`GET /v1/files/:key/components` and `/component_sets` with the `library_content:read` scope,
  `GET /v1/teams/:id/components` with `team_library_content:read`;
  https://developers.figma.com/docs/rest-api/component-endpoints/). That means every designer making a personal
  access token, pasting it into the plugin, and the plugin asking for network access to api.figma.com.
- Instances already in the file carry their main component's key, but only for components someone already used.

The plugin takes a smaller path: in the library file itself, every component's key and variant properties are right
there (`ComponentNode.key`, `variantProperties`). **Remember** reads them once and keeps them in `figma.clientStorage`,
which is kept per plugin on the designer's machine (5 MB; https://developers.figma.com/docs/plugins/api/figma-clientStorage/).
In any other file the swap brings each variant in with `importComponentByKeyAsync`. No token, no network access
(`allowedDomains: ["none"]`), and it works for any library the designer can open. The costs: remember the library again
after it gains components, and only published components can be brought into another file. That clientStorage is shared
across files is my reading of the docs (it is tied to the plugin and the machine, not a file); it hasn't been tried in
the desktop app yet.

## What swaps

A layer is swapped when its name's first part matches a library component's name ("Button" matches `<Button>`,
`Button` and `Inputs/Button`) and an instance can carry everything in it: no other component inside, no picture, and
one line of text at most. An icon on its own (an IconButton) is left, since the instance would show the library's icon,
not the page's; a checkbox, radio or switch is swapped, since its icon is the control. The variant is the one whose
property values the name's words say most ("sizeSmall" and "sm" both pick Size=Small), at its resting state. These rules
follow the extension's own (`fromLibrary` and `leaf` in `../capture/snapshot.mjs`). A library component bigger than the
layer both ways keeps its own size, centred: MUI's 16px checkbox is 38px in MUI's kit, and squeezed it is cut off.

## The tests, 19 Dec 2026

Run in the debug Chrome, signed in as hello@lofting.dev, by evaluating `code.js` in a Figma tab, where the plugin API is
the page's `figma` global. MUI's dashboard template (https://mui.com/material-ui/getting-started/templates/dashboard/)
was copied with the CLI (`tools/capture/cli/dist/lofting.mjs`, 1,171 layers) and pasted into a draft copy of MUI's free
Figma kit, "Material UI for Figma (and MUI X)" (https://www.figma.com/community/file/912837788133317724, CC BY 4.0),
which has 26 components; the library was "This file".

- 25 layers swapped in 0.4 s: all 4 buttons (Size=Small, Color=Primary, Variant=Contained, Outlined and Text as on the
  page, labels and end and start icons carried over) and all 21 checkboxes.
- 14 IconButtons and an avatar's icon left as icons, 1 avatar with a photo and 1 Toolbar holding other components left.
- 28 kinds of component not in that kit left as they were (Chip 25, Card 9, Stack 12, Box 12 and others): the free kit
  has no Chip or Card. A full library would swap more.
- One `figma.triggerUndo()` after a run took all 25 swaps back.

A library from another file, by key: in a second draft, Figma's Community copy of Google's "Material 3 Design Kit"
(https://www.figma.com/community/file/1035203688168086460, CC BY 4.0, already enabled in the draft) stood in for a team
library. Its matching sets' variant keys and properties were gathered by importing each set by key (what Remember reads
directly when run in the library file), and the swap brought each variant in with `importComponentByKeyAsync`.

- 4 layers swapped in 0.3 s: all 4 buttons, as Material 3's Button (Size=Small) with the page's labels. Material 3 names
  its checkbox "Checkboxes" and its chip "Chips", so those didn't match; 14 IconButtons were left as icons.
- Material 3 buttons are bigger than MUI's small ones (48px tall), so they kept their own size, centred.
- Imports from Apple's libraries in that draft never answered: Figma was waiting on Apple's licence prompt, which was
  declined.

Not tried: the plugin running in Figma's desktop app (its window, messages and `figma.clientStorage`), and Remember run
inside a library file followed by a swap in another file. Plugins run only in the desktop app, which wasn't driven.
