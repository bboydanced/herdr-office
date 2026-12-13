#!/usr/bin/env python3
"""Generate the seamless color and alpha fields for the Office aurora."""

import math
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    sys.exit(f"Pillow is required: {sys.executable} -m pip install pillow")

WIDTH, HEIGHT = 432, 144
EDGE_DEPTH = 40
FRAMES, FRAME_MS = 72, 120
OUT = Path(__file__).resolve().parents[1] / "mods/office-aurora"
# Cobalt, iris, coral, violet, sky blue, and emerald, like Prism's dark horizon.
STOPS = ((63, 125, 224), (135, 100, 200), (206, 88, 108),
         (126, 104, 212), (74, 164, 216), (45, 154, 130))


def smooth(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def color(phase: float) -> tuple[int, int, int]:
    pos = (phase % 1) * len(STOPS)
    i = math.floor(pos)
    mix = smooth(pos - i)
    a, b = STOPS[i], STOPS[(i + 1) % len(STOPS)]

    def channel(x: int, y: int) -> int:
        return round(math.sqrt((1 - mix) * x * x + mix * y * y))

    return channel(a[0], b[0]), channel(a[1], b[1]), channel(a[2], b[2])


PALETTE = tuple(color(i / 1024) for i in range(1024))


def frame(index: int) -> Image.Image:
    t = math.tau * index / FRAMES
    im = Image.new("RGBA", (WIDTH, HEIGHT))
    px = im.load()
    assert px is not None
    y_values = [1 - y / (HEIGHT - 1) for y in range(HEIGHT)]
    fade = [1 - smooth(v / 0.92) for v in y_values]
    for x in range(WIDTH):
        u = x / (WIDTH - 1)
        swell = math.sin(math.tau * u - t)
        return_wave = math.sin(1.5 * math.tau * u + 2 * t + 0.8)
        crest = 0.16 + 0.076 * swell + 0.035 * return_wave
        span = 0.24 + 0.035 * return_wave
        strength = (0.83 + 0.11 * swell + 0.06 * return_wave) * (0.68 + 0.32 * smooth(min(u, 1 - u) / 0.20))
        hue = 0.84 * u - index / FRAMES + 0.07 * return_wave
        for y, v in enumerate(y_values):
            if fade[y] == 0:
                continue
            broad = math.exp(-((v - crest) / span) ** 2)
            rim = math.exp(-((v + 0.015) / 0.13) ** 2)
            alpha = round(255 * strength * (0.84 * broad + 0.16 * rim) * fade[y])
            if alpha:
                rgb = PALETTE[math.floor((hue + 0.19 * v) * 1024) % 1024]
                px[x, y] = (*rgb, alpha)
    return im


def save(name: str, frames: list[Image.Image]) -> None:
    frames[0].save(OUT / f"{name}.webp", save_all=True, append_images=frames[1:],
                   duration=FRAME_MS, loop=0, quality=84, method=4)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    edges = (("top", 180, 12), ("left", 270, 24), ("right", 90, 36))
    if "--stills" in sys.argv:
        frame(0).save(OUT / "bottom.png", optimize=True)
        for name, angle, offset in edges:
            frame(offset).resize((WIDTH, EDGE_DEPTH)).rotate(angle, expand=True).save(OUT / f"{name}.png", optimize=True)
        return
    bottom = [frame(i) for i in range(FRAMES)]
    save("bottom", bottom)
    bottom[0].save(OUT / "bottom.png", optimize=True)
    narrow = [im.resize((WIDTH, EDGE_DEPTH)) for im in bottom]
    # Rotate the same softly feathered profile: brightness is always nearest
    # the outer edge. Phase offsets keep the corners from pulsing in unison.
    for name, angle, offset in edges:
        frames = [narrow[(i + offset) % FRAMES].rotate(angle, expand=True) for i in range(FRAMES)]
        save(name, frames)
        frames[0].save(OUT / f"{name}.png", optimize=True)


if __name__ == "__main__":
    main()
