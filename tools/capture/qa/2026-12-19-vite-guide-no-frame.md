# vite.dev's guide pasted no frame at all (19 Dec 2026, fixed)

Moved word for word from `tools/capture/QA.md` on 28 Dec 2026; "above" and "below" are as they stood there, and its other sections are the files beside this one.

The extension's copy of https://vite.dev/guide/ at 1440 wide made no frame in Figma, with no message. Cutting the snapshot down found one picture to blame: a sponsor logo from images.opencollective.com, which the page can't read and which had dropped out of the browser's cache, so the extension fetched it again through the debugger (`again()` in `extension/worker.js`). The debugger hands the file back in chunks, each base64-encoded on its own. Joining them as text left padding mid-string (`…RK5CYA==gg==`), and Figma rejects the whole paste over one picture that isn't strict base64.

The chunks are now decoded and joined as bytes. With that one picture's bytes fixed, the same snapshot pasted as a 1440x6464 frame, and so did a fresh copy from the `lofting` CLI, which fetches such pictures another way. `check-native.mjs` now reads a PNG from another site that's missing from the cache, in 40-byte chunks, and fails on any asset that isn't strict base64.

Left as it is: the debugger's re-fetch obeys the page's `connect-src`, so on a page whose CSP doesn't allow the picture's site, a picture gone from the cache is still left out (the copy says so).
