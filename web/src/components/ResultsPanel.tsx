import { useMemo, useRef } from 'react'
import { CLASES, COLOR_CLASE, COLOR_RES, NOMBRE_RES, fmt, pct } from '../constants'
import { useDatos, useVista } from '../data'
import { evaluar, resumir } from '../metrics'
import { useEstado } from '../store'
import type { EventoEval, Resultado } from '../types'

function Umbral() {
  const { metricas } = useDatos()
  const { fase, modelo, umbral, setUmbral } = useEstado()
  const fijado = fase === 'prueba2023' ? metricas.umbral_2023 : fase === 'desarrollo' ? null : metricas.modelos[modelo].umbral
  const valor = umbral ?? fijado ?? 0.5
  return (
    <div className="bloque">
      <div className="bloque-cab">
        <h3>Umbral de decisión</h3>
        {umbral != null && (
          <button className="enlace" onClick={() => setUmbral(null)}>
            Restablecer
          </button>
        )}
      </div>
      <div className="umbral">
        <input
          type="range"
          min={0.05}
          max={0.95}
          step={0.01}
          value={valor}
          onChange={(e) => setUmbral(Number(e.target.value))}
          aria-label="Umbral de decisión"
        />
        <output>{fmt(valor)}</output>
      </div>
      <p className="nota">
        {umbral == null
          ? fase === 'desarrollo'
            ? 'Cada año apartado usa el umbral elegido en su ronda para conservar al menos 90 % de los deslizamientos. Mueva el control para aplicar un umbral común.'
            : fase === 'prueba2023'
              ? 'Umbral elegido por F1 en calibración (2018–2022), sin mirar 2023.'
              : 'Umbral fijado en Cotacachi para conservar 90 % de los deslizamientos, aplicado sin reajuste.'
          : 'Exploración: las métricas y el mapa usan este umbral. Los resultados del proyecto usan el umbral fijado.'}
      </p>
    </div>
  )
}

function Matriz({ r }: { r: ReturnType<typeof resumir> }) {
  const { resultados, soloResultado } = useEstado()
  const celda = (k: Resultado, sub: string) => {
    const activo = resultados.size === 1 && resultados.has(k)
    return (
      <button
        className={`celda${activo ? ' activa' : ''}`}
        style={{ '--c': COLOR_RES[k] } as React.CSSProperties}
        onClick={() => soloResultado(k)}
        title={activo ? 'Mostrar todos' : `Mostrar solo: ${NOMBRE_RES[k]}`}
      >
        <span className="n">{r[k]}</span>
        <span className="t">{NOMBRE_RES[k]}</span>
        <span className="s">{sub}</span>
      </button>
    )
  }
  return (
    <div className="bloque">
      <div className="bloque-cab">
        <h3>Matriz de confusión</h3>
        <span className="sutil">clic para filtrar el mapa</span>
      </div>
      <div className="matriz">
        <span />
        <span className="eje">Detectado</span>
        <span className="eje">No detectado</span>
        <span className="eje v">Deslizamiento</span>
        {celda('VP', 'VP')}
        {celda('FN', 'FN')}
        <span className="eje v">Otro evento</span>
        {celda('FP', `${r.fpIncendios} incendios · ${r.fpInundaciones} inund.`)}
        {celda('VN', 'VN')}
      </div>
      {r.NE > 0 && <p className="nota">{r.NE} eventos sin evaluar (sin par Sentinel-2 claro o sin puntaje del modelo).</p>}
    </div>
  )
}

/** Puntajes por tipo de evento: cada punto es un evento; la línea es el umbral. */
function Distribucion({ evs, umbral }: { evs: EventoEval[]; umbral: number | null }) {
  const { seleccion, seleccionar, clases } = useEstado()
  const W = 340
  const filaH = 46
  const M = { l: 92, r: 10, t: 8, b: 22 }
  const ref = useRef<SVGSVGElement>(null)
  const x = (s: number) => M.l + s * (W - M.l - M.r)
  const filas = CLASES.filter((c) => clases.has(c))
  const H = M.t + filas.length * filaH + M.b
  const puntos = useMemo(
    () =>
      evs
        .filter((e) => e.puntaje != null && clases.has(e.p.clase))
        .map((e) => {
          // Jitter determinista por ID para que el gráfico no cambie entre renders.
          const j = ((e.p.id * 9301 + 49297) % 233280) / 233280
          return { e, cx: x(e.puntaje!), cy: M.t + filas.indexOf(e.p.clase) * filaH + 10 + j * (filaH - 20) }
        }),
    [evs, clases], // eslint-disable-line react-hooks/exhaustive-deps
  )
  return (
    <div className="bloque">
      <div className="bloque-cab">
        <h3>Puntajes por tipo de evento</h3>
        <span className="sutil">clic en un punto para abrirlo</span>
      </div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="grafico" role="img" aria-label="Distribución de puntajes por tipo de evento">
        {filas.map((c, i) => (
          <g key={c}>
            <rect x={M.l} y={M.t + i * filaH + 3} width={W - M.l - M.r} height={filaH - 6} fill="#f4f5f7" />
            <text x={M.l - 8} y={M.t + i * filaH + filaH / 2 + 4} textAnchor="end" className="tx-eje">
              {c === 'Incendio forestal' ? 'Incendio' : c}
            </text>
          </g>
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <text key={t} x={x(t)} y={H - 6} textAnchor="middle" className="tx-tick">
            {fmt(t, t % 0.5 ? 2 : 1)}
          </text>
        ))}
        {umbral != null && (
          <g>
            <line x1={x(umbral)} x2={x(umbral)} y1={M.t} y2={H - M.b + 2} stroke="#111418" strokeDasharray="3 2" />
            <text x={x(umbral) + 4} y={M.t + 9} className="tx-tick fuerte">
              umbral
            </text>
          </g>
        )}
        {puntos.map(({ e, cx, cy }) => (
          <circle
            key={e.p.uid}
            cx={cx}
            cy={cy}
            r={e.p.uid === seleccion ? 5 : 3.3}
            fill={COLOR_CLASE[e.p.clase]}
            fillOpacity={e.detectado ? 0.95 : 0.4}
            stroke={e.p.uid === seleccion ? '#111418' : '#fff'}
            strokeWidth={e.p.uid === seleccion ? 1.6 : 0.6}
            className="punto"
            onClick={() => seleccionar(e.p.uid)}
          >
            <title>{`#${e.p.id} · ${e.p.clase} · ${fmt(e.puntaje)}`}</title>
          </circle>
        ))}
      </svg>
      <p className="nota">Relleno sólido: marcado como deslizamiento. Translúcido: no marcado.</p>
    </div>
  )
}

function PorCanton() {
  const { eventos } = useDatos()
  const { modelo, umbral, anios, canton, setCanton } = useEstado()
  const filas = useMemo(() => {
    const g = new Map<string, EventoEval[]>()
    for (const e of eventos) {
      if (e.p.fase !== 'imbabura' || (anios && !anios.has(e.p.anio))) continue
      const ev = evaluar(e, modelo, umbral)
      g.set(e.p.canton, [...(g.get(e.p.canton) ?? []), ev])
    }
    return [...g.entries()].map(([c, evs]) => ({ c, r: resumir(evs) })).sort((a, b) => b.r.evaluables - a.r.evaluables)
  }, [eventos, modelo, umbral, anios])
  return (
    <div className="bloque">
      <div className="bloque-cab">
        <h3>Resultados por cantón</h3>
        <span className="sutil">clic para filtrar</span>
      </div>
      <table className="tabla">
        <thead>
          <tr>
            <th>Cantón</th>
            <th>Eval.</th>
            <th>Desl.</th>
            <th>Sens.</th>
            <th>Prec.</th>
          </tr>
        </thead>
        <tbody>
          {filas.map(({ c, r }) => (
            <tr key={c} className={canton === c ? 'activa' : ''} onClick={() => setCanton(canton === c ? null : c)}>
              <td>{c}</td>
              <td>{r.evaluables}</td>
              <td>{r.positivos}</td>
              <td>
                <Barra v={r.sens} poco={r.positivos < 10} />
              </td>
              <td>
                <Barra v={r.prec} poco={r.VP + r.FP < 10} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota">Tono atenuado: menos de 10 casos en el denominador; la proporción es poco estable.</p>
    </div>
  )
}

function Barra({ v, poco }: { v: number | null; poco?: boolean }) {
  return (
    <span className={`mini-barra${poco ? ' poco' : ''}`}>
      <span style={{ width: `${(v ?? 0) * 100}%` }} />
      <em>{pct(v)}</em>
    </span>
  )
}

function Piloto() {
  const { poblacion } = useVista()
  const { seleccionar } = useEstado()
  const grupos = useMemo(() => {
    const g = new Map<string, EventoEval[]>()
    for (const e of poblacion) {
      const k = e.p.estado === 'evaluable' ? e.p.lectura ?? 'sin lectura' : 'sin par para revisar'
      g.set(k, [...(g.get(k) ?? []), e])
    }
    return [...g.entries()].sort((a, b) => b[1].length - a[1].length)
  }, [poblacion])
  return (
    <div className="bloque">
      <div className="bloque-cab">
        <h3>Revisión visual del piloto</h3>
      </div>
      <p className="nota">
        Lectura de los recortes RGB de unos 600 m, independiente de la etiqueta del SNGR. Una diferencia de color también puede deberse a
        bruma, iluminación o cambios agrícolas.
      </p>
      {grupos.map(([k, evs]) => (
        <div key={k} className="grupo-piloto">
          <h4>
            {k.charAt(0).toUpperCase() + k.slice(1)} <span className="cuenta">{evs.length}</span>
          </h4>
          <div className="lista-ids">
            {evs.map((e) => (
              <button key={e.p.uid} onClick={() => seleccionar(e.p.uid)} title={`${e.p.clase} · ${e.p.fecha}`}>
                <i style={{ background: COLOR_CLASE[e.p.clase] }} />#{e.p.id}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export default function ResultsPanel() {
  const { fase, modelo, umbral, seleccionar } = useEstado()
  const { metricas } = useDatos()
  const { poblacion, resumen } = useVista()
  if (fase === 'piloto') return <Piloto />
  const ejemplo = fase === 'prueba2023' && poblacion.find((e) => e.p.id === 60281 && e.p.img === 'acierto')
  const u = umbral ?? (fase === 'prueba2023' ? metricas.umbral_2023 : fase === 'desarrollo' ? null : metricas.modelos[modelo].umbral)
  return (
    <>
      {ejemplo && (
        <div className="bloque">
          <button className="enlace" onClick={() => seleccionar(ejemplo.p.uid)}>
            Ver antes y después del evento #60281
          </button>
        </div>
      )}
      <Umbral />
      <Matriz r={resumen} />
      <Distribucion evs={poblacion} umbral={u} />
      {fase === 'imbabura' && <PorCanton />}
    </>
  )
}
