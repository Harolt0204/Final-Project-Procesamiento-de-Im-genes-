import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CLASES,
  COLOR_CLASE,
  COLOR_RES,
  DESC_RES,
  FASES,
  FASE_DESC,
  FONDOS,
  NOMBRE_RES,
  RESULTADOS,
} from '../constants'
import { useCambio, useVista } from '../data'
import { useEstado } from '../store'
import type { Cambio, CapaCambio, ColorPor } from '../types'

export function Segmentado<T extends string>({
  opciones,
  valor,
  onCambio,
  deshabilitado,
  tam = 'n',
}: {
  opciones: { id: T; nombre: string; titulo?: string }[]
  valor: T
  onCambio: (v: T) => void
  deshabilitado?: (v: T) => boolean
  tam?: 'n' | 's'
}) {
  return (
    <div className={`segmentado ${tam}`} role="radiogroup">
      {opciones.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={valor === o.id}
          className={valor === o.id ? 'activo' : ''}
          disabled={deshabilitado?.(o.id)}
          title={o.titulo}
          onClick={() => onCambio(o.id)}
        >
          {o.nombre}
        </button>
      ))}
    </div>
  )
}

export function PanelFiltros() {
  const { deFase, aniosDisponibles, cantones, poblacion } = useVista()
  const e = useEstado()
  const [abierto, setAbierto] = useState(true)
  const sinModelo = e.fase === 'piloto'

  const conteoClase = useMemo(() => {
    const c: Record<string, number> = {}
    for (const x of poblacion) c[x.p.clase] = (c[x.p.clase] ?? 0) + 1
    return c
  }, [poblacion])
  const conteoRes = useMemo(() => {
    const c: Record<string, number> = {}
    for (const x of poblacion) if (e.clases.has(x.p.clase)) c[x.res] = (c[x.res] ?? 0) + 1
    return c
  }, [poblacion, e.clases])
  const conteoAnio = useMemo(() => {
    const c: Record<number, number> = {}
    for (const x of deFase) if (e.canton == null || x.p.canton === e.canton) c[x.p.anio] = (c[x.p.anio] ?? 0) + 1
    return c
  }, [deFase, e.canton])

  const info = FASES.find((f) => f.id === e.fase)!

  return (
    <section className={`panel-filtros flotante${abierto ? '' : ' cerrado'}`} aria-label="Filtros del mapa">
      <header>
        <h2>
          <span className="etiqueta-v">Filtros</span>
          {info.nombre}
        </h2>
        <button className="btn-icono" onClick={() => setAbierto(!abierto)} aria-label={abierto ? 'Contraer filtros' : 'Expandir filtros'}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <path d={abierto ? 'M3 9l4-4 4 4' : 'M3 5l4 4 4-4'} fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </header>

      {abierto && (
        <div className="contenido">
          <div className="grupo">
            <label className="rotulo">Etapa del experimento</label>
            <div className="etapas">
              {FASES.map((f, i) => (
                <button
                  key={f.id}
                  className={e.fase === f.id ? 'activo' : ''}
                  onClick={() => e.setFase(f.id)}
                  title={FASE_DESC[f.id]}
                >
                  <span className="num">{i + 1}</span>
                  <span className="txt">
                    <b>{f.corto}</b>
                    <small>{f.periodo}</small>
                  </span>
                </button>
              ))}
            </div>
            <p className="nota">{FASE_DESC[e.fase]}</p>
          </div>

          {!sinModelo && (
            <div className="grupo">
              <label className="rotulo">Modelo</label>
              <Segmentado
                opciones={(['log', 'rf'] as const).map((m) => ({
                  id: m,
                  nombre: m === 'log' ? 'Regresión logística' : 'RF + HAND',
                  titulo: m === 'rf' && e.fase === 'prueba2023' ? 'La prueba 2023 solo evaluó la regresión logística' : undefined,
                }))}
                valor={e.modelo}
                onCambio={e.setModelo}
                deshabilitado={(m) => m === 'rf' && e.fase === 'prueba2023'}
              />
            </div>
          )}

          <div className="grupo">
            <label className="rotulo">Tipo de evento (SNGR)</label>
            <div className="chips">
              {CLASES.map((c) => (
                <button key={c} className={`chip${e.clases.has(c) ? ' activo' : ''}`} onClick={() => e.alternarClase(c)} aria-pressed={e.clases.has(c)}>
                  <i style={{ background: COLOR_CLASE[c] }} />
                  {c}
                  <span className="cuenta">{conteoClase[c] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          {!sinModelo && (
            <div className="grupo">
              <label className="rotulo">Resultado del detector</label>
              <div className="chips">
                {RESULTADOS.map((r) => (
                  <button
                    key={r}
                    className={`chip${e.resultados.has(r) ? ' activo' : ''}`}
                    onClick={() => e.alternarResultado(r)}
                    onDoubleClick={() => e.soloResultado(r)}
                    title={`${DESC_RES[r]} · doble clic: mostrar solo este`}
                    aria-pressed={e.resultados.has(r)}
                  >
                    <i className={r === 'NE' ? 'hueco' : ''} style={{ background: COLOR_RES[r] }} />
                    {NOMBRE_RES[r]}
                    <span className="cuenta">{conteoRes[r] ?? 0}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grupo fila-2">
            <div>
              <label className="rotulo">Año</label>
              <div className="chips anios">
                {aniosDisponibles.map((a) => {
                  const act = e.anios == null || e.anios.has(a)
                  return (
                    <button
                      key={a}
                      className={`chip compacto${act ? ' activo' : ''}`}
                      onClick={() => e.alternarAnio(a, aniosDisponibles)}
                      title={`${conteoAnio[a] ?? 0} eventos`}
                      aria-pressed={act}
                    >
                      {a}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {e.fase === 'imbabura' && (
            <div className="grupo">
              <label className="rotulo" htmlFor="sel-canton">
                Cantón <span className="sutil">· también con clic en el mapa</span>
              </label>
              <select id="sel-canton" value={e.canton ?? ''} onChange={(ev) => e.setCanton(ev.target.value || null)}>
                <option value="">Los cinco cantones</option>
                {cantones.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grupo">
            <label className="rotulo">Colorear puntos por</label>
            <Segmentado<ColorPor>
              tam="s"
              opciones={[
                { id: 'resultado', nombre: 'Resultado' },
                { id: 'clase', nombre: 'Tipo de evento' },
                { id: 'puntaje', nombre: 'Puntaje' },
              ]}
              valor={e.colorPor}
              onCambio={e.setColorPor}
              deshabilitado={(c) => sinModelo && c !== 'clase'}
            />
          </div>

          <label className="casilla">
            <input type="checkbox" checked={e.inventario} onChange={(ev) => e.setInventario(ev.target.checked)} />
            <span>
              Inventario SNGR 2010–2023 de Imbabura <span className="sutil">(contexto, 2 791 registros)</span>
            </span>
          </label>

          <div className="grupo grupo-cambio">
            <label className="rotulo">
              Cambio de superficie en Cotacachi <span className="sutil">· temporadas secas 2019–2026</span>
            </label>
            <Segmentado<CapaCambio>
              tam="s"
              opciones={[
                { id: 'ninguna', nombre: 'Apagado' },
                { id: 'dNDVI', nombre: 'dNDVI', titulo: 'Cambio de vegetación' },
                { id: 'dMNDWI', nombre: 'dMNDWI', titulo: 'Cambio de agua o humedad' },
              ]}
              valor={e.capaCambio}
              onCambio={e.setCapaCambio}
            />
            {e.capaCambio !== 'ninguna' && (
              <label className="deslizador">
                <span>Opacidad</span>
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={e.opacidadCambio}
                  onChange={(ev) => e.setOpacidadCambio(Number(ev.target.value))}
                  aria-label="Opacidad de la capa de cambio"
                />
                <span className="mono">{Math.round(e.opacidadCambio * 100)} %</span>
              </label>
            )}
            <p className="nota">
              Mediana de junio a septiembre de cada año (Sentinel-2, 60 m); el par de años se elige en la línea de tiempo bajo
              el mapa. Muestra dónde cambió la superficie, no si fue un deslizamiento: cosechas, tala, quemas o nubes residuales
              producen el mismo cambio.
            </p>
          </div>
        </div>
      )}
    </section>
  )
}

export function BarraMapa() {
  const { fondo, setFondo, reencuadrar } = useEstado()
  return (
    <div className="barra-mapa flotante">
      <Segmentado tam="s" opciones={FONDOS} valor={fondo} onCambio={setFondo} />
      <button className="btn-icono" onClick={reencuadrar} title="Volver al encuadre de la etapa" aria-label="Volver al encuadre">
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
          <path d="M2.5 8a5.5 5.5 0 1 0 1.7-4M2.5 2.5v3h3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  )
}

/** Tarjeta inferior del mapa: línea de tiempo y escala de la capa de cambio, cuando está activa. */
export function Leyenda() {
  const capa = useEstado((s) => s.capaCambio)
  const { cambio } = useCambio()
  if (capa === 'ninguna') return null
  return (
    <div className="leyenda flotante">
      {cambio && <LineaTiempo cambio={cambio} />}
      <LeyendaCambio />
    </div>
  )
}

// Reproducción: cada par se muestra PAUSA_MS y luego se funde con el siguiente en TRANSICION_MS.
const PAUSA_MS = 1400
const TRANSICION_MS = 900
const AJUSTE_MS = 320
const suave = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)
const etiquetaPar = ([a, b]: [number, number]) => `${a}–${String(b).slice(2)}`

function LineaTiempo({ cambio }: { cambio: Cambio }) {
  const guardado = useEstado((s) => s.tCambio)
  const reproduciendo = useEstado((s) => s.reproduciendo)
  const { setTCambio, setReproduciendo } = useEstado.getState()
  const n = cambio.pares.length
  const t = guardado ?? cambio.inicial
  const actual = cambio.pares[Math.round(t)]
  const ajuste = useRef<number | null>(null)

  const cancelarAjuste = () => {
    if (ajuste.current != null) cancelAnimationFrame(ajuste.current)
    ajuste.current = null
  }

  /** Lleva la línea de tiempo a un par con una transición corta. */
  const irA = (destino: number) => {
    cancelarAjuste()
    setReproduciendo(false)
    const desde = useEstado.getState().tCambio ?? cambio.inicial
    const objetivo = Math.min(n - 1, Math.max(0, destino))
    const inicio = performance.now()
    const paso = (ahora: number) => {
      const x = Math.min(1, (ahora - inicio) / AJUSTE_MS)
      setTCambio(desde + (objetivo - desde) * suave(x))
      ajuste.current = x < 1 ? requestAnimationFrame(paso) : null
    }
    ajuste.current = requestAnimationFrame(paso)
  }

  useEffect(() => {
    if (!reproduciendo) return
    cancelarAjuste()
    let desde = Math.round(useEstado.getState().tCambio ?? cambio.inicial)
    // Desde el último par vuelve a empezar, con una pausa en el primero; si no, avanza de inmediato.
    let inicio = performance.now() - (desde >= n - 1 ? 0 : PAUSA_MS)
    if (desde >= n - 1) desde = 0
    setTCambio(desde)
    let id = 0
    const paso = (ahora: number) => {
      const dt = ahora - inicio
      if (dt >= PAUSA_MS) {
        const x = Math.min(1, (dt - PAUSA_MS) / TRANSICION_MS)
        setTCambio(desde + suave(x))
        if (x >= 1) {
          desde += 1
          inicio = ahora
          if (desde >= n - 1) return setReproduciendo(false)
        }
      }
      id = requestAnimationFrame(paso)
    }
    id = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(id)
  }, [reproduciendo, n]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => cancelarAjuste, [])

  const teclas = (ev: React.KeyboardEvent) => {
    const destino = { ArrowLeft: Math.round(t) - 1, ArrowDown: Math.round(t) - 1, ArrowRight: Math.round(t) + 1,
      ArrowUp: Math.round(t) + 1, Home: 0, End: n - 1 }[ev.key]
    if (destino == null) return
    ev.preventDefault()
    irA(destino)
  }

  const inventario =
    actual.inventario === 'sin'
      ? 'sin inventario SNGR'
      : `${actual.deslizamientos} deslizamientos SNGR${actual.inventario === 'parcial' ? ' (solo oct–dic 2023)' : ''}`

  return (
    <div className="linea-tiempo">
      <div className="lt-fila">
        <button
          className="btn-icono lt-play"
          onClick={() => setReproduciendo(!reproduciendo)}
          aria-label={reproduciendo ? 'Pausar' : 'Reproducir la serie de años'}
          title={reproduciendo ? 'Pausar' : 'Reproducir'}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            {reproduciendo ? (
              <path d="M4 2.5v9M10 2.5v9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            ) : (
              <path d="M4 2.2l8 4.8-8 4.8z" fill="currentColor" />
            )}
          </svg>
        </button>
        <div className="lt-pista">
          <input
            type="range"
            min={0}
            max={n - 1}
            step={0.001}
            value={t}
            onChange={(ev) => {
              cancelarAjuste()
              setReproduciendo(false)
              setTCambio(Number(ev.target.value))
            }}
            onPointerUp={() => irA(Math.round(useEstado.getState().tCambio ?? t))}
            onKeyDown={teclas}
            aria-label="Par de temporadas secas"
            aria-valuetext={`Seca ${actual.par[0]} a seca ${actual.par[1]}`}
          />
          <div className="lt-marcas">
            {cambio.pares.map((p, i) => (
              <button
                key={i}
                className={`${i === Math.round(t) ? 'activa' : ''}${p.inventario === 'sin' ? ' sin-inv' : ''}`}
                style={{ left: `calc(8px + (100% - 16px) * ${i / (n - 1)})` }}
                onClick={() => irA(i)}
                title={`Seca ${p.par[0]} → seca ${p.par[1]}`}
              >
                {etiquetaPar(p.par)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="lt-info">
        <b>
          Seca {actual.par[0]} → seca {actual.par[1]}
        </b>{' '}
        · {Math.round(actual.valido_canton * 100)} % del cantón con dato · {inventario}
      </p>
    </div>
  )
}

const TEXTO_CAMBIO = {
  dNDVI: { titulo: 'Cambio de vegetación (dNDVI)', menos: 'pérdida', mas: 'ganancia' },
  dMNDWI: { titulo: 'Cambio de agua o humedad (dMNDWI)', menos: 'más seco', mas: 'más húmedo' },
}

function LeyendaCambio() {
  const capa = useEstado((s) => s.capaCambio)
  const { cambio, error } = useCambio()
  if (capa === 'ninguna') return null
  if (error) return <div className="leyenda-cambio sutil">No se pudo cargar la capa de cambio.</div>
  if (!cambio) return <div className="leyenda-cambio sutil">Cargando capa de cambio…</div>
  const { rango, colores } = cambio.capas[capa]
  const t = TEXTO_CAMBIO[capa]
  const r = rango.toFixed(2).replace('.', ',')
  return (
    <div className="leyenda-cambio">
      <h3>{t.titulo}</h3>
      <div
        className="rampa"
        style={{ background: `linear-gradient(90deg, ${colores[0]}, ${colores[1]}00 45%, ${colores[1]}00 55%, ${colores[2]})` }}
      />
      <div className="rampa-ejes">
        <span>
          −{r} {t.menos}
        </span>
        <span>0</span>
        <span>
          +{r} {t.mas}
        </span>
      </div>
      <div className="leyenda-pie">
        <span className="sin-dato" /> Sin dato (nubes en alguno de los dos años)
      </div>
    </div>
  )
}
