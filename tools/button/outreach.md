# Offering the Copy to Figma button to docs sites

Drafts for Matt. Nothing here has been sent or opened. Both projects are MIT licensed (checked with `gh api` on 19 Dec 2026), and neither had an open issue or pull request about copying examples into Figma.

Before sending either: publish `lofting-button` to npm, deploy lofting.dev so https://lofting.dev/copy-to-figma-button/ is live, and try the button inside a Next.js build, since both sites are Next.js and the button hasn't been tested in a bundler yet.

## shadcn/ui

Their CONTRIBUTING.md asks for a GitHub discussion before a new feature, so this is a discussion first, then the same text as the pull request.

Where it goes: the component preview card (`apps/v4/components/component-preview-tabs.tsx`, the `data-slot="component-preview"` box), in the corner of the preview pane, the way blocks already get "Open in v0" (`apps/v4/components/open-in-v0-button.tsx`, used in `block-viewer.tsx`).

> **Title:** docs: add "Copy to Figma" to component previews
>
> - Adds a small "Copy to Figma" button to each component preview, beside the existing preview controls.
> - A click copies that preview, in the current style and theme, to the clipboard as Figma layers; pasting in Figma gives editable frames and text.
> - Readers install nothing. The button is `lofting-button` (MIT, about 6 KB), a custom element; its converter loads on the first click.
> - Nothing leaves the reader's browser: no requests to a third party, no analytics.
> - Live demo: https://lofting.dev/copy-to-figma-button/
> - Today designers get shadcn/ui into Figma through a third-party kit or by hand; this copies the exact preview they're looking at.

## Mantine

Where it goes: Mantine's demo frame, `packages/@mantinex/demo` (`DemoArea` holds the live example, `DemoCode` the code toggle under it), so every demo on mantine.dev gets it at once.

> **Title:** [@mantinex/demo] Add "Copy to Figma" button to demos
>
> - Adds a "Copy to Figma" button to `DemoArea`, so each demo on mantine.dev can be pasted into Figma as editable layers.
> - Copies only the demo, at its rendered size, in the current colour scheme.
> - Uses `lofting-button` (MIT, about 6 KB custom element); the converter loads on first click and runs in the reader's browser.
> - Sends nothing anywhere and adds no tracking. Off by default behind a `withFigmaCopy` prop, if you'd rather opt pages in.
> - Live demo: https://lofting.dev/copy-to-figma-button/

The `withFigmaCopy` prop is a suggestion, to make the change easy to accept; drop that bullet if Matt would rather offer it on by default.
