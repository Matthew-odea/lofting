# Builder.io's Chrome extension: press its button, choose Copy Layout, then pick the whole page (hover, ArrowUp to the
# outermost element, click), and save what it puts on the clipboard, in the benchmark's headless Chrome.
#   CHROME_DEBUG_PORT=9333 [EXT=<id>] [AT=x,y] python3 bench/builder_copy.py <page tab id> <out.json>
# AT: where to hover and click to pick the page (default 720,450); keep it off links and pictures that open something.
# Uses extcopy.py's clipboard stand-in, so nothing reaches the system clipboard.
import json, os, sys, time
import cdp
here = __file__.rsplit('/', 1)[0]
PATCH = open(here + '/extcopy.py').read().split('PATCH = r"""', 1)[1].split('"""', 1)[0]

tab_id, out = sys.argv[1], sys.argv[2]
x, y = os.environ.get('AT', '720,450').split(',')
EXT = os.environ.get('EXT', 'cfldfgibklhmjhnkfighkbafbkbfcmij')  # an unpacked copy has its own id
ws = cdp._browser_ws()
def call(i, m, p):
    ws.send(json.dumps({'id': i, 'method': m, 'params': p}))
    while True:
        r = json.loads(ws.recv())
        if r.get('id') == i: return r
with cdp.Tab('id:' + tab_id) as tab:
    tab.cmd('Emulation.setDeviceMetricsOverride', {'width': 1440, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False})
    tab.cmd('Runtime.enable')
    def patch():
        for m in [e for e in tab.events if e.get('method') == 'Runtime.executionContextCreated']:
            tab.cmd('Runtime.evaluate', {'expression': PATCH, 'contextId': m['params']['context']['id']})
            tab.events.remove(m)
    time.sleep(0.5); patch()
    url = tab.js('location.href')
    tt = [x for x in call(1, 'Target.getTargets', {'filter': [{'type': 'tab'}]})['result']['targetInfos'] if x['url'] == url][0]['targetId']
    call(2, 'Extensions.triggerAction', {'id': EXT, 'targetId': tt})
    time.sleep(2)
    start = time.time()
    with cdp.Tab('popup.html') as pop:
        pop.js("[...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Copy Layout').click(), 1")
    time.sleep(2); patch()
    tab.cmd('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': int(x), 'y': int(y)})
    time.sleep(0.5)
    for _ in range(25):
        cdp.op_press(tab, ['ArrowUp'])
    cdp.op_clickxy(tab, [x, y])
    for _ in range(120):
        time.sleep(1); patch()
        n = tab.js("(document.getElementById('__bench_clip') || {dataset: {}}).dataset.n || ''")
        if n:
            data = tab.js("document.getElementById('__bench_clip').value")
            open(out, 'w').write(data)
            print(f'copied {len(data) // 1024} KB in {time.time() - start:.0f} s')
            break
    else:
        print('nothing copied')
    tab.js("document.getElementById('__bench_clip')?.remove(), 1")
    tab.cmd('Emulation.clearDeviceMetricsOverride')
cdp._close(ws)
