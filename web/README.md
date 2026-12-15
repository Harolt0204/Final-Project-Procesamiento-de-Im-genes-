# App web de resultados · SNGR Cotacachi e Imbabura

Visor interactivo de los resultados finales del detector de deslizamientos con Sentinel-2.
Es un sitio estático (Vite + React + TypeScript + MapLibre GL) sin servidor ni base de datos.

## Uso

```powershell
npm install          # una sola vez
npm run dev          # desarrollo en http://localhost:5173
npm run build        # genera dist/ listo para publicar
npm run preview      # sirve dist/ en http://localhost:4173
```

## Datos

La app no recalcula modelos: lee archivos que se generan a partir de los resultados de los notebooks.

```powershell
npm run datos        # ejecuta scripts/export_web.py con el .venv del proyecto
```

El script lee `experimento_sngr/`, `piloto/`, los límites y el Excel del SNGR, y escribe:

| Archivo | Contenido |
|---|---|
| `public/data/eventos.geojson` | Eventos de las cuatro etapas, con puntajes, decisiones, variables y lectura visual |
| `public/data/limites.geojson` | Cotacachi (CONALI) y los otros cantones de Imbabura (FAO GAUL 2015), simplificados a unos 20 m |
| `public/data/metricas.json` | Modelos fijados, umbrales y tablas de comparación de los notebooks 04, 06 y 08 |
| `public/data/inventario.geojson` | Registros SNGR 2010–2023 de Imbabura (capa de contexto) |
| `public/img/*.webp` | Recortes del piloto y de la auditoría 2023 convertidos a WebP |
| `public/data/cambio.json`, `public/img/cambio_*.webp` | Capa de cambio entre temporadas secas, un par por año de 2019→2020 a 2025→2026 (dNDVI y dMNDWI, 60 m), del notebook 09; coloreada, remuestreada a lon/lat y guardada en WebP sin pérdida |

Vuelva a ejecutar `npm run datos` cada vez que cambien los resultados de los notebooks.

## Métricas

Sensibilidad, precisión, intervalos de Wilson y precisión media (AP, con la misma definición que
`sklearn.average_precision_score`) se calculan en el navegador sobre la etapa, el año y el cantón elegidos.
Con el umbral fijado reproducen los valores de los notebooks: prueba 2023 (20 VP, 8 FP, AP 0,854) e
Imbabura (logística 72/136, AP 0,727; RF + HAND 87/136, AP 0,791). Los filtros de tipo de evento y de
resultado solo cambian lo que se ve en el mapa.

## Publicación

`dist/` usa rutas relativas y se puede publicar tal cual en GitHub Pages, Netlify o Vercel.
Los mapas base son teselas de Esri que no requieren clave; las etiquetas de los cantones usan las fuentes de OpenFreeMap.
