export type Fase = 'piloto' | 'desarrollo' | 'prueba2023' | 'imbabura'
export type Modelo = 'log' | 'rf'
export type Clase = 'Deslizamiento' | 'Incendio forestal' | 'Inundación'
/** VP acierto · FP falsa alarma · FN omisión · VN descarte correcto · NE sin evaluar */
export type Resultado = 'VP' | 'FP' | 'FN' | 'VN' | 'NE'
export type ColorPor = 'resultado' | 'clase' | 'puntaje'
export type Fondo = 'satelite' | 'claro' | 'relieve'
/** Capa de cambio entre temporadas secas (notebook 09). */
export type CapaCambio = 'ninguna' | 'dNDVI' | 'dMNDWI'

export interface ParCambio {
  par: [number, number]
  /** Fracción del cantón con dato válido en ambos años. */
  valido_canton: number
  cobertura: Record<string, number>
  /** El inventario SNGR termina en diciembre de 2023. */
  inventario: 'completo' | 'parcial' | 'sin'
  deslizamientos: number | null
}

export interface Cambio {
  ventana: string
  escala_m: number
  /** Índice del par con que abre la capa. */
  inicial: number
  /** Esquinas sup-izq, sup-der, inf-der, inf-izq en lon/lat, como pide MapLibre. */
  coordenadas: [[number, number], [number, number], [number, number], [number, number]]
  pares: ParCambio[]
  /** `imagenes[i]` corresponde a `pares[i]`. */
  capas: Record<Exclude<CapaCambio, 'ninguna'>, { imagenes: string[]; rango: number; colores: [string, string, string] }>
}

export interface Variables {
  dNDVI_p10?: number
  dBSI_p90?: number
  pendiente_p90?: number
  lluvia_7d?: number
  HAND?: number
  dNBR_p90?: number
  dMNDWI_p90?: number
  claro?: number
}

export interface EventoProps {
  uid: number
  id: number
  fase: Fase
  clase: Clase
  fecha: string
  anio: number
  canton: string
  parroquia?: string
  estado: 'evaluable' | 'sin_par' | 'cobertura_insuficiente'
  episodio?: boolean
  v?: Variables
  s_log?: number
  u_log?: number
  d_log?: boolean
  s_rf?: number
  u_rf?: number
  d_rf?: boolean
  img?: 'piloto' | 'auditoria' | 'acierto'
  indices?: boolean
  fecha_antes?: string
  fecha_despues?: string
  lectura?: string
  nota?: string
  aportes?: Record<string, number>
}

export interface Evento {
  lon: number
  lat: number
  p: EventoProps
}

/** Evento con la decisión calculada para el modelo y umbral activos. */
export interface EventoEval extends Evento {
  puntaje: number | null
  detectado: boolean | null
  res: Resultado
}

export interface FilaImbabura {
  conjunto: string
  modelo: string
  eventos: number
  deslizamientos: number
  VP: number
  FN: number
  FP: number
  VN: number
  sensibilidad: number
  IC95_sens: string
  precision: number
  IC95_prec: string
  AP: number
  AP_azar: number
  FP_incendios: number
  FP_inundaciones: number
}

export interface FilaDesarrollo {
  modelo: string
  variables: string
  VP: number
  FP: number
  FN: number
  FA_incendios: number
  FA_inundaciones: number
  precision: number
  sensibilidad: number
  F1: number
  AP_desarrollo: number
}

export interface Metricas {
  modelos: Record<Modelo, { nombre: string; corto: string; variables: string[]; umbral: number }>
  umbral_2023: number
  calibracion: { combinacion: string; ponderado: boolean; variables: number; AP_calibracion_por_anio: number }[]
  desarrollo: FilaDesarrollo[]
  imbabura: FilaImbabura[]
  protocolo: Record<string, number>
}

export interface Limite {
  nombre: string
  fuente: string
  cotacachi: boolean
  lx: number
  ly: number
}

export interface Datos {
  eventos: Evento[]
  eventosGeo: GeoJSON.FeatureCollection
  limites: GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon, Limite>
  inventario: GeoJSON.FeatureCollection<GeoJSON.Point, { clase: Clase; anio: number; canton: string }>
  metricas: Metricas
}
