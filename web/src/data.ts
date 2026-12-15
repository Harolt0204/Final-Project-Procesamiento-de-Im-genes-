import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { evaluar, resumir } from './metrics'
import { useEstado } from './store'
import type { Cambio, Datos, Evento, EventoEval, EventoProps } from './types'

const url = (f: string) => `${import.meta.env.BASE_URL}data/${f}`

export async function cargarDatos(): Promise<Omit<Datos, 'inventario'>> {
  const [ev, limites, metricas] = await Promise.all(
    ['eventos.geojson', 'limites.geojson', 'metricas.json'].map((f) =>
      fetch(url(f)).then((r) => {
        if (!r.ok) throw new Error(`No se pudo cargar ${f}`)
        return r.json()
      }),
    ),
  )
  const eventos: Evento[] = (ev as GeoJSON.FeatureCollection<GeoJSON.Point, EventoProps>).features.map((f) => ({
    lon: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
    p: f.properties,
  }))
  return { eventos, eventosGeo: ev, limites, metricas }
}

export const cargarInventario = (): Promise<Datos['inventario']> => fetch(url('inventario.geojson')).then((r) => r.json())

let cambioPendiente: Promise<Cambio> | null = null
/** Metadatos de la capa de cambio; se piden una sola vez y solo si el usuario la activa. */
export const cargarCambio = (): Promise<Cambio> =>
  (cambioPendiente ??= fetch(url('cambio.json')).then((r) => {
    if (!r.ok) throw new Error('No se pudo cargar cambio.json')
    return r.json()
  }))

export const recurso = (ruta: string) => `${import.meta.env.BASE_URL}${ruta}`

/** Metadatos de la capa de cambio, cargados la primera vez que se activa. */
export function useCambio() {
  const activa = useEstado((s) => s.capaCambio !== 'ninguna')
  const [cambio, setCambio] = useState<Cambio | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (activa && !cambio) cargarCambio().then(setCambio, (e) => setError(String(e.message ?? e)))
  }, [activa, cambio])
  return { cambio, error }
}

export const imagen = (id: number, tipo: 'antes' | 'despues' | 'dNDVI' | 'dBSI') =>
  `${import.meta.env.BASE_URL}img/${id}_${tipo}.webp`

export const DatosCtx = createContext<Omit<Datos, 'inventario'> | null>(null)

export function useDatos() {
  const d = useContext(DatosCtx)
  if (!d) throw new Error('Datos no cargados')
  return d
}

/** Vista derivada del estado: población para métricas y eventos visibles en el mapa. */
export function useVista() {
  const { eventos } = useDatos()
  const { fase, modelo, umbral, anios, canton, clases, resultados } = useEstado()

  const deFase = useMemo(() => eventos.filter((e) => e.p.fase === fase), [eventos, fase])
  const aniosDisponibles = useMemo(() => [...new Set(deFase.map((e) => e.p.anio))].sort(), [deFase])
  const cantones = useMemo(() => [...new Set(deFase.map((e) => e.p.canton))].sort(), [deFase])

  // Población: etapa + año + cantón. Las métricas se calculan aquí, sin los filtros de visualización.
  const poblacion: EventoEval[] = useMemo(
    () =>
      deFase
        .filter((e) => (anios == null || anios.has(e.p.anio)) && (canton == null || e.p.canton === canton))
        .map((e) => evaluar(e, modelo, umbral)),
    [deFase, anios, canton, modelo, umbral],
  )
  const resumen = useMemo(() => resumir(poblacion), [poblacion])
  const visibles = useMemo(
    () => poblacion.filter((e) => clases.has(e.p.clase) && resultados.has(e.res)),
    [poblacion, clases, resultados],
  )
  return { deFase, aniosDisponibles, cantones, poblacion, resumen, visibles }
}
