# Score each tool's Figma frames against the live page, as diff.py does, plus how much of the frame is editable.
#   python3 bench/score.py out/bench/<tool> [...]  > scores.csv
# Each tool folder has ref/<page>.png and ref/<page>.txt (ref.mjs), <page>.figma.png and <page>.json (figma.py get).
# mean: mean per-pixel difference (0-255) over the whole live page. A frame shorter than the page is padded with mid grey,
#   so a missing part counts against it; a taller one is cut at the page's height. A frame of another width is scaled
#   to 1440 first. mean_overlap is diff.py's own figure, over the part both share.
# bad_bands: the share of 200px bands whose mean is over 12, diff.py's flag for "something here is wrong".
# text_recall: the share of the page's words found in the frame's text layers. image_cover: the share of the frame
#   covered by layers filled with a picture (a frame that is one screenshot scores 1).
import csv, glob, json, os, re, sys
from collections import Counter
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
BAND = 200
words = lambda s: Counter(re.findall(r'\w+', s.lower()))

def walk(node, depth=0):
    if node.get('visible', True) is False:
        return
    yield node
    for c in node.get('children', []):
        yield from walk(c, depth + 1)

out = csv.writer(sys.stdout)
out.writerow(['tool', 'page', 'page_w', 'page_h', 'frame_w', 'frame_h', 'mean', 'mean_overlap', 'bad_bands', 'bands',
              'text_layers', 'text_recall', 'image_layers', 'image_cover', 'layers'])
for folder in sys.argv[1:]:
    tool = os.path.basename(folder.rstrip('/'))
    for render in sorted(glob.glob(f'{folder}/*.figma.png')):
        page = os.path.basename(render)[:-len('.figma.png')]
        ref = Image.open(f'{folder}/ref/{page}.png').convert('RGB')
        fig = Image.open(render).convert('RGB')
        fw, fh = fig.size
        if fw != ref.width:
            fig = fig.resize((ref.width, round(fh * ref.width / fw)), Image.LANCZOS)
        a = np.asarray(ref, dtype=np.int16)
        b = np.asarray(fig, dtype=np.int16)
        h = min(a.shape[0], b.shape[0])
        overlap = np.abs(a[:h] - b[:h]).mean(axis=2)
        padded = np.full_like(a, 128)
        padded[:h] = b[:h]
        diff = np.abs(a - padded).mean(axis=2)
        bands = [diff[y:y + BAND].mean() for y in range(0, a.shape[0], BAND)]
        tree = json.load(open(f'{folder}/{page}.json'))
        nodes = list(walk(tree))
        texts = [n.get('characters', '') for n in nodes if n['type'] == 'TEXT']
        want, have = words(open(f'{folder}/ref/{page}.txt').read()), words(' '.join(texts))
        recall = sum(min(c, have[w]) for w, c in want.items()) / max(1, sum(want.values()))
        box = tree['absoluteBoundingBox']
        grid = np.zeros((max(1, int(box['height'] // 8)), max(1, int(box['width'] // 8))), bool)
        images = 0
        for n in nodes:
            if any(f.get('type') == 'IMAGE' and f.get('visible', True) for f in n.get('fills', [])) and n.get('absoluteBoundingBox'):
                images += 1
                r = n['absoluteBoundingBox']
                x0, y0 = int((r['x'] - box['x']) // 8), int((r['y'] - box['y']) // 8)
                grid[max(0, y0):max(0, y0 + int(r['height'] // 8) + 1), max(0, x0):max(0, x0 + int(r['width'] // 8) + 1)] = True
        out.writerow([tool, page, ref.width, ref.height, fw, fh, f'{diff.mean():.1f}', f'{overlap.mean():.1f}',
                      f'{sum(m > 12 for m in bands) / len(bands):.2f}', len(bands), len(texts), f'{recall:.2f}', images,
                      f'{grid.mean():.2f}', len(nodes)])
