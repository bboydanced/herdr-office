"""Render the soft city behind Office Glass. Requires Pillow, not needed at runtime."""
from math import exp, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter

rng = Random(4520)
city = Image.new('RGB', (960, 540))
draw = ImageDraw.Draw(city)
for y in range(city.height):
    t = y / city.height
    draw.line((0, y, 959, y), fill=(30 + int(98*t), 42 + int(53*t), 80 + int(69*t)))
for x, y, color in [(100, 190, '#297d99'), (760, 70, '#71559d'), (605, 390, '#d88f96')]:
    draw.ellipse((x-210, y-120, x+210, y+120), fill=color)
city = city.filter(ImageFilter.GaussianBlur(95))
draw = ImageDraw.Draw(city)
for horizon, base in [(350, 54), (435, 31), (515, 14)]:
    x = -10
    while x < city.width:
        width = rng.randrange(24, 72, 4)
        top = horizon - rng.randrange(10, 145, 5)
        shade = base + rng.randrange(15)
        draw.rectangle((x, top, x+width, 540), (shade, shade+13, shade+38))
        for i in range(x+5, x+width-3, 8):
            for j in range(top+7, 540, 10):
                if rng.random() < .31:
                    draw.rectangle((i, j, i+3, j+4), rng.choice(['#ffc88f', '#a1e4ff', '#918adb']))
        x += width + rng.randint(1, 4)
out = Path(__file__).resolve().parents[1] / 'mods/office-aurora/midnight.jpg'
city.filter(ImageFilter.GaussianBlur(5)).resize((1920, 1080)).save(out, quality=94)

# Broad backlight and two soft folds, baked before the cards tint the image.
# Use a new asset path when changing the recipe: Herdr caches images by path.
def silk(x, y):
    sweep = y - .54 + .28 * sin(4.5*x - 2.5) + .32*x
    rim = y - 1.04 + .35 * sin(3.9*x + 1.2)
    pearl = exp(-45*sweep*sweep) * (.9 - .55*x)
    lilac = exp(-6*(x-.87)**2 - 9*(y-.26)**2)
    blush = exp(-14*(x-.08)**2 - 6*(y-.66)**2)
    light = 68 - 29*y + 39*pearl + 28*exp(-95*rim*rim) + 12*sin(8*x+3*y)
    return (round(light + 55*lilac + 70*blush + 32*pearl),
            round(light + 43*lilac + 37*blush + 34*pearl),
            round(light + 21 + 85*lilac + 30*blush + 43*pearl))

silk_bg = Image.new('RGB', (640, 360))
silk_bg.putdata([silk(x/640, y/360) for y in range(360) for x in range(640)])
silk_bg.resize((1920, 1080)).save(out.with_name('violet-silk.jpg'), quality=96)

# A narrow top-edge glint with a feathered falloff into the control.
glint = Image.new('RGBA', (144, 56))
for y in range(glint.height):
    for x in range(glint.width):
        strength = 128*exp(-y*y/5) + 39*exp(-y*y/540)
        alpha = round(strength * exp(-((x-72)/32)**2))
        glint.putpixel((x, y), (249, 245, 255, alpha))
glint.save(out.parents[1] / 'office-tabs/glint.png')
