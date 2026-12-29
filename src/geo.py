"""Terrain, roads, land use and borders of rural towns (eup, myeon)"""

import geopandas as gpd
import numpy as np
import pandas as pd
import rasterio
import shapely
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.merge import merge
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject, transform_bounds
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

from config import CRS, DATA

OSM, TERRAIN = DATA / "osm", DATA / "terrain"
BOX = (126.30, 36.85, 127.95, 38.35)
PIXEL = 30.0
EYE = 6.0  # height of the viewpoint (m)

LAYERS = {
    "roads": "gis_osm_roads_free",
    "water": "gis_osm_water_a_free",
    "landuse": "gis_osm_landuse_a_free",
    "traffic": "gis_osm_traffic_free",
    "pois": "gis_osm_pois_free",
}
WATER = ["water", "reservoir", "riverbank"]
FOREST = ["forest", "wood"]
LANDUSE = {
    "farm": ["farmland", "orchard", "farmyard", "meadow", "allotments", "vineyard"],
    "built": ["residential", "commercial", "retail", "industrial"],
    "park": ["park", "grass", "recreation_ground"],
    "forest": ["forest", "scrub", "heath"],
}
POIS = {
    "tourism": [
        "attraction", "viewpoint", "museum", "theme_park", "zoo", "arts_centre", "monument",
        "archaeological", "castle", "camp_site", "caravan_site", "picnic_site",
    ],
    "stay": ["hotel", "motel", "guesthouse", "chalet", "hostel", "alpine_hut"],
}  # fmt: skip
SPEED = {
    "motorway": 90, "motorway_link": 45, "trunk": 70, "trunk_link": 40, "primary": 50,
    "primary_link": 35, "secondary": 45, "secondary_link": 30, "tertiary": 40, "tertiary_link": 30,
    "unclassified": 30, "residential": 25, "living_street": 15, "service": 15,
}  # fmt: skip
MAIN_ROADS = ["trunk", "primary", "secondary", "tertiary"]
SEOUL = {
    "City Hall": (126.9780, 37.5665),
    "Gangnam": (127.0276, 37.4979),
    "Jamsil": (127.1000, 37.5133),
    "Yeouido": (126.9246, 37.5219),
    "Nowon": (127.0614, 37.6555),
}


def lonlat(xy: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    return Transformer.from_crs(CRS, "EPSG:4326", always_xy=True).transform(xy[:, 0], xy[:, 1])


def road_vertices(kinds: list[str], step: float) -> np.ndarray:
    roads = gpd.read_parquet(OSM / "roads.parquet", columns=["fclass", "geometry"])
    lines = roads[roads["fclass"].isin(kinds)].to_crs(CRS).geometry.to_numpy()
    return shapely.get_coordinates(shapely.segmentize(lines, step))


def apartments() -> cKDTree:
    b = pd.read_parquet(OSM / "buildings.parquet", columns=["type", "x", "y"])
    return cKDTree(b.loc[b["type"] == "apartments", ["x", "y"]].to_numpy())


def suburbs() -> gpd.GeoDataFrame:
    areas = gpd.read_file(next((DATA / "geo").glob("HangJeongDong_*.geojson")))
    name = areas["adm_nm"].str.split().str[-1]
    areas = areas[(areas["sidonm"] == "경기도") & name.str.endswith(("읍", "면"))]
    return areas.to_crs(CRS)[["adm_nm", "sggnm", "geometry"]]


def city(district: pd.Series) -> pd.Series:
    return district.str.replace(r"시.+구$", "시", regex=True)


def clip_osm() -> None:
    import pyogrio

    source = f"/vsizip/{OSM / 'south-korea-latest-free.gpkg.zip'}/south-korea.gpkg"
    for name, layer in LAYERS.items():
        pyogrio.read_dataframe(source, layer=layer, bbox=BOX).to_parquet(OSM / f"{name}.parquet")
    b = pyogrio.read_dataframe(source, layer="gis_osm_buildings_a_free", bbox=BOX, columns=["type"])
    center = b.to_crs(CRS).geometry.centroid
    b = pd.DataFrame({"type": b["type"].fillna(""), "x": center.x.round(1), "y": center.y.round(1)})
    b.to_parquet(OSM / "buildings.parquet", index=False)


def build_rasters() -> None:
    """Elevation, water, forest and land use on a 30 m grid"""
    TERRAIN.mkdir(exist_ok=True)
    tiles = [rasterio.open(p) for p in sorted((DATA / "dem").glob("Copernicus_*.tif"))]
    mosaic, source = merge(tiles, bounds=BOX)
    x0, y0, x1, y1 = transform_bounds("EPSG:4326", CRS, *BOX)
    shape = int((y1 - y0) // PIXEL), int((x1 - x0) // PIXEL)
    grid = from_origin(x0, y1, PIXEL, PIXEL)
    dem = np.full(shape, np.nan, dtype="float32")
    reproject(
        mosaic[0],
        dem,
        src_transform=source,
        src_crs="EPSG:4326",
        dst_transform=grid,
        dst_crs=CRS,
        resampling=Resampling.bilinear,
        dst_nodata=np.nan,
    )

    def save(name: str, values: np.ndarray, nodata=None) -> None:
        profile = {
            "driver": "GTiff",
            "height": shape[0],
            "width": shape[1],
            "count": 1,
            "crs": CRS,
            "transform": grid,
            "compress": "deflate",
        }
        path = TERRAIN / f"{name}.tif"
        with rasterio.open(path, "w", dtype=values.dtype, nodata=nodata, **profile) as f:
            f.write(values, 1)

    def burn(d: gpd.GeoDataFrame, groups: list[list[str]]) -> np.ndarray:
        shapes = [
            (g, code)
            for code, kinds in enumerate(groups, 1)
            for g in d.loc[d["fclass"].isin(kinds), "geometry"]
        ]
        return rasterize(shapes, out_shape=shape, transform=grid, fill=0, dtype="uint8")

    water = gpd.read_parquet(OSM / "water.parquet").to_crs(CRS)
    landuse = gpd.read_parquet(OSM / "landuse.parquet").to_crs(CRS)
    save("dem", dem, np.nan)
    save("water", burn(water, [WATER]))
    save("forest", burn(landuse, [FOREST]))
    save("landuse", burn(landuse, list(LANDUSE.values())))


def read_raster(name: str) -> tuple[np.ndarray, rasterio.Affine]:
    with rasterio.open(TERRAIN / f"{name}.tif") as f:
        return f.read(1), f.transform


def build_graph() -> None:
    """Graph of driving times between junctions (minutes)"""
    roads = gpd.read_parquet(OSM / "roads.parquet", columns=["fclass", "maxspeed", "geometry"])
    roads = roads[roads["fclass"].isin(SPEED)].to_crs(CRS).reset_index(drop=True)
    speed, limit = roads["fclass"].map(SPEED).astype(float), roads["maxspeed"].astype(float)
    posted = (limit > 0) & (limit <= 120)
    speed = np.where(posted, np.minimum(limit * 0.85, speed * 1.3), speed)

    xy, line = shapely.get_coordinates(roads.geometry, return_index=True)
    key = np.round(xy).astype(np.int64)
    _, node, count = np.unique(
        key[:, 0] * 10_000_000 + key[:, 1], return_inverse=True, return_counts=True
    )
    first = np.r_[True, line[1:] != line[:-1]]
    last = np.r_[line[1:] != line[:-1], True]
    length = np.r_[0, np.hypot(*np.diff(xy, axis=0).T)]
    length[first] = 0
    elapsed = np.cumsum(length / (speed[line] * 1000 / 60))

    keep = np.nonzero(first | last | (count[node] > 1))[0]
    same = line[keep[1:]] == line[keep[:-1]]
    a, b = keep[:-1][same], keep[1:][same]
    used, ends = np.unique(np.r_[node[a], node[b]], return_inverse=True)
    u, v = np.split(ends, 2)
    position = np.zeros((len(used), 2))
    position[u], position[v] = xy[a], xy[b]
    np.savez_compressed(
        OSM / "graph.npz",
        u=u.astype(np.int32),
        v=v.astype(np.int32),
        w=np.maximum(elapsed[b] - elapsed[a], 1e-3).astype(np.float32),
        xy=position.astype(np.float32),
    )


class Viewshed:
    """What is in sight within 3 km"""

    def __init__(self, radius: float = 3000.0, rays: int = 720):
        self.dem, self.grid = read_raster("dem")
        self.water = read_raster("water")[0].astype(bool)
        self.forest = read_raster("forest")[0].astype(bool)
        step = PIXEL / 2
        self.r = np.arange(step, radius + 1e-6, step)
        angle = np.linspace(0, 2 * np.pi, rays, endpoint=False)[:, None]
        self.dx, self.dy = np.cos(angle) * self.r, np.sin(angle) * self.r
        self.drop = self.r**2 * (1 - 0.13) / (2 * 6_371_000)  # earth curvature and refraction
        self.weight = np.broadcast_to(self.r * step * (2 * np.pi / rays) / 1e4, self.dx.shape)

    def _index(self, x, y) -> tuple[np.ndarray, np.ndarray]:
        row = np.rint((y - self.grid.f) / self.grid.e).astype(int)
        col = np.rint((x - self.grid.c) / self.grid.a).astype(int)
        return row, col

    def _sample(self, values: np.ndarray, index: tuple[np.ndarray, np.ndarray], outside):
        row, col = index
        ok = (row >= 0) & (row < values.shape[0]) & (col >= 0) & (col < values.shape[1])
        out = np.full(row.shape, outside, dtype=values.dtype)
        out[ok] = values[row[ok], col[ok]]
        return out

    def _visible(self, x: float, y: float):
        ground = self._sample(self.dem, self._index(np.array([x]), np.array([y])), np.nan)[0]
        index = self._index(x + self.dx, y + self.dy)
        z = self._sample(self.dem, index, np.nan) - self.drop
        slope = (z - (ground + EYE)) / self.r
        slope = np.where(np.isfinite(slope), slope, -np.inf)
        highest = np.maximum.accumulate(slope, axis=1)
        blocked = np.concatenate([np.full((len(slope), 1), -np.inf), highest[:, :-1]], axis=1)
        return ground, index, z, slope >= blocked, highest[:, -1]

    def water_area(self, xy: np.ndarray) -> np.ndarray:
        """Water surface in sight (ha)"""
        out = np.zeros(len(xy))
        for i, (x, y) in enumerate(xy):
            ground, index, _, visible, _ = self._visible(x, y)
            if np.isfinite(ground):
                out[i] = self.weight[visible & self._sample(self.water, index, False)].sum()
        return out

    def features(self, xy: np.ndarray) -> pd.DataFrame:
        rows = []
        for x, y in xy:
            ground, index, z, visible, horizon = self._visible(x, y)
            if not np.isfinite(ground):
                rows.append({"vis_frac": np.nan})
                continue
            inside, seen = np.isfinite(z), self.weight * visible
            rows.append(
                {
                    "vis_frac": seen[inside].sum() / self.weight[inside].sum(),
                    "water_ha": seen[self._sample(self.water, index, False)].sum(),
                    "forest_ha": seen[self._sample(self.forest, index, False)].sum(),
                    "hill_ha": seen[z > ground + EYE + 30].sum(),
                    "open_deg": float(np.median(np.degrees(np.arctan(horizon)))),
                    "prominence_m": float(ground - np.nanmean(z[:, self.r <= 1000])),
                }
            )
        row, col = np.nonzero(self.water[::2, ::2])
        shore = np.c_[
            self.grid.c + (col * 2 + 0.5) * self.grid.a, self.grid.f + (row * 2 + 0.5) * self.grid.e
        ]
        distance = cKDTree(shore).query(xy, distance_upper_bound=5000)[0]
        return pd.DataFrame(rows).assign(water_dist_m=np.minimum(distance, 5000))


class Access:
    """Driving times to the centers of Seoul and to motorway interchanges"""

    def __init__(self):
        g = np.load(OSM / "graph.npz")
        u, v, w, self.xy = g["u"], g["v"], g["w"].astype(float), g["xy"].astype(float)
        n = len(self.xy)
        self.graph = coo_matrix((np.r_[w, w], (np.r_[u, v], np.r_[v, u])), shape=(n, n)).tocsr()
        _, part = connected_components(self.graph, directed=False)
        self.main = np.nonzero(part == np.bincount(part).argmax())[0]
        self.tree = cKDTree(self.xy[self.main])

    def snap(self, xy: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        distance, i = self.tree.query(xy)
        return self.main[i], distance

    def features(self, xy: np.ndarray) -> pd.DataFrame:
        to_xy = Transformer.from_crs("EPSG:4326", CRS, always_xy=True).transform
        hubs = self.snap(np.array([to_xy(*p) for p in SEOUL.values()]))[0]
        exits = gpd.read_parquet(OSM / "traffic.parquet")
        exits = exits[exits["fclass"] == "motorway_junction"].to_crs(CRS).geometry
        exits = np.unique(self.snap(np.c_[exits.x, exits.y])[0])
        seoul = dijkstra(self.graph, directed=False, indices=hubs)
        motorway = dijkstra(self.graph, directed=False, indices=exits, min_only=True)
        node, distance = self.snap(xy)
        walk = distance / (20 * 1000 / 60)
        return pd.DataFrame(
            {
                "drive_min_city": (seoul[:, node] + walk).mean(axis=0),
                "drive_min_ic": motorway[node] + walk,
            }
        )


def surroundings(xy: np.ndarray, radius: float = 500.0) -> pd.DataFrame:
    """Slope, land use within 500 m, sights and lodgings within 5 km"""
    dem, grid = read_raster("dem")
    landuse, _ = read_raster("landuse")
    col = np.rint((xy[:, 0] - grid.c) / grid.a).astype(int)
    row = np.rint((xy[:, 1] - grid.f) / grid.e).astype(int)
    k = int(radius // PIXEL)
    disk = np.hypot(*np.mgrid[-k : k + 1, -k : k + 1]) <= k
    kernel = np.array([[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]]) / (8 * PIXEL)
    out = np.full((len(xy), 1 + len(LANDUSE)), np.nan)
    for i, (r, c) in enumerate(zip(row, col)):
        if not (k <= r < dem.shape[0] - k and k <= c < dem.shape[1] - k):
            continue
        z = dem[r - 1 : r + 2, c - 1 : c + 2]
        out[i, 0] = np.degrees(np.arctan(np.hypot((kernel * z).sum(), (kernel.T * z).sum())))
        window = landuse[r - k : r + k + 1, c - k : c + k + 1][disk]
        out[i, 1:] = [(window == code).mean() for code in range(1, len(LANDUSE) + 1)]
    d = pd.DataFrame(out, columns=["slope_deg", *(f"lu_{name}" for name in LANDUSE)])

    pois = gpd.read_parquet(OSM / "pois.parquet").to_crs(CRS)
    for name, kinds in POIS.items():
        g = pois[pois["fclass"].isin(kinds)].geometry
        tree = cKDTree(np.c_[g.x, g.y])
        d[f"n_{name}_5km"] = tree.query_ball_point(xy, 5000, return_length=True)
    return d
