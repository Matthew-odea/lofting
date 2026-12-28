# The gallery's second batch (25 Dec 2026)

Moved word for word from `tools/capture/QA.md` on 28 Dec 2026; "above" and "below" are as they stood there, and its other sections are the files beside this one.

Faults the Figma gallery's second batch listed on its pages (lofting.dev/figma-files), each copied again with the `lofting` command line's snapshot. Each fix has a case in `check-native.mjs`'s page. Pasted into a Figma draft in Chrome (`cdp.py`'s `paste`) and looked at on the canvas, not rendered and compared with `diff.py`.

| fault | page | cause and fix |
| --- | --- | --- |
| Material Symbols in the top bar came out as their names ("menu", "palette"). | Material Web | They're in a web component. `findIcons` reached shadow roots and marked them, but `placeIcons` looked them up with `document.querySelectorAll`, which doesn't. It now walks shadow roots too, and skips elements that aren't drawn (a web component's own `<style>` in an icon font). |
| The copy stopped at the window's height. | Material Web | Its content scrolls in a panel inside a web component, and `panelOverflow` didn't look inside shadow roots, so the window wasn't grown. It does now (12,178px, not 900). `scrollToTop` too. |
| A closed `<details>` drew what it hides over the text below. | Element Plus (Form), Material Web | Chrome still lays out a closed `<details>`' content and measures it. The snapshot now takes only its `<summary>`. |
| Words joined where a line wrapped between two inline boxes ("of typetextarea"). | Naive UI, Shoelace, Flowbite | A space alone between two inline boxes (code, links), where the line broke, draws nothing, so the snapshot left it out. It's now kept as a plain space. |
| List bullets, and the emoji beside them, were missing. | Shoelace | The page has `:not(:defined), :not(:defined) * { opacity: 0 }`, and our own tags (`figma-pseudo`, `figma-symbol`, `figma-input`) are custom-element names nobody defined. `prepare()` now defines them; the extension's worker does it in the page's world, as the extension's own has no registry. |
| Colour pills came out as plain text. | Shopify Dawn (studio-denim) | Each pill is a `<label>` styled by `input:checked + label`. The radio before it is hidden (1px, `clip: rect(0 0 0 0)`), but a 13px drawn radio was put after it, between input and label, so the rule stopped matching. Hidden inputs are no longer drawn, and drawn controls go before the input, not after. |

Already right with the code since 0.3.5 (the gallery copies predate those commits): PrimeIcons on Sakai (all 53 on the dashboard drawn, `e0337a9`), Naive UI's 0px body (`180fb9e`: the whole page pastes), Flowbite admin's charts and its "Traffic by device" ring (`bdb2613`, `3b73409`: all drew on the canvas, clip paths kept), and Svelte's "onsignals" (`edfb32f`: the snapshot has "based on " before the `<em>`).
