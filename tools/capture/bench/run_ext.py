# Copy each page with one browser extension, in the benchmark's own headless Chrome (CHROME_DEBUG_PORT, with the
# extension loaded and --enable-unsafe-extension-debugging so its script worlds can be reached), after taking the live
# page's reference shot with ref.mjs.
#   CHROME_DEBUG_PORT=9333 [CLICK=x,y] python3 bench/run_ext.py <tool> <extension id> [page ...]
# CLICK: passed to extcopy.py, for an extension whose button opens a toolbar with its own Export button.
# Writes out/bench/<tool>/ref/<page>.png and .txt, out/bench/<tool>/<page>.html, and a line per page to times.csv there.
import json, os, subprocess, sys, time
import cdp

here = os.path.dirname(os.path.abspath(__file__))
tool, ext, *names = sys.argv[1:]
pages = json.load(open(os.path.join(here, 'pages.json')))
out = os.path.join(here, '..', 'out', 'bench', tool)
os.makedirs(out, exist_ok=True)
tab_id = next(t['id'] for t in cdp.tabs_json() if t['type'] == 'page' and not t['url'].startswith('chrome-extension'))

for name in names or pages:
    subprocess.run(['node', '--max-old-space-size=768', os.path.join(here, 'ref.mjs'), os.path.join(out, 'ref'), name], check=True)
    with cdp.Tab('id:' + tab_id) as tab:
        tab.cmd('Emulation.setDeviceMetricsOverride', {'width': 1440, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False})
        cdp.op_loaded(tab, [pages[name], '1500'])
        tab.js("""(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); }
          scrollTo(0, 0); await new Promise((r) => setTimeout(r, 2500)); return 1 })()""")
    start = time.time()
    r = subprocess.run([sys.executable, os.path.join(here, 'extcopy.py'), tab_id, ext, os.path.join(out, name + '.html'), '300'] + ([os.environ['CLICK']] if os.environ.get('CLICK') else []), capture_output=True, text=True)
    print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else r.stderr[-300:], flush=True)
    with open(os.path.join(out, 'times.csv'), 'a') as f:
        f.write(f"{name},{time.strftime('%Y-%m-%dT%H:%M:%S')},{time.time() - start:.0f},{'copied' if 'copied ' in r.stdout and 'nothing copied' not in r.stdout else 'failed'}\n")
