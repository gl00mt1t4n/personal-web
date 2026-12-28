#!/usr/bin/env python3
"""Write static/stars.json: every star down to magnitude 4.7, brightest first, for the header sky (static/sky.js).

Usage: python3 tools/stars.py

Positions: d3-celestial's stars.6.json (Hipparcos, BSD licence). Names: the IAU Catalog of Star Names, which gives each
name to exactly one star. Output:
  "stars": one flat list of integers, three per star: right ascension and declination in hundredths of a degree,
           then magnitude in hundredths
  "names": the IAU name of each star in the same order, "" for the many that have none
"""

import json
import re
import urllib.request
from pathlib import Path

STARS = "https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/stars.6.json"
NAMES = "https://www.pas.rochester.edu/~emamajek/WGSN/IAU-CSN.txt"
LIMIT = 4.7


def fetch(url: str) -> str:
    return urllib.request.urlopen(url).read().decode("utf-8")


# Each line starts with the 18-character name; the Hipparcos number follows the magnitude and its band letter.
names: dict[int, str] = {}
for line in fetch(NAMES).splitlines():
    m = re.search(r" -?\d+\.\d+ +[A-Z] +(\d+) ", line)
    if m and line[0] not in "#$":
        names.setdefault(int(m.group(1)), line[:18].strip())

stars = sorted(
    (f["properties"]["mag"], *f["geometry"]["coordinates"], names.get(int(f["id"]), ""))
    for f in json.loads(fetch(STARS))["features"]
    if f["properties"]["mag"] <= LIMIT
)
used = [s[3] for s in stars if s[3]]
assert len(used) == len(set(used)), "a star name is repeated"
flat = [round(100 * v) for mag, ra, dec, _ in stars for v in (ra % 360, dec, mag)]
out = Path(__file__).resolve().parent.parent / "static" / "stars.json"
out.write_text(json.dumps({"stars": flat, "names": [s[3] for s in stars]}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"{len(stars)} stars, {len(used)} named, {out.stat().st_size} bytes")
