import { useState } from 'react'
import { variacion } from '../periodos.js'

// Máximo "redondo" para el eje: 1, 2, 2.5, 5 × 10^n
function maximoRedondo(v) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p
  return 10 * p
}

/**
 * Barras agrupadas: período actual (azul de marca) contra comparación (gris).
 * datos: [{ etiqueta, valor, etiquetaComp?, valorComp? }]
 */
export default function GraficaComparada({ datos, formato, formatoEje = formato, nombreActual, nombreComp, alto = 240 }) {
  const [activo, setActivo] = useState(null)
  const hayComp = datos.some((d) => d.valorComp != null)
  const max = maximoRedondo(Math.max(0, ...datos.map((d) => Math.max(d.valor, d.valorComp ?? 0))))
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max)
  // Etiquetas del eje X: como mucho ~14 visibles
  const paso = Math.max(1, Math.ceil(datos.length / 14))
  const anchoBarra = hayComp ? '42%' : '64%'

  return (
    <div className="gc">
      {hayComp && (
        <div className="leyenda">
          <span><i style={{ background: 'var(--serie-actual)' }} />{nombreActual}</span>
          <span><i style={{ background: 'var(--serie-comp)' }} />{nombreComp}</span>
        </div>
      )}
      <div className="gc-cuerpo" style={{ height: alto }}>
        <div className="gc-eje">
          {ticks.slice().reverse().map((t) => <span key={t}>{formatoEje(t)}</span>)}
        </div>
        <div className="gc-area" onMouseLeave={() => setActivo(null)}>
          {ticks.map((t) => (
            <div key={t} className={'gc-guia' + (t === 0 ? ' base' : '')} style={{ bottom: `${(t / max) * 100}%` }} />
          ))}
          <div className="gc-columnas">
            {datos.map((d, i) => (
              <div
                key={d.etiqueta + i}
                className={'gc-col' + (activo === i ? ' activa' : '')}
                onMouseEnter={() => setActivo(i)}
                onFocus={() => setActivo(i)}
                tabIndex={0}
                aria-label={`${d.etiqueta}: ${formato(d.valor)}${hayComp ? `, comparación ${formato(d.valorComp ?? 0)}` : ''}`}
              >
                <div className="gc-barras">
                  <div className="gc-barra actual" style={{ height: `${(d.valor / max) * 100}%`, width: anchoBarra }} />
                  {hayComp && (
                    <div className="gc-barra comp" style={{ height: `${((d.valorComp ?? 0) / max) * 100}%`, width: anchoBarra }} />
                  )}
                </div>
              </div>
            ))}
          </div>
          {activo != null && <Tooltip d={datos[activo]} i={activo} n={datos.length} formato={formato} hayComp={hayComp} />}
        </div>
      </div>
      <div className="gc-x">
        <div className="gc-x-espacio" />
        <div className="gc-x-etiquetas">
          {datos.map((d, i) => (
            <span key={d.etiqueta + i}>{i % paso === 0 ? d.etiqueta : ''}</span>
          ))}
        </div>
      </div>
    </div>
  )
}

function Tooltip({ d, i, n, formato, hayComp }) {
  const centro = ((i + 0.5) / n) * 100
  const v = variacion(d.valor, d.valorComp)
  return (
    <div
      className="gc-tooltip"
      style={centro > 60 ? { right: `${100 - centro + 2}%` } : { left: `${centro + 2}%` }}
      role="tooltip"
    >
      <div className="gc-tt-fila">
        <i style={{ background: 'var(--serie-actual)' }} />
        <strong>{formato(d.valor)}</strong>
        <span>{d.etiqueta}</span>
      </div>
      {hayComp && d.valorComp != null && (
        <>
          <div className="gc-tt-fila">
            <i style={{ background: 'var(--serie-comp)' }} />
            <strong>{formato(d.valorComp)}</strong>
            <span>{d.etiquetaComp}</span>
          </div>
          <div className="gc-tt-var"><Variacion valor={v} /></div>
        </>
      )}
    </div>
  )
}

/** Variación con signo. Para robos y pérdidas, subir es malo (rojo) y bajar es bueno (verde). */
export function Variacion({ valor, sufijo = '' }) {
  if (valor == null) return <span className="var-neutra">Sin base{sufijo}</span>
  if (Math.abs(valor) < 0.05) return <span className="var-neutra">Sin cambio{sufijo}</span>
  const texto = `${valor > 0 ? '+' : '−'}${Math.abs(valor).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`
  return <span className={valor > 0 ? 'var-sube' : 'var-baja'}>{texto}{sufijo}</span>
}
