import { create } from 'zustand'
import { CLASES, RESULTADOS } from './constants'
import type { CapaCambio, Clase, ColorPor, Fase, Fondo, Modelo, Resultado } from './types'

export type Pestana = 'resultados' | 'evento' | 'hallazgos'

interface Estado {
  fase: Fase
  modelo: Modelo
  umbral: number | null
  clases: Set<Clase>
  resultados: Set<Resultado>
  anios: Set<number> | null
  canton: string | null
  colorPor: ColorPor
  fondo: Fondo
  inventario: boolean
  capaCambio: CapaCambio
  opacidadCambio: number
  /** Posición en la línea de tiempo (índice del par, fraccionario durante las transiciones); null = par inicial. */
  tCambio: number | null
  reproduciendo: boolean
  seleccion: number | null
  pestana: Pestana
  /** Panel derecho plegado en una franja vertical. */
  lateralOculto: boolean
  setLateralOculto: (v: boolean) => void
  encuadre: number
  setFase: (f: Fase) => void
  setModelo: (m: Modelo) => void
  setUmbral: (u: number | null) => void
  alternarClase: (c: Clase) => void
  alternarResultado: (r: Resultado) => void
  soloResultado: (r: Resultado | null) => void
  alternarAnio: (a: number, disponibles: number[]) => void
  setCanton: (c: string | null) => void
  setColorPor: (c: ColorPor) => void
  setFondo: (f: Fondo) => void
  setInventario: (v: boolean) => void
  setCapaCambio: (c: CapaCambio) => void
  setOpacidadCambio: (o: number) => void
  setTCambio: (t: number) => void
  setReproduciendo: (r: boolean) => void
  seleccionar: (uid: number | null) => void
  setPestana: (p: Pestana) => void
  reencuadrar: () => void
}

const alternar = <T,>(s: Set<T>, v: T) => {
  const n = new Set(s)
  if (n.has(v)) n.delete(v)
  else n.add(v)
  return n
}

export const useEstado = create<Estado>((set) => ({
  fase: 'imbabura',
  modelo: 'log',
  umbral: null,
  clases: new Set(CLASES),
  resultados: new Set(RESULTADOS),
  anios: null,
  canton: null,
  colorPor: 'resultado',
  fondo: 'satelite',
  inventario: false,
  capaCambio: 'ninguna',
  opacidadCambio: 0.85,
  tCambio: null,
  reproduciendo: false,
  seleccion: null,
  pestana: 'resultados',
  lateralOculto: false,
  setLateralOculto: (lateralOculto) => set({ lateralOculto }),
  encuadre: 0,

  setFase: (fase) =>
    set((s) => ({
      fase,
      // La prueba 2023 solo tiene puntajes de la regresión logística.
      modelo: fase === 'prueba2023' ? 'log' : s.modelo,
      colorPor: fase === 'piloto' && s.colorPor !== 'clase' ? 'clase' : fase !== 'piloto' && s.fase === 'piloto' ? 'resultado' : s.colorPor,
      umbral: null,
      anios: null,
      canton: null,
      resultados: new Set(RESULTADOS),
      seleccion: null,
      pestana: s.pestana === 'evento' ? 'resultados' : s.pestana,
      encuadre: s.encuadre + 1,
    })),
  setModelo: (modelo) => set({ modelo, umbral: null }),
  setUmbral: (umbral) => set({ umbral }),
  alternarClase: (c) => set((s) => ({ clases: alternar(s.clases, c) })),
  alternarResultado: (r) => set((s) => ({ resultados: alternar(s.resultados, r) })),
  soloResultado: (r) =>
    set((s) => ({
      resultados: r == null || (s.resultados.size === 1 && s.resultados.has(r)) ? new Set(RESULTADOS) : new Set([r]),
    })),
  alternarAnio: (a, disponibles) =>
    set((s) => {
      const actual = s.anios ?? new Set(disponibles)
      const n = alternar(actual, a)
      return { anios: n.size === 0 || n.size === disponibles.length ? null : n }
    }),
  setCanton: (canton) => set((s) => ({ canton, encuadre: s.encuadre + 1 })),
  setColorPor: (colorPor) => set({ colorPor }),
  setFondo: (fondo) => set({ fondo }),
  setInventario: (inventario) => set({ inventario }),
  setCapaCambio: (capaCambio) => set((s) => ({ capaCambio, reproduciendo: capaCambio === 'ninguna' ? false : s.reproduciendo })),
  setOpacidadCambio: (opacidadCambio) => set({ opacidadCambio }),
  setTCambio: (tCambio) => set({ tCambio }),
  setReproduciendo: (reproduciendo) => set({ reproduciendo }),
  seleccionar: (seleccion) => set((s) => ({ seleccion, lateralOculto: seleccion != null ? false : s.lateralOculto, pestana: seleccion != null ? 'evento' : s.pestana === 'evento' ? 'resultados' : s.pestana })),
  setPestana: (pestana) => set({ pestana }),
  reencuadrar: () => set((s) => ({ encuadre: s.encuadre + 1 })),
}))
