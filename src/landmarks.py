"""Landmarks for the 3D map: sights, lakes, mountains, stations, interchanges

uv run --group web python src/landmarks.py
"""

import json
import re

import geopandas as gpd
import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

import geo
from backdrop import ASSETS, districts
from config import CRS, DATA, OUT

KEYS = [
    "tourism", "leisure", "natural", "historic", "waterway", "landuse", "man_made", "railway", "amenity",
]  # fmt: skip
MIN_VISITORS = 30_000
EXCLUDED = (
    r"골프|컨트리|C\.?C|체육|운동장|경기장|빙상장|스피돔|컨벤션|KINTEX|메쎄|수련원|캠퍼스|콘도|호텔"
    r"|파인리조트|서커스|플라잉|후소|한옥기술|해우재|아람누리|잡월드|안성3\.1"
)
LODGING = r"=(?:guest_house|hotel|motel|hostel|chalet|apartment|camp_site|caravan_site|information)"
SIGHTS = r"tourism=(?:attraction|museum|theme_park|zoo|gallery|viewpoint|aquarium)|historic=castle"
GROUNDS = r"leisure=(?:garden|park|nature_reserve)|natural=beach|waterway=waterfall"
ALIAS = {
    "아침고요원예수목원": "아침고요수목원",
    "고성청소년수련원(쁘띠프랑스)": "쁘띠프랑스",
    "영릉(세종대왕)": "세종대왕릉",
    "경기도립 물향기수목원": "물향기수목원",
    "통일전망대": "오두산 통일전망대",
    "경마공원": "렛츠런파크 서울",
    "임진각관광지": "임진각",
    "남한산성 행궁": "남한산성",
    "정약용유적지": "정약용 유적지",
    "군립미술관": "양평군립미술관",
    "일산 호수": "일산호수공원",
    "백운대": "북한산",
}
EXTRA = [
    "남이섬", "양평 두물머리", "프로방스마을", "임진각 평화누리", "행주산성", "남한산성", "자라섬",
    "재인폭포", "비둘기낭폭포", "안성맞춤랜드", "다산 정약용 유적지", "포천아트밸리",
    "한택식물원", "용추계곡", "소금산 출렁다리",
]  # fmt: skip
TEMPLES = [
    "용문사",
    "수종사",
    "신륵사",
    "용주사",
    "칠장사",
    "봉선사",
    "보광사",
    "와우정사",
    "청평사",
]


def clip() -> None:
    """Extracts the named points and areas from the OSM file"""
    import osmium

    source, (west, south, east, north) = str(DATA / "osm" / "south-korea-latest.osm.pbf"), geo.BOX
    reader = osmium.FileProcessor(source).with_locations()
    rows = []
    for o in reader.with_filter(osmium.filter.KeyFilter("name")):
        tags = "|".join(f"{k}={o.tags[k]}" for k in KEYS if k in o.tags)
        if not tags or o.is_relation():
            continue
        nodes = [o] if o.is_node() else [n for n in o.nodes if n.location.valid()]
        if nodes:
            x, y = ([getattr(n, axis) for n in nodes] for axis in ("lon", "lat"))
            x, y = (min(x) + max(x)) / 2, (min(y) + max(y)) / 2
            if west < x < east and south < y < north:
                rows.append([o.tags["name"], x, y, tags, o.tags.get("ele")])
    d = pd.DataFrame(rows, columns=["name", "lon", "lat", "tags", "ele"])
    d.to_parquet(DATA / "osm" / "named.parquet", index=False)


def named() -> pd.DataFrame:
    """One point for each named OSM point or area"""
    if not (DATA / "osm" / "named.parquet").exists():
        clip()
    d = pd.read_parquet(DATA / "osm" / "named.parquet")
    p = gpd.GeoSeries(gpd.points_from_xy(d["lon"], d["lat"]), crs=4326).to_crs(CRS)
    return d.assign(x=p.x.to_numpy(), y=p.y.to_numpy(), key=d["name"].map(plain))


def plain(name: str) -> str:
    return re.sub(r"\(.*?\)|[\s·,.-]", "", name)


def visitors() -> pd.DataFrame:
    """Visitors of each sight in the latest year"""
    text, rows = (DATA / "tourism" / "visitors.xml").read_text(encoding="utf-8"), []
    for row in re.findall(r"<row .*?</row>", text, re.DOTALL):
        name = re.search(r"detail\('[^']+'\);\">(.*?)<img", row, re.DOTALL)
        years = dict(re.findall(r"<Y_(\d{4})>([\d,]+)</Y_", row))
        if name and "<NF_GB>합계" in row and max(years, default="0") >= "2023":
            city = re.search(r"<GUNGU_NM>(.*?)<", row).group(1).replace("특례시", "시")
            count = int(years[max(years)].replace(",", ""))
            rows.append({"name": name.group(1).strip(), "city": city, "visitors": count})
    return pd.DataFrame(rows).sort_values("visitors", ascending=False).drop_duplicates("name")


def sights(places: pd.DataFrame, cities: gpd.GeoDataFrame) -> pd.DataFrame:
    p = places[~places["tags"].str.contains(LODGING)]
    rank = np.select([p["tags"].str.contains(SIGHTS), p["tags"].str.contains(GROUNDS)], [0, 1], 2)
    p = p.assign(rank=rank).sort_values("rank", kind="stable")
    v, rows = visitors(), []
    v = v[(v["visitors"] >= MIN_VISITORS) & ~v["name"].str.contains(EXCLUDED)]
    for r in v.itertuples():
        name = ALIAS.get(r.name, re.sub(r"\(.*?\)", "", r.name).strip())
        key = plain(name)
        hit = p[p["key"] == key]
        if hit.empty and len(key) >= 5:
            hit = p[p["key"].str.endswith(key) & (p["rank"] < 2)]
        inside = gpd.points_from_xy(hit["x"], hit["y"]).within(cities.geometry[r.city])
        hit = hit[inside]
        if len(hit):
            h = hit.iloc[0]
            rows.append([name, h["x"], h["y"], r.visitors, h["tags"]])
    known = {plain(r[0]) for r in rows}
    for name in EXTRA:
        hit = p[p["key"] == plain(name)]
        if len(hit) and plain(name) not in known:
            h = hit.iloc[0]
            rows.append([name.removeprefix("양평 "), h["x"], h["y"], 0, h["tags"]])
    return pd.DataFrame(rows, columns=["name", "x", "y", "n", "tags"])


def spaced(d: pd.DataFrame, gap: float) -> pd.DataFrame:
    """Drops points that are too close to one ranked above them"""
    xy, keep = d[["x", "y"]].to_numpy(), []
    for i, q in enumerate(xy):
        if all(np.hypot(*(q - xy[j])) > gap for j in keep):
            keep.append(i)
    return d.iloc[keep]


def lakes() -> pd.DataFrame:
    w = gpd.read_parquet(DATA / "osm" / "water.parquet").to_crs(CRS)
    w = w[w["name"].fillna("").str.contains(r"호$|호수$|저수지$|댐$")]
    w = w.dissolve("name").explode()
    w = w.assign(area=w.area).sort_values("area", ascending=False)
    w = w[(w["area"] > 250_000) & ~w.index.duplicated()]
    p = w.representative_point()
    name = w.index.map(lambda k: ALIAS.get(k, k))
    return pd.DataFrame({"name": name, "x": p.x, "y": p.y, "n": (w["area"] / 1e4).round()})


def peaks(places: pd.DataFrame) -> pd.DataFrame:
    """Mountains that are the highest within 2.5 km and rise 150 m above the land around"""
    p = places[
        places["tags"].str.contains("natural=peak")
        & places["name"].str.contains(r"^\D.*[산봉악]$|^백운대$")
    ]
    dem, grid = geo.read_raster("dem")
    k = np.hypot(*np.mgrid[-3:4, -3:4]) <= 3
    row = np.rint((p["y"] - grid.f) / grid.e).astype(int).clip(100, dem.shape[0] - 101)
    col = np.rint((p["x"] - grid.c) / grid.a).astype(int).clip(100, dem.shape[1] - 101)
    top = np.array([np.nanmax(dem[r - 3 : r + 4, c - 3 : c + 4][k]) for r, c in zip(row, col)])
    base = np.array(
        [np.nanmean(dem[r - 100 : r + 101 : 5, c - 100 : c + 101 : 5]) for r, c in zip(row, col)]
    )
    listed = pd.to_numeric(p["ele"].str.extract(r"([\d.]+)")[0], errors="coerce").to_numpy()
    height = np.where(np.abs(listed - top) < 60, listed, top)
    p = p.assign(n=height.round(), rise=top - base)
    p = p[p["rise"] > 150].sort_values("n", ascending=False)
    parts = p["name"].str.extract(r"^(.+산)\s?(\S*[봉악])$")  # mountain and peak
    first = ~parts[0].duplicated()
    p["name"] = parts[0].where(first, parts[1]).fillna(p["name"]).replace(ALIAS)
    return spaced(p, 2500)[["name", "x", "y", "n"]]


def stations(places: pd.DataFrame) -> pd.DataFrame:
    s = places[places["tags"].str.contains(r"railway=(?:station|halt)")]
    s = s[~s["name"].str.contains(r"임시|레일바이크|선착장")]
    s = s.assign(name=s["name"].str.replace(r"\(.*?\)|역$", "", regex=True).str.strip() + "역", n=0)
    return s.groupby("name", as_index=False)[["x", "y", "n"]].median()


def interchanges() -> pd.DataFrame:
    """Motorway interchanges (median of the points for each direction)"""
    t = gpd.read_parquet(DATA / "osm" / "traffic.parquet")
    t = t[(t["fclass"] == "motorway_junction") & t["name"].notna()].to_crs(CRS)
    road = cKDTree(geo.road_vertices(["motorway", "motorway_link"], 50))
    xy = np.c_[t.geometry.x, t.geometry.y]
    t = t.assign(x=xy[:, 0], y=xy[:, 1])[road.query(xy)[0] < 40]
    t = t[~t["name"].str.contains(r"JCT?|분기점|휴게소|졸음|교차로|교$|[A-Za-z]{4}|\d")]
    name = t["name"].str.replace(r"\(.*?\)|나들목|IC|\s", "", regex=True)
    t = t.assign(name=name + "IC")[name.str.len() > 0]
    g = t.groupby("name")[["x", "y"]]
    spread = (g.max() - g.min()).max(axis=1)
    return g.median()[spread < 3000].reset_index().assign(n=0)


def main() -> None:
    places, cities = named(), districts()
    temple = places[places["name"].isin(TEMPLES) & places["tags"].str.contains("place_of_worship")]
    temple = temple.drop_duplicates("name").assign(n=0)
    groups = {
        "sight": spaced(pd.concat([sights(places, cities), temple]), 700),
        "lake": lakes(),
        "peak": peaks(places),
        "station": stations(places),
        "ic": interchanges(),
    }
    points = pd.read_parquet(OUT / "road_points.parquet", columns=["x", "y"]).to_numpy()
    road, out = cKDTree(points), {}
    for kind, d in groups.items():
        xy = d[["x", "y"]].to_numpy()
        d = d[road.query(xy)[0] < 8000]
        lon, lat = geo.lonlat(d[["x", "y"]].to_numpy())
        out[kind] = [
            [n, round(a, 4), round(b, 4), int(v)] for n, a, b, v in zip(d["name"], lon, lat, d["n"])
        ]
        print(kind, len(d))
    path = ASSETS / "landmarks.json"
    path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(path.name, f"{path.stat().st_size / 1e3:.0f}KB")


if __name__ == "__main__":
    main()
