# Run JavaScript inside a Figma plugin's window, which is an iframe in Figma's own page that cdp.py's -t frame: can't
# reach. Prints the value.
#   python3 bench/frame_eval.py <Figma tab url part> <frame url part, or 'plugin' for any frame Figma itself didn't load> <js or @file>
# Clicks: el.click(). Typing: bench.type(el, text) sets the field the way a keyboard would, for React.
import json, sys
import cdp

TYPE = """window.bench = { type(el, text) {
  el.focus(); const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return text } };"""

match, want, js = sys.argv[1], sys.argv[2], sys.argv[3]
if js.startswith('@'): js = open(js[1:]).read()  # a script in a file, for one too big for the command line
with cdp.Tab(match, timeout=120) as tab:
    frames = {}
    def walk(t):
        frames[t['frame']['id']] = t['frame'].get('url', '')
        for c in t.get('childFrames', []): walk(c)
    walk(tab.cmd('Page.getFrameTree')['result']['frameTree'])
    # a world of our own in each matching frame: it shares the frame's page, which is all the clicks and typing need
    hits = []
    for fid, url in frames.items():
        ok = (want in url) if want != 'plugin' else not url.startswith('https://www.figma.com') and url not in ('', 'about:blank')
        if ok:
            r = tab.cmd('Page.createIsolatedWorld', {'frameId': fid, 'worldName': 'bench'})
            if 'result' in r: hits.append((r['result']['executionContextId'], url))
    if not hits:
        sys.exit('no frame matches; frames: ' + json.dumps(sorted(set(frames.values())))[:1500])
    for cid, url in hits:
        r = tab.cmd('Runtime.evaluate', {'expression': TYPE + js, 'contextId': cid, 'returnByValue': True, 'awaitPromise': True})
        res = r.get('result', {})
        print(url[:80], '=>', json.dumps(res.get('result', {}).get('value', res.get('exceptionDetails', {}).get('exception', {}).get('description')))[:3000])
