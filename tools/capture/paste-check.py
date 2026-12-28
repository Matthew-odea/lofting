# Paste captured sets into Figma, render every pasted frame at 1:1 and compare each with its page, in one go.
#   python3 paste-check.py <set> ... [--file <figma key>] [--page <node id>] [--no-paste]
# <set> is a folder in out/, as capture.mjs leaves it. It works in the background, in a Figma tab of its own in the
# debug Chrome (~/.claude/scripts/cdp.py): no pop-up, no change of focus, and the clipboard is left alone.
#   --file      the Figma file, instead of the one in tools/workspace.json
#   --page      the page to paste on: workspace.json's pastePage, or in another file the page it opens on
#   --no-paste  check the `<set> / <screen>` frames already on the page (the last pasted of each name)
# The paste goes to the right of everything on the page. Renders go to out/<set>/<screen>.figma.png, and strips of the
# frames diff.py flags (a 200px band over 12, or heights more than 2% apart) to out/<set>/strips/.
# It exits 1 if any frame is missing or flagged. paste-check.test.py checks the matching and the table.
# Limits:
# - The renders come from the plugin API's exportAsync. Six frames scored within 0.15 of get_screenshot's renders (28 Dec
#   2026), but QA.md has a page whose clipping frame's overflow it drew, so a page cut short on the canvas can pass here.
# - Figma draws at most 32,768px, so a taller frame comes back smaller. It is stretched back, and scores worse for the blur.
# - The debug Chrome's Figma account must be able to edit the file. Pastes of more than 8 frames at once are untried.
import argparse, base64, io, json, os, re, subprocess, sys, tempfile, time
from glob import glob
from PIL import Image
import diff, strips

HERE = os.path.dirname(os.path.abspath(__file__))
CDP = os.path.expanduser('~/.claude/scripts/cdp.py')
GAP = 200  # copy.mjs's, between the frames of one paste

# Every frame on the page with one of these names, at any depth, lowest layer first: [id, name, layers in it].
FIND = """(() => { const names = new Set(%s);
  return figma.currentPage.findAllWithCriteria({ types: ['FRAME'] }).filter((n) => names.has(n.name))
    .map((n) => [n.id, n.name, n.findAll().length]) })()"""
# useAbsoluteBounds keeps the render to the frame's own box, so it lines up with the page's screenshot.
EXPORT = """(async () => {
  const n = await figma.getNodeByIdAsync(%s);
  const bytes = await n.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: 1 }, useAbsoluteBounds: true });
  let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return [Math.round(n.width), Math.round(n.height), btoa(s)];
})()"""


# {frame name: its page's screenshot} for every capture in the sets.
def expected(sets, out):
    pages = {f'{s} / {os.path.basename(f)[:-5]}': f'{f[:-5]}.png' for s in sets for f in sorted(glob(f'{out}/{s}/*.html'))}
    empty = [s for s in sets if not any(name.startswith(f'{s} / ') for name in pages)]
    if empty:
        sys.exit(f'No captures in out/ for: {", ".join(empty)}')
    return pages


# {frame name: id} of the frames that weren't there before. The last of a name is the last one pasted.
def landed(found, before=()):
    return {name: node for node, name, _ in found if node not in before}


# The lines to print and the exit code, from {frame name: diff.compare's result, or None if the frame is missing}.
def table(results):
    lines = [f'{name.replace(" / ", "/"):45} {r[0] if r else "MISSING"}' for name, r in results.items()]
    missing = [name for name, r in results.items() if not r]
    flagged = [name for name, r in results.items() if r and r[1]]
    lines.append(f'{len(results)} frames: {len(results) - len(missing) - len(flagged)} match, {len(flagged)} flagged, {len(missing)} missing')
    return lines, 1 if missing or flagged else 0


def main():
    args = argparse.ArgumentParser()
    args.add_argument('sets', nargs='+')
    args.add_argument('--file')
    args.add_argument('--page')
    args.add_argument('--no-paste', action='store_true')
    args = args.parse_args()
    figma = json.load(open(f'{HERE}/../workspace.json'))['figma']
    key = args.file or figma['fileKey']
    page = args.page or (figma['pastePage'] if key == figma['fileKey'] else None)
    pages = expected(args.sets, f'{HERE}/out')
    width = sum(Image.open(p).width + GAP for p in pages.values())

    sys.path.insert(0, os.path.dirname(CDP))
    import cdp
    opened = subprocess.run([sys.executable, CDP, 'newtab', f'https://www.figma.com/design/{key}/'], capture_output=True, text=True)
    if opened.returncode:
        sys.exit(opened.stderr)
    tab_id = re.search(r'\b[0-9A-F]{32}\b', opened.stdout)[0]
    try:
        with tempfile.TemporaryDirectory() as tmp, cdp.Tab(f'id:{tab_id}', timeout=300) as tab:
            start = time.time()
            while not tab.js(f"typeof figma === 'object' && figma.fileKey === {json.dumps(key)} && !!figma.currentPage"):
                if time.time() - start > 180:
                    sys.exit(f"Figma did not open {key} in 3 minutes. Can the debug Chrome's Figma account open it?")
                time.sleep(1)
            if page:
                tab.js(f'(async () => {{ await figma.setCurrentPageAsync(await figma.getNodeByIdAsync({json.dumps(page.replace("-", ":"))})) }})()')
            find = lambda: tab.js(FIND % json.dumps(list(pages)))
            found = find()
            if not args.no_paste:
                before = {node for node, *_ in found}
                merged = f'{tmp}/paste.html'
                subprocess.run(['node', f'{HERE}/copy.mjs', '--out', merged, *(f'{HERE}/out/{s}' for s in args.sets)], check=True)
                # Over empty space: a paste goes inside whatever frame is selected or under the middle of the view.
                tab.js(f"""(() => {{ const right = Math.max(0, ...figma.currentPage.children.map((n) => n.x + n.width));
                  figma.currentPage.selection = []; figma.viewport.zoom = 1; figma.viewport.center = {{ x: right + {GAP + width / 2}, y: 0 }} }})()""")
                cdp.op_click(tab, ['canvas'])  # Figma takes a paste only once its canvas has focus
                cdp.op_paste(tab, [merged])
                # Done when every frame is there and no layers arrived since the last look. If only some land, or none,
                # give the rest a while.
                last, still, start = None, 0, time.time()
                while time.time() - start < 240 and still < (1 if len(landed(found, before)) == len(pages) else 15):
                    time.sleep(2)
                    found = [f for f in find() if f[0] not in before]
                    layers = sum(n for *_, n in found)
                    still = still + 1 if layers and layers == last else 0
                    last = layers
                print(f'{len(landed(found))} of {len(pages)} frames landed, {last} layers, {time.time() - start:.0f} s', flush=True)
            ids = landed(found)
            renders = {name: f'{shot[:-4]}.figma.png' for name, shot in pages.items() if name in ids}
            # One at a time: five at once took as long (28 Dec 2026).
            for name, render in renders.items():
                w, h, png = tab.js(EXPORT % json.dumps(ids[name]))
                image = Image.open(io.BytesIO(base64.b64decode(png)))
                (image.resize((w, h)) if h > 32768 else image).save(render)
    finally:
        # Closed before comparing, since both need a lot of memory.
        subprocess.run([sys.executable, CDP, 'close', tab_id], stdout=subprocess.DEVNULL)

    results = {name: diff.compare(shot, renders[name]) if name in renders else None for name, shot in pages.items()}
    lines, code = table(results)
    print('\n'.join(lines))
    for name, r in results.items():
        if r and r[1]:
            print('\n'.join(strips.cut(f'{os.path.dirname(renders[name])}/strips', renders[name])))
    sys.exit(code)


if __name__ == '__main__':
    main()
