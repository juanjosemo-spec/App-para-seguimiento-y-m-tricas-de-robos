import { useCallback, useEffect, useState } from 'react'
import { api } from '../api.js'
import { useApp } from '../contexto.js'
import Badge from '../components/Badge.jsx'
import Seccion from '../components/Seccion.jsx'
import EventoForm from './EventoForm.jsx'
import { formatFecha, formatPesos, texto } from '../util.js'

const FILTROS_VACIOS = { q: '', granja: '', inversor: '', desde: '', hasta: '', tipo: '', vigilante: '', etapa: '' }

export default function Eventos() {
  const { usuario, opciones, avisar, eventoPorAbrir, setEventoPorAbrir } = useApp()
  const [filtros, setFiltros] = useState(FILTROS_VACIOS)
  const [eventos, setEventos] = useState(null)
  const [granjas, setGranjas] = useState([])
  const [editando, setEditando] = useState(null) // null | 'nuevo' | evento

  const [error, setError] = useState('')

  const cargar = useCallback(() => {
    setError('')
    api.get('/eventos/', filtros)
      .then(setEventos)
      .catch((e) => { setError(e.message); setEventos((ev) => ev ?? []) })
  }, [filtros])

  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { api.get('/granjas/').then(setGranjas).catch(() => {}) }, [])

  // Abrir un evento enviado desde otra pantalla (historial de una granja)
  useEffect(() => {
    if (!eventoPorAbrir) return
    api.get(`/eventos/${eventoPorAbrir}/`).then(setEditando).catch((e) => avisar(e.message, 'error'))
    setEventoPorAbrir(null)
  }, [eventoPorAbrir, setEventoPorAbrir, avisar])

  const set = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }))
  const hayFiltros = Object.values(filtros).some(Boolean)
  const total = (eventos || []).reduce((s, e) => s + e.valor_total, 0)
  const totalSolenium = (eventos || []).reduce((s, e) => s + (e.asume_solenium ? e.valor_total : 0), 0)

  const alGuardar = () => {
    setEditando(null)
    cargar()
  }

  return (
    <>
      <div className="encabezado-pantalla">
        <div>
          <h1>Eventos</h1>
          <div className="sub">Registro de cada robo</div>
        </div>
        <div className="btn-grupo">
          <button className="btn" onClick={() => exportarCSV(eventos, opciones, usuario.esAdmin)} disabled={!eventos?.length}>Exportar CSV</button>
          {usuario.esEditor && <button className="btn btn-primario" onClick={() => setEditando('nuevo')}>Registrar robo</button>}
        </div>
      </div>

      <Seccion
        titulo={eventos ? `${eventos.length} robo(s)` : 'Robos'}
        nota={eventos
          ? `Valor total: ${formatPesos(total)}${usuario.esAdmin ? ` · Asume Solenium: ${formatPesos(totalSolenium)}` : ''}`
          : null}
        sinPadding
      >
        <div className="barra-filtros">
          <div className="campo">
            <label>Buscar</label>
            <input value={filtros.q} onChange={set('q')} placeholder="Granja, descripción, notas" />
          </div>
          <div className="campo">
            <label>Inversor</label>
            <select value={filtros.inversor} onChange={set('inversor')}>
              <option value="">Todos</option>
              {opciones.inversores.map((i) => <option key={i}>{i}</option>)}
            </select>
          </div>
          <div className="campo">
            <label>Granja</label>
            <select value={filtros.granja} onChange={set('granja')}>
              <option value="">Todas</option>
              {granjas
                .filter((g) => !filtros.inversor || g.inversor === filtros.inversor)
                .map((g) => <option key={g.id} value={g.id}>{g.nombre} · {g.inversor}</option>)}
            </select>
          </div>
          <div className="campo">
            <label>Desde</label>
            <input type="date" value={filtros.desde} onChange={set('desde')} />
          </div>
          <div className="campo">
            <label>Hasta</label>
            <input type="date" value={filtros.hasta} onChange={set('hasta')} />
          </div>
          <div className="campo">
            <label>Etapa</label>
            <select value={filtros.etapa} onChange={set('etapa')}>
              <option value="">Todas</option>
              {(opciones.etapasGranja || []).map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
            </select>
          </div>
          <div className="campo">
            <label>Tipo de pérdida</label>
            <select value={filtros.tipo} onChange={set('tipo')}>
              <option value="">Todos</option>
              {opciones.tiposElemento.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
            </select>
          </div>
          <div className="campo">
            <label>Vigilante</label>
            <select value={filtros.vigilante} onChange={set('vigilante')}>
              <option value="">Todos</option>
              <option value="si">Con vigilante</option>
              <option value="no">Sin vigilante</option>
            </select>
          </div>
          {hayFiltros && <button className="btn btn-sm" onClick={() => setFiltros(FILTROS_VACIOS)}>Limpiar</button>}
        </div>

        {error && (
          <div className="estado-error" style={{ margin: 16 }}>
            No se pudieron cargar los robos: {error}{' '}
            <button className="btn btn-sm" onClick={cargar}>Reintentar</button>
          </div>
        )}
        {!eventos ? (
          <div className="estado-cargando"><span className="spinner" />Cargando</div>
        ) : eventos.length === 0 ? (
          <div className="estado-vacio">{hayFiltros ? 'Ningún robo coincide con los filtros' : 'Aún no hay robos registrados'}</div>
        ) : (
          <div className="tabla-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Granja</th>
                  <th>Etapa</th>
                  <th>Elementos</th>
                  <th className="num">Valor</th>
                  <th>Vigilante</th>
                  <th>Responsable</th>
                </tr>
              </thead>
              <tbody>
                {eventos.map((e) => (
                  <tr key={e.id} className="clicable" onClick={() => setEditando(e)}>
                    <td>{formatFecha(e.fecha)}</td>
                    <td>{e.granja_nombre}<div className="muted">{e.granja_inversor}</div></td>
                    <td>
                      <span className={`etapa-tag ${e.etapa_granja}`}>{texto(opciones.etapasGranja, e.etapa_granja)}</span>
                      {usuario.esAdmin && <div className="muted">{e.asume_solenium ? 'Asume Solenium' : 'No asume Solenium'}</div>}
                    </td>
                    <td>{e.elementos.map((el) => texto(opciones.tiposElemento, el.tipo)).join(', ')}</td>
                    <td className="num">{formatPesos(e.valor_total)}</td>
                    <td><Badge valor={e.habia_vigilante ? 'si' : 'no'} texto={e.habia_vigilante ? 'Sí' : 'No'} /></td>
                    <td>{e.responsable || <span className="muted">Sin asignar</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>

      {editando && (
        <EventoForm
          evento={editando === 'nuevo' ? null : editando}
          granjas={granjas}
          onCerrar={() => setEditando(null)}
          onGuardado={alGuardar}
        />
      )}
    </>
  )
}

function exportarCSV(eventos, opciones, esAdmin) {
  const columnas = [
    ['ID', (e) => e.id],
    ['Fecha', (e) => e.fecha],
    ['Inversor', (e) => e.granja_inversor],
    ['Granja', (e) => e.granja_nombre],
    ['Elementos', (e) => e.elementos.map((el) => `${texto(opciones.tiposElemento, el.tipo)} x${el.cantidad}${el.unidad ? ' ' + el.unidad : ''}`).join('; ')],
    ['Etapa de la granja', (e) => texto(opciones.etapasGranja, e.etapa_granja)],
    ...(esAdmin ? [['Asume Solenium', (e) => (e.asume_solenium ? 'Sí' : 'No')]] : []),
    ['Valor estimado', (e) => e.valor_total],
    ['Había vigilante', (e) => (e.habia_vigilante ? 'Sí' : 'No')],
    ['Descripción', (e) => e.descripcion],
    ['Responsable', (e) => e.responsable],
    ['Notas', (e) => e.notas],
    ['Evidencia', (e) => e.evidencia_url],
  ]
  const celda = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const filas = [columnas.map(([t]) => celda(t)).join(';')]
  eventos.forEach((e) => filas.push(columnas.map(([, f]) => celda(f(e))).join(';')))
  const blob = new Blob(['﻿' + filas.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `robos_minigranjas_${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}
