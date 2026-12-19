# Run one import in a Figma plugin open in the debug Chrome and wait for its frame to land on the canvas.
#   python3 bench/plugin.py <Figma tab url part> <plugin frame url part> <seconds> <cdp op> [...]
# The ops (cdp.py's, e.g. 'type textarea https://...' 'clicktext Import') run in the plugin's frame. A plugin window
# Figma draws itself has no frame cdp.py can reach: give js@<frame url part> and one script for frame_eval.py instead. Prints the new
# top-level frame's id, size and the seconds from the last op until no new layers had arrived for 10 s.
import subprocess, sys, time
import cdp

figma_tab, frame, limit, ops = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4:]
COUNT = "(() => { const c = figma.currentPage.children; return [c.length, c.length ? c[c.length - 1].id : '', c.reduce((n, f) => n + ('findAll' in f ? 1 : 0), 0)] })()"
SIZE = "(async () => { const c = figma.currentPage.children.slice(%d); let n = 0; for (const f of c) n += 'findAll' in f ? f.findAll(() => true).length : 1; return n })()"

with cdp.Tab(figma_tab, timeout=120) as tab:
    before = tab.js(COUNT)[0]
if frame.startswith('js@'):
    r = subprocess.run([sys.executable, __file__.replace('plugin.py', 'frame_eval.py'), figma_tab, frame[3:], ops[0]], capture_output=True, text=True)
else:
    r = subprocess.run([sys.executable, cdp.__file__, '-t', 'frame:' + frame, *ops], capture_output=True, text=True)
print(r.stdout.strip()[-400:], r.stderr.strip()[-400:], flush=True)
start, last, steady = time.time(), -1, None
with cdp.Tab(figma_tab, timeout=120) as tab:
    while time.time() - start < limit:
        time.sleep(3)
        n = tab.js(COUNT)[0]
        layers = tab.js(SIZE % before) if n > before else 0
        if layers and layers == last:
            if steady and time.time() - steady >= 10:
                break
            steady = steady or time.time()
        else:
            steady = None
        last = layers
    new = tab.js(f"figma.currentPage.children.slice({before}).map((f) => [f.id, Math.round(f.width), Math.round(f.height), f.name])")
    took = (steady or time.time()) - start
    print('new frames', new, f'{took:.0f} s', flush=True)
