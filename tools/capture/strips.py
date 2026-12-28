# Side-by-side strips to look at: the captured page on the left, the Figma render on the right, a red line between,
# cut into strips short enough to read.
#   python3 strips.py <folder to write into> out/<set> [...]
# Uses the same <screen>.png and <screen>.figma.png pairs as diff.py. Strips are named <set>-<screen>-<n>.png.
import glob, os, sys
from PIL import Image

Image.MAX_IMAGE_PIXELS = None


# Writes one render's strips and returns their paths.
def cut(dest, render):
    os.makedirs(dest, exist_ok=True)
    a = Image.open(render.replace('.figma.png', '.png')).convert('RGB')
    b = Image.open(render).convert('RGB')
    w, h = a.size
    scale = min(1, 1300 / (w * 2 + 20))  # keep each strip about 1300px wide
    strip = int(720 / scale)
    paths = []
    for i, y in enumerate(range(0, h, strip)):
        rows = min(strip, h - y)
        pair = Image.new('RGB', (w * 2 + 20, rows), 'red')
        pair.paste(a.crop((0, y, w, y + rows)), (0, 0))
        pair.paste(b.crop((0, y, w, y + rows)), (w + 20, 0))
        pair = pair.resize((int(pair.width * scale), int(pair.height * scale)), Image.LANCZOS)
        paths.append(f'{dest}/{os.path.basename(os.path.dirname(render))}-{os.path.basename(render)[:-10]}-{i}.png')
        pair.save(paths[-1])
    return paths


if __name__ == '__main__':
    for folder in sys.argv[2:]:
        for render in sorted(glob.glob(f'{folder}/*.figma.png')):
            cut(sys.argv[1], render)
