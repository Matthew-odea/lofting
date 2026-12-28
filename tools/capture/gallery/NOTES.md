# Gallery notes to fold into plan.md and QA.md

Written here while plan.md and tools/capture/QA.md are being shortened elsewhere (28 December 2026).

## QA.md rows (the converter table)

| A highlighted word in a centred heading lost the spaces either side of it. | Mantine UI (Features, "PharmLand is not just for pharmacists") | Figma trims a text's edge spaces, and only left-aligned text had them kept as no-break spaces. Centred text now keeps an edge space too where it's drawn, between inline pieces; a line's own edges stay as they were. `#centregap` in check-native.mjs. | "isnotjust" | spaces kept |
