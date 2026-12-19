# Lofting for Storybook

Copy Storybook stories into Figma as editable layers: frames, text you can edit, pictures and icons, with layers named
after the UI components in the story (MUI, shadcn/ui, Ant Design, Bootstrap, Mantine and Chakra).

It adds two buttons to Storybook's toolbar:

- **Copy to Figma** copies the story on screen, with any controls you've changed.
- **Copy all stories** copies every story of that component as one paste, a frame for each, named
  `<Component> / <Story>`.

Then paste into Figma with Cmd+V (Ctrl+V on Windows and Linux). No Figma plugin or account needed.

This is part of Lofting, which is also a browser extension and a command line. See
[lofting.dev/storybook-to-figma](https://lofting.dev/storybook-to-figma/). The code is on
[GitHub](https://github.com/Matthew-odea/lofting).

## Install

```sh
npm install --save-dev lofting-storybook
```

Then add it to `.storybook/main.js` (or `main.ts`):

```js
export default {
  addons: ['lofting-storybook'],
};
```

Works with Storybook 10.1 and later. It copies what the browser draws, so it should not depend on the framework. Tested
with React stories on Storybook 10.6 and 11.0.

## How it works

Each story is opened again out of sight, at the size of your preview, and copied from there, so the story on screen is
left alone. The copy is the format Figma's own page capture writes, which Figma pastes as layers. Only the story's
root (`#storybook-root`) is copied, not the empty space around it.

The addon sends nothing anywhere and counts nothing: the copy goes straight to your clipboard.

## Limits

- Stories from a composed Storybook (`refs`) aren't copied.
- A story's controls carry into the copy only when Storybook can put them in the address (plain values).
- Copying many stories takes a second or two each. Keep the tab in front until the button says it's copied, or the
  browser may refuse the clipboard.

## Licence

MIT. It bundles [fontkit](https://github.com/foliojs/fontkit) and the code it uses; their licences are in
`dist/THIRD-PARTY-LICENSES.txt`.
