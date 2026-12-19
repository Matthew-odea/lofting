# Cut the same part of the live page and of each tool's Figma render, for the side-by-side pictures in the report.
#   python3 bench/pictures.py <bench folder> <img folder> <page> <top> <height> <tool> ...
# Writes <img>/accuracy-<page>-page.jpg (from the first tool's reference shot) and accuracy-<page>-<tool>.jpg, 720 wide.
import sys
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
bench, img, page, top, height, *tools = sys.argv[1:]
top, height = int(top), int(height)

def save(src, name):
    im = Image.open(src).convert('RGB')
    if im.width != 1440:
        im = im.resize((1440, round(im.height * 1440 / im.width)), Image.LANCZOS)
    part = Image.new('RGB', (1440, height), (128, 128, 128))  # grey where a render is shorter than the page, as score.py pads
    part.paste(im.crop((0, top, 1440, min(im.height, top + height))), (0, 0))
    part.resize((720, height // 2), Image.LANCZOS).save(f'{img}/accuracy-{page}-{name}.jpg', quality=82, optimize=True)

save(f'{bench}/{tools[0]}/ref/{page}.png', 'page')
for tool in tools:
    save(f'{bench}/{tool}/{page}.figma.png', tool)
