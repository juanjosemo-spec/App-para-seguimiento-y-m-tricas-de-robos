import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api.js'
import { useApp } from '../contexto.js'
import Badge from '../components/Badge.jsx'
import Modal from '../components/Modal.jsx'
import Seccion from '../components/Seccion.jsx'
import { formatFecha, formatFechaHora, formatPesos, formatPesosCorto, texto } from '../util.js'

export default function Granjas() {
  const { usuario, opciones, avisar, recargarOpciones } = useApp()
  const [granjas, setGranjas] = useState(null)
  const [filtros, setFiltros] = useState({ q: '', inversor: '', portafolio: '', estado_proyecto: '', vigilante: '', activa: 'si' })
  const [abierta, setAbierta] = useState(null) // null | 'nueva' | granja
  const [sincronizando, setSincronizando] = useState(false)

  const [error, setError] = useState('')

  const cargar = useCallback(() => {
    setError('')
    api.get('/granjas/', filtros)
      .then(setGranjas)
      .catch((e) => { setError(e.message); setGranjas((g) => g ?? []) })
  }, [filtros])

  useEffect(() => { cargar() }, [cargar])

  const set = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }))

  const resumen = useMemo(() => {
    const lista = granjas || []
    return {
      total: lista.length,
      conVigilante: lista.filter((g) => g.tiene_vigilante).length,
      costo: lista.filter((g) => g.tiene_vigilante).reduce((s, g) => s + Number(g.costo_vigilancia_mensual || 0), 0),
      conRobos: lista.filter((g) => g.total_robos > 0).length,
    }
  }, [granjas])

  const sincronizar = async () => {
    setSincronizando(true)
    try {
      const r = await api.post('/granjas/sincronizar/')
      avisar(
        `Solarverse: ${r.proyectos_recibidos} minigranjas, ${r.creadas} nuevas, ${r.actualizadas} actualizadas` +
        (r.sin_enlazar.length ? `. ${r.sin_enlazar.length} granjas locales sin enlazar.` : '')
      )
      cargar()
      recargarOpciones()
    } catch (e) {
      avisar(e.message, 'error')
    } finally {
      setSincronizando(false)
    }
  }

  return (
    <>
      <div className="encabezado-pantalla">
        <div>
          <h1>Minigranjas</h1>
          <div className="sub">Ubicación, vigilancia e historial de robos por granja</div>
        </div>
        {usuario.esAdmin && (
          <div className="btn-grupo">
            {opciones.solarverseConfigurado && (
              <button className="btn" onClick={sincronizar} disabled={sincronizando}>
                {sincronizando ? 'Sincronizando' : 'Sincronizar con Solarverse'}
              </button>
            )}
            <button className="btn btn-primario" onClick={() => setAbierta('nueva')}>Nueva granja</button>
          </div>
        )}
      </div>

      <div className="kpi-grid">
        <div className="kpi-card info"><div className="kpi-label">Granjas</div><div className="kpi-valor">{resumen.total}</div></div>
        <div className="kpi-card positivo"><div className="kpi-label">Con vigilante</div><div className="kpi-valor">{resumen.conVigilante}</div></div>
        <div className="kpi-card advertencia">
          <div className="kpi-label">Vigilancia mensual</div>
          <div className="kpi-valor">{formatPesosCorto(resumen.costo)}</div>
          <div className="kpi-sub">{formatPesos(resumen.costo)}</div>
        </div>
        <div className="kpi-card alerta"><div className="kpi-label">Granjas con robos</div><div className="kpi-valor">{resumen.conRobos}</div></div>
      </div>

      <Seccion titulo="Listado" sinPadding>
        <div className="barra-filtros">
          <div className="campo">
            <label>Buscar</label>
            <input value={filtros.q} onChange={set('q')} placeholder="Granja, inversor, municipio" />
          </div>
          <div className="campo">
            <label>Inversor</label>
            <select value={filtros.inversor} onChange={set('inversor')}>
              <option value="">Todos</option>
              {opciones.inversores.map((i) => <option key={i}>{i}</option>)}
            </select>
          </div>
          {opciones.portafolios.length > 0 && (
            <div className="campo">
              <label>Portafolio</label>
              <select value={filtros.portafolio} onChange={set('portafolio')}>
                <option value="">Todos</option>
                {opciones.portafolios.map((p) => <option key={p}>{p}</option>)}
              </select>
            </div>
          )}
          {opciones.estadosProyecto.length > 0 && (
            <div className="campo">
              <label>Etapa</label>
              <select value={filtros.estado_proyecto} onChange={set('estado_proyecto')}>
                <option value="">Todas</option>
                {opciones.estadosProyecto.map((e) => <option key={e}>{e}</option>)}
              </select>
            </div>
          )}
          <div className="campo">
            <label>Vigilante</label>
            <select value={filtros.vigilante} onChange={set('vigilante')}>
              <option value="">Todas</option>
              <option value="si">Con vigilante</option>
              <option value="no">Sin vigilante</option>
            </select>
          </div>
          <div className="campo">
            <label>Estado</label>
            <select value={filtros.activa} onChange={set('activa')}>
              <option value="si">Activas</option>
              <option value="no">Inactivas</option>
              <option value="">Todas</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="estado-error" style={{ margin: 16 }}>
            No se pudieron cargar las granjas: {error}{' '}
            <button className="btn btn-sm" onClick={cargar}>Reintentar</button>
          </div>
        )}
        {!granjas ? (
          <div className="estado-cargando"><span className="spinner" />Cargando</div>
        ) : granjas.length === 0 ? (
          <div className="estado-vacio">No hay granjas con esos filtros</div>
        ) : (
          <div className="tabla-wrap">
            <table>
              <thead>
                <tr>
                  <th>Granja</th>
                  <th>Inversor</th>
                  <th>Ubicación</th>
                  <th>Etapa</th>
                  <th>Vigilante</th>
                  <th className="num">Costo / mes</th>
                  <th>Retiro vigilancia</th>
                  <th className="num">Robos</th>
                  <th className="num">Valor perdido</th>
                  <th>Último robo</th>
                </tr>
              </thead>
              <tbody>
                {granjas.map((g) => (
                  <tr key={g.id} className="clicable" onClick={() => setAbierta(g)}>
                    <td>
                      <span className="fuerte">{g.nombre}</span>
                      <div className="muted">{g.codigo_planta || (g.solarverse_id ? '' : 'Sin enlazar a Solarverse')}</div>
                    </td>
                    <td>
                      {g.inversor}
                      {g.portafolio && g.portafolio !== g.inversor && <div className="muted">{g.portafolio}</div>}
                    </td>
                    <td>{[g.municipio, g.departamento].filter(Boolean).join(', ') || <span className="muted">Sin dato</span>}</td>
                    <td>
                      {g.estado_proyecto || <span className="muted">Sin dato</span>}
                      {g.fase_ejecucion && g.fase_ejecucion !== g.estado_proyecto && <div className="muted">{g.fase_ejecucion}</div>}
                    </td>
                    <td>
                      <Badge valor={g.tiene_vigilante ? 'si' : 'no'} texto={g.tiene_vigilante ? `Sí${g.cantidad_vigilantes > 1 ? ` (${g.cantidad_vigilantes})` : ''}` : 'No'} />
                    </td>
                    <td className="num">{Number(g.costo_vigilancia_mensual) ? formatPesos(g.costo_vigilancia_mensual) : ''}</td>
                    <td>{formatFecha(g.fecha_retiro_vigilancia)}</td>
                    <td className={'num' + (g.total_robos ? ' rojo fuerte' : '')}>{g.total_robos}</td>
                    <td className="num">{g.valor_perdido ? formatPesos(g.valor_perdido) : ''}</td>
                    <td>{formatFecha(g.ultimo_robo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>

      {abierta && (
        <FichaGranja
          granja={abierta === 'nueva' ? null : abierta}
          onCerrar={() => setAbierta(null)}
          onGuardado={() => { setAbierta(null); cargar(); recargarOpciones() }}
        />
      )}
    </>
  )
}

function FichaGranja({ granja, onCerrar, onGuardado }) {
  const { usuario, opciones, avisar, irA } = useApp()
  const [editando, setEditando] = useState(!granja)
  const [f, setF] = useState(() => ({
    solarverse_id: '', nombre: '', inversor: '', municipio: '', departamento: '', direccion: '',
    tiene_vigilante: false, cantidad_vigilantes: 0,
    costo_vigilancia_mensual: 0, fecha_retiro_vigilancia: '', activa: true, notas: '',
    ...(granja || {}),
  }))
  const [eventos, setEventos] = useState(null)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (granja) api.get(`/granjas/${granja.id}/eventos/`).then(setEventos).catch(() => setEventos([]))
  }, [granja])

  const set = (campo) => (e) => {
    const valor = e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setF((prev) => ({ ...prev, [campo]: valor }))
  }

  const guardar = async () => {
    setError('')
    if (!f.nombre.trim()) return setError('El nombre es obligatorio.')
    const datos = {
      solarverse_id: String(f.solarverse_id ?? '').trim() || null,
      nombre: f.nombre.trim(), inversor: f.inversor.trim(), municipio: f.municipio, departamento: f.departamento,
      direccion: f.direccion,
      tiene_vigilante: f.tiene_vigilante, cantidad_vigilantes: Number(f.cantidad_vigilantes) || 0,
      costo_vigilancia_mensual: Number(f.costo_vigilancia_mensual) || 0,
      fecha_retiro_vigilancia: f.fecha_retiro_vigilancia || null, activa: f.activa, notas: f.notas,
    }
    setGuardando(true)
    try {
      if (granja) await api.patch(`/granjas/${granja.id}/`, datos)
      else await api.post('/granjas/', datos)
      avisar(granja ? 'Granja actualizada' : 'Granja creada')
      onGuardado()
    } catch (e) {
      setError(e.message)
    } finally {
      setGuardando(false)
    }
  }

  const desdeSolarverse = !!granja?.solarverse_id

  const pie = editando ? (
    <div className="btn-grupo">
      <button className="btn" onClick={granja ? () => setEditando(false) : onCerrar}>Cancelar</button>
      <button className="btn btn-primario" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando' : 'Guardar'}</button>
    </div>
  ) : (
    <div className="btn-grupo">
      <button className="btn" onClick={onCerrar}>Cerrar</button>
      {usuario.esAdmin && <button className="btn btn-primario" onClick={() => setEditando(true)}>Editar</button>}
    </div>
  )

  return (
    <Modal titulo={granja ? `${granja.nombre} · ${granja.inversor}` : 'Nueva granja'} onCerrar={onCerrar} pie={pie} ancho>
      {error && <div className="error-form">{error}</div>}

      {editando ? (
        <div className="form-grid">
          <div className="campo">
            <label>Nombre</label>
            <input value={f.nombre} onChange={set('nombre')} disabled={desdeSolarverse} />
          </div>
          <div className="campo">
            <label>Inversor</label>
            <input value={f.inversor} onChange={set('inversor')} list="lista-inversores" disabled={desdeSolarverse} />
            <datalist id="lista-inversores">{opciones.inversores.map((i) => <option key={i} value={i} />)}</datalist>
          </div>
          <div className="campo">
            <label>Municipio</label>
            <input value={f.municipio} onChange={set('municipio')} />
          </div>
          <div className="campo">
            <label>Departamento</label>
            <input value={f.departamento} onChange={set('departamento')} />
          </div>
          <div className="campo">
            <label>Dirección</label>
            <input value={f.direccion || ''} onChange={set('direccion')} />
          </div>
          <div className="campo">
            <label>ID Solarverse</label>
            <input value={f.solarverse_id || ''} onChange={set('solarverse_id')} placeholder="Sin enlazar" />
            <span className="ayuda">Enlace manual cuando el nombre no coincide. Se actualiza en la próxima sincronización.</span>
          </div>
          <label className="check">
            <input type="checkbox" checked={f.tiene_vigilante} onChange={set('tiene_vigilante')} />
            Tiene vigilante actualmente
          </label>
          <div className="campo">
            <label>Cantidad de vigilantes</label>
            <input type="number" min="0" value={f.cantidad_vigilantes} onChange={set('cantidad_vigilantes')} />
          </div>
          <div className="campo">
            <label>Costo vigilancia mensual</label>
            <input type="number" min="0" step="1000" value={f.costo_vigilancia_mensual} onChange={set('costo_vigilancia_mensual')} />
            <span className="ayuda">Si ya se retiró, deja el costo que tenía: es el ahorro mensual.</span>
          </div>
          <div className="campo">
            <label>Fecha retiro vigilancia</label>
            <input type="date" value={f.fecha_retiro_vigilancia || ''} onChange={set('fecha_retiro_vigilancia')} />
          </div>
          <label className="check">
            <input type="checkbox" checked={f.activa} onChange={set('activa')} />
            Granja activa
          </label>
          <div className="campo ancho-completo">
            <label>Notas</label>
            <textarea value={f.notas} onChange={set('notas')} />
          </div>
          {desdeSolarverse && (
            <div className="campo ancho-completo">
              <span className="ayuda">
                Nombre, inversor y ubicación vienen de Solarverse ({granja.nombre_solarverse}) y se actualizan al sincronizar.
              </span>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="ficha-grid">
            <Dato etq="Inversor" val={granja.inversor} />
            <Dato etq="Código de planta" val={granja.codigo_planta} />
            <Dato etq="Ubicación" val={[granja.municipio, granja.departamento].filter(Boolean).join(', ')} />
            <Dato etq="Dirección" val={granja.direccion} />
            <div className="ficha-dato">
              <div className="etq">Coordenadas</div>
              <div className="val">
                {granja.latitud != null && granja.longitud != null ? (
                  <a href={`https://www.google.com/maps?q=${granja.latitud},${granja.longitud}`} target="_blank" rel="noreferrer">
                    {granja.latitud.toFixed(5)}, {granja.longitud.toFixed(5)}
                  </a>
                ) : <span className="muted">Sin dato</span>}
              </div>
            </div>
            <Dato etq="Portafolio" val={granja.portafolio} />
            <Dato etq="Etapa" val={[granja.estado_proyecto, granja.fase_ejecucion].filter(Boolean).join(' · ')} />
            <Dato etq="Nombre en Solarverse" val={granja.nombre_solarverse} />
            <Dato etq="Operador de red" val={granja.operador_red} />
            <Dato etq="Vigilante" val={granja.tiene_vigilante ? `Sí, ${granja.cantidad_vigilantes || 1}` : 'No'} />
            <Dato etq="Costo vigilancia / mes" val={Number(granja.costo_vigilancia_mensual) ? formatPesos(granja.costo_vigilancia_mensual) : ''} />
            <Dato etq="Retiro de vigilancia" val={formatFecha(granja.fecha_retiro_vigilancia)} />
            <Dato etq="Robos" val={String(granja.total_robos)} />
            <Dato etq="Valor perdido" val={formatPesos(granja.valor_perdido)} />
            <Dato etq="Solarverse" val={granja.solarverse_id ? `ID ${granja.solarverse_id} · ${formatFechaHora(granja.sincronizado_en)}` : 'Sin enlazar'} />
          </div>
          {granja.notas && <p style={{ marginBottom: 16 }}>{granja.notas}</p>}

          <div className="form-bloque-titulo">Historial de robos</div>
          {!eventos ? (
            <div className="estado-cargando"><span className="spinner" />Cargando</div>
          ) : eventos.length === 0 ? (
            <div className="estado-vacio">Sin robos registrados</div>
          ) : (
            <table>
              <thead>
                <tr><th>Fecha</th><th>Elementos</th><th className="num">Valor</th><th>Vigilante</th><th>Responsable</th></tr>
              </thead>
              <tbody>
                {eventos.map((e) => (
                  <tr key={e.id} className="clicable" onClick={() => irA('eventos', e.id)}>
                    <td>{formatFecha(e.fecha)}</td>
                    <td>{e.elementos.map((el) => texto(opciones.tiposElemento, el.tipo)).join(', ')}</td>
                    <td className="num">{formatPesos(e.valor_total)}</td>
                    <td>{e.habia_vigilante ? 'Sí' : 'No'}</td>
                    <td>{e.responsable || <span className="muted">Sin asignar</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </Modal>
  )
}

function Dato({ etq, val }) {
  return (
    <div className="ficha-dato">
      <div className="etq">{etq}</div>
      <div className="val">{val || <span className="muted">Sin dato</span>}</div>
    </div>
  )
}
