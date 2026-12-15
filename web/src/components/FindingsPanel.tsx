import { fmt } from '../constants'
import { useDatos } from '../data'
import { useEstado } from '../store'
import type { Fase } from '../types'

function IrA({ fase, children }: { fase: Fase; children: React.ReactNode }) {
  const { setFase, setPestana } = useEstado()
  return (
    <button
      className="enlace"
      onClick={() => {
        setFase(fase)
        setPestana('resultados')
      }}
    >
      {children} →
    </button>
  )
}

/** Barras horizontales simples: valor y referencia opcional. */
function Barras({ filas, max = 1, referencia }: { filas: { k: string; v: number; c: string; t: string }[]; max?: number; referencia?: number }) {
  return (
    <div className="barras">
      {filas.map((f) => (
        <div key={f.k} className="barra-fila">
          <span className="b-et">{f.k}</span>
          <span className="b-pista">
            <span style={{ width: `${(f.v / max) * 100}%`, background: f.c }} />
            {referencia != null && <i style={{ left: `${(referencia / max) * 100}%` }} />}
          </span>
          <span className="b-val">{f.t}</span>
        </div>
      ))}
    </div>
  )
}

export default function FindingsPanel() {
  const { metricas } = useDatos()
  const imb = Object.fromEntries(metricas.imbabura.filter((r) => r.conjunto === 'todos').map((r) => [r.modelo, r]))
  const log = imb['logistica_base']
  const rf = imb['bosque_HAND']
  const dev = metricas.desarrollo

  return (
    <div className="hallazgos">
      <article className="hallazgo destacado">
        <span className="paso">Conclusión</span>
        <h3>Las variables transfieren la señal; el umbral no</h3>
        <p>
          Fuera de Cotacachi, ambos modelos ordenan los eventos mucho mejor que el azar (AP {fmt(log.AP)} y {fmt(rf.AP)} frente a{' '}
          {fmt(log.AP_azar)}), y unas tres de cada cuatro alertas son deslizamientos registrados. Pero el umbral fijado en Cotacachi deja
          escapar muchos deslizamientos: la sensibilidad baja de 0,91 en la prueba 2023 a {fmt(log.sensibilidad)} (logística) y{' '}
          {fmt(rf.sensibilidad)} (RF + HAND). Antes de usar el detector en otros cantones, conviene recalibrar el umbral con datos de la
          provincia.
        </p>
        <Barras
          filas={[
            { k: 'Cotacachi 2023 · Logística', v: 20 / 22, c: '#1d6b52', t: '0,91' },
            { k: 'Imbabura · Logística', v: log.sensibilidad, c: '#5b8f7d', t: fmt(log.sensibilidad) },
            { k: 'Imbabura · RF + HAND', v: rf.sensibilidad, c: '#5b8f7d', t: fmt(rf.sensibilidad) },
          ]}
        />
        <p className="pie-grafico">Sensibilidad con el umbral fijado (deslizamientos detectados / registrados).</p>
      </article>

      <article className="hallazgo">
        <span className="paso">1 · Piloto</span>
        <h3>Hay imágenes útiles para la mayoría de eventos</h3>
        <p>
          Se buscaron pares Sentinel-2 L2A a ±60 días con Cloud Score+ ≥ 0,70 y al menos 80 % despejado en 200 m. La revisión visual mostró
          que un cambio de color puede deberse a bruma, iluminación o agricultura, así que la evidencia óptica se registró aparte de la
          etiqueta del SNGR.
        </p>
        <IrA fase="piloto">Ver la muestra del piloto</IrA>
      </article>

      <article className="hallazgo">
        <span className="paso">2 · Calibración</span>
        <h3>ΔNDVI, pendiente y lluvia forman la mejor combinación</h3>
        <p>
          Con validación por año en 2018–2022, la regresión logística con pesos balanceados sobre ΔNDVI P10, pendiente P90 y lluvia de 7 días
          obtuvo la mayor precisión media.
        </p>
        <Barras
          filas={metricas.calibracion
            .filter((c) => c.ponderado)
            .sort((a, b) => b.AP_calibracion_por_anio - a.AP_calibracion_por_anio)
            .slice(0, 5)
            .map((c, i) => ({
              k: c.combinacion,
              v: c.AP_calibracion_por_anio,
              c: i === 0 ? '#30363d' : '#aab2bb',
              t: fmt(c.AP_calibracion_por_anio),
            }))}
        />
        <p className="pie-grafico">AP de calibración por año, pesos balanceados (5 mejores de 8 combinaciones).</p>
      </article>

      <article className="hallazgo">
        <span className="paso">3 · Prueba 2023</span>
        <h3>20 de 22 deslizamientos detectados, 8 falsas alarmas</h3>
        <p>
          En los eventos reservados de 2023 la regresión marcó 5 de 22 incendios y las 3 inundaciones. La auditoría visual de los 10 errores
          encontró quemas que oscurecen laderas, cambios junto a vías o drenajes, y dos omisiones sin cicatriz visible en el recorte.
        </p>
        <IrA fase="prueba2023">Ver la prueba y la auditoría</IrA>
      </article>

      <article className="hallazgo">
        <span className="paso">4 · Comparación de modelos</span>
        <h3>Las variables nuevas no redujeron las falsas alarmas de la logística</h3>
        <p>
          Con los 46 eventos de desarrollo (2019–2022), ΔNBR y ΔMNDWI aumentaron las falsas alarmas de la regresión. En Random Forest, HAND las
          bajó de 6 a 3. Pasaron a la validación la regresión base y RF + HAND.
        </p>
        <Barras
          max={8}
          filas={dev.map((d) => ({
            k: `${d.modelo === 'Random Forest' ? 'RF' : 'Logística'} · ${d.variables.replace('Base + las tres variables', 'Base + 3')}`,
            v: d.FP,
            c: (d.modelo === 'Regresión logística' && d.variables === 'Base') || (d.modelo === 'Random Forest' && d.variables === 'Base + HAND') ? '#c2412d' : '#e7b7ab',
            t: `${d.FP} FA · ${d.VP}/23`,
          }))}
        />
        <p className="pie-grafico">Falsas alarmas y deslizamientos detectados por configuración (validación por año, desarrollo).</p>
        <IrA fase="desarrollo">Ver los eventos de desarrollo</IrA>
      </article>

      <article className="hallazgo">
        <span className="paso">5 · Validación espacial</span>
        <h3>Otro terreno: laderas menos empinadas y lluvia más baja</h3>
        <p>
          En 323 eventos evaluables de cinco cantones, los deslizamientos omitidos tuvieron mucha menos lluvia previa que los detectados
          (mediana 15 mm frente a 64 mm) y ocurrieron en laderas menos empinadas que en Cotacachi (pendiente P90 mediana 29° frente a 37°).
          RF + HAND marcó menos incendios ({rf.FP_incendios} frente a {log.FP_incendios}) pero más inundaciones ({rf.FP_inundaciones} de 43
          frente a {log.FP_inundaciones}).
        </p>
        <Barras
          referencia={log.AP_azar}
          filas={[
            { k: 'Logística', v: log.AP, c: '#30363d', t: fmt(log.AP) },
            { k: 'RF + HAND', v: rf.AP, c: '#30363d', t: fmt(rf.AP) },
          ]}
        />
        <p className="pie-grafico">Precisión media (AP). La marca vertical es la AP de un puntaje al azar ({fmt(log.AP_azar)}).</p>
        <IrA fase="imbabura">Explorar por cantón</IrA>
      </article>

      <article className="hallazgo">
        <span className="paso">Limitaciones</span>
        <ul>
          <li>Las coordenadas del SNGR son aproximadas; el análisis usa un radio de 100 m alrededor del punto.</li>
          <li>La lluvia CHIRPS es un píxel de unos 5 km, y el modelo depende mucho de ella.</li>
          <li>Las proporciones entre clases reflejan el muestreo con cuotas, no la frecuencia real de eventos.</li>
          <li>La validación temporal con eventos de 2024 en adelante sigue pendiente: no hay inventario público con coordenadas por evento.</li>
          <li>Los límites GAUL 2015 son menos precisos que los de CONALI.</li>
        </ul>
      </article>
    </div>
  )
}
