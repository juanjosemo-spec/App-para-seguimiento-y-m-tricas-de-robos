import { useEffect, useMemo, useState } from 'react'
import { api } from '../api.js'
import { useApp } from '../contexto.js'
import Modal from '../components/Modal.jsx'
import { formatFechaHora, formatPesos, hoyISO } from '../util.js'

const ELEMENTO_VACIO = { tipo: 'cable', descripcion: '', cantidad: 1, unidad: '', valor_estimado: 0 }

function estadoInicial(evento) {
  if (evento) {
    return {
      ...evento,
      hora_aproximada: evento.hora_aproximada || '',
      elementos: evento.elementos.map((e) => ({ ...e })),
    }
  }
  return {
    granja: '', etapa_granja: '', fecha: hoyISO(), hora_aproximada: '', habia_vigilante: false, descripcion: '',
    responsable: '', notas: '', evidencia_url: '',
    elementos: [{ ...ELEMENTO_VACIO }],
  }
}

export default function EventoForm({ evento, granjas, onCerrar, onGuardado }) {
  const { usuario, opciones, avisar } = useApp()
  const [f, setF] = useState(() => estadoInicial(evento))
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [historial, setHistorial] = useState(null)
  const soloLectura = !usuario.esEditor

  const set = (campo) => (e) => {
    const valor = e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setF((prev) => ({ ...prev, [campo]: valor }))
  }

  // Al elegir granja en un registro nuevo, se propone si tenía vigilante
  const elegirGranja = (e) => {
    const id = e.target.value
    const g = granjas.find((x) => String(x.id) === id)
    setF((prev) => ({ ...prev, granja: id, habia_vigilante: evento ? prev.habia_vigilante : !!g?.tiene_vigilante }))
  }

  const setElemento = (i, campo) => (e) => {
    const valor = e.target.value
    setF((prev) => ({ ...prev, elementos: prev.elementos.map((el, j) => (j === i ? { ...el, [campo]: valor } : el)) }))
  }
  const agregarElemento = () => setF((prev) => ({ ...prev, elementos: [...prev.elementos, { ...ELEMENTO_VACIO }] }))
  const quitarElemento = (i) => setF((prev) => ({ ...prev, elementos: prev.elementos.filter((_, j) => j !== i) }))

  const granjaElegida = granjas.find((x) => String(x.id) === String(f.granja))

  const total = f.elementos.reduce((s, el) => s + (Number(el.valor_estimado) || 0), 0)

  const granjasPorInversor = useMemo(() => {
    const grupos = {}
    granjas.filter((g) => g.activa || String(g.id) === String(f.granja)).forEach((g) => {
      (grupos[g.inversor || 'Sin inversor'] ||= []).push(g)
    })
    return Object.entries(grupos).sort(([a], [b]) => a.localeCompare(b))
  }, [granjas, f.granja])

  useEffect(() => {
    if (evento && usuario.esAdmin) {
      api.get('/bitacora/', { entidad: 'evento', entidad_id: evento.id }).then(setHistorial).catch(() => {})
    }
  }, [evento, usuario.esAdmin])

  const guardar = async () => {
    setError('')
    if (!f.granja) return setError('Selecciona la minigranja.')
    if (!f.etapa_granja) return setError('Indica si la minigranja estaba operativa o en construcción.')
    if (!f.fecha) return setError('Indica la fecha del robo.')
    if (f.elementos.length === 0) return setError('Registra al menos un elemento robado.')

    const vacioANull = (v) => (v === '' ? null : v)
    const datos = {
      ...f,
      granja: Number(f.granja),
      hora_aproximada: vacioANull(f.hora_aproximada),
      elementos: f.elementos.map((el) => ({
        ...el,
        cantidad: Number(el.cantidad) || 0,
        valor_estimado: Number(el.valor_estimado) || 0,
      })),
    }
    setGuardando(true)
    try {
      if (evento) await api.put(`/eventos/${evento.id}/`, datos)
      else await api.post('/eventos/', datos)
      avisar(evento ? 'Robo actualizado' : 'Robo registrado')
      onGuardado()
    } catch (e) {
      setError(e.message)
    } finally {
      setGuardando(false)
    }
  }

  const eliminar = async () => {
    if (!window.confirm('¿Eliminar este robo? La acción queda en la bitácora y no se puede deshacer.')) return
    try {
      await api.del(`/eventos/${evento.id}/`)
      avisar('Robo eliminado')
      onGuardado()
    } catch (e) {
      setError(e.message)
    }
  }

  const pie = (
    <div className="btn-grupo">
      {evento && usuario.esAdmin && <button className="btn btn-peligro" style={{ marginRight: 'auto' }} onClick={eliminar}>Eliminar</button>}
      <button className="btn" onClick={onCerrar}>{soloLectura ? 'Cerrar' : 'Cancelar'}</button>
      {!soloLectura && (
        <button className="btn btn-primario" onClick={guardar} disabled={guardando}>
          {guardando ? 'Guardando' : evento ? 'Guardar cambios' : 'Registrar robo'}
        </button>
      )}
    </div>
  )

  return (
    <Modal titulo={evento ? `Robo #${evento.id} · ${evento.granja_nombre}` : 'Registrar robo'} onCerrar={onCerrar} pie={pie} ancho>
      {error && <div className="error-form">{error}</div>}
      <fieldset disabled={soloLectura} style={{ border: 'none' }}>
        <div className="form-bloque">
          <div className="form-bloque-titulo">Datos del robo</div>
          <div className="form-grid">
            <div className="campo">
              <label>Minigranja</label>
              <select value={f.granja} onChange={elegirGranja}>
                <option value="">Seleccionar</option>
                {granjasPorInversor.map(([inv, lista]) => (
                  <optgroup key={inv} label={inv}>
                    {lista.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            <div className="campo ancho-completo">
              <label id="etapa-titulo">¿En qué etapa estaba la minigranja?</label>
              <div className="opciones-etapa" role="radiogroup" aria-labelledby="etapa-titulo">
                {[
                  { valor: 'construccion', texto: 'En construcción' },
                  { valor: 'operativa', texto: 'Operativa' },
                ].map((o) => (
                  <label key={o.valor} className={`opcion-etapa${f.etapa_granja === o.valor ? ' activa' : ''}`}>
                    <input
                      type="radio" name="etapa_granja" value={o.valor}
                      checked={f.etapa_granja === o.valor} onChange={set('etapa_granja')}
                    />
                    <span className="opcion-etapa-texto">{o.texto}</span>
                  </label>
                ))}
              </div>
              {granjaElegida?.estado_proyecto && (
                <span className="ayuda">Etapa actual en Solarverse: {granjaElegida.estado_proyecto}</span>
              )}
            </div>
            <div className="campo">
              <label>Fecha</label>
              <input type="date" value={f.fecha} max={hoyISO()} onChange={set('fecha')} />
            </div>
            <div className="campo">
              <label>Hora aproximada</label>
              <input type="time" value={f.hora_aproximada} onChange={set('hora_aproximada')} />
            </div>
            <label className="check">
              <input type="checkbox" checked={f.habia_vigilante} onChange={set('habia_vigilante')} />
              Había vigilante esa noche
            </label>
            <div className="campo ancho-completo">
              <label>Descripción</label>
              <textarea value={f.descripcion} onChange={set('descripcion')} placeholder="Qué pasó, cómo ingresaron, hallazgos" />
            </div>
          </div>
        </div>

        <div className="form-bloque">
          <div className="form-bloque-titulo">Qué se llevaron</div>
          <table className="elementos-tabla">
            <thead>
              <tr>
                <th style={{ width: '18%' }}>Tipo</th>
                <th>Descripción</th>
                <th style={{ width: '11%' }}>Cantidad</th>
                <th style={{ width: '10%' }}>Unidad</th>
                <th style={{ width: '18%' }}>Valor estimado</th>
                <th style={{ width: 70 }} />
              </tr>
            </thead>
            <tbody>
              {f.elementos.map((el, i) => (
                <tr key={el.id ?? `n${i}`}>
                  <td>
                    <select value={el.tipo} onChange={setElemento(i, 'tipo')}>
                      {opciones.tiposElemento.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
                    </select>
                  </td>
                  <td><input value={el.descripcion} onChange={setElemento(i, 'descripcion')} placeholder="Calibre, referencia, marca" /></td>
                  <td><input type="number" min="0" step="any" value={el.cantidad} onChange={setElemento(i, 'cantidad')} /></td>
                  <td><input value={el.unidad} onChange={setElemento(i, 'unidad')} placeholder="m, und" /></td>
                  <td><input type="number" min="0" step="1000" value={el.valor_estimado} onChange={setElemento(i, 'valor_estimado')} /></td>
                  <td>
                    {f.elementos.length > 1 && (
                      <button type="button" className="btn btn-sm" onClick={() => quitarElemento(i)}>Quitar</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="btn-grupo" style={{ justifyContent: 'space-between', marginTop: 8 }}>
            <button type="button" className="btn btn-sm" onClick={agregarElemento}>Agregar elemento</button>
            <span className="fuerte">Total: {formatPesos(total)}</span>
          </div>
        </div>

        <div className="form-bloque">
          <div className="form-bloque-titulo">Responsable y evidencia</div>
          <div className="form-grid">
            <div className="campo">
              <label>Responsable</label>
              <input value={f.responsable} onChange={set('responsable')} placeholder="Quién lo atiende" />
            </div>
            <div className="campo ancho-completo">
              <label>Evidencia (enlace de Drive)</label>
              <input type="url" value={f.evidencia_url} onChange={set('evidencia_url')} placeholder="https://drive.google.com/..." />
              {f.evidencia_url && <a className="ayuda" href={f.evidencia_url} target="_blank" rel="noreferrer">Abrir carpeta de evidencia</a>}
            </div>
            <div className="campo ancho-completo">
              <label>Notas</label>
              <textarea value={f.notas} onChange={set('notas')} />
            </div>
          </div>
        </div>
      </fieldset>

      {evento && (
        <div className="muted" style={{ fontSize: 11 }}>
          Registrado por {evento.creado_por_nombre || 'sistema'} el {formatFechaHora(evento.creado_en)}.
          Última modificación: {formatFechaHora(evento.actualizado_en)}.
        </div>
      )}

      {historial?.length > 0 && (
        <div className="form-bloque" style={{ marginTop: 18 }}>
          <div className="form-bloque-titulo">Historial de cambios</div>
          <table>
            <tbody>
              {historial.map((h) => (
                <tr key={h.id}>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>{formatFechaHora(h.fecha)}</td>
                  <td>{h.usuario_nombre}</td>
                  <td>{h.accion}</td>
                  <td className="muted">
                    {h.accion === 'editar' ? Object.keys(h.cambios).join(', ') || 'sin cambios' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
