"""Cleans the shop registry and matches it with the licenses"""

import re
import unicodedata

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

from config import DATA
from licenses import to_xy

COLUMNS = {
    "상호명": "name",
    "지점명": "branch",
    "상권업종소분류명": "category",
    "지번주소": "addr_jibun",
    "도로명주소": "addr_road",
    "경도": "lon",
    "위도": "lat",
}
LABELS = {"카페": "C", "빵/도넛": "B", "아이스크림/빙수": "B"}
SKIP = {"떡/한과"}
RADIUS, MIN_SIMILARITY = 40.0, 0.6

DROP = re.compile(r"\(.*?\)|㈜|주식회사|유한회사|농업회사법인|[^0-9a-z가-힣]")
LOT = re.compile(r"(\S+[동리가로])\s*(산\s*)?(\d+)(?:-(\d+))?")


def nfc(s: str) -> str:
    return unicodedata.normalize("NFC", s)


def load(sido: str) -> pd.DataFrame:
    path = next(p for p in (DATA / "shops").glob("*.csv") if f"_{sido}_" in nfc(p.name))
    d = pd.read_csv(path, dtype=str, usecols=list(COLUMNS)).rename(columns=COLUMNS)
    d["lon"], d["lat"] = (pd.to_numeric(d[c], errors="coerce") for c in ("lon", "lat"))
    d["x"], d["y"] = to_xy(d["lon"], d["lat"])
    return d


def clean(name) -> str:
    return DROP.sub("", nfc(name).lower()) if isinstance(name, str) else ""


def core_name(name) -> str:
    if not isinstance(name, str):
        return ""
    words = re.sub(r"\(.*?\)", " ", nfc(name)).split()
    if len(words) > 1 and re.search(r"(점|지점|호점)$", words[-1]):
        words = words[:-1]
    return clean(" ".join(words))


def bigrams(s: str) -> set:
    return {s[i : i + 2] for i in range(len(s) - 1)} if len(s) > 1 else {s}


def similarity(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    if min(len(a), len(b)) >= 3 and (a in b or b in a):
        return 0.9
    x, y = bigrams(a), bigrams(b)
    return 2 * len(x & y) / (len(x) + len(y))


def lot_key(address) -> str:
    if not isinstance(address, str):
        return ""
    m = LOT.search(re.sub(r"특례시|특별시|광역시", "시", nfc(address)))
    if not m:
        return ""
    return f"{m[1]}|{'산' if m[2] else ''}{int(m[3])}-{int(m[4] or 0)}"


def match(L: pd.DataFrame, shops: pd.DataFrame) -> pd.Series:
    """Category of the shop that fits each license best"""
    shops = shops[shops["lon"].notna()].reset_index(drop=True)
    sx, sy = shops["x"].to_numpy(), shops["y"].to_numpy()
    tree = cKDTree(np.c_[sx, sy])
    names = [clean(n) for n in shops["name"]]
    full = [
        clean(f"{n}{b}") if isinstance(b, str) else c
        for n, b, c in zip(shops["name"], shops["branch"], names)
    ]
    keys = pd.Series(shops.index, index=[lot_key(a) for a in shops["addr_jibun"]])
    same_lot = keys[keys.index != ""].groupby(level=0).apply(list).to_dict()

    found = {}
    for key, name, address, x, y in zip(L.index, L["name"], L["addr_jibun"], L["x"], L["y"]):
        located = np.isfinite(x)
        near = tree.query_ball_point([x, y], RADIUS) if located else []
        a, best, score, distance = core_name(name), None, 0.0, np.inf
        for c in set(near) | set(same_lot.get(lot_key(address), [])):
            s = max(similarity(a, names[c]), similarity(a, full[c]))
            d = np.hypot(sx[c] - x, sy[c] - y) if located else np.inf
            if s > score or (s == score and d < distance):
                best, score, distance = c, s, d
        if best is not None and score >= MIN_SIMILARITY:
            found[key] = shops["category"].iat[best]
    return pd.Series(found, dtype=object)


def weak_labels(L: pd.DataFrame, shops: pd.DataFrame, weight: float = 0.5) -> pd.DataFrame:
    """Weak labels from the shop categories"""
    L = L.set_index("license_id", drop=False)
    category = match(L, shops)
    category = category[~category.isin(SKIP)]
    labels = category.map(LABELS).fillna("O")
    return L.loc[category.index].assign(y=labels, weight=weight).reset_index(drop=True)
