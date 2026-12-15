"""Extrae variables del piloto SNGR a partir de los pares Sentinel-2 ya seleccionados."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import ee
import requests
from piloto_sentinel2 import CLOUD_SCORE, MIN_CLOUD_SCORE, SENTINEL

DEM = "COPERNICUS/DEM/GLO30_2024_1"
RAIN = "UCSB-CHG/CHIRPS/DAILY"
CRS = "EPSG:32617"
RADII_M = (50, 100, 200)
RAIN_DAYS = (1, 3, 7)
RANGES = {"dNDVI": (-0.30, 0.30), "dBSI": (-0.25, 0.25)}
PALETTES = {"dNDVI": ["#993a28", "#f5f1e8", "#165b47"], "dBSI": ["#165b47", "#f5f1e8", "#993a28"]}


def cloud_scored_scene(scene_id):
    return ee.ImageCollection.fromImages([ee.Image(f"{SENTINEL}/{scene_id}")]).linkCollection(
        ee.ImageCollection(CLOUD_SCORE), ["cs_cdf"]
    ).first()


def indices(scene_id):
    image = cloud_scored_scene(scene_id)
    blue, red, nir, swir = [image.select(band).toFloat() for band in ("B2", "B4", "B8", "B11")]
    ndvi = nir.subtract(red).divide(nir.add(red)).updateMask(nir.add(red).neq(0)).rename("NDVI")
    bsi_sum = swir.add(red).add(nir).add(blue)
    bsi = swir.add(red).subtract(nir.add(blue)).divide(bsi_sum).updateMask(bsi_sum.neq(0)).rename("BSI")
    return ndvi.addBands(bsi).updateMask(image.select("cs_cdf").gte(MIN_CLOUD_SCORE))


def spectral_images(point):
    before = indices(point["antes"]["indice"][0])
    after = indices(point["despues"]["indice"][0])
    change = after.subtract(before).rename(["dNDVI", "dBSI"])
    shared = change.mask().reduce(ee.Reducer.min()).rename("claro_comun").unmask(0, False)
    return before, change.updateMask(shared), shared


def precipitation(center, event_date):
    event = ee.Date(event_date)
    collection = ee.ImageCollection(RAIN).filterDate(event.advance(-max(RAIN_DAYS), "day"), event)
    native = ee.ImageCollection(RAIN).first().select("precipitation").projection()
    bands = []
    for days in RAIN_DAYS:
        window = collection.filterDate(event.advance(-days, "day"), event).select("precipitation")
        count = window.count().rename(f"dias_CHIRPS_{days}d")
        bands.extend([window.sum().updateMask(count.eq(days)).rename(f"lluvia_{days}d_mm"), count])
    return ee.Image.cat(bands).reduceRegion(
        ee.Reducer.first(), geometry=center, crs=native, scale=native.nominalScale(), maxPixels=20
    )


def extract(point, radii=RADII_M):
    center = ee.Geometry.Point([point["lon"], point["lat"]])
    extent = center.buffer(max(radii) + 100)
    dem = (ee.ImageCollection(DEM).filterBounds(extent).select("DEM").mosaic()
           .reproject(crs=CRS, scale=30))
    slope = ee.Terrain.slope(dem).rename("pendiente_deg")
    before, change, shared = spectral_images(point)
    spectral = before.select("NDVI").rename("NDVI_pre").updateMask(shared).addBands(change)
    statistics = ee.Reducer.percentile([10, 50, 90]).combine(ee.Reducer.count(), sharedInputs=True)
    areas = []
    for radius in radii:
        region = center.buffer(radius)
        spectrum = spectral.reduceRegion(statistics, region, 20, CRS, maxPixels=20000)
        coverage = shared.reduceRegion(ee.Reducer.mean(), region, 20, CRS, maxPixels=20000)
        terrain = slope.reduceRegion(statistics, region, 30, CRS, maxPixels=20000)
        areas.append(spectrum.combine(coverage).combine(terrain).set("radio_m", radius))
    return ee.Dictionary({
        "id_sngr": point["id_sngr"],
        "areas": ee.List(areas),
        "lluvia": precipitation(center, point["fecha"]),
    }).getInfo()


def save_maps(point, folder: Path):
    """Mapas del cambio para un caso trazable, con los mismos límites que los RGB."""
    center = ee.Geometry.Point([point["lon"], point["lat"]])
    region = center.buffer(300).bounds()
    _, change, _ = spectral_images(point)
    for band, (lower, upper) in RANGES.items():
        url = change.select(band).reproject(crs=CRS, scale=20).getThumbURL({
            "region": region, "dimensions": 240, "format": "png",
            "min": lower, "max": upper, "palette": PALETTES[band],
        })
        response = requests.get(url, timeout=90)
        response.raise_for_status()
        if not response.content.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError(f"No se obtuvo el PNG de {band}.")
        (folder / f"{point['id_sngr']}_{band}.png").write_bytes(response.content)


def run(points, project):
    ee.Initialize(project=project)

    def fetch(point):
        values = extract(point)
        print(f"Variables obtenidas para {point['id_sngr']}", flush=True)
        return values

    with ThreadPoolExecutor(max_workers=4) as pool:
        return list(pool.map(fetch, points))
