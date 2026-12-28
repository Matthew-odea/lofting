# Lofting: privacy policy

Last updated 25 December 2026.

Lofting is a browser extension, for Chrome and Firefox, that copies the page you're on to your clipboard as Figma layers.

**What it reads.** When you click its button, it reads the page in that tab: its text, layout, styles, pictures and
fonts. To do that it fetches the page's own stylesheets, fonts and pictures again, from the same addresses the page
loaded them from, and reads some pictures from your browser's cache. It reads nothing from any other tab, and nothing
until you click.

**The whole site, if you choose it.** "Copy the whole site", in the button's right-click menu or offered after you copy
a second page from one site, first asks your permission to open that site's pages. Once you allow it, it reads the
site's list of pages (its sitemap, which the site's robots.txt can say is kept on another address) or the links on the
page you're on, and downloads each of those pages' HTML, as your browser would, to show you a small preview of each,
drawn without running the page's scripts or the frames it embeds. A preview loads the styles, fonts and pictures that
page uses, as your browser would when showing it, and those can come from other sites. Then it opens the pages you
pick, one after another in the same tab, reads each as above, and takes the tab back to the page you were on. You can
remove that permission in the extension's settings.

**Where it goes.** Only to your clipboard. Nothing from the page is sent to its developer. The only things from it
sent anywhere else are the component names and font names described below.

**Anonymous counts.** After each capture, the extension sends lofting.dev one count: whether the capture worked or what
kind of error stopped it, how long it took, the extension's version and browser (Chrome or Firefox), and for the whole
site how many pages it copied. When it worked, the count also has how many layers it made and which UI libraries it
recognised (such as MUI); for one page, also how many components it recognised, how many pasted as your library's,
whether a Figma library was found or linked, whether the Mac helper is installed, and how many notes about the copy's
limits it showed you. It never sends the page's address, its title, anything on it or the library's name, nor anything
that tells one person from another. lofting.dev keeps each count with the day it arrived, not the address it came from. It uses that address
only to refuse more than 60 counts a minute from one place, and doesn't store it.
Turn the counts off in the extension's options. In Firefox they are Firefox's own "technical and interaction data"
choice, which you can turn off when you install the extension or later in its permissions.

**Your Figma libraries.** Only when the page has components from a UI library it recognises (MUI, Ant Design, Bootstrap,
Mantine, shadcn/ui, Chakra), it asks figma.com, as you, signed in in this browser, whether Figma's setting for pasting
components as library instances is on for you, which of your Figma libraries has components of those names ("Button",
"Chip"), and reads those components' variants. It sends Figma those names and
nothing else from the page, and keeps what it read of each component in the browser's local storage, so it reads it
once.

**A Figma library you link, if you choose one.** In the options you can give it a link to a Figma library file and a Figma
access token. It uses the token once, to read that file's component names and properties from Figma's API
(api.figma.com), and doesn't keep the token. It keeps the list of components in the browser's local storage until you
choose "Stop using it".

**What it keeps.** Besides a chosen library's component list, and your choice if you turn the counts off: while a capture is running, it notes the tab's number in the browser's session storage, so it can tell
you if the capture stopped part way. That note is deleted when the capture ends, and the browser clears it when it
closes. It also counts, in the same session storage, how many copies you've made from each site, by the site's name
alone (example.com), so that after a second copy from one site it can offer to copy the whole site; the browser clears
that when it closes too. In local storage it counts the pages you've copied, up to three, so that once, after the
third, it can ask you to rate it in the store. That pop-up links to Lofting's reviews on chromewebstore.google.com or
addons.mozilla.org, which open only if you click the link. Nothing else is stored.

**Your clipboard.** The copy replaces what was on your clipboard, as any copy does.

**The helper for Mac, if you install it.** The options page offers a small helper program you can install yourself. After
a capture it removes, from that copy on your clipboard, the note Chrome adds saying which page the copy came from, so
Figma's desktop app accepts your library's components. It runs only when the extension asks it to, reads nothing else,
keeps nothing and sends nothing anywhere. Run its installer with `--remove` to take it off.

**Fonts, with the helper and a library.** When the helper is installed and your library's components can go into the
copy, the extension builds the layers itself, and for that it downloads the fonts the page's text uses from Fontsource,
a free copy of Google Fonts, at cdn.jsdelivr.net. It asks for each font by its family name and weight ("Roboto", 700),
and sends nothing else from the page.

**The command line and MCP server.** Lofting also comes as `npx lofting`, a command line and MCP server for AI tools. It
opens the page you name, or that site's pages with `--site`, in Chrome on your computer, and the copy stays there. After
each copy it sends lofting.dev one anonymous count, like the extension's: whether the copy worked or what kind of error
stopped it, how long it took, Lofting's version, whether it ran from the command line or as an MCP server, and for the
whole site how many pages it copied; when it worked, also how many layers it made, how many kinds of component and
which UI libraries it recognised, and how many notes about the copy's limits it gave. It never sends the page's address, its title or
anything on it, and nothing that tells one person from another. lofting.dev keeps and limits these counts as it does
the extension's, and doesn't store the address they came from. Turn the counts off with `--no-count`, or by setting `LOFTING_NO_COUNT=1` or `DO_NOT_TRACK=1`.

**The Copy to Figma button.** Some websites, lofting.dev among them, put a "Copy to Figma" button beside an example. It
does nothing until you click it. Then, in your browser, it loads Lofting's converter (from that website, or from
lofting.dev if the website doesn't serve it), reads the example as the extension reads a page, fetching the website's
own stylesheets, fonts and pictures again from the addresses it loaded them from, and puts the copy on your clipboard.
Nothing from the example goes to Lofting or anywhere else, and the button sends no counts. The website's own privacy
policy covers the rest of that website.

**This website.** lofting.dev keeps its own count of visits. For each page you open, it keeps the page's address on this
site, the name of the site that linked you here (this one, if you came from another of its pages) or the source and
campaign named in the link, your country, whether you're on a computer, a phone or a tablet, and the day, without the
time. If you click a link to Lofting in Chrome's or Firefox's store, on npm or on GitHub, or to a file on Figma Community,
or if you copy a command or press the Copy to Figma button, it keeps the same details and which of those it was. It sets no cookies, stores nothing in your browser and gives
you no identifier, so it can't tell whether two visits were by the same person. Your IP address is used to look up the
country and to refuse more than 60 of these counts a minute from one place, and isn't stored. If your browser sends Do Not
Track or Global Privacy Control, none of this is kept. When a search engine or an AI tool fetches a page, the site keeps
that tool's name, the page and the day. Links to the stores name the page they're on, so the stores can report how many
people came from each page.

**Other services on this website.** lofting.dev also counts visits with Cloudflare Web Analytics, which sets no cookies
and doesn't follow you to other sites. Its home page, and the pages about Lovable, v0, Bolt and html.to.design, each have a short film from YouTube. A
page loads nothing from YouTube until you press play; then the film plays from youtube-nocookie.com, YouTube's privacy-enhanced mode, and YouTube's own privacy policy
applies to it.

Lofting is not affiliated with Figma.

**Contact.** Questions: hello@lofting.dev
