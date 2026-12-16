"""Guarda recortes de las escenas originales para los aciertos de Prueba 2023."""

import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import ee
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from ampliar_sngr import OUTPUT, read_cache  # noqa: E402
from piloto_sentinel2 import download_rgb  # noqa: E402
from variables_sngr import RANGES, save_maps  # noqa: E402

FOLDER = OUTPUT / "aciertos_2023" / "imagenes"


def main(project: str) -> None:
    predictions = pd.read_csv(OUTPUT / "predicciones_prueba_2023.csv")
    hits = predictions.loc[predictions["positivo"] & predictions["detectado"]]
    pairs = read_cache()
    ee.Initialize(project=project)
    FOLDER.mkdir(parents=True, exist_ok=True)

    def download(event):
        event_id = event["id_sngr"]
        pair = pairs[event_id]["par"]
        for side in ("antes", "despues"):
            path = FOLDER / f"{event_id}_{side}.png"
            if not path.is_file():
                download_rgb(pair[side]["indice"][0], event, path)
        if not all((FOLDER / f"{event_id}_{band}.png").is_file() for band in RANGES):
            save_maps({**event, **pair}, FOLDER)
        return event_id

    with ThreadPoolExecutor(max_workers=5) as pool:
        for event_id in pool.map(download, hits.to_dict("records")):
            print(f"Recortes listos para {event_id}", flush=True)


if __name__ == "__main__":
    main(os.environ["EE_PROJECT"])
