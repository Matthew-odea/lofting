# Paste copies into a Figma file open in the debug Chrome, one beside the other, as a paste from the clipboard would.
#   python3 bench/paste.py <tab url part, e.g. the file key> <copy.html> [...]
# Before each paste the canvas is scrolled sideways to empty space, so no copy lands inside the frame before it.
import sys, time
import cdp

match, files = sys.argv[1], sys.argv[2:]
with cdp.Tab(match) as tab:
    for f in files:
        tab.cmd('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': 700, 'y': 450, 'deltaX': 3000, 'deltaY': 0})
        time.sleep(1)
        cdp.op_clickxy(tab, ['700', '450'])
        cdp.op_press(tab, ['Escape'])
        start = time.time()
        print(cdp.op_paste(tab, [f]), flush=True)
        # Figma reads a paste in its own time; wait more for a bigger one
        kb = len(open(f, encoding='utf-8').read()) // 1024
        time.sleep(5 + kb / 1000)
        print(f'{f}: waited {time.time() - start:.0f} s', flush=True)
