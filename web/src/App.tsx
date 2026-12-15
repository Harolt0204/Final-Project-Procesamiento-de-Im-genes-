import { useEffect, useState } from 'react'
import { BarraMapa, Leyenda, PanelFiltros } from './components/MapOverlays'
import Header from './components/Header'
import MapView from './components/MapView'
import Sidebar from './components/Sidebar'
import { DatosCtx, cargarDatos } from './data'
import { useEstado } from './store'
import type { Datos } from './types'

export default function App() {
  const [datos, setDatos] = useState<Omit<Datos, 'inventario'> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lateralOculto = useEstado((s) => s.lateralOculto)

  useEffect(() => {
    cargarDatos().then(setDatos, (e) => setError(String(e.message ?? e)))
  }, [])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && useEstado.getState().seleccionar(null)
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  if (error) return <div className="carga error">No se pudieron cargar los datos: {error}</div>
  if (!datos) return <div className="carga">Cargando resultados…</div>

  return (
    <DatosCtx.Provider value={datos}>
      <div className="app">
        <Header />
        <main className={`principal${lateralOculto ? ' lateral-oculto' : ''}`}>
          <section className="mapa" aria-label="Mapa de eventos">
            <MapView />
            <PanelFiltros />
            <BarraMapa />
            <Leyenda />
          </section>
          <Sidebar />
        </main>
      </div>
    </DatosCtx.Provider>
  )
}
