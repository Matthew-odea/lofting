# Draw the report's two charts from the benchmark CSV, in the site's chart style (site/img/report-*.svg).
#   python3 bench/charts.py <accuracy.csv> <img folder>
# accuracy-difference.svg: each tool's average difference on the pages every charted tool copied.
# accuracy-time.svg: each tool's median seconds a page, on a log scale.
import csv, math, statistics, sys
from collections import defaultdict

rows = list(csv.DictReader(open(sys.argv[1])))
img = sys.argv[2]
ROUTES = {'Chrome extension, .h2d file imported with the plugin'}  # two pages only, so left out of the charts
rows = [r for r in rows if r['route'] not in ROUTES]
tools = list(dict.fromkeys(r['tool'] for r in rows))
scored = defaultdict(dict)
for r in rows:
    if r['result'] == 'scored':
        scored[r['tool']][r['page']] = r
common = [p for p in dict.fromkeys(r['page'] for r in rows) if all(p in scored[t] for t in tools)]
FONT = "'IBM Plex Sans', Helvetica, Arial, sans-serif"

def bars(name, title, items, fmt, caption, scale, ticks):
    # items: [(label, value)]; scale(value) -> bar length in px
    h = 40 + 46 * len(items) + 80
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 {h}" width="1000" height="{h}" font-family="{FONT}" font-size="18" role="img">',
           f'<title>{title}</title>', f'<rect width="1000" height="{h}" fill="#fff"/>']
    base, bottom = 230, 20 + 46 * len(items)
    for v, label in ticks:
        x = base + scale(v)
        out.append(f'<line x1="{x:.0f}" y1="12" x2="{x:.0f}" y2="{bottom}" stroke="#d9dce1" stroke-width="1"/>')
        out.append(f'<text x="{x:.0f}" y="{bottom + 22}" text-anchor="middle" fill="#555b66" font-size="14">{label}</text>')
    out.append(f'<line x1="{base}" y1="12" x2="{base}" y2="{bottom}" stroke="#14161a" stroke-width="2"/>')
    for i, (label, v) in enumerate(items):
        y = 20 + 46 * i
        w = max(2, scale(v))
        fill = '#ffc93c' if label == 'Lofting' else '#8fb0ff'
        out.append(f'<text x="{base - 14}" y="{y + 19}" text-anchor="end" fill="#14161a">{label}</text>')
        out.append(f'<rect x="{base}" y="{y}" width="{w:.0f}" height="26" rx="3" fill="{fill}" stroke="#14161a" stroke-width="2"/>')
        out.append(f'<text x="{base + w + 10:.0f}" y="{y + 19}" fill="#14161a" font-weight="600">{fmt(v)}</text>')
    for i, line in enumerate([caption, 'lofting.dev/blog/website-to-figma-accuracy-2026']):
        out.append(f'<text x="20" y="{h - 32 + 20 * i}" fill="#555b66" font-size="14">{line}</text>')
    out.append('</svg>')
    open(f'{img}/{name}', 'w').write('\n'.join(out) + '\n')

diff = sorted(((t, statistics.mean(float(scored[t][p]['mean_diff']) for p in common)) for t in tools), key=lambda x: x[1])
top = math.ceil(max(v for _, v in diff) / 5) * 5
bars('accuracy-difference.svg', 'Average difference from the live page, lower is closer', diff, lambda v: f'{v:.1f}',
     f'Mean pixel difference (0 to 255) on the {len(common)} pages every tool copied, rendered from Figma at 1440 wide. 19 December 2026.',
     lambda v: v / top * 640, [(v, str(v)) for v in range(0, top + 1, 5)])

secs = sorted(((t, statistics.median(float(r['seconds']) for r in scored[t].values() if r['seconds'])) for t in tools), key=lambda x: x[1])
log = lambda v: math.log10(max(v, 1)) / 3 * 640  # 1 s to 1,000 s across the plot
bars('accuracy-time.svg', 'Median time to copy one page into Figma, in seconds', secs,
     lambda v: f'{v:.0f} s' if v < 120 else f'{v / 60:.0f} min',
     'Median seconds a page, log scale. For Lofting and Export to Figma, the copy alone; the paste adds a few seconds. 19 December 2026.',
     log, [(1, '1 s'), (10, '10 s'), (100, '100 s'), (1000, '1,000 s')])
print('common pages:', common)
for t, v in diff: print(f'{t}: {v:.2f}')
for t, v in secs: print(f'{t}: {v:.0f} s')
