import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base relativa: el sitio funciona igual en GitHub Pages, Netlify o abriendo dist/ desde un servidor local.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1600 },
})
