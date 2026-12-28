#!/usr/bin/env python3
"""Draw the link-preview card into static/og.png: the site's night sky with the wordmark.

Usage: uv run --with numpy --with pillow --with fonttools --with brotli tools/og_image.py

The same picture as the header in static/sky.js, at 3 screen pixels per art pixel: the brightest star over Purdue, its
neighbours in their true positions, dithered clouds and the horizon. The moment is fixed (MOMENT), so reruns match.
"""

import io
import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

STATIC = Path(__file__).resolve().parent.parent / "static"
MOMENT = datetime(2026, 12, 28, 2, tzinfo=timezone.utc)  # 9pm in West Lafayette
LAT, LON = math.radians(40.4237), -86.9212
PX, W, H = 3, 400, 210  # 1200 x 630
HORIZON = 176
STAR = (288, 66)
DEG = 4.6  # art pixels per degree
BRIGHT, FAINT, CLOUD_LIT, CLOUD = 214, 112, 150, 62


def bayer(n):
    m = np.zeros((1, 1))
    while len(m) < n:
        m = np.block([[4 * m, 4 * m + 2], [4 * m + 3, 4 * m + 1]])
    return (m + 0.5) / m.size


DITHER = np.tile(bayer(8), (H // 8 + 1, W // 8 + 1))[:H, :W]
grey = np.zeros((H, W), np.uint8)


def put(x, y, v):
    x, y = round(x), round(y)
    if 0 <= x < W and 0 <= y < HORIZON:
        grey[y, x] = max(grey[y, x], v)


def draw_stars():
    flat = json.loads((STATIC / "stars.json").read_text(encoding="utf-8"))["stars"]
    days = MOMENT.timestamp() / 86400 + 2440587.5 - 2451545
    sidereal = 280.46061837 + 360.98564736629 * days + LON
    up = []
    for ra, dec, mag in zip(flat[::3], flat[1::3], flat[2::3]):
        hour, d = math.radians(sidereal - ra / 100), math.radians(dec / 100)
        v = np.array([  # east, north, up
            -math.cos(d) * math.sin(hour),
            math.sin(d) * math.cos(LAT) - math.cos(d) * math.sin(LAT) * math.cos(hour),
            math.sin(d) * math.sin(LAT) + math.cos(d) * math.cos(LAT) * math.cos(hour),
        ])
        if v[2] > 0:
            up.append((v, mag / 100))
    lead = up[0][0]
    flat_len = math.hypot(lead[0], lead[1])
    right = np.array([lead[1], -lead[0], 0]) / flat_len
    above = np.array([-lead[2] * lead[0] / flat_len, -lead[2] * lead[1] / flat_len, flat_len])
    for v, mag in up[1:]:
        angle = math.acos(min(1, v @ lead))
        k = math.degrees(angle) / math.sin(angle) * DEG
        x, y = STAR[0] + v @ right * k, STAR[1] - v @ above * k
        put(x, y, BRIGHT if mag < 3.8 else FAINT)
        arm = 3 if mag < 1.3 else 2 if mag < 2.2 else 1 if mag < 3.1 else 0
        for i in range(1, arm + 1):
            for dx, dy in ((i, 0), (-i, 0), (0, i), (0, -i)):
                put(x + dx, y + dy, FAINT if i == arm else BRIGHT)


def draw_burst(size):
    rng = np.random.default_rng(3)
    reach = math.ceil(46 * size)
    for y in range(-reach, reach + 1):
        for x in range(-reach, reach + 1):
            r = math.hypot(x, y) / size
            if r < 4.5 or 1.1 * math.exp(-r / 9) > 0.12 + rng.random() * 0.88:
                put(STAR[0] + x, STAR[1] + y, 244 if r < 14 else BRIGHT)
    for i in range(16):
        a = i * math.pi / 8
        length = (92 if i % 8 == 0 else 58 if i % 4 == 0 else 34 if i % 2 == 0 else 22) * size
        for t in range(int(length)):
            f = t / length
            if (i % 4 == 0 and f < 0.7) or t % 3 == 0:
                put(STAR[0] + math.cos(a) * t, STAR[1] + math.sin(a) * t, 244 if f < 0.45 else BRIGHT if f < 0.75 else FAINT)


def draw_clouds(x0, x1, top, count, seed):
    rng = np.random.default_rng(seed)
    base, puffs = HORIZON + 4, []
    for _ in range(count):
        u, low = rng.random(2)
        hill = math.sin(math.pi * u) ** 0.8
        puffs.append((x0 + (x1 - x0) * u, base - (base - top) * hill * (1 - low), 4 + 13 * (0.35 + 0.65 * low) * (0.6 + 0.4 * rng.random())))
    yy, xx = np.mgrid[0:H, 0:W]
    for cx, cy, r in sorted(puffs, key=lambda p: p[1]):
        dx, dy = (xx - cx) / r, (yy - cy) / r
        d = np.hypot(dx, dy) + np.sin(xx * 1.3 + yy * 0.7) * np.cos(yy * 1.1) * 0.1
        light = dx * 0.42 - dy * 0.72 + np.sqrt(np.clip(1 - d * d, 0, 1)) * 0.42
        inside = (d < 1) & (yy < HORIZON)
        grey[inside] = np.where(light > 0.86 + 0.3 * (DITHER - 0.5), CLOUD_LIT, CLOUD)[inside]


def wordmark():
    font = TTFont(STATIC / "fonts/geist-black-wordmark.woff2")
    font.flavor = None
    buf = io.BytesIO()
    font.save(buf)
    buf.seek(0)
    mask = Image.new("L", (W * PX, H * PX), 0)
    ImageDraw.Draw(mask).text((66, 390), "gl00m", font=ImageFont.truetype(buf, 208), fill=255, anchor="ls")
    fade = np.clip((np.arange(H) - 112) / 26, 0, 1)[:, None] * 0.5
    ink = np.where(DITHER < fade, 112, 244).astype(np.uint8)
    return mask, Image.fromarray(ink).resize((W * PX, H * PX), 0).convert("RGB")


def main():
    draw_stars()
    draw_burst(0.95)
    draw_clouds(150, 236, HORIZON - 14, 22, 8)
    draw_clouds(262, 392, HORIZON - 36, 90, 5)
    grey[HORIZON] = 110
    grey[HORIZON + 1, ::3] = 80
    im = Image.fromarray(grey).resize((W * PX, H * PX), 0).convert("RGB")
    mask, ink = wordmark()
    clear = Image.fromarray(np.zeros((H * PX, W * PX), np.uint8))
    box = mask.getbbox()
    clear.paste(255, (box[0] - 12, box[1] - 12, box[2] + 12, box[3] + 12))
    im.paste((0, 0, 0), mask=clear)
    im.paste(ink, mask=mask)
    im.save(STATIC / "og.png", optimize=True)


if __name__ == "__main__":
    main()
