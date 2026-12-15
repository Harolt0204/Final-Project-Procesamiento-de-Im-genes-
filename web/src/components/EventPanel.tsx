import { useMemo, useState } from 'react'
import { COLOR_CLASE, COLOR_RES, FASES, NOMBRE_RES, VARIABLES, fecha, fmt } from '../constants'
import { imagen, useDatos, useVista } from '../data'
import { evaluar } from '../metrics'
import { useEstado } from '../store'
import type { EventoEval, Modelo } from '../types'

function Comparador({ id, antes, despues }: { id: number; antes?: string; despues?: string }) {
  const [corte, setCorte] = useState(50)
  return (
    <figure className="comparador">
      <div className="lienzo">
        <img src={imagen(id, 'antes')} alt={`Sentinel-2 antes del evento ${id}`} />
        <img src={imagen(id, 'despues')} alt={`Sentinel-2 después del evento ${id}`} style={{ clipPath: `inset(0 0 0 ${corte}%)` }} />
        <span className="divisor" style={{ left: `${corte}%` }} />
        <svg className="cruz" viewBox="0 0 20 20" aria-hidden>
          <path d="M10 2v6M10 12v6M2 10h6M12 10h6" stroke="#fff" strokeWidth="1.6" />
        </svg>
        <span className="sello izq">Antes · {fecha(antes)}</span>
        <span className="sello der">Después · {fecha(despues)}</span>
        <input type="range" min={0} max={100} value={corte} onChange={(e) => setCorte(Number(e.target.value))} aria-label="Deslizar para comparar antes y después" />
      </div>
      <figcaption>Sentinel-2 L2A en color natural, unos 600 m de ancho. La cruz marca la coordenada reportada por el SNGR. Arrastre para comparar.</figcaption>
    </figure>
  )
}

function Puntajes({ e }: { e: EventoEval }) {
  const { metricas } = useDatos()
  const { umbral, modelo } = useEstado()
  const filas = (['log', 'rf'] as Modelo[])
    .map((m) => ({ m, ev: evaluar(e, m, umbral) }))
    .filter((x) => x.ev.puntaje != null)
  if (!filas.length) return null
  return (
    <div className="bloque">
      <h3>Puntaje de los modelos</h3>
      {filas.map(({ m, ev }) => {
        const u = umbral ?? e.p[`u_${m}`] ?? metricas.modelos[m].umbral
        return (
          <div key={m} className={`puntaje${m === modelo ? ' actual' : ''}`}>
            <div className="puntaje-cab">
              <span>{metricas.modelos[m].nombre}</span>
              <b style={{ color: COLOR_RES[ev.res] }}>{NOMBRE_RES[ev.res]}</b>
            </div>
            <div className="pista">
              <span className="relleno" style={{ width: `${ev.puntaje! * 100}%`, background: ev.detectado ? '#30363d' : '#aab2bb' }} />
              <span className="marca" style={{ left: `${u * 100}%` }} title={`Umbral ${fmt(u)}`} />
            </div>
            <div className="puntaje-pie">
              <span>{fmt(ev.puntaje)}</span>
              <span>umbral {fmt(u)}</span>
            </div>
          </div>
        )
      })}
      {e.p.fase === 'desarrollo' && umbral == null && (
        <p className="nota">Puntaje fuera de año: el modelo y el umbral se ajustaron sin los eventos de {e.p.anio}.</p>
      )}
    </div>
  )
}

/** Valor del evento frente al resto de eventos evaluables de la misma etapa. */
function Variables({ e }: { e: EventoEval }) {
  const { deFase } = useVista()
  const v = e.p.v
  const filas = useMemo(
    () =>
      VARIABLES.filter((d) => v && (v as Record<string, number>)[d.k] != null).map((d) => {
        const vals = deFase
          .filter((x) => x.p.v && (x.p.v as Record<string, number>)[d.k] != null)
          .map((x) => ({ y: x.p.clase === 'Deslizamiento', val: (x.p.v as Record<string, number>)[d.k] }))
        const lo = Math.min(...vals.map((x) => x.val))
        const hi = Math.max(...vals.map((x) => x.val))
        return { d, vals, lo, hi, val: (v as Record<string, number>)[d.k] }
      }),
    [deFase, v],
  )
  if (!filas.length) return null
  const W = 150
  const pos = (x: number, lo: number, hi: number) => 4 + ((x - lo) / (hi - lo || 1)) * (W - 8)
  return (
    <div className="bloque">
      <div className="bloque-cab">
        <h3>Variables a 100 m</h3>
        <span className="leyenda-mini">
          <i style={{ background: COLOR_CLASE.Deslizamiento }} /> deslizamientos <i style={{ background: '#aab2bb' }} /> otros
        </span>
      </div>
      <table className="tabla variables">
        <tbody>
          {filas.map(({ d, vals, lo, hi, val }) => (
            <tr key={d.k} title={d.desc}>
              <td>{d.nombre}</td>
              <td className="num">
                {fmt(val, d.d)}
                {d.unidad}
              </td>
              <td>
                <svg width={W} height={16} aria-hidden>
                  <line x1={4} x2={W - 4} y1={8} y2={8} stroke="#e3e6ea" />
                  {vals.map((x, i) => (
                    <circle key={i} cx={pos(x.val, lo, hi)} cy={x.y ? 5 : 11} r={1.6} fill={x.y ? COLOR_CLASE.Deslizamiento : '#aab2bb'} opacity={0.55} />
                  ))}
                  <line x1={pos(val, lo, hi)} x2={pos(val, lo, hi)} y1={1} y2={15} stroke="#111418" strokeWidth={2} />
                </svg>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota">Cada punto es un evento evaluable de esta etapa. La línea negra es este evento.</p>
    </div>
  )
}

function Aportes({ a }: { a: Record<string, number> }) {
  const max = Math.max(...Object.values(a).map(Math.abs), 0.5)
  return (
    <div className="bloque">
      <h3>Aporte de cada variable al puntaje</h3>
      <div className="aportes">
        {VARIABLES.filter((d) => a[d.k] != null).map((d) => {
          const x = a[d.k]
          return (
            <div key={d.k} className="aporte">
              <span>{d.nombre}</span>
              <span className="eje-cero">
                <span
                  className={x >= 0 ? 'pos' : 'neg'}
                  style={{ width: `${(Math.abs(x) / max) * 50}%`, [x >= 0 ? 'left' : 'right']: '50%' }}
                />
              </span>
              <em>{x > 0 ? '+' : ''}{fmt(x)}</em>
            </div>
          )
        })}
      </div>
      <p className="nota">Valor estandarizado × coeficiente de la regresión logística (logit). Positivo sube el puntaje; negativo lo baja.</p>
    </div>
  )
}

export default function EventPanel() {
  const { eventos } = useDatos()
  const { seleccion, modelo, umbral, seleccionar } = useEstado()
  const ev = useMemo(() => {
    const e = eventos.find((x) => x.p.uid === seleccion)
    return e ? evaluar(e, modelo, umbral) : null
  }, [eventos, seleccion, modelo, umbral])

  // El mismo ID puede aparecer en otras etapas (p. ej. piloto y desarrollo).
  const otras = useMemo(
    () => (ev ? eventos.filter((x) => x.p.id === ev.p.id && x.p.uid !== ev.p.uid) : []),
    [eventos, ev],
  )

  if (!ev)
    return (
      <div className="vacio">
        <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden>
          <circle cx="18" cy="18" r="7" fill="none" stroke="#aab2bb" strokeWidth="2" />
          <circle cx="18" cy="18" r="2.5" fill="#aab2bb" />
        </svg>
        <p>Seleccione un evento en el mapa o en el gráfico de puntajes para ver sus imágenes, variables y la lectura visual.</p>
      </div>
    )

  const p = ev.p
  const fase = FASES.find((f) => f.id === p.fase)!
  return (
    <div className="ficha">
      <div className="ficha-cab">
        <div>
          <span className="clase-chip" style={{ background: COLOR_CLASE[p.clase] }}>
            {p.clase}
          </span>
          <h2>
            Evento <span className="mono">#{p.id}</span>
          </h2>
          <p className="sutil">
            {fecha(p.fecha)} · {p.canton}
            {p.parroquia ? ` · ${p.parroquia}` : ''} · {fase.nombre}
          </p>
        </div>
        <button className="btn-icono" onClick={() => seleccionar(null)} aria-label="Cerrar ficha">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </div>

      {p.estado !== 'evaluable' && (
        <div className="aviso-bloque">
          {p.estado === 'sin_par'
            ? 'Sin par Sentinel-2 claro: no hubo una escena con al menos 80 % despejado en 200 m dentro de ±60 días a cada lado del evento.'
            : 'El par Sentinel-2 no alcanzó el 70 % de cobertura común en el radio de 100 m.'}
        </div>
      )}
      {p.episodio && (
        <div className="aviso-bloque suave">
          Episodio compartido: está a 7 días o menos y 10 km o menos de un evento de desarrollo. Las métricas casi no cambian sin estos casos.
        </div>
      )}

      {p.img && <Comparador id={p.id} antes={p.fecha_antes} despues={p.fecha_despues} />}
      {p.img && p.indices && (
        <div className="indices">
          {(['dNDVI', 'dBSI'] as const).map((t) => (
            <figure key={t}>
              <img src={imagen(p.id, t)} alt={`${t} del evento ${p.id}`} loading="lazy" />
              <figcaption>{t === 'dNDVI' ? 'ΔNDVI · cálido = pérdida de vegetación' : 'ΔBSI · cálido = más suelo expuesto'}</figcaption>
            </figure>
          ))}
        </div>
      )}

      {p.lectura && (
        <div className="bloque">
          <h3>Lectura visual</h3>
          <p className="lectura">{p.lectura.charAt(0).toUpperCase() + p.lectura.slice(1)}</p>
          {p.nota && <p className="nota-larga">{p.nota}</p>}
        </div>
      )}

      <Puntajes e={ev} />
      {p.aportes && <Aportes a={p.aportes} />}
      <Variables e={ev} />

      {otras.length > 0 && (
        <div className="bloque">
          <h3>También aparece en</h3>
          <div className="lista-ids">
            {otras.map((o) => (
              <button
                key={o.p.uid}
                onClick={() => {
                  useEstado.getState().setFase(o.p.fase)
                  setTimeout(() => seleccionar(o.p.uid), 0)
                }}
              >
                {FASES.find((f) => f.id === o.p.fase)!.nombre}
              </button>
            ))}
          </div>
        </div>
      )}
      {!p.img && p.estado === 'evaluable' && (
        <p className="nota">Este evento no tiene recortes guardados: las imágenes se exportaron solo para el piloto y la auditoría de errores de 2023.</p>
      )}
    </div>
  )
}
