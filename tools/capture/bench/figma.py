# Read a benchmark frame from a Figma file open in the debug Chrome, through the Plugin API that Figma's web app
# exposes to the page (the `figma` global). Figma's REST API allows a free plan only a few renders a month.
#   python3 bench/figma.py frames <tab url part>                 top-level frames on the current page: id, size, name
#   python3 bench/figma.py get <tab url part> <node id> <stem>    <stem>.figma.png, the frame drawn by Figma at 1:1, and
#                                                                 <stem>.json, its layer tree, for score.py. Only the
#                                                                 frame's own box is drawn: layers hanging outside it are not
import base64, json, sys
import cdp

TREE = """(node) => {
  const walk = (n) => {
    const o = { type: n.type, name: n.name, visible: n.visible };
    if (n.absoluteBoundingBox) o.absoluteBoundingBox = n.absoluteBoundingBox;
    if (n.type === 'TEXT') o.characters = n.characters;
    if (Array.isArray(n.fills)) o.fills = n.fills.map((f) => ({ type: f.type, visible: f.visible }));
    if ('children' in n) o.children = n.children.map(walk);
    return o;
  };
  return walk(node);
}"""

cmd, match = sys.argv[1], sys.argv[2]
with cdp.Tab(match, timeout=300) as tab:
    if cmd == 'frames':
        for f in tab.js("figma.currentPage.children.map((n) => [n.id, Math.round(n.width), Math.round(n.height), n.name])"):
            print(f'{f[0]:12} {f[1]:6}x{f[2]:<6} {f[3]}')
    elif cmd == 'get':
        node, stem = sys.argv[3], sys.argv[4]
        tree = tab.js(f"(async () => ({TREE})(await figma.getNodeByIdAsync({json.dumps(node)})))()")
        json.dump(tree, open(stem + '.json', 'w'))
        png = tab.js(f"""(async () => {{
          const n = await figma.getNodeByIdAsync({json.dumps(node)});
          const bytes = await n.exportAsync({{ format: 'PNG', constraint: {{ type: 'SCALE', value: 1 }}, useAbsoluteBounds: true }});
          let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
          return btoa(s);
        }})()""")
        open(stem + '.figma.png', 'wb').write(base64.b64decode(png))
        print(stem, 'written')
