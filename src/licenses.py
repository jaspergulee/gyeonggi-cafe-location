"""Cleans the raw business licenses"""

import re

import geopandas as gpd
import numpy as np
import pandas as pd
from pyproj import Transformer

from config import CRS, DATA

KINDS = {"휴게": "휴게음식점", "일반": "일반음식점", "제과": "제과점영업"}
SOURCE_CRS = "EPSG:5174"

COFFEE_BRANDS = (
    r"스타벅스|starbucks|이디야|ediya|메가엠지씨|메가커피|컴포즈|빽다방|투썸|할리스|매머드|더벤티|"
    r"커피빈|탐앤탐스|파스쿠찌|폴바셋|엔제리너스|공차|커피베이|요거프레소|바나프레소|텐퍼센트|"
    r"하삼동|감성커피|커피에반하다|만랩커피|더리터|카페봄봄|토프레소|드롭탑|셀렉토|빈스빈스|"
    r"그라찌에|커피나무|카페베네|caffebene|주커피|블루보틀|bluebottle|팀홀튼|timhortons|"
    r"테라로사|아티제|커피스미스"
)
BRANDS = (
    COFFEE_BRANDS.replace("|커피스미스", "")
    + r"|망고식스|파리바게|파리크라상|뚜레쥬르|던킨|크리스피|배스킨|베스킨|설빙|와플대학|노티드|"
    r"런던베이글|성심당|태극당|브레댄코|신라명과|삼립|홈플러스|이마트|롯데마트|코스트코"
)
TEMPORARY = r"한시적|행사|임시|박람회|팝업|popup|pop-up|전시|페어|fair|축제|이벤트"
EXHIBITION = r"코엑스|COEX|SETEC|세텍|aT센터|삼성동 159(?:\s|$)|대치동 514|양재동 232(?:\s|$)"


def read_raw(region: str, kind: str) -> pd.DataFrame:
    path = DATA / "licenses" / region / KINDS[kind]
    if path.with_suffix(".parquet").exists():
        raw = pd.read_parquet(path.with_suffix(".parquet")).astype("str")
    else:
        raw = pd.read_csv(
            path.with_suffix(".csv"), dtype=str, encoding="cp949", encoding_errors="replace"
        )
    raw = raw.apply(lambda s: s.str.strip() if s.notna().any() else s).replace("", np.nan)
    raw = raw.sort_values("데이터갱신일자").drop_duplicates("관리번호", keep="last")
    return raw.reset_index(drop=True).assign(source=kind)


def normalize_name(name) -> str:
    s = re.sub(r"주식회사|유한회사|\(주\)|㈜|\(유\)", "", str(name))
    s = re.sub(r"\(.*?\)|（.*?）|\[.*?\]", "", s).strip()
    words = s.split()
    if len(words) >= 2 and words[-1].endswith("점"):
        words = words[:-1]
    return "".join(words).lower()


def parse_parcel(address: pd.Series) -> pd.DataFrame:
    m = address.fillna("").str.extract(
        r"^(?:경기도|서울특별시)\s+(\S+[시군구])(?:\s+(\S+구))?\s+(\S+?[읍면동가로])(?:\s+(\S+리))?"
        r"\s+(산\s*)?(\d+)(?:-(\d+))?"
    )
    out = pd.DataFrame(
        {
            "gu": m[0] + m[1].fillna(""),
            "bdong": m[2] + (" " + m[3]).fillna(""),
            "san": np.where(m[4].notna(), "2", "1"),
            "bon": pd.to_numeric(m[5], errors="coerce"),
            "bu": pd.to_numeric(m[6], errors="coerce").fillna(0),
        }
    )
    out.loc[out["bon"].isna(), ["san", "bu"]] = np.nan
    return out


def parcel_key(p: pd.DataFrame) -> pd.Series:
    number = [p[c].astype("Int64").astype(str) for c in ("bon", "bu")]
    return (
        p["gu"] + "|" + p["bdong"] + "|" + p["san"].astype(str) + "|" + number[0] + "|" + number[1]
    )


def to_xy(lon, lat) -> tuple[np.ndarray, np.ndarray]:
    transform = Transformer.from_crs("EPSG:4326", CRS, always_xy=True).transform
    return transform(np.asarray(lon, float), np.asarray(lat, float))


def add_coordinates(L: pd.DataFrame, x: pd.Series, y: pd.Series) -> pd.DataFrame:
    ok = (x > 0) & (y > 0)
    to_lonlat = Transformer.from_crs(SOURCE_CRS, "EPSG:4326", always_xy=True).transform
    L = L.assign(lon=np.nan, lat=np.nan)
    L.loc[ok, "lon"], L.loc[ok, "lat"] = to_lonlat(x[ok].to_numpy(), y[ok].to_numpy())
    L["x"], L["y"] = to_xy(L["lon"], L["lat"])
    L.loc[~ok, ["x", "y"]] = np.nan
    return L


def add_district(L: pd.DataFrame, x: pd.Series, y: pd.Series, sido: str) -> pd.DataFrame:
    path = next((DATA / "geo").glob("HangJeongDong_*.geojson"))
    areas = gpd.read_file(path)
    areas = areas[areas["sidonm"] == sido].to_crs(SOURCE_CRS)[["adm_nm", "geometry"]]
    ok = L["x"].notna()
    points = gpd.GeoDataFrame(
        L.loc[ok, ["license_id"]], geometry=gpd.points_from_xy(x[ok], y[ok]), crs=SOURCE_CRS
    )
    joined = gpd.sjoin(points, areas, how="left", predicate="within").drop_duplicates("license_id")
    names = joined.set_index("license_id")["adm_nm"].str.removeprefix(sido + " ")
    L = L.assign(dong=L["license_id"].map(names))
    suburb = L["dong"].str.split().str[-1].str.endswith(("읍", "면"))
    return L.assign(suburb=suburb.fillna(False).astype(bool))


def build(region: str) -> pd.DataFrame:
    raw = pd.concat([read_raw(region, k) for k in KINDS], ignore_index=True)
    date = lambda c: pd.to_datetime(raw[c].str[:10], errors="coerce")
    number = lambda c: pd.to_numeric(raw[c], errors="coerce").astype("float64")
    L = pd.DataFrame(
        {
            "license_id": raw["source"] + "_" + raw["관리번호"],
            "source": raw["source"],
            "category": raw["업태구분명"],
            "name": raw["사업장명"],
            "addr_jibun": raw["지번주소"],
            "addr_road": raw["도로명주소"],
            "area": number("소재지면적"),
            "open_date": date("인허가일자"),
            "closed": raw["영업상태명"].eq("폐업"),
        }
    )
    closed_on = date("폐업일자")
    snapshot = max(L["open_date"].max(), closed_on.max())
    L["end"] = closed_on.where(L["closed"], snapshot)
    L["open_year"] = L["open_date"].dt.year
    L["name_norm"] = L["name"].map(normalize_name)
    L["addr_key"] = L["addr_jibun"].fillna("").str.replace(r"\s+", " ", regex=True).str.strip()

    parcel = parse_parcel(L["addr_jibun"])
    L = L.join(parcel[["bon", "bu"]]).assign(parcel_key=parcel_key(parcel))

    has = lambda c, pattern: L[c].str.contains(pattern, case=False, na=False)
    L["franchise"] = has("name", BRANDS)
    L["coffee_brand"] = has("name", COFFEE_BRANDS)
    short = L["closed"] & ((L["end"] - L["open_date"]).dt.days < 30)
    L["temporary"] = has("name", TEMPORARY) | has("addr_jibun", EXHIBITION) | short

    x, y = number("좌표정보(X)"), number("좌표정보(Y)")
    L = add_coordinates(L, x, y)
    return add_district(L, x, y, "경기도") if region == "gyeonggi" else L
