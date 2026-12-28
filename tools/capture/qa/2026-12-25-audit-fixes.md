# Audit fixes (25 Dec 2026)

Moved word for word from `tools/capture/QA.md` on 28 Dec 2026; "above" and "below" are as they stood there, and its other sections are the files beside this one.

Faults an audit of the extension and converter found, each fixed, with the check that covers it:

- **Firefox, a second click on a copied tab** said Firefox doesn't let extensions capture the page. The click reloads the tab and retries, and Firefox's activeTab lasts one page load, so the retry was refused. It now says the tab was captured already and to reload it. `check-firefox.mjs` now also runs the package as shipped (no `<all_urls>`) and clicks its toolbar button twice through the button's own handler (`triggerAction`, from Firefox's window, with `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS`); `check-states.mjs` does the same in Chrome through DevTools' `Extensions.triggerAction`, where the second click copies afresh. The Firefox case failed before the fix.
- **A picture that's missing or never finishes** went in as its 404 page, or (a live MJPEG stream) held the copy until it timed out with the page rewritten. Every fetch of a page's file now gives up after 15 s or on a non-ok answer, and the picture is left out and counted in the copy's note (`check-native.mjs`'s missing picture, which failed before).
- **"Copy part of the page"** reported the whole page's layers and components, and ↑ up to `<html>` failed with "isn't drawn on the page". The part is counted alone, and ↑ stops at the body, which copies the whole page (`check-states.mjs`).
- **A sitemap address with a lone %** (`/sale-50%-off`) failed the whole site; 100,000 addresses took 58 s to dedupe. The address is skipped, and a Set dedupes (`check-site.mjs`).
- figma.com was asked on every capture; it's now asked only when the page has a UI library's components. The chooser's previews drop frames, embeds and objects. The policy lists every count field, says previews load other sites' files, and the rate limit on counts.
- Smaller: Ctrl+V off a Mac; the whole-site offer no longer says "2 pages" after one page copied twice; the Mac helper registers with Arc, Edge, Brave and Vivaldi and fails when it finds no browser; `refresh.mjs` takes a set by path; `site.mjs` needs more than one sitemap address, as the extension does; `diff.py` flags heights more than 2% apart, since it compares only the overlap.
