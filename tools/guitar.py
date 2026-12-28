#!/usr/bin/env python3
"""Render the Mini blog's ASCII guitar into static/guitar.txt (frames separated by form feeds).

Usage: uv run --with numpy --with pillow --with scipy --with fonttools --with brotli tools/guitar.py [preview.png]

A thinline semi-acoustic is built from flat parts at different heights, turned about its neck, and splatted into a
depth-sorted image. Each text cell then takes the Geist Mono character whose shape is closest to that patch of image.
static/style.css sets the cell size (.sprite: 4.2 x 7px); blog.js picks the frame from the cursor position.
"""

import io
import sys
from pathlib import Path

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
from scipy.interpolate import splev, splprep
from scipy.ndimage import distance_transform_edt, gaussian_filter

STATIC = Path(__file__).resolve().parent.parent / "static"
COLS, ROWS, FRAMES = 150, 88, 25
MAX_TURN = 58  # degrees either side of face-on
CW, CH = 6, 10  # image pixels per text cell
TILT = np.radians(-42)  # neck leans up and to the right
SCALE = 10.3  # image pixels per centimetre
RES = 20  # part-map pixels per centimetre
X0, Y0, W, H = -20, -26, 40, 100  # part-map area in centimetres
CHARS = " .,:;'`-_=+*/\\|()<>!?ivxcoszTLJYUVXCOSZ17%#&@$MW80"


def to_map(points):
    return [((x - X0) * RES, (y - Y0) * RES) for x, y in points]


def mask(draw_fn) -> np.ndarray:
    im = Image.new("L", (W * RES, H * RES), 0)
    draw_fn(ImageDraw.Draw(im))
    return np.asarray(im) > 127


def polygon(points):
    return mask(lambda d: d.polygon(to_map(points), fill=255))


def smooth(points, n=900):
    x, y = np.array(points + points[:1], float).T
    spline, _ = splprep([x, y], s=0, per=True)
    return list(zip(*splev(np.linspace(0, 1, n), spline)))


def line(points, width):
    return mask(lambda d: d.line(to_map(points), fill=255, width=max(1, int(width * RES)), joint="curve"))


def discs(centres, r):
    def draw(d):
        for x, y in centres:
            (a, b), (c, e) = to_map([(x - r, y - r), (x + r, y + r)])
            d.ellipse([a, b, c, e], fill=255)
    return mask(draw)


BODY = smooth([
    (-3, 17.6), (-8, 19), (-12.8, 17), (-14.4, 11.5), (-12.6, 5), (-11.8, 0), (-13.4, -6), (-15.8, -12.5),
    (-13.6, -18.6), (-7, -21.6), (0, -22), (7, -21.6), (13.6, -18.6), (15.8, -12.5), (13.4, -6), (11.9, -1),
    (12.6, 4), (14.2, 9), (13.2, 13.6), (10.2, 14.4), (7.4, 11.6), (4.6, 10.4), (2.6, 13), (1, 16.8),
])
HEAD = smooth([
    (-2.2, 48.5), (-2.8, 51), (-4.2, 53), (-4.2, 58), (-3.6, 63), (-1.6, 66.2), (1.6, 66), (3.2, 63.4),
    (2.2, 60.6), (2.6, 57), (2.6, 52), (2.2, 48.5),
])
F_HOLE = [(-8.2, 3.6), (-9.6, 4), (-10, 2.6), (-9, 0), (-9.2, -3), (-10.4, -5.6), (-11.4, -5.4), (-11, -4)]


def parts():
    """Flat parts as (mask, height cm, brightness, thickness of its side wall)."""
    neck_w = lambda y: 2.8 - (y - 11) / 37 * 0.65  # noqa: E731
    fret_y = [48 - 62 * (1 - 2 ** (-i / 12)) for i in range(22)]
    frets = mask(lambda d: [d.line(to_map([(-neck_w(y), y), (neck_w(y), y)]), fill=255, width=6) for y in fret_y])
    dots = [(0, (fret_y[i] + fret_y[i - 1]) / 2) for i in (3, 5, 7, 9, 15, 17, 19)]
    pegs = [(-5.6, 52.6 + 2.1 * i) for i in range(6)]
    string_ends = [((i - 2.5) * 1.05, -14, (i - 2.5) * 0.7, 49) for i in range(6)]
    return [
        (polygon(BODY), 2.2, 0.17, 4.4),
        (polygon(smooth([(3.2, 10), (6.8, 10.6), (10.6, 11.8), (11.6, 8), (10, 3), (10.2, -2), (9.4, -6), (3.4, -7.5),
                         (-4, -7), (-5.4, -1), (-5.6, 8), (-4, 14), (0, 14.4)])), 2.35, 0.5, 0),
        (line(F_HOLE, 0.95) | discs([(-8.4, 3.2), (-10.9, -4.9)], 0.85), 2.36, 0.0, 0),
        (polygon([(-4.2, -9.4), (4.2, -9.4), (4.2, -16), (-4.2, -16)]), 2.7, 1.0, 0.4),
        (polygon([(-3.6, -13), (3.6, -13), (3.6, -14.2), (-3.6, -14.2)]), 2.9, 0.15, 0),
        (polygon([(-3.8, 9.6), (3.8, 9.6), (3.8, 7.2), (-3.8, 7.2)]), 2.8, 1.0, 0.4),
        (polygon([(7.2, -7), (9.6, -7), (11.4, -17), (9, -17.4)]), 2.5, 0.95, 0),
        (discs([(8.9, -10.2), (9.7, -14.4)], 1.15), 3.6, 0.55, 1.2),
        (polygon([(-2.8, 10.6), (2.8, 10.6), (2.15, 48.5), (-2.15, 48.5)]), 3.1, 0.2, 2.2),
        (frets, 3.2, 0.95, 0),
        (discs(dots, 0.55), 3.15, 0.95, 0),
        (polygon(HEAD), 2.5, 0.45, 1.4),
        (discs(pegs, 0.8) | mask(lambda d: [d.line(to_map([(x, y), (-4, y)]), fill=255, width=8) for x, y in pegs]), 2.0, 1.0, 0.8),
        (discs([(-3.1 + 0.42 * i, 52.6 + 2.1 * i) for i in range(6)], 0.5), 3.0, 1.0, 0),
        (mask(lambda d: [d.line(to_map([(a, b), (c, e)]), fill=255, width=2) for a, b, c, e in string_ends]), 3.5, 0.85, 0),
    ]


def point_cloud():
    clouds = []
    for m, z, bright, wall in parts():
        inside = distance_transform_edt(m) / RES
        gy, gx = np.gradient(gaussian_filter(inside, 2))
        iy, ix = np.nonzero(m)
        x, y = ix / RES + X0, iy / RES + Y0
        n = np.zeros((len(ix), 3))
        n[:, 0] = x / 45  # a slight arch, so the highlight travels across the top as it turns
        n[:, 2] = 1
        b = np.full(len(ix), bright)
        if wall > 4:  # body: rolled edge with pale binding
            rim = inside[iy, ix]
            edge = np.clip(1 - rim / 0.9, 0, 1)
            slope = np.hypot(gx, gy)[iy, ix] + 1e-6
            n[:, 0] -= edge * gx[iy, ix] / slope
            n[:, 1] -= edge * gy[iy, ix] / slope
            b[rim < 0.55] = 0.95
        clouds.append(np.column_stack([x, y, np.full(len(ix), z), n, b]))
        if wall:
            on_rim = inside[iy, ix] <= 1.5 / RES
            rx, ry = ix[on_rim], iy[on_rim]
            slope = np.hypot(gx, gy)[ry, rx] + 1e-6
            wn = np.column_stack([-gx[ry, rx] / slope, -gy[ry, rx] / slope, np.zeros(len(rx))])
            for h in np.arange(0, wall, 0.06):
                clouds.append(np.column_stack([
                    rx / RES + X0, ry / RES + Y0, np.full(len(rx), z - h), wn, np.full(len(rx), min(0.3, bright)),
                ]))
    cloud = np.vstack(clouds)
    cloud[:, 3:6] /= np.linalg.norm(cloud[:, 3:6], axis=1, keepdims=True)
    return cloud


def render(cloud, turn):
    c, s = np.cos(turn), np.sin(turn)
    spin = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    c, s = np.cos(TILT), np.sin(TILT)
    lean = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    turned = lean @ spin
    p = (cloud[:, :3] - [0, 21.5, 0]) @ turned.T
    n = cloud[:, 3:6] @ turned.T
    light = np.array([-0.2, 0.35, 0.92])
    half = np.array([-0.24, 0.27, 0.93])
    lit = cloud[:, 6] * (0.62 + 0.5 * np.clip(n @ light, 0, 1)) + 0.35 * np.clip(n @ half, 0, 1) ** 40 * (cloud[:, 6] > 0)
    zoom = 1 + p[:, 2] / 160
    px = (COLS * CW * 0.51 + p[:, 0] * SCALE * zoom).astype(int)
    py = (ROWS * CH * 0.485 - p[:, 1] * SCALE * zoom).astype(int)
    ok = (px >= 0) & (py >= 0) & (px < COLS * CW) & (py < ROWS * CH) & (n[:, 2] > -0.05)
    order = np.argsort(p[ok, 2], kind="stable")
    image = np.zeros((ROWS * CH, COLS * CW))
    image[py[ok][order], px[ok][order]] = lit[ok][order]
    return gaussian_filter(np.clip(image, 0, 1), 0.7)


def glyphs():
    font = TTFont(STATIC / "fonts/geist-mono-latin.woff2")
    font.flavor = None
    buf = io.BytesIO()
    font.save(buf)
    buf.seek(0)
    k = 4
    face = ImageFont.truetype(buf, CW * k / 0.6)
    out = []
    for ch in CHARS:
        im = Image.new("L", (CW * k, CH * k), 0)
        ImageDraw.Draw(im).text((0, CH * k * 0.8), ch, font=face, fill=255, anchor="ls")
        small = np.asarray(im, float).reshape(CH, k, CW, k).mean((1, 3)) / 255
        out.append(gaussian_filter(small, 0.9).ravel())
    return np.array(out)


def to_text(image, shapes):
    cells = image.reshape(ROWS, CH, COLS, CW).transpose(0, 2, 1, 3).reshape(-1, CH * CW)
    target = cells ** 1.25 * np.percentile(shapes.mean(1), 97) * 1.25
    # Match overall ink first, then the shape inside the cell.
    ink = (target.mean(1)[:, None] - shapes.mean(1)[None]) ** 2
    shape = ((target**2).mean(1)[:, None] + (shapes**2).mean(1)[None] - 2 * target @ shapes.T / shapes.shape[1])
    best = (6 * ink + shape).argmin(1)
    best[cells.max(1) < 0.09] = 0
    text = np.array(list(CHARS))[best].reshape(ROWS, COLS)
    return "\n".join("".join(r).rstrip() for r in text)


def main():
    cloud, shapes = point_cloud(), glyphs()
    turns = np.radians(np.linspace(-MAX_TURN, MAX_TURN, FRAMES))
    frames = [to_text(render(cloud, t), shapes) for t in turns]
    (STATIC / "guitar.txt").write_text("\f".join(frames), encoding="ascii")
    if len(sys.argv) > 1:
        Image.fromarray((np.hstack([render(cloud, turns[i]) for i in (2, 12, 22)]) * 255).astype("uint8")).save(sys.argv[1])


if __name__ == "__main__":
    main()
