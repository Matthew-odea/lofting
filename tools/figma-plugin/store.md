# Figma Community listing

Drafted 19 Dec 2026, for the `Lofting` profile (hello@lofting.dev). Not published: see "Publishing" below.

## Publishing

Figma's help page (https://help.figma.com/hc/en-us/articles/360042293394-Publish-plugins-to-the-Figma-Community, read
19 Dec 2026): "Requires the Figma desktop app for macOS or Windows", "You can only submit plugins from the Figma desktop
app", and before publishing, "Enable two-factor authentication". Starter plans can publish. On 19 Dec 2026 the Lofting
account had two-factor sign-in off (`two_factor_enabled: false` in its session). So it needs, in order:

1. Two-factor sign-in on the Figma account hello@lofting.dev (Figma account settings). If it is an authenticator app,
   keep the secret in the login keychain next to "Figma: hello@lofting.dev (Lofting)".
2. Figma's desktop app signed in as hello@lofting.dev (it is installed; it can hold a second account).
3. Plugins, Development, Import plugin from manifest: `tools/figma-plugin/manifest.json`. Figma assigns the plugin's
   `id`; commit the manifest with it, as later updates publish to that id.
4. Plugins, Manage plugins, the plugin's menu, Publish, and fill in the fields below. Publish as the Lofting profile,
   to Community. Figma reviews it and emails the result; their page gives no time.

Forum posts from 2026 report a "We detected a change to your account details" block on publishing right after turning
on two-factor sign-in, cleared by support@figma.com (for example
https://forum.figma.com/report-a-problem-6/unable-to-publish-new-plugin-after-enable-two-factor-authentication-2fa-48384).

## Fields

- **Name:** Lofting Library Swap
- **Tagline:** Turn a pasted web page's layers into instances of your own components
- **Category:** Design tools
- **Icon:** `store/icon.png` (128x128, the same as `site/icon.png`)
- **Thumbnail (cover):** `store/cover.png` (1920x1080), from the real test in `README.md`: the same button as pasted and
  after the swap, with its layer.
- **Carousel:** `../producthunt/2-properties.png`, `../producthunt/3-whole-page.png` and
  `../producthunt/4-material-3.png` (1270x760).
- **Support contact:** https://lofting.dev
- **Network access:** none (the manifest says `["none"]`).
- **Tags (suggested):** html to figma, design system, components, instances, library, web to figma, mui, shadcn,
  bootstrap, ant design

**Description:**

> Lofting copies a web page into Figma as layers, and names each layer after the component it came from, like
> "Button / contained / sizeSmall". This plugin turns those layers into instances of your own library's components.
>
> Select a pasted frame, or nothing for the whole page, and choose a library. Each layer named after a component in it
> becomes an instance in the same place, with the variant its name describes, its text as the label, and its icons
> switched on where the page had them. Anything it can't match stays as it was, and the plugin lists what that was.
> One undo puts the lot back.
>
> To use a team library, open the library file once and choose "Remember this file as a library". After that it shows
> up in any file. Only published components can come in from another file. Components in the same file work without
> remembering.
>
> It works with pages built with MUI, shadcn/ui, Ant Design, Bootstrap, Mantine and Chakra, the libraries Lofting
> recognises. It sends nothing anywhere and needs no account. Get Lofting for Chrome and Firefox at https://lofting.dev.
>
> The pictures show MUI's free Figma kit, "Material UI for Figma (and MUI X)" by MUI, and Google's "Material 3 Design
> Kit", both under CC BY 4.0.
