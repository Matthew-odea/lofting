# Lofting for VS Code and Cursor

Copy a web page, or the app you're building on localhost, into Figma as editable layers: frames, text you can edit,
pictures and icons, with layers named after the page's UI components (MUI, shadcn/ui and others). Then paste into Figma
with Cmd+V (Ctrl+V on Windows and Linux).

## Commands

Open the Command Palette (Cmd+Shift+P, or Ctrl+Shift+P) and type "Lofting":

- **Lofting: Copy URL to Figma** asks for an address and copies that page. It offers your workspace's dev server when
  one is running (found from the ports in `package.json`'s scripts), else the last address you copied.
- **Lofting: Copy Whole Site** finds the site's pages from its sitemap, or from its links, and copies one page of each
  kind (10 unless you say otherwise), side by side in one paste.

A notification shows progress, and the result when it's on your clipboard.

## Needs

[Google Chrome](https://www.google.com/chrome/). Lofting opens the page in it, out of sight. Nothing else: Lofting comes
with the extension and runs on the editor's own Node.js, so it works offline (for pages on localhost).

## What it can't do

- Pages behind a login: its browser isn't signed in to anything. Use the Lofting browser extension for those
  ([Chrome](https://chromewebstore.google.com/detail/bmjakekghfkgkamicoldfpnbkopfdfli),
  [Firefox](https://addons.mozilla.org/en-US/firefox/addon/lofting/)).
- Animations: it copies one moment.
- On a remote workspace (SSH, WSL, containers) it runs on your own computer, so it can't reach the remote's localhost
  unless the port is forwarded.

## Privacy

The copy stays on your computer. After each copy, Lofting sends lofting.dev one anonymous count (whether it worked, how
many layers and pages, which UI libraries it recognised, how long it took), never the page's address or anything on
it. It sends none when the editor's telemetry is off (`telemetry.telemetryLevel`). The full policy:
[lofting.dev/privacy](https://lofting.dev/privacy/).

Lofting is MIT licensed, and not affiliated with Figma. More at [lofting.dev](https://lofting.dev); the code is on
[GitHub](https://github.com/Matthew-odea/lofting).
