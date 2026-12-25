# lofting-button

A "Copy to Figma" button for docs sites. Put it beside an example, and a reader who clicks it can paste that example into Figma as editable layers. They don't need an extension or a Figma plugin. It uses the converter from [Lofting](https://lofting.dev), the free Chrome and Firefox extension.

Live demo: https://lofting.dev/copy-to-figma-button/

## Install

```html
<script src="https://lofting.dev/button.js" defer></script>
<div id="signup-card">…</div>
<lofting-copy for="signup-card"></lofting-copy>
```

Or from npm: `npm install lofting-button`, then `import 'lofting-button'` once.

`for` takes an id or any CSS selector. Without it, the button copies the element just before it. `name` names the Figma frame (the page's title otherwise). Text inside the element replaces the label.

## React

```jsx
import 'lofting-button';

export function Example({ id, children }) {
  return (
    <>
      <div id={id}>{children}</div>
      <lofting-copy for={id} name="Sign-up card"></lofting-copy>
    </>
  );
}
```

Vue, Svelte, Astro and plain HTML use the same element.

## Styling

The button is an outlined button in the page's font and text colour. Set any of these on `lofting-copy` to change it: `--lofting-color`, `--lofting-background`, `--lofting-hover-background`, `--lofting-border`, `--lofting-radius`, `--lofting-padding`, `--lofting-font-size`, `--lofting-focus`. For anything else, style `lofting-copy::part(button)` and `lofting-copy::part(status)`.

## How it works

The button script is about 6 KB. The first click loads the converter (`button-converter.js`, about 620 KB, 200 KB compressed) from beside the button's own file. Bundlers that support `new URL('./file', import.meta.url)` (webpack 5 and Vite's production build document it) should copy it into your build. Where one doesn't, such as Vite's dev server, the button loads the same version's converter from lofting.dev instead.

The converter changes the page it reads, so it reads a hidden copy instead: the page's styles, the example's parent elements and the example itself at the size it's drawn. It writes Figma's own page-capture format to the clipboard within the click. If the browser won't wait for it, the button says "Ready. Click again to copy." and the next click writes it.

Not yet handled: text typed into input fields (Figma shows the field empty), pictures from another site that doesn't allow cross-origin reads, and fonts added by a script rather than by CSS. Tested in Chrome. A Content-Security-Policy has to allow the button's script.

## Privacy

It all happens in the reader's browser. The button fetches the converter and the files the page already uses (its stylesheets, fonts and pictures), and puts the copy on the clipboard. It sends nothing to Lofting and counts nothing. The one request it can make to lofting.dev is for the converter itself, when your build left it out.

## Build

`node build.mjs` (from this folder, after `npm install` in `../capture`) writes `dist/` and copies the script tag's files into `../../site/`. `demo.html` is a test page: serve this folder and open it.

MIT licensed. The converter bundles open-source code listed, with licences, in `dist/button-licenses.txt`.
