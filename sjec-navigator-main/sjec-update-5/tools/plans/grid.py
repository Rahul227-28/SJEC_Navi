import sys
from PIL import Image, ImageDraw
src, dpi, x0, y0, x1, y1, out = sys.argv[1], float(sys.argv[2]), *map(float, sys.argv[3:7]), sys.argv[7]
step = float(sys.argv[8]) if len(sys.argv) > 8 else 50
im = Image.open(src).convert('RGB'); s = dpi / 72; d = ImageDraw.Draw(im)
x = (x0 // step) * step
while x <= x1:
    d.line([(x * s, y0 * s), (x * s, y1 * s)], fill=(255, 0, 0) if x % (2 * step) == 0 else (255, 170, 170), width=1); d.text((x * s + 2, y0 * s + 2), str(int(x)), fill=(255, 0, 0)); x += step
y = (y0 // step) * step
while y <= y1:
    d.line([(x0 * s, y * s), (x1 * s, y * s)], fill=(0, 0, 255) if y % (2 * step) == 0 else (170, 170, 255), width=1); d.text((x0 * s + 2, y * s + 2), str(int(y)), fill=(0, 0, 255)); y += step
im.crop((int(x0 * s), int(y0 * s), int(x1 * s), int(y1 * s))).save(out)
