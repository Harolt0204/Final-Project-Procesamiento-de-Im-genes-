"""Validación espacial: aplica el protocolo SNGR a otros cantones de Imbabura (2018–2023).

Los modelos y umbrales se toman de `experimento_sngr/validacion_externa/modelos_fijados.json`,
ajustados solo con eventos de Cotacachi. Aquí no se ajusta nada: se seleccionan eventos de
otros cantones, se extraen las mismas variables y se guardan en un caché por registro.
"""

import json
import os
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import geopandas as gpd
import pandas as pd
from openpyxl import load_workbook
from openpyxl.utils.datetime import from_excel

from ampliar_sngr import SEED, sample_controls

ROOT = Path(__file__).resolve().parent
ANALYSIS = ROOT / "experimento_sngr"
OUTPUT = ANALYSIS / "validacion_espacial"
SELECTION = OUTPUT / "seleccion_imbabura.csv"
CACHE = OUTPUT / "extracciones_imbabura.jsonl"
BOUNDARIES = OUTPUT / "limites_imbabura_gaul2015.geojson"
MANIFEST = ANALYSIS / "validacion_externa" / "modelos_fijados.json"

YEARS = (2018, 2023)
SITE_BUFFER_M = 100
EPISODE_DAYS = 7
EPISODE_KM = 10
CLASSES = {"DESLIZAMIENTO": "Deslizamiento", "INCENDIO FORESTAL": "Incendio forestal",
           "INUNDACION": "Inundación"}
FIELDS = {"ID": "id_sngr", "CANTON": "canton_sngr", "PARROQUIAS": "parroquia_sngr",
          "COMUNIDAD/BARRIO/SECTOR": "sector_sngr", "LATITUD": "latitud", "LONGITUD": "longitud",
          "EVENTO": "evento_sngr", "FECHA DEL EVENTO": "fecha_evento",
          "NUMERO DE INFORME NACIONAL": "informe_sngr"}


def normalize(text):
    plain = "".join(c for c in unicodedata.normalize("NFD", str(text or ""))
                    if not unicodedata.combining(c))
    return " ".join(plain.upper().split())


def read_events():
    """Mismo filtro del EDA (01), aplicado a los cantones de Imbabura distintos de Cotacachi."""
    book = load_workbook(ROOT / "Base_Eventos_2010_2023.xlsx", read_only=True, data_only=True)
    rows = []
    try:
        values = book["Base20102023"].values
        columns = {normalize(n): i for i, n in enumerate(next(values)) if n}
        for number, row in enumerate(values, start=2):
            if row[columns["ID"]] is None:
                continue
            province, canton = normalize(row[columns["PROVINCIA"]]), normalize(row[columns["CANTON"]])
            event = normalize(row[columns["EVENTO"]])
            if province != "IMBABURA" or canton == "COTACACHI" or event not in CLASSES:
                continue
            record = {target: row[columns[source]] for source, target in FIELDS.items()}
            record.update(fila_excel=number, clase=CLASSES[event], canton=canton,
                          contenido_original=tuple(v for i, v in enumerate(row) if i != columns["ID"]))
            rows.append(record)
        epoch = book.epoch
    finally:
        book.close()

    def parse_date(value):
        if isinstance(value, (int, float)):
            try:
                value = from_excel(value, epoch=epoch)
            except (ValueError, OverflowError):
                return pd.NaT
        return pd.to_datetime(value, errors="coerce", dayfirst=True)

    events = pd.DataFrame(rows)
    events["fecha"] = pd.to_datetime(events["fecha_evento"].map(parse_date)).dt.normalize()
    events["anio"] = events["fecha"].dt.year
    events["lat"] = pd.to_numeric(events["latitud"], errors="coerce")
    events["lon"] = pd.to_numeric(events["longitud"], errors="coerce")
    events["id_sngr"] = events["id_sngr"].astype(str).str.strip()
    return events


def canton_boundaries(project=None):
    """Límites cantonales FAO GAUL 2015 (nivel 2) de Imbabura, guardados en caché local."""
    if not BOUNDARIES.exists():
        import ee
        ee.Initialize(project=project or os.environ["EE_PROJECT"])
        collection = ee.FeatureCollection("FAO/GAUL/2015/level2").filter(
            ee.Filter.eq("ADM1_NAME", "Imbabura")).select(["ADM2_NAME"])
        OUTPUT.mkdir(parents=True, exist_ok=True)
        BOUNDARIES.write_text(json.dumps(collection.getInfo()), encoding="utf-8")
    cantons = gpd.read_file(BOUNDARIES).to_crs(4326)
    cantons["canton"] = cantons["ADM2_NAME"].map(normalize)
    return cantons


def points(table):
    return gpd.GeoSeries(gpd.points_from_xy(table["lon"], table["lat"]), index=table.index, crs=4326)


def clean(events, cantons):
    """Depuración del EDA más las exclusiones propias de una prueba fuera de Cotacachi."""
    data = events.copy()
    data["fecha_valida"] = data["anio"].between(*YEARS)
    data["coord_valida"] = (data["lat"].between(-90, 90) & data["lon"].between(-180, 180)
                            & ~(data["lat"].eq(0) & data["lon"].eq(0)))
    data["copia_exacta"] = data["contenido_original"].duplicated()
    valid = data.loc[data["coord_valida"]]
    located = points(valid)
    shapes = cantons.set_index("canton").geometry
    data["dentro_canton"] = False
    for canton, rows in valid.groupby("canton"):
        if canton in shapes.index:
            data.loc[rows.index, "dentro_canton"] = located.loc[rows.index].covered_by(shapes[canton])
    cotacachi = gpd.read_file(ROOT / "limite_cotacachi.geojson").to_crs(4326).geometry.union_all()
    data["dentro_cotacachi"] = False
    data.loc[valid.index, "dentro_cotacachi"] = located.covered_by(cotacachi)

    used = pd.concat([pd.read_csv(ANALYSIS / "particion.csv"),
                      pd.read_csv(ROOT / "piloto" / "muestra.csv")], ignore_index=True)
    known = points(used).to_crs(32617).buffer(SITE_BUFFER_M).union_all()
    data["cerca_sitio_previo"] = False
    data.loc[valid.index, "cerca_sitio_previo"] = located.to_crs(32617).intersects(known)

    kept = ~data["copia_exacta"]
    repeated = data.loc[kept].duplicated(["fecha", "lat", "lon", "clase"], keep=False)
    data["posible_repeticion"] = repeated.reindex(data.index, fill_value=False) & data["coord_valida"]

    reasons = [
        ("copia_exacta", data["copia_exacta"]),
        ("fecha_fuera_2018_2023", ~data["fecha_valida"]),
        ("coordenada_invalida", ~data["coord_valida"]),
        ("fuera_del_canton_reportado", ~data["dentro_canton"]),
        ("dentro_de_Cotacachi", data["dentro_cotacachi"]),
        ("a_100m_de_sitio_previo", data["cerca_sitio_previo"]),
        ("posible_repeticion", data["posible_repeticion"]),
    ]
    data["exclusion"] = ""
    for reason, mask in reversed(reasons):
        data.loc[mask, "exclusion"] = reason
    return data


def flag_episodes(selection):
    """Marca eventos cercanos en tiempo y espacio a algún evento de desarrollo de Cotacachi."""
    development = pd.read_csv(ANALYSIS / "desarrollo_con_confusores.csv").loc[lambda x: x["comparable"]]
    dev_dates = pd.to_datetime(development["fecha"])
    dev_points = points(development).to_crs(32617)
    here = points(selection).to_crs(32617)
    flags = []
    for index, row in selection.iterrows():
        close_in_time = (dev_dates - row["fecha"]).abs().dt.days.le(EPISODE_DAYS)
        distance = dev_points.loc[close_in_time.to_numpy()].distance(here[index])
        flags.append(bool(len(distance)) and bool(distance.min() <= EPISODE_KM * 1000))
    return pd.Series(flags, index=selection.index)


def make_selection(project=None):
    events = read_events()
    data = clean(events, canton_boundaries(project))
    eligible = data.loc[data["exclusion"].eq("")].copy()
    sample = sample_controls(eligible).copy()
    sample["episodio_compartido"] = flag_episodes(sample)
    fields = ["id_sngr", "clase", "canton", "parroquia_sngr", "fecha", "anio", "lat", "lon",
              "fila_excel", "episodio_compartido"]
    sample = sample[fields].sort_values(["fecha", "id_sngr"])
    sample["fecha"] = sample["fecha"].dt.strftime("%Y-%m-%d")
    assert sample["id_sngr"].is_unique
    OUTPUT.mkdir(parents=True, exist_ok=True)
    sample.to_csv(SELECTION, index=False, encoding="utf-8-sig")
    audit = data.drop(columns="contenido_original")
    audit.to_csv(OUTPUT / "depuracion_imbabura.csv", index=False, encoding="utf-8-sig")
    return sample, audit


def read_cache():
    if not CACHE.exists():
        return {}
    rows = [json.loads(line) for line in CACHE.read_text(encoding="utf-8").splitlines() if line.strip()]
    return {str(row["id_sngr"]): row for row in rows}


def extract_all(project):
    """Mismo flujo que la celda de extracción del notebook 07, con caché por registro."""
    import ee
    from piloto_sentinel2 import choose_images
    from variables_confusores_sngr import read_values
    from variables_sngr import extract

    selection = pd.read_csv(SELECTION, dtype={"id_sngr": str})
    done = read_cache()
    pending = [r for r in selection.to_dict("records")
               if done.get(r["id_sngr"], {}).get("estado") not in ("extraido", "sin_par")]
    print(f"Pendientes: {len(pending)} de {len(selection)}", flush=True)
    if not pending:
        return
    ee.Initialize(project=project)

    def query(point):
        try:
            pair = choose_images(point)
            if not all(pair[side]["indice"] for side in ("antes", "despues")):
                return {"id_sngr": point["id_sngr"], "estado": "sin_par", "par": pair}
            main = extract({**point, **pair}, radii=(100,))
            extra = read_values(point, pair)
            return {"id_sngr": point["id_sngr"], "estado": "extraido", "par": pair,
                    "variables": {**main["areas"][0], **main["lluvia"], **extra}}
        except Exception as error:  # se registra y se reintenta en la próxima corrida
            return {"id_sngr": point["id_sngr"], "estado": "error_consulta", "error": str(error)}

    with ThreadPoolExecutor(max_workers=6) as pool, CACHE.open("a", encoding="utf-8") as cache:
        for i, result in enumerate(pool.map(query, pending), start=1):
            cache.write(json.dumps(result, ensure_ascii=False, default=str) + "\n")
            cache.flush()
            if i % 10 == 0 or i == len(pending):
                print(f"Procesados {i}/{len(pending)}", flush=True)


if __name__ == "__main__":
    project = os.environ["EE_PROJECT"]
    if "--seleccion" in sys.argv or not SELECTION.exists():
        sample, _ = make_selection(project)
        print(pd.crosstab(sample["canton"], sample["clase"], margins=True).to_string())
    if "--extraer" in sys.argv:
        extract_all(project)
