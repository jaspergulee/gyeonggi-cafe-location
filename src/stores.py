"""Merges licenses that belong to one shop"""

from difflib import SequenceMatcher

import numpy as np
import pandas as pd

from config import OUT

CANDIDATE, CAFE = 0.35, 0.5
FACILITY = (
    r"휴게소|아울렛|아웃렛|outlet|리조트|resort|콘도|골프|컨트리|클럽하우스|캠퍼스|대학교|병원|요양|"
    r"터미널|공항|백화점|이마트|홈플러스|롯데마트|하나로|농협|면세|호텔|스키|워터파크"
)
FACILITY_ADDRESS = FACILITY + r"|공장|산업단지|물류|연수원"
FIRST = ["name", "name_norm", "addr_jibun", "parcel_key", "lon", "lat", "x", "y", "dong", "suburb"]


def same_name(a: str, b: str) -> bool:
    if min(len(a), len(b)) < 2:
        return False
    short, long = sorted((a, b), key=len)
    if a == b or (len(short) >= 3 and long.startswith(short)):
        return True
    return SequenceMatcher(None, a, b).ratio() >= 0.85


def duplicate_licenses(C: pd.DataFrame) -> list[tuple[str, str]]:
    """Double licenses: same address, similar name, in business together for 30 days or more"""
    d = C.loc[
        C["addr_key"] != "", ["license_id", "source", "addr_key", "open_date", "end", "name_norm"]
    ]
    m = d.merge(d, on="addr_key", suffixes=("_a", "_b"))
    m = m[m["source_a"] < m["source_b"]]
    start = np.maximum(m["open_date_a"], m["open_date_b"])
    m = m[(np.minimum(m["end_a"], m["end_b"]) - start).dt.days >= 30]
    same = [same_name(str(a), str(b)) for a, b in zip(m["name_norm_a"], m["name_norm_b"])]
    return list(m.loc[same, ["license_id_a", "license_id_b"]].itertuples(index=False, name=None))


def group_licenses(C: pd.DataFrame) -> pd.Series:
    parent = {i: i for i in C["license_id"]}

    def root(i):
        while parent[i] != i:
            i = parent[i]
        return i

    for a, b in duplicate_licenses(C):
        a, b = root(a), root(b)
        if a != b:
            parent[b] = a
    return C["license_id"].map(root)


def group_sites(S: pd.DataFrame, max_gap: int = 180, overlap: int = 30) -> pd.Series:
    """One number for a cafe whose buildings have a license each"""
    d = S[S["parcel_key"].notna() & (S["name_norm"].str.len() >= 2)].sort_values("open_date")
    d = d[d.duplicated(["parcel_key", "name_norm"], keep=False)]
    site = {}
    for _, g in d.groupby(["parcel_key", "name_norm"]):
        head = None
        for s in g.itertuples():
            if (
                head is None
                or (s.open_date - head.open_date).days > max_gap
                or (min(s.end, head.end) - s.open_date).days < overlap
            ):
                head = s
            site[s.store_id] = head.store_id
    return S["store_id"].map(site).fillna(S["store_id"])


def in_facility(S: pd.DataFrame) -> pd.Series:
    has = lambda s, pattern: s.fillna("").str.contains(pattern, case=False, regex=True)
    address = has(S["addr_jibun"], FACILITY_ADDRESS) | has(S["addr_road"], FACILITY_ADDRESS)
    return has(S["name"], FACILITY) | address


def build(L: pd.DataFrame, labels: pd.DataFrame) -> pd.DataFrame:
    C = labels[labels["p_cafe"] >= CANDIDATE].merge(L, on="license_id")
    C["store_id"] = group_licenses(C)
    g = C.groupby("store_id")
    first = C.sort_values(["store_id", "open_date"]).drop_duplicates("store_id")
    S = g.agg(
        open_date=("open_date", "min"),
        end=("end", "max"),
        closed=("closed", "all"),
        area=("area", "max"),
        p_cafe=("p_cafe", "max"),
        franchise=("franchise", "any"),
    )
    S = S.join(first.set_index("store_id")[[*FIRST, "addr_road"]]).reset_index()
    S["is_cafe"] = S["p_cafe"] >= CAFE
    S["facility"] = in_facility(S)
    S["site_id"] = group_sites(S)
    S["site_area"] = S.groupby("site_id")["area"].transform("sum")
    return S.drop(columns=["addr_road", "name_norm", "p_cafe"])


def load() -> pd.DataFrame:
    return pd.read_parquet(OUT / "stores.parquet")
