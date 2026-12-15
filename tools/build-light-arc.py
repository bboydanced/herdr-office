"""Bake small, transparent mascot spell clips. Run with Python 3 + Pillow."""
from math import cos, sin, pi
from pathlib import Path
import sys
try:
    from PIL import Image, ImageDraw, ImageOps
except ImportError:
    sys.exit(f"{__file__} needs Pillow: {sys.executable} -m pip install pillow")

OUT = Path(__file__).resolve().parents[1] / 'mods/office-mascots/art'
GOLD, HOT, CYAN = '#ffbf45', '#fff9cf', '#73eaff'


def clip(name, frames, times, loop):
    frames[0].save(OUT / f'light-arc-{name}.webp', save_all=True,
                   append_images=frames[1:], duration=times, loop=loop, lossless=True)


def charge(i):
    im = Image.new('RGBA', (34, 34)); d = ImageDraw.Draw(im)
    # Inward spiral accelerates into a single bright seed at release.
    for j in range(4):
        a = j * pi / 2 + i * .23
        r = [14, 13, 11, 8, 5, 2][i]
        x, y = round(17 + r*cos(a)), round(17 + r*sin(a))
        d.line((round(17+(r+3)*cos(a-.16)), round(17+(r+3)*sin(a-.16)), x, y), fill=CYAN, width=2)
        d.point((x, y), fill=HOT)
    k = 1 + i
    d.polygon([(17-k,17),(17,17-k),(17+k,17),(17,17+k)], fill=GOLD)
    d.line((17,17-k//2,17,17+k//2), fill=HOT, width=2)
    return im


def blade(i):
    im = Image.new('RGBA', (40, 48)); d = ImageDraw.Draw(im)
    # The leading edge stays locked to the hit trajectory; only the wake ripples.
    lag = [0, 1, 3, 4, 3, 1][i]
    for y, sign in [(7, 1), (40, -1)]:
        d.polygon([(1+lag,y),(17,y+4*sign),(26,y+10*sign),(13,y+6*sign)], fill=CYAN)
    d.polygon([(5,1),(21,7),(31,15),(38,23),(38,25),(30,34),(20,41),(5,47),
               (17+lag,35),(23+lag,24),(17+lag,13)], fill=GOLD)
    d.line([(12,5),(24,12),(35,24),(24,36),(12,43)], fill=HOT,width=2)
    for j in range(3):
        x = 18 - (i*3+j*7)%20
        y = 18+j*6
        d.line((x,y,x+4,y), fill=CYAN if j != 1 else HOT)
    return im


def strike(i):
    im = Image.new('RGBA', (40, 40)); d = ImageDraw.Draw(im)
    # Flash on contact, then a directional spray which coasts and drops.
    if i < 3:
        k = (6, 13, 7)[i]
        d.polygon([(15-k,20),(14,18),(18,20-k),(18,18),(18+k,16),(19,21),(15,20+k),(15,22)], fill=HOT)
    radius = [1, 5, 10, 14, 17, 19, 20][i]
    for j, a in enumerate([-1.8, -1.1, -.5, .18, .8, 1.4]):
        x, y = 16+radius*cos(a), 19+radius*sin(a)+i*i/14
        d.line((round(x-(4-i//2)*cos(a)), round(y-(4-i//2)*sin(a)), round(x), round(y)),
               fill=(255,197,74,255-i*30) if j%2 else (120,244,255,255-i*32), width=2 if i<4 else 1)
    return im


if __name__ == '__main__':
    clip('charge', [charge(i) for i in range(6)], [48,42,40,36,30,24], 1)
    for side in ('r', 'l'):
        flip = ImageOps.mirror if side == 'l' else lambda im: im
        clip('flight-'+side, [flip(blade(i)) for i in range(6)], 50, 0)
        clip('strike-'+side, [flip(strike(i)) for i in range(7)]+[Image.new('RGBA',(40,40))],
             [24,32,40,45,50,55,60,80], 1)
