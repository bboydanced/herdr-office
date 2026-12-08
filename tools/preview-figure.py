#!/usr/bin/env python3
"""Paint the blocks recorded by preview-figure.mjs: every role in every state,
2x, on the office floor colour (loops shown at their start), or, given the
--busts JSON, the portraits into mods/office-agents/art/, or, given the --room
JSON, the sidebar's wall and the boss's office, or, given the --fireworks
JSON, the show over the boss's office moment by moment."""

import json
import sys

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError as e:
    sys.exit(f"{__file__} needs Pillow, which {sys.executable} cannot load ({e}): run it with a python3 that has it, or install it there (python3 -m pip install pillow).")

K = 1  # device pixels per point: 1, as on a 1x screen (the sheet is enlarged after)
ZOOM = 3
NOW = 0  # ms into a firework show: where its transitions are


def ease(kind, u):
    if kind == "ease-in":
        return u * u
    if kind == "ease-out":
        return 1 - (1 - u) ** 2
    if kind == "ease-in-out":
        return 2 * u * u if u < 0.5 else 1 - 2 * (1 - u) ** 2
    return u


def glide(a):
    """A transition's value NOW ms into the show."""
    u = (NOW - a["delay"]) / max(1, a["duration"])
    return a["from"] + (a["to"] - a["from"]) * ease(a["easing"], min(1.0, max(0.0, u)))


def rgba(c):
    c = c.lstrip("#")
    if len(c) == 6:
        c += "ff"
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4, 6))


def num(v):
    return float(v[0] if isinstance(v, list) else v) if v is not None else None


def shape(d, x0, y0, x1, y1, rt, rb, fill):
    """A box with its own top and bottom corner radii (Pillow 9.0 has no per-corner)."""
    w, h = x1 - x0, y1 - y0
    if w <= 0 or h <= 0:
        return
    rt, rb = max(0, min(rt, w / 2, h / 2)), max(0, min(rb, w / 2, h / 2))
    if rt >= rb:
        d.rounded_rectangle([x0, y0, x1 - 1, y1 - 1], radius=rt, fill=fill)
        if rb < rt:
            d.rounded_rectangle([x0, y0 + rt, x1 - 1, y1 - 1], radius=rb, fill=fill)
    else:
        d.rounded_rectangle([x0, y0, x1 - 1, y1 - 1], radius=rb, fill=fill)
        d.rounded_rectangle([x0, y0, x1 - 1, y1 - 1 - rb], radius=rt, fill=fill)


def paint(img, n, ox, oy, pw, ph, fade=1.0):
    s = dict(n["s"])
    for prop, a in n.get("anim", {}).items():
        s[{"width": "w", "height": "h"}.get(prop, prop)] = glide(a)
    # Opacity, its parent's included; nothing to draw once it is out.
    fade *= num(s.get("opacity")) if s.get("opacity") is not None else 1.0
    if fade <= 0.002:
        return
    left, top, right, bottom = (num(s.get(k)) for k in ("left", "top", "right", "bottom"))
    w = pw if s.get("w_full") is not None else num(s.get("w"))
    h = ph if s.get("h_full") is not None else num(s.get("h"))
    # Pinned to opposite sides (a frame round its parent): as wide or tall as that leaves.
    if w is None and left is not None and right is not None:
        w = pw - left - right
    if h is None and top is not None and bottom is not None:
        h = ph - top - bottom
    # Pinned to the right or the bottom only (a chart's bars grow up).
    x = ox + (left if left is not None else pw - right - w if right is not None and w else 0)
    y = oy + (top if top is not None else ph - bottom - h if bottom is not None and h else 0)
    for lp in n["loops"]:
        if lp["prop"] == "top":
            y = oy + lp["from"]
        if lp["prop"] == "left":
            x = ox + lp["from"]
    alpha = fade
    for lp in n["loops"]:
        if lp["prop"] == "opacity":
            alpha = fade * max(lp["from"], lp["to"]) * 0.85
    if w and h and (s.get("bg") or s.get("border")):
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        base = num(s.get("rounded")) or 0
        rt = num(s.get("rounded_t")) if s.get("rounded_t") is not None else base
        rb = num(s.get("rounded_b")) if s.get("rounded_b") is not None else base
        x0, y0, x1, y1 = x * K, y * K, (x + w) * K, (y + h) * K
        bw = (num(s.get("border")) or 0) * K
        if bw and s.get("border_color"):
            c = rgba(s["border_color"])
            shape(d, x0, y0, x1, y1, rt * K, rb * K, c[:3] + (int(c[3] * alpha),))
            x0, y0, x1, y1 = x0 + bw, y0 + bw, x1 - bw, y1 - bw
            rt, rb = max(0, rt - bw / K), max(0, rb - bw / K)
        bg = rgba(s["bg"]) if s.get("bg") else None
        if bw and (bg is None or bg[3] == 0):
            # an outlined ring (no fill, or a clear one): punch the inside out
            inner = Image.new("L", img.size, 0)
            shape(ImageDraw.Draw(inner), x0, y0, x1, y1, rt * K, rb * K, 255)
            layer.putalpha(Image.composite(Image.new("L", img.size, 0), layer.getchannel("A"), inner))
        elif bg:
            shape(d, x0, y0, x1, y1, rt * K, rb * K, bg[:3] + (int(bg[3] * alpha),))
        img.alpha_composite(layer)
    if n.get("text"):
        d = ImageDraw.Draw(img)
        size = int((num(s.get("text_size")) or 10) * K)
        try:
            font = ImageFont.truetype("DejaVuSans-Bold.ttf", size)
        except OSError:
            font = ImageFont.load_default()
        d.text((x * K, y * K), n["text"], fill=rgba(s.get("text_color", "#ffffff")), font=font)
    # A clipped box (overflow_hidden) of no size yet hides what it holds.
    if s.get("overflow_hidden") is not None and (w is not None and w <= 0 or h is not None and h <= 0):
        return
    for kid in n["kids"]:
        paint(img, kid, x, y, w if w is not None else pw, h if h is not None else ph, fade)


def show(data, out):
    """The fireworks over the boss's office at each moment asked, one under another,
    with the light show in its window's glass."""
    global NOW
    it = data["show"]
    W, H = it["w"], it["h"]
    img = Image.new("RGBA", (W + 24, len(it["frames"]) * (H + 22) + 10), (24, 26, 40, 255))
    d = ImageDraw.Draw(img)
    for i, t in enumerate(it["frames"]):
        y = 20 + i * (H + 22)
        NOW = t
        d.text((12, y - 15), f"{t} ms (of {it['ms']})", fill=(200, 205, 225, 255))
        frame = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        paint(frame, it["room"], 0, 0, W, H)
        if it.get("glass"):
            glass = Image.new("RGBA", (84, 40), (0, 0, 0, 0))
            paint(glass, it["glass"], 0, 0, 84, 40)
            frame.alpha_composite(glass, (8, 8))
        paint(frame, it["boss"], 12, H - 98, 64, 88)
        paint(frame, it["fx"], 0, 0, W, H)
        img.alpha_composite(frame, (12, y))
    img.resize((img.width * 2, img.height * 2), Image.NEAREST).save(out)


def main():
    data = json.load(open(sys.argv[1]))
    if "show" in data:
        return show(data, sys.argv[2])
    if "busts" in data:
        import os
        out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "mods/office-agents/art")
        n = data["size"]
        for it in data["busts"]:
            img = Image.new("RGBA", (n * K, n * K), (0, 0, 0, 0))
            paint(img, it["node"], 0, 0, n, n)
            img.save(os.path.join(out, f'{it["job"]}.png'))
        print("portraits written:", ", ".join(it["job"] for it in data["busts"]))
        return
    if "rooms" in data:
        W = max(it["w"] for it in data["rooms"]) + 24
        img = Image.new("RGBA", (W, sum(it["h"] + 30 for it in data["rooms"]) + 12), (24, 26, 40, 255))
        d, y = ImageDraw.Draw(img), 18
        for it in data["rooms"]:
            d.text((12, y - 14), it["name"], fill=(200, 205, 225, 255))
            paint(img, it["node"], 12, y, it["w"], it["h"])
            y += it["h"] + 30
        img.resize((img.width * 2, img.height * 2), Image.NEAREST).save(sys.argv[2])
        return
    W, H = data["W"], data["H"]
    cols, rows = data["cols"], data["rows"]
    img = Image.new("RGBA", ((cols * (W + 24) + 12) * K, (rows * (H + 30) + 24) * K), (36, 39, 56, 255))
    d = ImageDraw.Draw(img)
    for it in data["sheet"]:
        d.text((it["x"] * K, (it["y"] - 14) * K), f'{it["job"]} {it["state"]}', fill=(200, 205, 225, 255))
        paint(img, it["node"], it["x"], it["y"], W, H)
    img.resize((img.width * ZOOM, img.height * ZOOM), Image.NEAREST).save(sys.argv[2])


if __name__ == "__main__":
    main()
