import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import Map, {
  Layer,
  NavigationControl,
  Popup,
  ScaleControl,
  Source,
  type MapLayerMouseEvent,
  type MapRef,
} from 'react-map-gl/maplibre'
import * as maplibregl from 'maplibre-gl'
import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl'
import { COLOR_CLASE, COLOR_RES, NOMBRE_RES, fecha, fmt } from '../constants'
import { cargarInventario, recurso, useCambio, useDatos, useVista } from '../data'
import { useEstado } from '../store'
import type { Datos, EventoEval } from '../types'

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services'

const ESTILO: StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    satelite: {
      type: 'raster',
      tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics',
    },
    claro: {
      type: 'raster',
      tiles: [`${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`],
      tileSize: 256,
      maxzoom: 16,
      attribution: 'Mapa base © Esri, HERE, Garmin, © OpenStreetMap',
    },
    relieve: {
      type: 'raster',
      tiles: [`${ESRI}/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}`],
      tileSize: 256,
      maxzoom: 16,
      attribution: 'Relieve © Esri',
    },
    etiquetas: {
      type: 'raster',
      tiles: [`${ESRI}/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`],
      tileSize: 256,
      maxzoom: 16,
    },
  },
  layers: [
    { id: 'fondo', type: 'background', paint: { 'background-color': '#eef0f2' } },
    { id: 'satelite', type: 'raster', source: 'satelite', paint: { 'raster-saturation': -0.2, 'raster-brightness-max': 0.88 } },
    { id: 'claro', type: 'raster', source: 'claro', layout: { visibility: 'none' } },
    { id: 'relieve', type: 'raster', source: 'relieve', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.9 } },
    { id: 'etiquetas', type: 'raster', source: 'etiquetas', layout: { visibility: 'none' } },
  ],
}

function aplicarFondo(m: maplibregl.Map, fondo: string) {
  const vis: Record<string, boolean> = {
    satelite: fondo === 'satelite',
    claro: fondo === 'claro',
    relieve: fondo === 'relieve',
    etiquetas: fondo !== 'satelite',
  }
  for (const [id, v] of Object.entries(vis)) m.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none')
}

const ORDEN = { NE: 0, VN: 1, FP: 2, FN: 3, VP: 4 }

function colorExpr(modo: string): ExpressionSpecification {
  if (modo === 'clase')
    return ['match', ['get', 'clase'], ...Object.entries(COLOR_CLASE).flat(), '#999'] as unknown as ExpressionSpecification
  if (modo === 'puntaje')
    return [
      'case',
      ['<', ['get', 'sc'], 0],
      '#ffffff',
      ['interpolate', ['linear'], ['get', 'sc'], 0, '#fbf1d3', 0.35, '#f3b55f', 0.6, '#d4592b', 1, '#5e1410'],
    ]
  return ['match', ['get', 'res'], ...Object.entries(COLOR_RES).flat(), '#999'] as unknown as ExpressionSpecification
}

function limitesDe(geom: GeoJSON.Geometry[]): [[number, number], [number, number]] {
  let x0 = 180, y0 = 90, x1 = -180, y1 = -90
  const visitar = (c: unknown): void => {
    if (typeof (c as number[])[0] === 'number') {
      const [x, y] = c as number[]
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
    } else (c as unknown[]).forEach(visitar)
  }
  geom.forEach((g) => 'coordinates' in g && visitar(g.coordinates))
  return [[x0, y0], [x1, y1]]
}

export default function MapView() {
  const mapa = useRef<MapRef>(null)
  const { limites } = useDatos()
  const { visibles, poblacion } = useVista()
  const { fase, colorPor, fondo, inventario, seleccion, encuadre, canton, clases, anios, modelo, capaCambio, opacidadCambio, tCambio } =
    useEstado()
  const { cambio } = useCambio()
  const { seleccionar, setCanton } = useEstado.getState()
  const [hover, setHover] = useState<EventoEval | null>(null)
  const [inv, setInv] = useState<Datos['inventario'] | null>(null)
  const [listo, setListo] = useState(false)

  useEffect(() => {
    if (inventario && !inv) cargarInventario().then(setInv)
  }, [inventario, inv])

  const geo = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: [...visibles]
        .sort((a, b) => ORDEN[a.res] - ORDEN[b.res])
        .map((e) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [e.lon, e.lat] },
          properties: { uid: e.p.uid, res: e.res, clase: e.p.clase, sc: e.puntaje ?? -1, ev: e.p.estado === 'evaluable' },
        })),
    }),
    [visibles],
  )

  const seleccionado = useMemo(() => poblacion.find((e) => e.p.uid === seleccion) ?? null, [poblacion, seleccion])

  // Encuadre: cantón elegido, Cotacachi en sus etapas o toda la zona de validación.
  useEffect(() => {
    const m = mapa.current
    if (!m || !listo) return
    const objetivo = limites.features.filter((f) =>
      canton ? f.properties.nombre === canton : fase === 'imbabura' ? true : f.properties.cotacachi,
    )
    const ancho = m.getContainer().clientWidth
    m.fitBounds(limitesDe(objetivo.map((f) => f.geometry)), {
      padding: { top: 48, bottom: 48, left: ancho > 900 ? 330 : 24, right: 64 },
      duration: 900,
    })
  }, [encuadre, listo]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = mapa.current
    if (!m || !seleccionado) return
    const ancho = m.getContainer().clientWidth
    m.flyTo({
      center: [seleccionado.lon, seleccionado.lat],
      zoom: Math.min(Math.max(m.getZoom(), 13), 14.5),
      offset: [ancho > 900 ? 140 : 0, 0],
      duration: 1100,
      essential: true,
    })
  }, [seleccionado?.p.uid]) // eslint-disable-line react-hooks/exhaustive-deps

  // Fondo: alterna la visibilidad de las capas raster sin reconstruir el estilo.
  useEffect(() => {
    const m = mapa.current?.getMap()
    if (m && listo) aplicarFondo(m, fondo)
  }, [fondo, listo])

  const oscuro = fondo === 'satelite'
  const etiquetas = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: limites.features.map((f) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [f.properties.lx, f.properties.ly] },
        properties: { nombre: f.properties.nombre, cotacachi: f.properties.cotacachi },
      })),
    }),
    [limites],
  )
  const porUid = useMemo(() => new globalThis.Map(poblacion.map((e) => [e.p.uid, e])), [poblacion])

  const alMover = (ev: MapLayerMouseEvent) => {
    const f = ev.features?.find((x) => x.layer.id === 'eventos')
    const e = f ? porUid.get(f.properties.uid as number) ?? null : null
    setHover(e)
    ev.target.getCanvas().style.cursor = e || (fase === 'imbabura' && ev.features?.length) ? 'pointer' : ''
  }

  const alClic = (ev: MapLayerMouseEvent) => {
    const f = ev.features?.find((x) => x.layer.id === 'eventos')
    if (f) return seleccionar(f.properties.uid as number)
    const l = ev.features?.find((x) => x.layer.id === 'limites-relleno')
    if (l && fase === 'imbabura' && !l.properties.cotacachi) {
      const nombre = l.properties.nombre as string
      return setCanton(canton === nombre ? null : nombre)
    }
    seleccionar(null)
  }

  const filtroInv = useMemo<ExpressionSpecification>(
    () => [
      'all',
      ['in', ['get', 'clase'], ['literal', [...clases]]],
      anios ? ['in', ['get', 'anio'], ['literal', [...anios]]] : true,
    ],
    [clases, anios],
  )

  return (
    <Map
      ref={mapa}
      mapLib={maplibregl}
      mapStyle={ESTILO}
      initialViewState={{ longitude: -78.3, latitude: 0.38, zoom: 9 }}
      minZoom={6}
      maxZoom={18}
      maxBounds={[-81.5, -2.5, -75.5, 2.8]}
      interactiveLayerIds={['eventos', 'limites-relleno']}
      onMouseMove={alMover}
      onMouseLeave={() => setHover(null)}
      onClick={alClic}
      onLoad={(e) => {
        aplicarFondo(e.target, useEstado.getState().fondo)
        setListo(true)
      }}
      attributionControl={{ compact: true }}
      dragRotate={false}
      pitchWithRotate={false}
    >
      <Source id="limites" type="geojson" data={limites}>
        <Layer
          id="limites-relleno"
          type="fill"
          paint={{
            'fill-color': ['case', ['==', ['get', 'nombre'], canton ?? ''], '#ffffff', '#000000'],
            'fill-opacity': ['case', ['==', ['get', 'nombre'], canton ?? ''], 0.08, 0],
          }}
        />
        <Layer
          id="limites-casing"
          type="line"
          paint={{
            'line-color': oscuro ? '#000000' : '#ffffff',
            'line-opacity': 0.35,
            'line-width': ['case', ['get', 'cotacachi'], 4.5, 3],
          }}
        />
        <Layer
          id="limites-linea"
          type="line"
          filter={['!', ['get', 'cotacachi']]}
          paint={{
            'line-color': oscuro ? '#ffffff' : '#30363d',
            'line-width': ['case', ['==', ['get', 'nombre'], canton ?? ''], 2.2, 1.1],
            'line-opacity': 0.75,
            'line-dasharray': [3, 1.5],
          }}
        />
        <Layer
          id="limites-cotacachi"
          type="line"
          filter={['get', 'cotacachi']}
          paint={{ 'line-color': oscuro ? '#ffffff' : '#30363d', 'line-width': 2.2, 'line-opacity': 0.95 }}
        />
      </Source>

      {/* Una capa por par de años; la línea de tiempo funde las dos vecinas según la posición t.
          Va después de los límites en el JSX para que `limites-relleno` ya exista al insertarla debajo. */}
      {capaCambio !== 'ninguna' &&
        cambio &&
        cambio.capas[capaCambio].imagenes.map((img, i) => {
          const peso = Math.max(0, 1 - Math.abs((tCambio ?? cambio.inicial) - i))
          return (
            <Source key={`${capaCambio}-${i}`} id={`cambio-${i}`} type="image" url={recurso(img)} coordinates={cambio.coordenadas}>
              <Layer
                id={`cambio-${i}`}
                type="raster"
                beforeId="limites-relleno"
                layout={{ visibility: peso > 0 ? 'visible' : 'none' }}
                paint={{
                  'raster-opacity': opacidadCambio * peso,
                  'raster-opacity-transition': { duration: 0, delay: 0 },
                  'raster-resampling': 'nearest',
                  'raster-fade-duration': 0,
                }}
              />
            </Source>
          )
        })}

      <Source id="etiquetas-canton" type="geojson" data={etiquetas}>
        <Layer
          id="etiquetas-canton"
          type="symbol"
          layout={{
            'text-field': ['get', 'nombre'],
            'text-font': ['case', ['get', 'cotacachi'], ['literal', ['Noto Sans Bold']], ['literal', ['Noto Sans Regular']]],
            'text-size': ['case', ['get', 'cotacachi'], 14, 12],
            'text-transform': 'uppercase',
            'text-letter-spacing': 0.12,
            'text-max-width': 8,
            'text-allow-overlap': false,
          }}
          paint={{
            'text-color': oscuro ? '#ffffff' : '#30363d',
            'text-halo-color': oscuro ? 'rgba(0,0,0,0.75)' : 'rgba(255,255,255,0.95)',
            'text-halo-width': 1.4,
            'text-opacity': ['case', ['get', 'cotacachi'], 1, 0.85],
          }}
        />
      </Source>

      {inventario && inv && (
        <Source id="inventario" type="geojson" data={inv}>
          <Layer
            id="inventario"
            type="circle"
            filter={filtroInv}
            paint={{
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 1.6, 13, 3.5],
              'circle-color': colorExpr('clase'),
              'circle-opacity': 0.55,
              'circle-stroke-width': 0,
            }}
          />
        </Source>
      )}

      <Source id="eventos" type="geojson" data={geo}>
        <Layer
          id="eventos-halo"
          type="circle"
          paint={{
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 6, 12, 9, 15, 13],
            'circle-color': '#000000',
            'circle-opacity': oscuro ? 0.28 : 0.1,
            'circle-blur': 0.6,
          }}
        />
        <Layer
          id="eventos"
          type="circle"
          paint={{
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 4.2, 12, 6.5, 15, 9],
            'circle-color':
              colorPor === 'clase' ? ['case', ['get', 'ev'], colorExpr('clase'), '#ffffff'] : colorExpr(colorPor),
            'circle-stroke-color':
              colorPor === 'clase'
                ? ['case', ['get', 'ev'], '#ffffff', colorExpr('clase')]
                : ['case', ['==', ['get', 'res'], 'NE'], '#59636e', '#ffffff'],
            'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 8, 1, 13, 1.6],
          }}
        />
        <Layer
          id="eventos-seleccion"
          type="circle"
          filter={['==', ['get', 'uid'], seleccion ?? -1]}
          paint={{
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 9, 12, 12, 15, 17],
            'circle-color': 'rgba(0,0,0,0)',
            'circle-stroke-color': oscuro ? '#ffffff' : '#111418',
            'circle-stroke-width': 2.5,
          }}
        />
      </Source>


      {hover && (
        <Popup
          longitude={hover.lon}
          latitude={hover.lat}
          closeButton={false}
          closeOnClick={false}
          offset={12}
          className="tooltip-mapa"
          maxWidth="260px"
        >
          <div className="tt-cab">
            <i style={{ background: COLOR_CLASE[hover.p.clase] }} />
            {hover.p.clase} · <span className="mono">#{hover.p.id}</span>
          </div>
          <div className="tt-fila">
            {fecha(hover.p.fecha)} · {hover.p.canton}
          </div>
          <div className="tt-fila">
            <b style={{ color: hover.res === 'NE' ? '#59636e' : COLOR_RES[hover.res] }}>{NOMBRE_RES[hover.res]}</b>
            {hover.puntaje != null && <> · puntaje {fmt(hover.puntaje)}</>}
            {hover.res === 'NE' && hover.p.estado !== 'evaluable' && <> · sin par óptico</>}
            {hover.res === 'NE' && hover.p.estado === 'evaluable' && modelo === 'rf' && <> · sin puntaje RF</>}
          </div>
        </Popup>
      )}

      <NavigationControl position="top-right" showCompass={false} />
      <ScaleControl position="bottom-right" unit="metric" maxWidth={110} />
    </Map>
  )
}
