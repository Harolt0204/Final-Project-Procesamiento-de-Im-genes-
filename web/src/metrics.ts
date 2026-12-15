import type { Evento, EventoEval, Modelo, Resultado } from './types'

/** Decide cada evento con el modelo activo. `umbral` null = umbral fijado en el proyecto. */
export function evaluar(e: Evento, modelo: Modelo, umbral: number | null): EventoEval {
  const s = e.p[`s_${modelo}`]
  const positivo = e.p.clase === 'Deslizamiento'
  if (s == null || e.p.estado !== 'evaluable') return { ...e, puntaje: null, detectado: null, res: 'NE' }
  const detectado = umbral == null ? !!e.p[`d_${modelo}`] : s >= umbral
  const res: Resultado = positivo ? (detectado ? 'VP' : 'FN') : detectado ? 'FP' : 'VN'
  return { ...e, puntaje: s, detectado, res }
}

/** Intervalo de Wilson al 95 %, igual que en el notebook 08. */
export function wilson(k: number, n: number): [number, number] | null {
  if (n === 0) return null
  const z = 1.959964
  const p = k / n
  const den = 1 + (z * z) / n
  const centro = (p + (z * z) / (2 * n)) / den
  const radio = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den
  return [Math.max(0, centro - radio), Math.min(1, centro + radio)]
}

/** Precisión media con la misma definición que sklearn.average_precision_score. */
export function averagePrecision(items: { s: number; y: boolean }[]): number | null {
  const total = items.filter((d) => d.y).length
  if (total === 0 || items.length === 0) return null
  const orden = [...items].sort((a, b) => b.s - a.s)
  let tp = 0
  let fp = 0
  let recPrev = 0
  let ap = 0
  for (let i = 0; i < orden.length; i++) {
    if (orden[i].y) tp++
    else fp++
    // Los puntajes empatados forman un solo umbral.
    if (i + 1 < orden.length && orden[i + 1].s === orden[i].s) continue
    const rec = tp / total
    ap += (rec - recPrev) * (tp / (tp + fp))
    recPrev = rec
  }
  return ap
}

export interface Resumen {
  n: number
  evaluables: number
  positivos: number
  VP: number
  FP: number
  FN: number
  VN: number
  NE: number
  fpIncendios: number
  fpInundaciones: number
  sens: number | null
  prec: number | null
  f1: number | null
  sensIC: [number, number] | null
  precIC: [number, number] | null
  ap: number | null
  apAzar: number | null
}

export function resumir(evs: EventoEval[]): Resumen {
  const c = { VP: 0, FP: 0, FN: 0, VN: 0, NE: 0 }
  let fpIncendios = 0
  let fpInundaciones = 0
  const items: { s: number; y: boolean }[] = []
  for (const e of evs) {
    c[e.res]++
    if (e.res === 'FP') e.p.clase === 'Inundación' ? fpInundaciones++ : fpIncendios++
    if (e.puntaje != null) items.push({ s: e.puntaje, y: e.p.clase === 'Deslizamiento' })
  }
  const positivos = c.VP + c.FN
  const alertas = c.VP + c.FP
  const sens = positivos ? c.VP / positivos : null
  const prec = alertas ? c.VP / alertas : null
  return {
    n: evs.length,
    evaluables: items.length,
    positivos,
    ...c,
    fpIncendios,
    fpInundaciones,
    sens,
    prec,
    f1: sens != null && prec != null && sens + prec > 0 ? (2 * sens * prec) / (sens + prec) : null,
    sensIC: wilson(c.VP, positivos),
    precIC: wilson(c.VP, alertas),
    ap: averagePrecision(items),
    apAzar: items.length ? positivos / items.length : null,
  }
}
