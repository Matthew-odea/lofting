# How far each Figma frame is from the page it was captured from: the mean per-pixel difference (0-255), overall and
# for every 200px band, listing the bands over 12 so you know where to look, and flagging heights more than 2% apart.
#   python3 diff.py out/<set> [out/<set> ...]
# Each set folder needs <screen>.png (capture.mjs writes it) beside <screen>.figma.png (a 1:1 get_screenshot render of
# the pasted frame, downloaded with curl). Needs Pillow and numpy.
import glob, os, sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
BAND = 200

for folder in sys.argv[1:]:
    for render in sorted(glob.glob(f'{folder}/*.figma.png')):
        page = render.replace('.figma.png', '.png')
        a = np.asarray(Image.open(page).convert('RGB'), dtype=np.int16)
        b = np.asarray(Image.open(render).convert('RGB'), dtype=np.int16)
        h, w = min(a.shape[0], b.shape[0]), min(a.shape[1], b.shape[1])
        diff = np.abs(a[:h, :w] - b[:h, :w]).mean(axis=2)
        bad = [f'{y}:{diff[y:y + BAND].mean():.0f}' for y in range(0, h, BAND) if diff[y:y + BAND].mean() > 12]
        name = f'{os.path.basename(folder)}/{os.path.basename(page)[:-4]}'
        sizes = f'{a.shape[1]}x{a.shape[0]} vs {b.shape[1]}x{b.shape[0]}'
        # Only the overlap is compared, so a frame cut off at the window's height would score as well as a whole one.
        off = abs(a.shape[0] - b.shape[0]) / a.shape[0]
        short = f'  HEIGHTS DIFFER BY {off:.0%}: only the top {h}px compared' if off > 0.02 else ''
        print(f'{name:45} {sizes:22} mean {diff.mean():5.1f}  bands over 12: {" ".join(bad) or "-"}{short}')
