"""Tach nen sprite cay thong (4x4) va cat 8 qua cau thanh PNG trong suot."""
import sys
from collections import deque
import numpy as np
from PIL import Image
from scipy import ndimage

TREE_SRC, BAUBLE_SRC, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
COLS, ROWS, INSET = 4, 4, 3

def bg_mask(a):
    r, g, b = a[..., 0].astype(int), a[..., 1].astype(int), a[..., 2].astype(int)
    sky = (b >= g - 4) & (b > r + 12) & (b < 200)
    mx, mn = a.max(axis=2).astype(int), a.min(axis=2).astype(int)
    snow = (mx > 150) & (mx - mn < 55) & (b >= r)
    return sky | snow

def cut_tree_frame(img):
    a = np.array(img.convert('RGB'))
    cand = bg_mask(a)
    lab, _ = ndimage.label(cand)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    fg = ~bg
    lab2, n = ndimage.label(fg)
    if n > 1:
        sizes = ndimage.sum(fg, lab2, range(1, n + 1))
        fg = lab2 == (int(np.argmax(sizes)) + 1)
    fg = ndimage.binary_opening(fg, iterations=1)
    fg = ndimage.binary_fill_holes(fg)
    rgba = np.dstack([a, (fg * 255).astype(np.uint8)])
    return Image.fromarray(rgba, 'RGBA')

src = Image.open(TREE_SRC).convert('RGB')
fw, fh = src.width // COLS, src.height // ROWS
frames = []
for i in range(COLS * ROWS):
    c, r = i % COLS, i // COLS
    crop = src.crop((c * fw + INSET, r * fh + INSET, (c + 1) * fw - INSET, (r + 1) * fh - INSET))
    frames.append(cut_tree_frame(crop))

boxes = [f.getbbox() for f in frames]
x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes)
x1 = max(b[2] for b in boxes); y1 = max(b[3] for b in boxes)
cw, ch = x1 - x0, y1 - y0
sheet = Image.new('RGBA', (cw * COLS, ch * ROWS), (0, 0, 0, 0))
for i, f in enumerate(frames):
    sheet.paste(f.crop((x0, y0, x1, y1)), ((i % COLS) * cw, (i // COLS) * ch))
sheet.save(f'{OUT}/christmas_tree_sheet.png')
print('tree frame', cw, ch, 'sheet', sheet.size)

# Baubles: 3 cot x 3 hang, 8 qua
b = Image.open(BAUBLE_SRC).convert('RGBA')
a = np.array(b)
white = (a[..., 3] < 128) | (a[..., :3].min(axis=2) > 245)
lab, _ = ndimage.label(~white)
bgl = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
fgm = ~white
a[..., 3] = np.where(fgm, 255, 0)
b = Image.fromarray(a, 'RGBA')
names = ['red', 'gold', 'blue', 'pink', 'green_stripe', 'candy', 'gold_pattern', 'snowflake']
cell = b.width // 3
for i, name in enumerate(names):
    cx, cy = i % 3, i // 3
    part = b.crop((cx * cell, cy * cell, (cx + 1) * cell, (cy + 1) * cell))
    bb = part.getbbox()
    part = part.crop(bb)
    side = max(part.size)
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(part, ((side - part.width) // 2, (side - part.height) // 2))
    canvas.resize((64, 64), Image.NEAREST).save(f'{OUT}/ornaments/{name}.png')
print('ornaments done')
