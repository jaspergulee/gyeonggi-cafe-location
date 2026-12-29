"""Builds the dashboard, a single HTML file in Korean and English

uv run python src/dashboard.py
uv run python src/dashboard.py --page  # after changes to text, color or layout: no new computation
"""

import base64
import json
import re
import sys

import numpy as np

import address
import geo
from config import NEAR, OUT, ROOT, WALK
from evaluate import load
from grid_model import SPACING, Panel
from spot_model import FAR, Spots
from stats import percentile

PAGE = ROOT / "index.html"
SOURCE = ROOT / "src"
SCRIPTS = [
    "roman", "data", "analyze", "address", "charts", "notes", "cup", "layers", "maps", "panel",
    "summary", "cupmap", "scene", "main",
]  # fmt: skip
LANGUAGES = ["ko", "en"]
TYPES = {".webp": "image/webp", ".woff2": "font/woff2"}
RESOLUTION = 2.5  # step of the stored coordinates (m)


def encode(values, dtype: str) -> str:
    return base64.b64encode(np.asarray(values).astype("<" + dtype).tobytes()).decode()


def encode_xy(xy: np.ndarray) -> dict:
    origin = np.floor(xy.min(0))
    x, y = np.round((xy - origin) / RESOLUTION).T
    return {"o": origin.tolist(), "x": encode(x, "u2"), "y": encode(y, "u2")}


def road_data(spots: Spots, score: np.ndarray) -> dict:
    """Roadside points, packed in the order of a 300 m grid"""
    u, X, step = spots.xy / SPACING, spots.features(), np.log1p(FAR) / 255
    low = np.floor(u.min(0))
    cells, cell, count = np.unique(
        np.floor(u) - low, axis=0, return_inverse=True, return_counts=True
    )
    order = np.argsort(cell, kind="stable")
    town = spots.points["town"].str.removeprefix("경기도 ")
    town = town.str.replace(r"시(?=.+구 )", "시 ", regex=True)
    names, town = np.unique(town.to_numpy(str), return_inverse=True)
    x, y = (u[order] % 1 * 256).astype(int).T
    rank = spots.points["view_rank"].to_numpy()
    view = np.where(np.isnan(rank), 255, np.round(np.nan_to_num(rank) / 50 * 127))
    distances = np.round(X[order] / step)
    return {
        "gx": encode(cells[:, 0], "u2"),
        "gy": encode(cells[:, 1], "u2"),
        "g0": ((low + 0.5) * SPACING).tolist(),
        "n": encode(count, "u1"),
        "x": encode(x, "u1"),
        "y": encode(y, "u1"),
        "p": encode(np.round(score[order] * 100), "u2"),
        "town": encode(town[order], "u1"),
        "names": names.tolist(),
        "step": step,
        "near": NEAR,
        **{key: encode(distances[:, j], "u1") for j, key in enumerate(["food", "cafe", "road"])},
        "view": encode(view[order], "u1"),
    }


def cafe_data(panel: Panel) -> dict:
    ev = panel.events
    return {
        "x": ev["x"].round(1).tolist(),
        "y": ev["y"].round(1).tolist(),
        "year": ev["year"].tolist(),
        "area": ev["site_area"].round().astype(int).tolist(),
        "end": ev["end"].dt.year.where(ev["closed"], 0).astype(int).tolist(),
    }


def apartment_data(spots: Spots) -> dict:
    tree = geo.apartments()
    nearby = np.nonzero(spots.tree.query(tree.data, distance_upper_bound=1500)[0] < 1500)[0]
    nearest = tree.query(spots.xy, 3, workers=-1)[1]
    return encode_xy(tree.data[np.union1d(nearby, nearest)])


def address_data() -> dict:
    out = {}
    for kind, T in address.tables().items():
        keys = address.KEYS[kind]
        T = T.sort_values([*keys, "n", "sub"])
        names = [
            [k[0], k[1] if kind == "parcel" else sorted(g["town"].unique()), k[-1], len(g)]
            for k, g in T.groupby(keys)
        ]
        out[kind] = {
            "names": names,
            "acc": address.errors(T, kind),
            "n": encode(T["n"], "u2"),
            "sub": encode(T["sub"], "u2"),
            **encode_xy(T[["x", "y"]].to_numpy()),
        }
    return out


def embed(name: str) -> str:
    path = SOURCE / "web" / "assets" / name
    code = base64.b64encode(path.read_bytes()).decode()
    return f"data:{TYPES[path.suffix]};base64,{code}"


def art() -> dict:
    files = {"relief": "relief.webp", "body": "body.woff2", "title": "title.woff2"}
    tables = {
        name: json.loads((SOURCE / "web" / "assets" / f"{name}.json").read_text(encoding="utf-8"))
        for name in ("borders", "landmarks")
    }
    return {key: embed(name) for key, name in files.items()} | tables


def notes(text: str) -> dict[str, list[str]]:
    """Paragraphs under each heading"""
    _, *parts = re.split(r"^## (.+)$", text, flags=re.MULTILINE)
    paragraphs = lambda body: [" ".join(p.split()) for p in re.split(r"\n\s*\n", body) if p.strip()]
    return {title.strip(): paragraphs(body) for title, body in zip(parts[::2], parts[1::2])}


def assemble(data: dict) -> str:
    read = lambda name: (SOURCE / name).read_text(encoding="utf-8")
    pack = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    style = re.sub(r"assets/([\w.]+)", lambda m: embed(m[1]), read("web/style.css"))
    parts = {
        "__MAP_STYLE__": read("vendor/maplibre-gl.css"),
        "__MAP_LIBRARY__": read("vendor/maplibre-gl.js").split("//# sourceMappingURL")[0],
        "__STYLE__": style,
        "__WORDS__": read("web/words.js"),
        "__SCRIPT__": "\n".join(read(f"web/{name}.js") for name in SCRIPTS),
        "__ART__": pack(art()),
        "__NOTES__": pack({lang: notes(read(f"web/notes.{lang}.md")) for lang in LANGUAGES}),
        "__DATA__": pack(data),
    }
    page = read("web/page.html")
    for key, value in parts.items():
        page = page.replace(key, value)
    return page


def calculate() -> dict:
    panel, spots, model = load()
    return {
        "road": road_data(spots, percentile(model.fit().score())),
        "cafes": cafe_data(panel),
        "apt": apartment_data(spots),
        "walk": WALK,
        "places": address_data(),
        "res": json.loads((OUT / "results.json").read_text(encoding="utf-8")),
    }


def embedded() -> dict:
    """Results stored in the page built before"""
    text = PAGE.read_text(encoding="utf-8").split("const DATA = ", 1)[1]
    return json.JSONDecoder().raw_decode(text)[0]


def main() -> None:
    data = embedded() if "--page" in sys.argv else calculate()
    PAGE.write_text(assemble(data), encoding="utf-8")
    print(f"{PAGE.name} {PAGE.stat().st_size / 1e6:.1f}MB")


if __name__ == "__main__":
    main()
