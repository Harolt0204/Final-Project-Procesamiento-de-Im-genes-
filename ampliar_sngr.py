"""Fija la partición SNGR y extrae variables a 100 m con caché por registro."""

import io
import json
from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stdout
from pathlib import Path

import ee
import geopandas as gpd
import pandas as pd
from piloto_sentinel2 import choose_images
from variables_sngr import extract

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "experimento_sngr"
PLAN = OUTPUT / "particion.csv"
CACHE = OUTPUT / "extracciones.jsonl"
SEED = 20261215
TEST_YEAR = 2023
SITE_BUFFER_M = 100


def make_plan():
    """Reserva 2023 y preserva los sitios de prueba frente a calibración y al piloto."""
    source = json.loads((ROOT / "01_eda_eventos_sngr.ipynb").read_text(encoding="utf-8"))
    state = {"__name__": "eda_sngr"}
    with redirect_stdout(io.StringIO()):
        for cell in [c for c in source["cells"] if c["cell_type"] == "code"][:4]:
            exec("".join(cell["source"]), state)
    base = state["base_sin_alertas"].copy()
    base["anio"] = base["fecha"].dt.year
    base = base.loc[base["anio"].between(2018, TEST_YEAR)]
    pilot = pd.read_csv(ROOT / "piloto/muestra.csv")

    def locations(rows):
        return gpd.GeoSeries(gpd.points_from_xy(rows["lon"], rows["lat"]), index=rows.index, crs=4326).to_crs(32617)

    pilot_area = locations(pilot).buffer(SITE_BUFFER_M).union_all()
    sites = locations(base)
    candidates = base.loc[base["anio"].eq(TEST_YEAR) & ~sites.intersects(pilot_area)]
    test = sample_controls(candidates)
    test_area = sites.loc[test.index].buffer(SITE_BUFFER_M).union_all()
    calibration = sample_controls(base.loc[base["anio"].lt(TEST_YEAR) & ~sites.intersects(test_area)])
    fields = ["id_sngr", "clase", "fecha", "anio", "lat", "lon", "fila_excel"]
    plan = pd.concat([
        calibration[fields].assign(particion="calibracion"),
        test[fields].assign(particion="prueba"),
    ]).sort_values(["particion", "fecha", "id_sngr"])
    plan["fecha"] = plan["fecha"].dt.strftime("%Y-%m-%d")
    assert plan["id_sngr"].is_unique
    assert not set(test["id_sngr"]) & set(pilot["id_sngr"])
    assert not sites.loc[calibration.index].intersects(test_area).any()
    OUTPUT.mkdir(exist_ok=True)
    plan.to_csv(PLAN, index=False, encoding="utf-8-sig")
    return plan


def sample_controls(pool):
    """Toma todos los deslizamientos e inundaciones y una cuota de incendios por año."""
    selected = []
    for _, year in pool.groupby("anio", sort=True):
        fires = year["clase"].eq("Incendio forestal")
        landslides = year["clase"].eq("Deslizamiento").sum()
        quota = min(int(fires.sum()), max(2, int(landslides)))
        selected.extend([year.loc[~fires], year.loc[fires].sample(n=quota, random_state=SEED)])
    return pd.concat(selected)


def read_cache():
    if not CACHE.exists():
        return {}
    rows = [json.loads(line) for line in CACHE.read_text(encoding="utf-8").splitlines() if line.strip()]
    return {row["id_sngr"]: row for row in rows}


def run(project):
    plan = pd.read_csv(PLAN) if PLAN.exists() else make_plan()
    print(pd.crosstab(plan["clase"], plan["particion"]).to_string(), flush=True)
    pilots = json.loads((ROOT / "piloto/disponibilidad.json").read_text(encoding="utf-8"))
    pilot_pairs = {r["id_sngr"]: r for r in pilots if "error" not in r}
    previous = read_cache()
    pending = [r for r in plan.to_dict("records") if previous.get(r["id_sngr"], {}).get("estado")
               not in ("variables_extraidas", "sin_par")]
    if not pending:
        return
    ee.Initialize(project=project)

    def query(point):
        point_id = point["id_sngr"]
        try:
            pair = pilot_pairs.get(point_id) or choose_images(point)
            if not (pair["antes"]["indice"] and pair["despues"]["indice"]):
                return {"id_sngr": point_id, "estado": "sin_par", "par": pair}
            values = extract({**point, **pair}, radii=(100,))
            return {**values, "estado": "variables_extraidas", "par": pair}
        except ee.EEException as exc:
            return {"id_sngr": point_id, "estado": "error_consulta", "error": str(exc)}

    with ThreadPoolExecutor(max_workers=6) as pool, CACHE.open("a", encoding="utf-8") as cache:
        for i, result in enumerate(pool.map(query, pending), start=1):
            cache.write(json.dumps(result, ensure_ascii=False, allow_nan=False) + "\n")
            cache.flush()
            if i % 10 == 0 or i == len(pending):
                print(f"Procesados {i}/{len(pending)} registros de esta consulta", flush=True)
