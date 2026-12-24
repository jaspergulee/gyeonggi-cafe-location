"""화면과 지도에 쓰는 글자만 담은 글꼴

uv run --group web python src/fonts.py
"""

import json
import re
from collections import Counter

import geopandas as gpd
import pandas as pd
from fontTools import subset

from address import tables
from backdrop import ASSETS
from config import DATA, ROOT

BASIC = "".join(map(chr, range(32, 127))) + "·–—‘’“”…×°㎡→←↑↓≥≤±"


def map_names() -> str:
    """지도에 두 번 이상 나오는 글자"""
    names = pd.read_parquet(DATA / "osm" / "named.parquet", columns=["name"])["name"]
    roads = gpd.read_parquet(DATA / "osm" / "roads.parquet", columns=["name", "geometry"])["name"]
    count = Counter("".join([*names.dropna().unique(), *roads.dropna().unique()]))
    return "".join(c for c, n in count.items() if n > 1 and re.match(r"[가-힣]", c))


def page_text() -> str:
    web = ROOT / "src" / "web"
    files = [*web.glob("*.html"), *web.glob("*.js"), *web.glob("*.css")]
    text = "".join(p.read_text(encoding="utf-8") for p in files)
    return "".join(set(re.findall(r"[가-힣]", text)))


def address_text() -> str:
    columns = [T[c].astype(str) for T in tables().values() for c in ("city", "town", "key")]
    return "".join(set("".join(v for s in columns for v in s.unique())))


def save(source: str, name: str, text: str) -> None:
    options = subset.Options(flavor="woff2", layout_features=["*"], notdef_outline=True)
    font = subset.load_font(str(DATA / "fonts" / source), options)
    tool = subset.Subsetter(options)
    tool.populate(text=text)
    tool.subset(font)
    subset.save_font(font, str(ASSETS / name), options)
    size = (ASSETS / name).stat().st_size
    print(name, len(font.getGlyphOrder()), f"{size / 1e3:.0f}KB")


def main() -> None:
    marks = (ASSETS / "landmarks.json", ASSETS / "borders.json")
    marks = json.dumps(
        [json.loads(p.read_text(encoding="utf-8")) for p in marks], ensure_ascii=False
    )
    page = BASIC + page_text()
    save("body.woff2", "body.woff2", page + marks + address_text() + map_names())
    save("title.ttf", "title.woff2", page)


if __name__ == "__main__":
    main()
