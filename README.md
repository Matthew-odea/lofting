# Lofting

Lofting copies a web page into Figma as layers you can edit. Click its button on any page, then paste into Figma. Text stays text, and images and icons come with it, so you can change the design rather than trace over a screenshot.

It's free and open source, with no account and no limit. It works in Chrome and Firefox, and from the command line.

| The page in Chrome | Pasted into Figma |
| --- | --- |
| ![shadcn/ui's dashboard example in the browser](site/img/copy-website-to-figma-shadcn-page.jpg) | ![The same dashboard after pasting it into Figma with Lofting](site/img/copy-website-to-figma-shadcn-figma.jpg) |

## Install

- [Add to Chrome](https://chromewebstore.google.com/detail/bmjakekghfkgkamicoldfpnbkopfdfli)
- [Add to Firefox](https://addons.mozilla.org/en-US/firefox/addon/lofting/)
- Command line: `npx lofting <url>` (needs Node 20 or later and Chrome)

## How to use it

1. Open the page you want to copy. Pages you're logged in to and sites on localhost work too.
2. Click the Lofting button, or press Alt+Shift+L, and wait for the tick.
3. In Figma, press Cmd+V (Ctrl+V on Windows).

Right-click the button for more:

- **Copy part of the page:** click a card, a form or a section, and only that is copied.
- **Copy the whole site:** Lofting finds the site's pages, shows one of each kind, and pastes the ones you pick side by side.
- **Copy at another width** (Chrome only): phone, tablet, laptop or desktop, or phone, tablet and desktop together in one paste.
- **Copy in light or dark mode** (Chrome only).

If the site is built with MUI, shadcn/ui, Ant Design, Bootstrap, Mantine or Chakra, each layer is named after its component, such as "Button / contained". If your Figma library has components with the same names, the paste uses yours.

## From the command line or an AI tool

```bash
npx lofting https://example.com          # copy one page to the clipboard
npx lofting https://example.com --site   # copy the whole site
npx lofting mcp                          # an MCP server for Claude, Cursor and others
```

More in the [command line's README](tools/capture/cli/README.md).

## What it can't do

- There's no Safari version.
- In Firefox, a panel that scrolls inside the page is cut off where it ends on screen, and other widths and dark mode need Chrome.
- Fonts Figma doesn't have are drawn in a stand-in font. Animations paste as one frozen frame.
- Chrome and Firefox don't let extensions run on some pages, such as their own stores and settings.

The full list, with how close each tested site comes out, is in [tools/capture/QA.md](tools/capture/QA.md).

## Privacy

The copy is made in your browser and goes only to your clipboard. The extension sends one anonymous count per copy, with nothing from the page, and you can turn it off. The command line sends nothing. Details: https://lofting.dev/privacy/

## Working on the code

You need Node (tested on 23.10).

```bash
cd tools/capture
npm ci && npx playwright install chromium

node extension/build.mjs                      # then load tools/capture/extension unpacked in chrome://extensions
node capture.mjs https://example.com example  # one page, saved to out/example.html and .png
node copy.mjs out/example.html                # onto the clipboard, ready to paste into Figma (macOS)
```

Where things are:

- `tools/capture/page.mjs` is the converter that runs in the page. The extension, the command line and the scripts all share it.
- `tools/capture/extension/` is the Chrome and Firefox extension, and `tools/capture/cli/` is the npm package.
- `site/` is https://lofting.dev.
- `CLAUDE.md` is the detailed map of the repo, and `plan.md` is what's being worked on next.

## Licence

MIT. See [LICENSE](LICENSE). Lofting isn't affiliated with Figma.
