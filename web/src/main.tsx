import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import '@fontsource-variable/inter'
import './styles.css'
import App from './App'

// MapLibre 6 busca su worker junto a su propio archivo; con Vite hay que indicarle la URL del recurso emitido.
setWorkerUrl(workerUrl)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
