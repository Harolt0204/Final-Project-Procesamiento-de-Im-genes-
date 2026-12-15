import { FASES, fmt, pct } from '../constants'
import { useDatos, useVista } from '../data'
import { useEstado } from '../store'

const ic = (x: [number, number] | null) => (x ? `IC 95 %: ${fmt(x[0])}–${fmt(x[1])}` : 'IC 95 %: —')

export default function Header() {
  const { metricas } = useDatos()
  const { resumen: r, poblacion } = useVista()
  const { fase, modelo, umbral, canton } = useEstado()
  const info = FASES.find((f) => f.id === fase)!

  const nombreModelo = fase === 'piloto' ? 'Sin modelo' : metricas.modelos[modelo].corto
  const umbralTxt =
    umbral != null
      ? `umbral ${fmt(umbral)} (ajustado)`
      : fase === 'desarrollo'
        ? 'umbral elegido en cada ronda'
        : `umbral fijado ${fmt(fase === 'prueba2023' ? metricas.umbral_2023 : metricas.modelos[modelo].umbral)}`

  const piloto = fase === 'piloto'
  const conPar = poblacion.filter((e) => e.p.estado === 'evaluable').length

  return (
    <header className="cabecera">
      <div className="titulo">
        <h1>¿Dónde detecta deslizamientos el satélite?</h1>
        <p>Detector Sentinel-2 sobre eventos SNGR · Cotacachi e Imbabura, 2018–2023</p>
      </div>

      <div className="kpis">
      {piloto ? (
        <>
          <div className="kpi">
            <span className="kpi-rot">Piloto · {info.lugar}</span>
            <span className="kpi-val">{poblacion.length}</span>
            <span className="kpi-sub">hasta 8 por clase</span>
          </div>
          <div className="kpi">
            <span className="kpi-rot">Con par Sentinel-2 claro</span>
            <span className="kpi-val">
              {conPar} <small>de {poblacion.length}</small>
            </span>
            <span className="kpi-sub">±60 días, ≥ 80 % claro en 200 m</span>
          </div>
        </>
      ) : (
        <>
          <div className="kpi">
            <span className="kpi-rot">{canton ?? info.lugar}</span>
            <span className="kpi-val">
              {r.evaluables} <small>evaluables de {r.n}</small>
            </span>
            <span className="kpi-sub">
              {r.positivos} deslizamientos · {info.periodo}
            </span>
          </div>
          <div className="kpi">
            <span className="kpi-rot">Sensibilidad</span>
            <span className="kpi-val">
              {pct(r.sens)} <small>{r.VP}/{r.positivos}</small>
            </span>
            <span className="kpi-sub">{ic(r.sensIC)}</span>
          </div>
          <div className="kpi">
            <span className="kpi-rot">Precisión</span>
            <span className="kpi-val">
              {pct(r.prec)} <small>{r.VP}/{r.VP + r.FP}</small>
            </span>
            <span className="kpi-sub">{ic(r.precIC)}</span>
          </div>
          <div className="kpi">
            <span className="kpi-rot">AP · {nombreModelo}</span>
            <span className="kpi-val">{fmt(r.ap)}</span>
            <span className="kpi-sub">
              azar {fmt(r.apAzar)} · {umbralTxt}
            </span>
          </div>
        </>
      )}
      </div>
    </header>
  )
}
