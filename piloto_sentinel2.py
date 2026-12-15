"""Consulta escenas Sentinel-2 y guarda las fichas visuales del piloto SNGR."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import ee
import requests

SENTINEL = "COPERNICUS/S2_SR_HARMONIZED"
CLOUD_SCORE = "GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED"
WINDOW_DAYS = 60
RADIUS_M = 200
MIN_CLEAR_FRACTION = 0.80
MIN_CLOUD_SCORE = 0.70


def choose_images(point: dict) -> dict:
    """Escena más cercana por lado con evidencia suficiente en el entorno del punto."""
    center = ee.Geometry.Point([point["lon"], point["lat"]])
    neighborhood = center.buffer(RADIUS_M)
    event = date.fromisoformat(point["fecha"])
    start = (event - timedelta(days=WINDOW_DAYS)).isoformat()
    end = (event + timedelta(days=WINDOW_DAYS + 1)).isoformat()
    day = ee.Date(event.isoformat())
    images = (
        ee.ImageCollection(SENTINEL).filterBounds(neighborhood).filterDate(start, end)
        .linkCollection(ee.ImageCollection(CLOUD_SCORE), ["cs_cdf"])
    )

    def measure(image):
        clear = image.select("cs_cdf").gte(MIN_CLOUD_SCORE).And(image.select("B4").mask())
        fraction = clear.unmask(0, False).rename("clear").reduceRegion(
            reducer=ee.Reducer.mean(), geometry=neighborhood, scale=20, maxPixels=20000
        ).get("clear")
        return image.set({
            "clear": fraction,
            "gap": image.date().difference(day, "second").abs(),
        })

    ranked = images.map(measure)
    before = ranked.filterDate(start, day)
    after = ranked.filterDate(day.advance(1, "day"), end)

    def summarize(collection):
        qualified = collection.filter(ee.Filter.gte("clear", MIN_CLEAR_FRACTION)).sort("gap")
        shortlist = qualified.limit(1)
        return ee.Dictionary({
            "escenas": collection.size(),
            "utiles": qualified.size(),
            "indice": shortlist.aggregate_array("system:index"),
            "fecha_ms": shortlist.aggregate_array("system:time_start"),
            "cobertura_clara": shortlist.aggregate_array("clear"),
        })

    return ee.Dictionary({"antes": summarize(before), "despues": summarize(after)}).getInfo()


def download_rgb(index: str, point: dict, output: Path) -> None:
    region = ee.Geometry.Point([point["lon"], point["lat"]]).buffer(300).bounds()
    url = ee.Image(f"{SENTINEL}/{index}").getThumbURL({
        "region": region,
        "bands": ["B4", "B3", "B2"],
        "min": 0,
        "max": 3000,
        "gamma": 1.2,
        "dimensions": 240,
        "format": "png",
    })
    response = requests.get(url, timeout=90)
    response.raise_for_status()
    if not response.content.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("Earth Engine no devolvió una imagen PNG.")
    output.write_bytes(response.content)


def run(points: list[dict], project: str, folder: Path) -> list[dict]:
    ee.Initialize(project=project)
    folder.mkdir(parents=True, exist_ok=True)

    def inspect(point):
        try:
            result = choose_images(point)
        except (ee.EEException, requests.RequestException) as error:
            return {"id_sngr": point["id_sngr"], "error": str(error)}
        for side, summary in result.items():
            if summary["indice"]:
                file = folder / f"{point['id_sngr']}_{side}.png"
                try:
                    download_rgb(summary["indice"][0], point, file)
                except (ee.EEException, requests.RequestException, ValueError) as error:
                    summary["error_imagen"] = str(error)
                else:
                    summary["imagen"] = file.name
        print(f"{point['id_sngr']}: {result['antes']['utiles']} escenas antes, "
              f"{result['despues']['utiles']} después", flush=True)
        return {"id_sngr": point["id_sngr"], **result}

    with ThreadPoolExecutor(max_workers=4) as executor:
        return list(executor.map(inspect, points))
