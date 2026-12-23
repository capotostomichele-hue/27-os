#!/usr/bin/env python3
# Prepares a picture for web/art: crop, mirror, greyscale, long side 1600-2000 px, progressive JPEG of 350 KB at most.
# The exact commands used for the pictures of the app are in tools/art.md. Needs Pillow.
#
#   python3 -I tools/art-prep.py SRC DST [--box x,y,w,h] [--mirror] [--keep-red] [--darken F] [--fade-left P] [--long N]
#
#   --box        crop, in pixels of a picture 1920 px wide     --keep-red   the red parts keep their colour
#   --darken     brightness, 0 to 1                            --fade-left  black on the left edge, gone at P% of the width
#   --mirror     left and right swapped                        --long       longest side (default 2000)
import argparse
import io
import sys

from PIL import Image, ImageChops, ImageEnhance, ImageFilter, ImageOps

MAX_KB = 350
MIN_LONG = 1600


def parse_box(s):
    parts = [int(v) for v in s.split(',')]
    if len(parts) != 4:
        raise argparse.ArgumentTypeError('--box vuole x,y,w,h')
    return parts


def grey(im, keep_red):
    g = ImageOps.grayscale(im)
    if not keep_red:
        return g
    # red in HSV (0-255): hue near 0 or 255, saturated enough and not black
    h, s, v = im.convert('HSV').split()
    hm = h.point(lambda x: 255 if (x <= 14 or x >= 241) else 0)
    sm = s.point(lambda x: 255 if x > 90 else 0)
    vm = v.point(lambda x: 255 if x > 40 else 0)
    mask = ImageChops.multiply(ImageChops.multiply(hm, sm), vm)
    mask = mask.filter(ImageFilter.GaussianBlur(2))
    return Image.composite(im, g.convert('RGB'), mask)


def darken(im, k):
    return ImageEnhance.Brightness(im).enhance(k)


def fade_left(im, pct):
    w, h = im.size
    stop = max(1, round(w * pct / 100))
    row = Image.new('L', (w, 1), 0)
    row.putdata([round(255 * (1 - x / stop)) if x < stop else 0 for x in range(w)])
    mask = row.resize((w, h))
    return Image.composite(Image.new(im.mode, im.size, 0), im, mask)


def fit(im, long_side):
    w, h = im.size
    if max(w, h) <= long_side:
        return im
    k = long_side / max(w, h)
    return im.resize((round(w * k), round(h * k)), Image.LANCZOS)


def encode(im, q):
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=q, optimize=True, progressive=True)
    return buf.getvalue()


def main():
    ap = argparse.ArgumentParser(description='Prepara un\'opera per web/art')
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--box', type=parse_box)
    ap.add_argument('--mirror', action='store_true')
    ap.add_argument('--keep-red', action='store_true')
    ap.add_argument('--darken', type=float)
    ap.add_argument('--fade-left', type=float)
    ap.add_argument('--long', type=int, default=2000)
    a = ap.parse_args()

    im = Image.open(a.src).convert('RGB')
    if a.box:
        assert im.width == 1920, 'larghezza %d, attesa 1920' % im.width
        x, y, w, h = a.box
        im = im.crop((x, y, x + w, y + h))
    if a.mirror:
        im = ImageOps.mirror(im)
    full = grey(im, a.keep_red)
    if a.darken is not None:
        full = darken(full, a.darken)
    if a.fade_left:
        full = fade_left(full, a.fade_left)

    out = fit(full, a.long)
    data, q = None, None
    for q in range(80, 69, -2):
        data = encode(out, q)
        if len(data) <= MAX_KB * 1024:
            break
    long_side = max(out.size)
    while len(data) > MAX_KB * 1024 and long_side - 100 >= MIN_LONG:
        long_side -= 100
        out = fit(full, long_side)
        q = 70
        data = encode(out, q)

    kb = len(data) / 1024
    if kb > MAX_KB:
        print('%s %dx%d %.0f KB q%d: oltre %d KB' % (a.dst, out.width, out.height, kb, q, MAX_KB), file=sys.stderr)
        sys.exit(1)
    with open(a.dst, 'wb') as f:
        f.write(data)
    print('%s %dx%d %.0f KB q%d' % (a.dst, out.width, out.height, kb, q))


if __name__ == '__main__':
    main()
