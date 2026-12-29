"""Map background: a relief picture in natural colors, and city borders

uv run --group web python src/backdrop.py
"""

import json

import geopandas as gpd
import numpy as np
import shapely
from PIL import Image
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject, transform_bounds
from scipy.ndimage import gaussian_filter, label

import geo
from config import CRS, DATA, ROOT

ASSETS = ROOT / "src" / "web" / "assets"
WIDTH, DETAIL = 1440, 2  # width of the picture (px), oversampling
FEATHER = 36  # width of the fading edge (px)
LIGHT = np.array([-0.6, 0.55, 0.58])
LAND, FARM, TOWN = "#eef0d8", "#e8e9c2", "#ece3d3"
FOREST, SHADOW, GLOW = "#9cc583", "#456a47", "#fffbe2"
WATER, FADE = "#86c5e6", "#f4f3ea"


def linear(color: str) -> np.ndarray:
    c = np.array([int(color[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def encode(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055)


def mix(image: np.ndarray, color: str, weight: np.ndarray) -> np.ndarray:
    w = np.clip(weight, 0, 1)[..., None]
    return image * (1 - w) + linear(color) * w


def districts() -> gpd.GeoDataFrame:
    areas = gpd.read_file(next((DATA / "geo").glob("HangJeongDong_*.geojson")))
    areas = areas[areas["sidonm"] == "경기도"]
    areas["city"] = geo.city(areas["sggnm"])
    return areas.dissolve("city")[["geometry"]].to_crs(CRS)


def sea(dem: np.ndarray) -> np.ndarray:
    """Low land connected to the western edge"""
    part, _ = label(dem <= 0.3)
    size = np.bincount(part.ravel())
    west = [k for k in np.unique(part[:, :40]) if k and size[k] > 4000]
    return np.isin(part, west)


def feather(height: int, width: int) -> np.ndarray:
    """Opacity towards the edges of the picture"""
    row, column = (np.minimum(np.arange(n), np.arange(n)[::-1]) + 0.5 for n in (height, width))
    t = np.clip(np.minimum(row[:, None], column[None, :]) / FEATHER, 0, 1)
    return t * t * (3 - 2 * t)


def relief(province: shapely.Geometry) -> Image.Image:
    x0, y0, x1, y1 = transform_bounds("EPSG:4326", "EPSG:3857", *geo.BOX)
    width = WIDTH * DETAIL
    height = round(width * (y1 - y0) / (x1 - x0) / DETAIL) * DETAIL
    grid = from_bounds(x0, y0, x1, y1, width, height)
    dem, source = geo.read_raster("dem")
    dem = np.nan_to_num(dem)

    def warp(values: np.ndarray) -> np.ndarray:
        out = np.zeros((height, width), "float32")
        how = {"src_transform": source, "src_crs": CRS, "dst_transform": grid}
        reproject(
            values.astype("float32"), out, dst_crs="EPSG:3857", resampling=Resampling.average, **how
        )
        return out

    z = warp(dem)
    water = warp((geo.read_raster("water")[0] > 0) | sea(dem))
    landuse = geo.read_raster("landuse")[0]
    forest = np.maximum(warp(geo.read_raster("forest")[0] > 0), warp(landuse == 4))
    farm, town = warp(landuse == 1), warp(landuse == 2)

    pixel = (x1 - x0) / width * np.cos(np.radians(37.6))
    dy, dx = np.gradient(gaussian_filter(z, 1.1), pixel)
    slope = np.stack([-dx * 3.2, dy * 3.2, np.ones_like(dx)], -1)
    shade = (slope @ (LIGHT / np.linalg.norm(LIGHT))) / np.linalg.norm(slope, axis=-1)
    flat = LIGHT[2] / np.linalg.norm(LIGHT)

    image = np.broadcast_to(linear(LAND), (height, width, 3)).copy()
    image = mix(image, FARM, farm * 0.9)
    image = mix(image, TOWN, town * 0.9)
    image = mix(image, FOREST, gaussian_filter(forest, 0.8))
    image = mix(image, SHADOW, (flat - shade) * 0.95)
    image = mix(image, GLOW, (shade - flat) * 1.1)
    image = mix(image, WATER, np.clip((gaussian_filter(water, 0.7) - 0.3) / 0.35, 0, 1))
    outline = gpd.GeoSeries([province], crs=CRS).to_crs(3857)
    inside = rasterize(outline, (height, width), transform=grid, dtype="uint8").astype("float32")
    outside = 1 - gaussian_filter(inside, 2.5)
    image = mix(image, FADE, outside * np.where(water > 0.4, 0.18, 0.5))
    small = image.reshape(height // DETAIL, DETAIL, WIDTH, DETAIL, 3).mean((1, 3))
    small = np.dstack([np.clip(encode(small), 0, 1), feather(*small.shape[:2])])
    return Image.fromarray((small * 255).round().astype("uint8"))


def borders(cities: gpd.GeoDataFrame) -> dict:
    """City borders and the places for their names (longitude, latitude)"""
    names = gpd.GeoSeries(shapely.maximum_inscribed_circle(cities.geometry.to_numpy()), crs=CRS)
    points = shapely.get_coordinates(shapely.get_point(names.to_numpy(), 0))
    lines = shapely.simplify(shapely.coverage_simplify(cities.geometry.to_numpy(), 250), 0)
    inner = gpd.GeoSeries([shapely.unary_union(shapely.boundary(lines))], crs=CRS)
    outer = gpd.GeoSeries([shapely.boundary(shapely.union_all(lines))], crs=CRS)

    def degrees(series: gpd.GeoSeries) -> list:
        parts = shapely.get_parts(shapely.line_merge(series.to_crs(4326).iloc[0]))
        parts = [p for p in parts if p.length > 0.02]
        return [np.round(shapely.get_coordinates(p), 4).tolist() for p in parts]

    lon, lat = geo.lonlat(points)
    return {
        "city": [[n, round(x, 4), round(y, 4)] for n, x, y in zip(cities.index, lon, lat)],
        "inner": degrees(inner),
        "outer": degrees(outer),
    }


def main() -> None:
    ASSETS.mkdir(exist_ok=True)
    cities = districts()
    relief(cities.geometry.union_all()).save(ASSETS / "relief.webp", quality=82, method=6)
    text = json.dumps(borders(cities), ensure_ascii=False, separators=(",", ":"))
    (ASSETS / "borders.json").write_text(text, encoding="utf-8")
    for name in ("relief.webp", "borders.json"):
        print(name, f"{(ASSETS / name).stat().st_size / 1e3:.0f}KB")


if __name__ == "__main__":
    main()
