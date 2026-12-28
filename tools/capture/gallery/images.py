# Pictures for a gallery file, cut from the screenshots and Figma renders in out/gallery (gallery/copy.mjs, figma.py export):
#   python3 gallery/images.py <slug>
# For each figure in gallery/pages/<slug>.json (page, y, name): site/img/figma-files-<slug>-<name>-page.jpg and -figma.jpg
# (name defaults to the page; give one when two figures cut the same page),
# 1,440 x 1,200 from y down, at 960 x 800. The card, site/img/figma-files-<slug>-card.jpg: the first figure's Figma
# render, 640 x 360. Community's pictures, out/gallery/community/<slug>/<page>.jpg: 1920 x 1080 from the top of each
# page's render; the first figure's page is the cover.
import json, os, sys
from PIL import Image
Image.MAX_IMAGE_PIXELS = None

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'out', 'gallery')
IMG = os.path.join(HERE, '..', '..', '..', 'site', 'img')

def cut(src, y, w, h, size, dest, quality=82):
    im = Image.open(src).convert('RGB')
    box = im.crop((0, y, min(im.width, w), min(im.height, y + h)))
    if box.size != (w, h):  # a page shorter than the cut: fill with its last row's colour
        c = Image.new('RGB', (w, h), box.getpixel((5, box.height - 1)))
        c.paste(box, (0, 0))
        box = c
    box.resize(size, Image.LANCZOS).save(dest, quality=quality)
    print('wrote', os.path.relpath(dest))

slug = sys.argv[1]
site = next(s for s in json.load(open(os.environ.get('SITES') or os.path.join(HERE, 'sites.json'))) if s['slug'] == slug)
notes = json.load(open(os.path.join(HERE, 'pages', f'{slug}.json')))
for f in notes['figures']:
    for kind, src in (('page', f'{slug}-{f["page"]}.png'), ('figma', f'{slug}-{f["page"]}.figma.png')):
        cut(os.path.join(OUT, src), f.get('y', 0), 1440, 1200, (960, 800), os.path.join(IMG, f'figma-files-{slug}-{f.get("name", f["page"])}-{kind}.jpg'))
first = notes['figures'][0]
cut(os.path.join(OUT, f'{slug}-{first["page"]}.figma.png'), first.get('y', 0), 1440, 810, (640, 360), os.path.join(IMG, f'figma-files-{slug}-card.jpg'))
os.makedirs(os.path.join(OUT, 'community', slug), exist_ok=True)
for p in site['pages']:
    cut(os.path.join(OUT, f'{slug}-{p["slug"]}.figma.png'), 0, 1440, 810, (1920, 1080), os.path.join(OUT, 'community', slug, f'{p["slug"]}.jpg'), 88)
