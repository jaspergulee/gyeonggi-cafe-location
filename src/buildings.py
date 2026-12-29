"""Lot and building areas and new buildings, from the building register"""

import re

import pandas as pd

from config import DATA

LOT = re.compile(r"^(산)?(\d+)(?:-(\d+))?")


def district_codes() -> dict[str, str]:
    path = next((DATA / "codes").glob("법정동코드_*.csv"))
    t = pd.read_csv(path, encoding="cp949", dtype=str)
    t = t.sort_values("폐지여부", key=lambda s: s.eq("존재"))
    return dict(zip(t["법정동명"], t["법정동코드"]))


def parcel_number(address, codes: dict[str, str]) -> str | None:
    """19-digit parcel number of a lot address"""
    if not isinstance(address, str):
        return None
    words = address.split()
    for k in range(min(5, len(words) - 1), 1, -1):
        code = codes.get(" ".join(words[:k]))
        if code and not code.endswith("00000"):
            m = LOT.match("".join(words[k : k + 2]) if words[k] == "산" else words[k])
            return m and f"{code}{2 if m[1] else 1}{int(m[2]):04d}{int(m[3] or 0):04d}"
    return None


def features(stores: pd.DataFrame) -> pd.DataFrame:
    t = pd.read_parquet(DATA / "building" / "titles.parquet")
    t = t[t["mainAtchGbCdNm"] == "주건축물"]
    g = t.groupby("pnu").agg(
        land=("platArea", "max"), building=("totArea", "sum"), approved=("useAprDay", "max")
    )
    codes = district_codes()
    number = stores["addr_jibun"].map(lambda a: parcel_number(a, codes))
    d = pd.DataFrame({"pnu": number}, index=stores.index).join(g, on="pnu")
    age = (stores["open_date"] - d["approved"]).dt.days
    d["new"] = age.between(0, 730).where(d["approved"].notna())
    return d
