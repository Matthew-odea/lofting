# A confirm opened from a side sheet drew at the sheet's foot (15 Nov 2026, fixed)

Moved word for word from `tools/capture/QA.md` on 28 Dec 2026; "above" and "below" are as they stood there, and its other sections are the files beside this one.

A confirm dialog opened from a side panel pasted at 1000, 648, the panel's lower corner, with no dim behind it; the page has it centred (diff.py mean 20.4). Both are modal `<dialog>`s, the confirm inside the panel. `liftDialogs` moved the panel to the body first, which took the confirm out of the browser's top layer, and only then measured the confirm. It now measures every dialog, and reads its `::backdrop`, before moving any. Recaptured, the frame's mean is 0.6. The extension picks the fix up at its next build.
