"""Bake the remaining LoL mascot clips and their contact sheet. Python + Pillow, PyGObject/librsvg, pycairo."""
from io import BytesIO
from math import cos, sin, tau
from pathlib import Path
import cairo
import gi
gi.require_version('Rsvg', '2.0')
from gi.repository import Rsvg
import sys
try:
    from PIL import Image, ImageDraw, ImageOps
except ImportError:
    sys.exit(f"{__file__} needs Pillow: {sys.executable} -m pip install pillow")

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'mods/office-mascots/art'


def sprite(name, w, h):
    svg = Rsvg.Handle.new_from_file(str(ART / (name+'.svg')))
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    box = Rsvg.Rectangle(); box.x = box.y = 0; box.width = w; box.height = h
    svg.render_document(cairo.Context(surface), box)
    buf = BytesIO(); surface.write_to_png(buf); buf.seek(0)
    return Image.open(buf).convert('RGBA')


def clips():
    wave = sprite('tidal-crest', 144, 76)
    fist = sprite('rocket-fist-r', 32, 24)
    gate = sprite('magic-gate', 40, 58)
    lamp = sprite('soul-lantern', 27, 32)
    pearl = sprite('dark-sphere', 20, 20)
    names = ['tidal', 'jet', 'gate', 'lantern', 'sphere', 'kiss', 'poly', 'lux']
    frames = {k: [] for k in names}
    for i in range(8):
        a = tau*i/8
        # Roll the silhouette in horizontal slices; keep the waterline pinned.
        im = Image.new('RGBA', wave.size)
        for y in range(76):
            dx = round(5*(1-y/75)**2*sin(a+y/18))
            im.paste(wave.crop((0,y,144,y+1)), (dx,y))
        d = ImageDraw.Draw(im)
        for j in range(4):
            q = ((i+2*j)%8)/8
            x,y = 100+round(q*27)+j*2, 17-round(48*q*(1-q))+round(q*q*18)
            d.ellipse((x,y,x+2,y+2),fill='#ddffff')
        frames['tidal'].append(im)
        im=fist.copy(); d=ImageDraw.Draw(im); tip=round(3+3*cos(a))
        d.polygon([(8,9),(tip,11),(0,12),(tip,13),(8,15)],fill='#39b7ff'); d.line((tip,12,8,12),fill='#efffff',width=2)
        frames['jet'].append(im)
        im=gate.copy(); d=ImageDraw.Draw(im)
        for j in range(3):
            b=a+tau*j/3; x,y=round(20+6*cos(b)),round(28+11*sin(b)); d.line((x,y,x+1,y+2),fill='#fff5bf',width=2)
        frames['gate'].append(im)
        im=lamp.copy(); d=ImageDraw.Draw(im); k=round(2*sin(a)); d.polygon([(10,19),(12+k,11),(14,15),(16,18),(13,20)],fill='#9fffd0'); d.line((12,18,13+k,15),fill='white')
        frames['lantern'].append(im.rotate(round(7*sin(a)),center=(13,4),resample=Image.BICUBIC))
        im=pearl.copy(); d=ImageDraw.Draw(im); x,y=round(10+8*cos(a)),round(10+4*sin(a)-3*cos(a)); d.ellipse((x-1,y-1,x+1,y+1),fill='#fff1ff'); frames['sphere'].append(im)
        im=Image.new('RGBA',(24,24)); d=ImageDraw.Draw(im); k=round(1.5*cos(a)); y=6+round(sin(a))
        d.polygon([(12,y+2),(9,y-1),(5-k,y),(3-k,y+4),(4-k,y+7),(12,y+14+k),(20+k,y+7),(21+k,y+3),(18+k,y),(15,y-1)],fill='#ff69b8',outline='#912c72'); d.line((6-k,y+4,8,y+2),fill='#fff2fd',width=2); frames['kiss'].append(im)
        im=Image.new('RGBA',(24,24)); d=ImageDraw.Draw(im)
        for r,c in [(11,'#a16dff'),(7,'#ffe5aa')]:
            points=[]
            for j in range(8):
                b=a/4+tau*j/8; radius=r if j%2==0 else r*.34
                points.append((round(12+radius*cos(b)),round(12+radius*sin(b))))
            d.polygon(points,fill=c)
        frames['poly'].append(im)
        # One-shot prismatic discharge: hot cross, spectral ring, then a clear frame.
        im=Image.new('RGBA',(36,36)); d=ImageDraw.Draw(im)
        if i<7:
            r=[3,7,11,14,15,16,17][i]
            for j,c in enumerate(['#ffadf1','#fff5b2','#88efff']):
                d.arc((18-r,18-r,18+r,18+r),120*j+6*i,120*j+6*i+100-10*i,fill=c,width=2)
            k=[7,14,10,6,3,2,1][i]; d.polygon([(18-k,18),(16,16),(18,18-k),(20,16),(18+k,18),(20,20),(18,18+k),(16,20)],fill='#fff8dd')
        frames['lux'].append(im)
    return frames


def build():
    frames=clips(); sheet=[]
    for name, seq in frames.items():
        sides={'-r':seq,'-l':[ImageOps.mirror(im) for im in seq]} if name in ('jet','tidal') else {'':seq}
        for side, ims in sides.items():
            ims[0].save(ART/f'signature-{name}{side}.webp',save_all=True,append_images=ims[1:],lossless=True,method=2,duration=55 if name=='lux' else 75,loop=1 if name=='lux' else 0)
            if name in ('tidal', 'sphere'):
                # Fade the same artwork without keeping an animated image alive.
                ims[0].save(ART/f'signature-{name}{side}-still.png', optimize=True)
    labels=['Tidal Wave','Rocket Grab','Magic Gate','Soul Lantern','Dark Sphere','Charm','Polymorph','Final Spark']
    for i in range(8):
        im=Image.new('RGBA',(608,212),'#242033'); d=ImageDraw.Draw(im)
        for j,(seq,label) in enumerate(zip(frames.values(),labels)):
            tile=seq[i]; x=j%4*152; y=j//4*106
            im.alpha_composite(tile,(x+(152-tile.width)//2,y+(76-tile.height)//2)); d.text((x+12,y+80),label,fill='#f4eaff')
        sheet.append(im.convert('RGB'))
    (ROOT / 'art-preview').mkdir(exist_ok=True)
    sheet[0].save(ROOT/'art-preview/signature-spells.gif',save_all=True,append_images=sheet[1:],duration=90,loop=0)


if __name__ == '__main__':
    build()
