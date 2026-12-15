"""Extrae indicadores de quema, agua y drenaje para el desarrollo SNGR."""

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import ee
import pandas as pd
from ampliar_sngr import OUTPUT, read_cache
from piloto_sentinel2 import MIN_CLOUD_SCORE
from variables_sngr import CRS, cloud_scored_scene

HAND = "MERIT/Hydro/v1_0_1"
DESTINATION = OUTPUT / "variables_confusores_desarrollo.json"


def spectral_indices(scene_id):
    image = cloud_scored_scene(scene_id)
    nir, swir2, green, swir1 = [
        image.select(band).toFloat() for band in ("B8", "B12", "B3", "B11")
    ]
    nbr_sum, water_sum = nir.add(swir2), green.add(swir1)
    nbr = nir.subtract(swir2).divide(nbr_sum).updateMask(nbr_sum.neq(0)).rename("NBR")
    water = green.subtract(swir1).divide(water_sum).updateMask(water_sum.neq(0)).rename("MNDWI")
    return nbr.addBands(water).updateMask(image.select("cs_cdf").gte(MIN_CLOUD_SCORE))


def read_values(point, pair):
    center = ee.Geometry.Point([point["lon"], point["lat"]])
    area = center.buffer(100)
    before = spectral_indices(pair["antes"]["indice"][0])
    after = spectral_indices(pair["despues"]["indice"][0])
    dnbr = before.select("NBR").subtract(after.select("NBR")).rename("dNBR")
    dmndwi = after.select("MNDWI").subtract(before.select("MNDWI")).rename("dMNDWI")
    spectral = dnbr.addBands(dmndwi)
    shared = spectral.mask().reduce(ee.Reducer.min()).rename("claro_nbr_mndwi").unmask(0, False)
    upper = spectral.updateMask(shared).reduceRegion(
        ee.Reducer.percentile([90]), area, 20, CRS, maxPixels=10000
    )
    coverage = shared.reduceRegion(ee.Reducer.mean(), area, 20, CRS, maxPixels=10000)
    hand = ee.Image(HAND).select("hnd").rename("HAND_m")
    native = hand.projection()
    terrain = hand.reduceRegion(
        reducer=ee.Reducer.median().combine(ee.Reducer.count(), sharedInputs=True),
        geometry=area, crs=native, scale=native.nominalScale(), maxPixels=1000,
    )
    return upper.combine(coverage).combine(terrain).set("id_sngr", point["id_sngr"]).getInfo()


def run(project: str, destination: Path = DESTINATION):
    table = pd.read_csv(OUTPUT / "variables_y_elegibilidad.csv")
    development = table.loc[table["particion"].eq("calibracion") & table["estado"].eq("evaluable")]
    pairs = read_cache()
    ee.Initialize(project=project)

    def worker(point):
        return read_values(point, pairs[point["id_sngr"]]["par"])

    with ThreadPoolExecutor(max_workers=6) as pool:
        result = list(pool.map(worker, development.to_dict("records")))
    destination.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")
    return result
