# Press an extension's toolbar button on a tab of the debug Chrome and save what it puts on the clipboard to a file,
# without touching the system clipboard: every script world in the tab gets a clipboard that keeps the copy in the page.
#   python3 bench/extcopy.py <tab id> <extension id> <out.html> [seconds] [x,y]
# x,y: where to click in the page 3 s after pressing the button, for an extension whose button opens its own toolbar.
# The tab is shown at 1440x900 for the copy. Needs ~/.claude/scripts/cdp.py (import cdp) and Chrome's Extensions domain.
import json, sys, time
import cdp

tab_id, ext_id, out = sys.argv[1:4]
limit = float(sys.argv[4]) if len(sys.argv) > 4 else 300
then = sys.argv[5].split(',') if len(sys.argv) > 5 else None

PATCH = r"""(() => {
  if (window.__benchClip) return 'already';
  window.__benchClip = 1;
  const stash = (s) => {
    let t = document.getElementById('__bench_clip');
    if (!t) { t = document.createElement('textarea'); t.id = '__bench_clip'; t.style.display = 'none'; document.documentElement.appendChild(t); }
    t.value = s; t.dataset.n = (+t.dataset.n || 0) + 1;
  };
  const exec = document.execCommand.bind(document);
  document.execCommand = (c, ...rest) => {
    if (String(c).toLowerCase() !== 'copy') return exec(c, ...rest);
    const data = new DataTransfer();
    document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
    stash(data.getData('text/html') || data.getData('text/plain'));
    return true;
  };
  if (navigator.clipboard) {
    navigator.clipboard.write = async (items) => {
      for (const item of items) for (const type of ['text/html', 'text/plain'])
        if (item.types.includes(type)) { stash(await (await item.getType(type)).text()); return; }
    };
    navigator.clipboard.writeText = async (s) => stash(s);
  }
  return 'patched';
})()"""

with cdp.Tab('id:' + tab_id) as tab:
    tab.cmd('Emulation.setDeviceMetricsOverride', {'width': 1440, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False})
    tab.cmd('Runtime.enable')
    tab.js("document.getElementById('__bench_clip')?.remove(), 1")

    def patch_new_worlds():
        keep = []
        for msg in tab.events:
            if msg.get('method') == 'Runtime.executionContextCreated':
                ctx = msg['params']['context']
                r = tab.cmd('Runtime.evaluate', {'expression': PATCH, 'contextId': ctx['id'], 'returnByValue': True})
                print('world', ctx.get('name') or 'main', ctx.get('auxData', {}).get('type'), r.get('result', {}).get('result', {}).get('value'), flush=True)
            else:
                keep.append(msg)
        tab.events[:] = keep

    patch_new_worlds()  # the worlds that already exist arrive as events after Runtime.enable
    start = time.time()
    ws = cdp._browser_ws()
    try:
        def call(n, method, params):
            ws.send(json.dumps({'id': n, 'method': method, 'params': params}))
            while True:
                r = json.loads(ws.recv())
                if r.get('id') == n: return r
        # the button acts on a 'tab' target, which has its own id: find the one showing this page
        url = tab.js('location.href')
        tabs = [t for t in call(1, 'Target.getTargets', {'filter': [{'type': 'tab'}]})['result']['targetInfos'] if t['url'] == url]
        if len(tabs) != 1: sys.exit(f'{len(tabs)} tabs show {url}')
        r = call(2, 'Extensions.triggerAction', {'id': ext_id, 'targetId': tabs[0]['targetId']})
    finally:
        cdp._close(ws)
    print('trigger', r.get('error') or 'ok', flush=True)
    if then:
        time.sleep(3)
        patch_new_worlds()
        cdp.op_clickxy(tab, then)
    last = None
    while time.time() - start < limit:
        m = tab.event('Runtime.executionContextCreated', 1000)  # waits up to a second, buffering what arrives
        if m: tab.events.append(m)
        patch_new_worlds()
        n = tab.js("(document.getElementById('__bench_clip') || {dataset: {}}).dataset.n || ''")
        if n and n == last:
            html = tab.js("document.getElementById('__bench_clip').value")
            open(out, 'w', encoding='utf-8').write(html)
            print(f'copied {len(html) // 1024} KB in {time.time() - start - 1:.0f} s', flush=True)
            break
        last = n
    else:
        print('nothing copied in', limit, 's')
    tab.js("document.getElementById('__bench_clip')?.remove(), 1")
    tab.cmd('Emulation.clearDeviceMetricsOverride')
