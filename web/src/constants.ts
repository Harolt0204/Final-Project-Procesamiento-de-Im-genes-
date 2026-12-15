import type { Clase, Fase, Fondo, Resultado } from './types'

export const CLASES: Clase[] = ['Deslizamiento', 'Incendio forestal', 'Inundación']

/** Mismos colores que los notebooks del proyecto (01_eda_eventos_sngr). */
export const COLOR_CLASE: Record<Clase, string> = {
  Deslizamiento: '#a53f34',
  'Incendio forestal': '#ba731c',
  Inundación: '#287797',
}

export const RESULTADOS: Resultado[] = ['VP', 'FN', 'FP', 'VN', 'NE']

export const COLOR_RES: Record<Resultado, string> = {
  VP: '#1d6b52',
  FN: '#c2412d',
  FP: '#e3a21a',
  VN: '#8c96a3',
  NE: '#ffffff',
}

export const NOMBRE_RES: Record<Resultado, string> = {
  VP: 'Acierto',
  FN: 'Omisión',
  FP: 'Falsa alarma',
  VN: 'Descarte correcto',
  NE: 'Sin evaluar',
}

export const DESC_RES: Record<Resultado, string> = {
  VP: 'Deslizamiento registrado y detectado',
  FN: 'Deslizamiento registrado no detectado',
  FP: 'Incendio o inundación marcado como deslizamiento',
  VN: 'Incendio o inundación no marcado',
  NE: 'Sin par Sentinel-2 claro o sin puntaje del modelo',
}

export const FASES: { id: Fase; nombre: string; corto: string; lugar: string; periodo: string }[] = [
  { id: 'piloto', nombre: 'Piloto de imágenes', corto: 'Piloto', lugar: 'Cotacachi', periodo: '2018–2023' },
  { id: 'desarrollo', nombre: 'Desarrollo (validación por año)', corto: 'Desarrollo', lugar: 'Cotacachi', periodo: '2018–2022' },
  { id: 'prueba2023', nombre: 'Prueba reservada 2023', corto: 'Prueba 2023', lugar: 'Cotacachi', periodo: '2023' },
  { id: 'imbabura', nombre: 'Validación espacial', corto: 'Imbabura', lugar: 'Otros 5 cantones de Imbabura', periodo: '2018–2023' },
]

export const FASE_DESC: Record<Fase, string> = {
  piloto:
    'Muestra de hasta 8 eventos por clase para comprobar la disponibilidad de pares Sentinel-2 y hacer una revisión visual. No tiene puntajes de modelo.',
  desarrollo:
    'Eventos de Cotacachi 2019–2022. Cada año se predice con un modelo ajustado en los otros años, y el umbral se elige dentro de cada ronda.',
  prueba2023:
    'Eventos de Cotacachi 2023 reservados antes de la extracción. Solo se evaluó la regresión logística elegida en calibración. Incluye la auditoría visual de los 10 errores.',
  imbabura:
    'Modelos fijados con Cotacachi y aplicados sin reajuste a Antonio Ante, Ibarra, Otavalo, Pimampiro y San Miguel de Urcuquí.',
}

export const VARIABLES: { k: string; nombre: string; unidad: string; desc: string; d: number }[] = [
  { k: 'dNDVI_p10', nombre: 'ΔNDVI P10', unidad: '', desc: 'Cola de mayor pérdida de vegetación (después − antes), 100 m', d: 3 },
  { k: 'pendiente_p90', nombre: 'Pendiente P90', unidad: '°', desc: 'Copernicus DEM GLO-30, percentil 90 en 100 m', d: 1 },
  { k: 'lluvia_7d', nombre: 'Lluvia 7 días', unidad: ' mm', desc: 'CHIRPS acumulado en los 7 días previos al evento', d: 1 },
  { k: 'HAND', nombre: 'HAND mediano', unidad: ' m', desc: 'Altura sobre el drenaje (MERIT Hydro)', d: 1 },
  { k: 'dBSI_p90', nombre: 'ΔBSI P90', unidad: '', desc: 'Cola de mayor aumento de suelo expuesto, 100 m', d: 3 },
  { k: 'dNBR_p90', nombre: 'ΔNBR P90', unidad: '', desc: 'Caída de NBR (antes − después), 100 m', d: 3 },
  { k: 'dMNDWI_p90', nombre: 'ΔMNDWI P90', unidad: '', desc: 'Aumento de agua o humedad, 100 m', d: 3 },
]

export const FONDOS: { id: Fondo; nombre: string }[] = [
  { id: 'satelite', nombre: 'Satélite' },
  { id: 'claro', nombre: 'Claro' },
  { id: 'relieve', nombre: 'Relieve' },
]

export const fmt = (x: number | null | undefined, d = 2) =>
  x == null || Number.isNaN(x) ? '—' : x.toLocaleString('es-EC', { minimumFractionDigits: d, maximumFractionDigits: d })

export const pct = (x: number | null | undefined, d = 0) =>
  x == null || Number.isNaN(x) ? '—' : `${(x * 100).toLocaleString('es-EC', { maximumFractionDigits: d })} %`

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const fecha = (s?: string | null) => {
  if (!s) return '—'
  const [y, m, d] = s.split('-').map(Number)
  return `${d} ${MESES[m - 1]} ${y}`
}
