"""Exporta los resultados del proyecto a archivos livianos para la app web.

Lee las tablas de `experimento_sngr/` y `piloto/`, el Excel del SNGR y los límites,
y escribe en `web/public/data/` y `web/public/img/`. No recalcula modelos: solo reorganiza
los resultados ya guardados por los notebooks.

Uso (desde la raíz del repositorio):
    .venv/Scripts/python.exe web/scripts/export_web.py
"""

import json
import math
import sys
from datetime import UTC, datetime
from pathlib import Path

import geopandas as gpd
import pandas as pd
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from ampliar_sngr import read_cache  # noqa: E402
from validacion_espacial_sngr import CLASSES, normalize  # noqa: E402

EXP = ROOT / "experimento_sngr"
ESP = EXP / "validacion_espacial"
PIL = ROOT / "piloto"
OUT = ROOT / "web" / "public" / "data"
IMG = ROOT / "web" / "public" / "img"
ACIERTOS = EXP / "aciertos_2023"

# Umbral elegido en calibración para la prueba de 2023 (notebook 04, tabla de resultados).
UMBRAL_2023 = 0.58
# Capa de cambio entre temporadas secas (notebook 09): todos los pares, a la escala descargada.
# La app abre en este par (inventario SNGR completo y buena cobertura).
PAR_INICIAL = (2022, 2023)
ESCALA_CAMBIO = 60
# Rango de color (± valor) y colores [negativo, cero, positivo] por métrica.
CAPAS_CAMBIO = {
    "dNDVI": (0.30, [(153, 58, 40), (245, 241, 232), (22, 91, 71)]),
    "dMNDWI": (0.15, [(140, 98, 45), (245, 241, 232), (40, 119, 151)]),
}
CANTONES = {"IBARRA": "Ibarra", "OTAVALO": "Otavalo", "SAN MIGUEL DE URCUQUI": "San Miguel de Urcuquí",
            "PIMAMPIRO": "Pimampiro", "ANTONIO ANTE": "Antonio Ante", "COTACACHI": "Cotacachi"}


def num(value, digits=4):
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return None
    return round(float(value), digits)


def read(path):
    return pd.read_csv(path, encoding="utf-8-sig")


def variables(row):
    keys = {"dNDVI_p10": "dNDVI_p10", "dBSI_p90": "dBSI_p90", "pendiente_deg_p90": "pendiente_p90",
            "lluvia_7d_mm": "lluvia_7d", "HAND_m_median": "HAND", "dNBR_p90": "dNBR_p90",
            "dMNDWI_p90": "dMNDWI_p90", "claro_comun": "claro"}
    return {dest: num(row[src]) for src, dest in keys.items() if src in row and num(row[src]) is not None}


def feature(lon, lat, props):
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 6), round(lat, 6)]},
            "properties": props}


def eventos():
    feats = []

    # --- Piloto: muestra con revisión visual e imágenes, sin puntajes.
    piloto = read(PIL / "revision_visual.csv")
    radios = read(PIL / "variables_por_radio.csv")
    radios = radios[radios.radio_m == 100].set_index("id_sngr")
    for _, r in piloto.iterrows():
        tiene = (PIL / "imagenes" / f"{r.id_sngr}_antes.png").exists()
        extra = {"v": variables(radios.loc[r.id_sngr])} if r.id_sngr in radios.index else {}
        feats.append(feature(r.lon, r.lat, extra | {
            "id": int(r.id_sngr), "fase": "piloto", "clase": r.clase, "fecha": r.fecha,
            "anio": int(r.fecha[:4]), "canton": "Cotacachi",
            "estado": "evaluable" if tiene else "sin_par",
            "fecha_antes": r.fecha_antes if isinstance(r.fecha_antes, str) else None,
            "fecha_despues": r.fecha_despues if isinstance(r.fecha_despues, str) else None,
            "lectura": r.revision_visual, "nota": r.notas_visuales if isinstance(r.notas_visuales, str) else None,
            "img": "piloto" if tiene else None,
            "indices": (PIL / "imagenes" / f"{r.id_sngr}_dNDVI.png").exists(),
        }))

    # --- Desarrollo 2019–2022: puntajes fuera de año de los dos modelos candidatos.
    dev = read(EXP / "desarrollo_con_confusores.csv").set_index("id_sngr")
    pred = read(EXP / "predicciones_comparacion_desarrollo.csv")
    elegido = {("Regresión logística", "Base"): "log", ("Random Forest", "Base + HAND"): "rf"}
    pred = pred[[ (m, v) in elegido for m, v in zip(pred.modelo, pred.variables)]]
    for id_, g in pred.groupby("id_sngr"):
        r = dev.loc[id_]
        props = {"id": int(id_), "fase": "desarrollo", "clase": r.clase, "fecha": r.fecha,
                 "anio": int(r.anio), "canton": "Cotacachi", "estado": "evaluable", "v": variables(r)}
        for _, p in g.iterrows():
            k = elegido[(p.modelo, p.variables)]
            props[f"s_{k}"] = num(p.puntaje, 8)
            props[f"u_{k}"] = num(p.umbral_interno)
            props[f"d_{k}"] = bool(p.detectado)
        feats.append(feature(r.lon, r.lat, props))

    # Calibración 2018–2022 sin par óptico (no entran a desarrollo).
    elig = read(EXP / "variables_y_elegibilidad.csv")
    for _, r in elig[(elig.particion == "calibracion") & (elig.estado != "evaluable")].iterrows():
        feats.append(feature(r.lon, r.lat, {
            "id": int(r.id_sngr), "fase": "desarrollo", "clase": r.clase, "fecha": r.fecha,
            "anio": int(r.anio), "canton": "Cotacachi", "estado": r.estado}))

    # --- Prueba 2023 en Cotacachi (regresión logística de calibración) + auditoría de errores.
    elig_idx = elig.set_index("id_sngr")
    prueba = read(EXP / "predicciones_prueba_2023.csv")
    diag = read(EXP / "auditoria_2023" / "diagnostico.csv").set_index("id_sngr")
    pares = read_cache()
    revision = ACIERTOS / "revision_visual.csv"
    notas_aciertos = read(revision).set_index("id_sngr") if revision.is_file() else None
    for _, r in prueba.iterrows():
        props = {"id": int(r.id_sngr), "fase": "prueba2023", "clase": r.clase, "fecha": r.fecha,
                 "anio": 2023, "canton": "Cotacachi", "estado": "evaluable",
                 "s_log": num(r.puntaje, 8), "u_log": UMBRAL_2023, "d_log": bool(r.detectado),
                 "v": variables(elig_idx.loc[r.id_sngr])}
        if r.id_sngr in diag.index:
            d = diag.loc[r.id_sngr]
            props.update(lectura=d.lectura_visual, nota=d.nota, img="auditoria", indices=True,
                         fecha_antes=d.fecha_antes, fecha_despues=d.fecha_despues,
                         aportes={"dNDVI_p10": num(d.aporte_dNDVI_p10, 3),
                                  "pendiente_p90": num(d.aporte_pendiente_deg_p90, 3),
                                  "lluvia_7d": num(d.aporte_lluvia_7d_mm, 3)})
        elif r.positivo and r.detectado:
            acierto = imagenes_acierto(int(r.id_sngr), pares)
            if acierto:
                props.update(acierto)
                if notas_aciertos is not None and r.id_sngr in notas_aciertos.index:
                    d = notas_aciertos.loc[r.id_sngr]
                    props.update(lectura=d.lectura_visual, nota=d.nota)
        feats.append(feature(r.lon, r.lat, props))
    for _, r in elig[(elig.particion == "prueba") & (elig.estado != "evaluable")].iterrows():
        feats.append(feature(r.lon, r.lat, {
            "id": int(r.id_sngr), "fase": "prueba2023", "clase": r.clase, "fecha": r.fecha,
            "anio": int(r.anio), "canton": "Cotacachi", "estado": r.estado}))

    # --- Validación espacial en otros cantones de Imbabura (modelos fijados, sin reajuste).
    modelos = json.loads((EXP / "validacion_externa" / "modelos_fijados.json").read_text(encoding="utf-8"))
    u = {"log": modelos["modelos"]["logistica_base"]["umbral"], "rf": modelos["modelos"]["bosque_HAND"]["umbral"]}
    pi = read(ESP / "predicciones_imbabura.csv").set_index("id_sngr")
    el = read(ESP / "elegibilidad_imbabura.csv")
    for _, r in el.iterrows():
        props = {"id": int(r.id_sngr), "fase": "imbabura", "clase": r.clase, "fecha": r.fecha,
                 "anio": int(r.anio), "canton": CANTONES[r.canton], "parroquia": r.parroquia_sngr,
                 "estado": r.estado, "episodio": bool(r.episodio_compartido)}
        if r.estado == "evaluable":
            p = pi.loc[r.id_sngr]
            props["v"] = variables(p)
            props.update(s_log=num(p.puntaje_logistica_base, 8), u_log=num(u["log"]),
                         d_log=bool(p.detectado_logistica_base),
                         s_rf=num(p.puntaje_bosque_HAND, 8), u_rf=num(u["rf"]), d_rf=bool(p.detectado_bosque_HAND))
        feats.append(feature(r.lon, r.lat, props))

    for i, f in enumerate(feats):
        f["id"] = i
        f["properties"]["uid"] = i
    return {"type": "FeatureCollection", "features": feats}


def inventario():
    """Registros SNGR 2010–2023 de Imbabura (tres clases) como capa de contexto."""
    from openpyxl import load_workbook
    from openpyxl.utils.datetime import from_excel

    book = load_workbook(ROOT / "Base_Eventos_2010_2023.xlsx", read_only=True, data_only=True)
    feats, vistos = [], set()
    try:
        values = book["Base20102023"].values
        c = {normalize(n): i for i, n in enumerate(next(values)) if n}
        for row in values:
            if row[c["ID"]] is None or normalize(row[c["PROVINCIA"]]) != "IMBABURA":
                continue
            evento = normalize(row[c["EVENTO"]])
            if evento not in CLASSES:
                continue
            fecha = row[c["FECHA DEL EVENTO"]]
            if isinstance(fecha, (int, float)):
                try:
                    fecha = from_excel(fecha, epoch=book.epoch)
                except (ValueError, OverflowError):
                    fecha = None
            fecha = pd.to_datetime(fecha, errors="coerce", dayfirst=True)
            lat = pd.to_numeric(row[c["LATITUD"]], errors="coerce")
            lon = pd.to_numeric(row[c["LONGITUD"]], errors="coerce")
            if pd.isna(fecha) or pd.isna(lat) or pd.isna(lon) or not (-1 < lat < 1.5 and -80 < lon < -77):
                continue
            contenido = tuple(v for i, v in enumerate(row) if i != c["ID"])
            if contenido in vistos:  # copia exacta
                continue
            vistos.add(contenido)
            canton = normalize(row[c["CANTON"]])
            feats.append(feature(float(lon), float(lat), {
                "clase": CLASSES[evento], "anio": int(fecha.year),
                "canton": CANTONES.get(canton, canton.title())}))
    finally:
        book.close()
    return {"type": "FeatureCollection", "features": feats}


def limites():
    gaul = gpd.read_file(ESP / "limites_imbabura_gaul2015.geojson").to_crs(4326)
    gaul = gaul[gaul.ADM2_NAME != "Cotacachi"]
    gaul["nombre"] = gaul.ADM2_NAME.map(lambda n: CANTONES.get(normalize(n), n))
    gaul["fuente"] = "FAO GAUL 2015"
    cota = gpd.read_file(ROOT / "limite_cotacachi.geojson").to_crs(4326)
    cota["nombre"] = "Cotacachi"
    cota["fuente"] = "CONALI"
    todos = pd.concat([cota[["nombre", "fuente", "geometry"]], gaul[["nombre", "fuente", "geometry"]]])
    todos = gpd.GeoDataFrame(todos, crs=4326)
    # Simplificación ~20 m: suficiente para la escala del mapa y reduce el peso del archivo.
    todos["geometry"] = todos.to_crs(32717).geometry.simplify(20).to_crs(4326)
    todos["cotacachi"] = todos.nombre.eq("Cotacachi")
    etiqueta = todos.geometry.representative_point()
    todos["lx"], todos["ly"] = etiqueta.x.round(5), etiqueta.y.round(5)
    return json.loads(todos.reset_index(drop=True).to_json(drop_id=True))


def metricas():
    imb = read(ESP / "metricas_imbabura.csv")
    modelos = json.loads((EXP / "validacion_externa" / "modelos_fijados.json").read_text(encoding="utf-8"))
    return {
        "modelos": {
            "log": {"nombre": "Regresión logística", "corto": "Logística",
                    "variables": modelos["modelos"]["logistica_base"]["variables"],
                    "umbral": modelos["modelos"]["logistica_base"]["umbral"]},
            "rf": {"nombre": "Random Forest + HAND", "corto": "RF + HAND",
                   "variables": modelos["modelos"]["bosque_HAND"]["variables"],
                   "umbral": modelos["modelos"]["bosque_HAND"]["umbral"]},
        },
        "umbral_2023": UMBRAL_2023,
        "calibracion": read(EXP / "comparacion_calibracion.csv").to_dict("records"),
        "desarrollo": read(EXP / "comparacion_modelos_desarrollo.csv").to_dict("records"),
        "imbabura": imb.to_dict("records"),
        "protocolo": {k: modelos[k] for k in ("radio_m", "cobertura_comun_minima", "ventana_dias_por_lado",
                                               "sensibilidad_objetivo_desarrollo", "eventos_desarrollo")},
    }


def imagenes_acierto(event_id, pares):
    carpeta = ACIERTOS / "imagenes"
    lados = ("antes", "despues")
    if not all((carpeta / f"{event_id}_{lado}.png").is_file() for lado in lados):
        return {}
    par = pares[event_id]["par"]
    fechas = {
        f"fecha_{lado}": datetime.fromtimestamp(par[lado]["fecha_ms"][0] / 1000, UTC).date().isoformat()
        for lado in lados
    }
    indices = all((carpeta / f"{event_id}_{indice}.png").is_file() for indice in ("dNDVI", "dBSI"))
    return {"img": "acierto", "indices": indices, **fechas}


def imagenes():
    IMG.mkdir(parents=True, exist_ok=True)
    total = 0
    for origen in [PIL / "imagenes", EXP / "auditoria_2023" / "imagenes", ACIERTOS / "imagenes"]:
        for png in origen.glob("*.png"):
            destino = IMG / f"{png.stem}.webp"
            Image.open(png).save(destino, "WEBP", quality=88, method=6)
            total += 1
    return total


def cambio():
    """Capas de cambio entre temporadas secas (notebook 09) como imágenes para MapLibre.

    El notebook guarda cada par en una grilla UTM 17N a 60 m. Aquí se remuestrea por vecino más cercano
    a una grilla lon/lat del mismo tamaño de píxel, que MapLibre puede estirar sin deformarla, y se
    colorea: la transparencia crece con la magnitud del cambio y los píxeles sin dato quedan en gris
    tenue. Se escribe una imagen WebP sin pérdida por métrica y par.
    """
    import numpy as np
    from pyproj import Transformer
    from shapely import contains_xy

    carpeta = EXP / "cambio_cantonal"
    pares = sorted(tuple(int(x) for x in p.stem.split("_")[1:3])
                   for p in carpeta.glob(f"cambio_*_*_{ESCALA_CAMBIO}m.npz"))
    assert pares, "Ejecute primero el notebook 09"

    # Misma grilla que el notebook 09 (sección 3).
    limite = gpd.read_file(ROOT / "limite_cotacachi.geojson")
    xmin, ymin, xmax, ymax = limite.to_crs(32617).total_bounds
    xmin = math.floor(xmin / ESCALA_CAMBIO) * ESCALA_CAMBIO
    ymin = math.floor(ymin / ESCALA_CAMBIO) * ESCALA_CAMBIO
    ancho, alto = math.ceil((xmax - xmin) / ESCALA_CAMBIO), math.ceil((ymax - ymin) / ESCALA_CAMBIO)
    ytop = ymin + alto * ESCALA_CAMBIO

    lon0, lat0, lon1, lat1 = limite.to_crs(4326).total_bounds
    paso = ESCALA_CAMBIO / 111_320  # grados por píxel cerca del ecuador
    columnas, filas = math.ceil((lon1 - lon0) / paso), math.ceil((lat1 - lat0) / paso)
    malla_lon, malla_lat = np.meshgrid(lon0 + (np.arange(columnas) + 0.5) * paso,
                                       lat1 - (np.arange(filas) + 0.5) * paso)
    x, y = Transformer.from_crs(4326, 32617, always_xy=True).transform(malla_lon, malla_lat)
    col = np.floor((x - xmin) / ESCALA_CAMBIO).astype(int)
    fil = np.floor((ytop - y) / ESCALA_CAMBIO).astype(int)
    dentro = (col >= 0) & (col < ancho) & (fil >= 0) & (fil < alto)
    col, fil = col.clip(0, ancho - 1), fil.clip(0, alto - 1)
    # Fuera del cantón el notebook marca valido = 0; se distingue con el límite para no pintarlo de gris.
    en_canton = contains_xy(limite.to_crs(4326).geometry.union_all(), malla_lon, malla_lat)

    cobertura = read(carpeta / "cobertura_anual.csv").set_index("anio")
    puntos = read(carpeta / "cambio_en_puntos.csv")
    deslizamientos = puntos[puntos.clase.eq("Deslizamiento")].par.value_counts()
    IMG.mkdir(parents=True, exist_ok=True)
    for viejo in IMG.glob("cambio_*"):
        viejo.unlink()

    capas = {m: {"rango": rango, "colores": ["#%02x%02x%02x" % tuple(c) for c in colores], "imagenes": []}
             for m, (rango, colores) in CAPAS_CAMBIO.items()}
    salida_pares = []
    for a, b in pares:
        crudo = np.load(carpeta / f"cambio_{a}_{b}_{ESCALA_CAMBIO}m.npz")
        assert crudo["valido"].shape == (alto, ancho)
        valido = dentro & (crudo["valido"][fil, col] == 1)
        for metrica, (rango, colores) in CAPAS_CAMBIO.items():
            t = np.clip(crudo[metrica][fil, col] / 1000 / rango, -1, 1)  # -1 … 1
            neg, cen, pos = (np.array(c, dtype=float) for c in colores)
            # El color se satura desde el inicio para que se lea sobre la imagen satelital; la magnitud va en el alfa.
            w = (0.55 + 0.45 * np.abs(t))[..., None]
            rgb = np.where(t[..., None] < 0, cen + (neg - cen) * w, cen + (pos - cen) * w)
            # Cambios menores a 10 % del rango quedan transparentes; desde 60 % del rango la capa es casi opaca.
            alfa = np.clip((np.abs(t) - 0.1) / 0.5, 0, 1) * 235
            rgba = np.zeros((filas, columnas, 4), dtype=np.uint8)
            rgba[..., :3] = np.where(valido[..., None], rgb, 215).astype(np.uint8)
            rgba[..., 3] = np.where(valido, alfa, np.where(en_canton, 120, 0)).astype(np.uint8)
            nombre = f"cambio_{metrica}_{a}_{b}.webp"
            Image.fromarray(rgba, "RGBA").save(IMG / nombre, "WEBP", lossless=True, method=6)
            capas[metrica]["imagenes"].append(f"img/{nombre}")
        # El inventario SNGR termina el 31 de diciembre de 2023.
        inventario = "completo" if b <= 2023 else "parcial" if a == 2023 else "sin"
        salida_pares.append({
            "par": [a, b], "valido_canton": round(float(valido[en_canton].mean()), 3),
            "cobertura": {str(k): round(float(cobertura.loc[k, "canton"]), 3) for k in (a, b)},
            "inventario": inventario,
            "deslizamientos": None if inventario == "sin" else int(deslizamientos.get(f"{a}-{b}", 0)),
        })

    return {
        "ventana": "junio–septiembre", "escala_m": ESCALA_CAMBIO,
        "inicial": [a for a, _ in pares].index(PAR_INICIAL[0]),
        "coordenadas": [[lon0, lat1], [lon0 + columnas * paso, lat1], [lon0 + columnas * paso, lat1 - filas * paso],
                        [lon0, lat1 - filas * paso]],
        "pares": salida_pares, "capas": capas,
    }


def guardar(nombre, data):
    texto = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    (OUT / nombre).write_text(texto, encoding="utf-8")
    print(f"{nombre}: {len(texto) / 1024:.0f} KB")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    guardar("eventos.geojson", eventos())
    guardar("limites.geojson", limites())
    guardar("metricas.json", metricas())
    guardar("inventario.geojson", inventario())
    guardar("cambio.json", cambio())
    print(f"imágenes WebP: {imagenes()}")
