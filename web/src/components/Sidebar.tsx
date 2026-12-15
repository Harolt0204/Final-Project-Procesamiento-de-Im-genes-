import { useEstado, type Pestana } from '../store'
import EventPanel from './EventPanel'
import FindingsPanel from './FindingsPanel'
import ResultsPanel from './ResultsPanel'

const PESTANAS: { id: Pestana; nombre: string }[] = [
  { id: 'resultados', nombre: 'Resultados' },
  { id: 'evento', nombre: 'Evento' },
  { id: 'hallazgos', nombre: 'Hallazgos' },
]

export default function Sidebar() {
  const { pestana, setPestana, seleccion, lateralOculto, setLateralOculto } = useEstado()

  if (lateralOculto)
    return (
      <aside className="lateral plegado" aria-label="Panel de resultados plegado">
        <button className="btn-plegar" onClick={() => setLateralOculto(false)} title="Mostrar panel" aria-label="Mostrar panel">
          <Chevron izquierda />
        </button>
        <nav className="pestanas-verticales">
          {PESTANAS.map((p) => (
            <button
              key={p.id}
              className={pestana === p.id ? 'activa' : ''}
              onClick={() => {
                setPestana(p.id)
                setLateralOculto(false)
              }}
            >
              {p.nombre}
              {p.id === 'evento' && seleccion != null && <span className="punto-activo" />}
            </button>
          ))}
        </nav>
      </aside>
    )

  return (
    <aside className="lateral">
      <nav className="pestanas" role="tablist">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={pestana === p.id}
            className={pestana === p.id ? 'activa' : ''}
            onClick={() => setPestana(p.id)}
          >
            {p.nombre}
            {p.id === 'evento' && seleccion != null && <span className="punto-activo" />}
          </button>
        ))}
        <button className="btn-plegar" onClick={() => setLateralOculto(true)} title="Ocultar panel" aria-label="Ocultar panel">
          <Chevron />
        </button>
      </nav>
      <div className="lateral-cuerpo" key={pestana}>
        {pestana === 'resultados' && <ResultsPanel />}
        {pestana === 'evento' && <EventPanel />}
        {pestana === 'hallazgos' && <FindingsPanel />}
      </div>
    </aside>
  )
}

function Chevron({ izquierda }: { izquierda?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d={izquierda ? 'M9 3L5 7l4 4' : 'M5 3l4 4-4 4'} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}
