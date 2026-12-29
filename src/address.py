"""Coordinates of addresses, from the licenses and the shop registry"""

import re
from itertools import pairwise

import numpy as np
import pandas as pd

import shops
from config import OUT

TOWN = r"^경기도\s+(\S+시|\S+군)(?:\s+(\S+구))?\s+(\S+[읍면])\s+"
NUMBER = r"\s*(\d+)(?:-(\d+))?(?=[\s,(]|$)"
PATTERN = {
    "parcel": re.compile(TOWN + r"(\S+리)" + NUMBER),
    "road": re.compile(TOWN + r"(.+?(?:로|길))" + NUMBER),
}
KEYS = {"parcel": ["city", "town", "key"], "road": ["city", "key"]}
GAPS = [0, 2, 10, 30, 100, 10**6]


def parse(address: pd.Series, kind: str, xy: pd.DataFrame) -> pd.DataFrame:
    m = address.dropna().map(PATTERN[kind].match).dropna()
    rows = [
        (" ".join(filter(None, (si, gu))), town, key.replace(" ", ""), int(n), int(sub or 0))
        for si, gu, town, key, n, sub in (x.groups() for x in m)
    ]
    return pd.DataFrame(rows, columns=["city", "town", "key", "n", "sub"], index=m.index).join(xy)


def tables() -> dict[str, pd.DataFrame]:
    """Median coordinates of every lot number and road address"""
    columns = ["addr_jibun", "addr_road", "x", "y"]
    sources = (
        pd.read_parquet(OUT / "licenses.parquet", columns=columns),
        shops.load("경기")[columns],
    )
    out = {}
    for kind, column in (("parcel", "addr_jibun"), ("road", "addr_road")):
        parts = [parse(d[column], kind, d[["x", "y"]]) for d in sources]
        d = pd.concat(parts).dropna(subset=["x", "y"])
        g = d.groupby([*KEYS[kind], "n", "sub"], as_index=False)
        if kind == "parcel":
            out[kind] = g[["x", "y"]].median()
        else:
            out[kind] = g.agg(town=("town", "first"), x=("x", "median"), y=("y", "median"))
    return out


def errors(T: pd.DataFrame, kind: str) -> list[list]:
    """80th percentile of the error when a number is placed from its neighbors (m)

    [gap in numbers, error with neighbors on both sides, error with one neighbor]
    """
    same, rows = [], []
    for _, g in T.groupby(KEYS[kind]):
        for _, h in g.groupby("n"):
            xy = h[["x", "y"]].to_numpy()
            if len(xy) > 1:
                for i in range(len(xy)):
                    same.append(np.hypot(*(np.median(np.delete(xy, i, 0), 0) - xy[i])))
        g = g.groupby("n", as_index=False)[["x", "y"]].median()
        n, xy = g["n"].to_numpy(), g[["x", "y"]].to_numpy()
        for i in range(len(n) if len(n) > 1 else 0):
            sides = [j for j in (i - 1, i + 1) if 0 <= j < len(n)]
            nearest = min(sides, key=lambda j: abs(n[j] - n[i]))
            between = kind == "road" and len(sides) == 2
            guess = xy[nearest]
            if between:
                w = (n[i] - n[i - 1]) / (n[i + 1] - n[i - 1])
                guess = xy[i - 1] * (1 - w) + xy[i + 1] * w
            rows.append((abs(n[nearest] - n[i]), between, np.hypot(*(guess - xy[i]))))
    gap, between, error = (np.array(v) for v in zip(*rows))

    def p80(v):
        return round(float(np.percentile(v, 80))) if len(v) >= 20 else None

    out = [[0, p80(same), p80(same)]]
    for lo, hi in pairwise(GAPS):
        inside = (gap > lo) & (gap <= hi)
        out.append([hi, p80(error[inside & between]), p80(error[inside & ~between])])
    return out
