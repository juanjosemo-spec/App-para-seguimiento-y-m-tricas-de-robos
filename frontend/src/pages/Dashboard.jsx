import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'
import { useApp } from '../contexto.js'
import GraficaComparada, { Variacion } from '../components/GraficaComparada.jsx'
import Seccion from '../components/Seccion.jsx'
import { AGRUPACIONES, COMPARACIONES, PERIODOS, rangoDe, textoRango, variacion } from '../periodos.js'
import { formatFecha, formatPesos, formatPesosCorto } from '../util.js'

const NOMBRE_AGRUPACION = { dia: 'día', semana: 'semana', mes: 'mes', trimestre: 'trimestre' }
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const FILTROS_INICIALES = { inversor: '', portafolio: '', etapa: '', tipo: '', vigilante: '' }

export default function Dashboard() {
  const { opciones, usuario, irA } = useApp()
  const [periodo, setPeriodo] = useState('este_anio')
  const [rango, setRango] = useState(() => rangoDe('este_anio'))
  const [agrupacion, setAgrupacion] = useState(rangoDe('este_anio').agrupacion)
  const [comparar, setComparar] = useState('anio_anterior')
  const [filtros, setFiltros] = useState(FILTROS_INICIALES)
  const [metrica, setMetrica] = useState('robos')
  const [vista, setVista] = useState('grafica')
  const [d, setD] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const pedido = useRef(0)

  const elegirPeriodo = (id) => {
    setPeriodo(id)
    const r = rangoDe(id)
    if (r) {
      setRango(r)
      setAgrupacion(r.agrupacion)
    }
  }

  useEffect(() => {
    if (!rango?.desde || !rango?.hasta) return
    const n = ++pedido.current
    setCargando(true)
    setError('')
    api.get('/analisis/', { desde: rango.desde, hasta: rango.hasta, agrupacion, comparar, ...filtros })
      .then((r) => { if (n === pedido.current) setD(r) })
      .catch((e) => { if (n === pedido.current) setError(e.message) })
      .finally(() => { if (n === pedido.current) setCargando(false) })
  }, [rango, agrupacion, comparar, filtros])

  const setFiltro = (k) => (e) => setFiltros((f) => ({ ...f, [k]: e.target.value }))
  const hayFiltros = Object.values(filtros).some(Boolean)

  const hayComp = !!d?.comparacion
  const nombreActual = d ? textoRango(d.periodo.desde, d.periodo.hasta) : ''
  const nombreComp = d?.comparacion ? textoRango(d.comparacion.desde, d.comparacion.hasta) : ''
  const sinDatos = d && d.kpis.actual.robos === 0 && (!hayComp || d.kpis.comparacion.robos === 0)

  return (
    <>
      <div className="encabezado-pantalla">
        <div>
          <h1>Dashboard</h1>
          <div className="sub">
            {d ? (
              <>
                {nombreActual}
                {hayComp && <> · comparado con {nombreComp}</>}
                {d.ultimo_robo && <> · último robo {formatFecha(d.ultimo_robo)} ({d.dias_sin_robo} días sin robos)</>}
              </>
            ) : 'Cargando'}
          </div>
        </div>
        <button className="btn" onClick={() => exportarCSV(d)} disabled={!d || sinDatos}>Exportar CSV</button>
      </div>

      <div className="filtros-dashboard">
        <div className="campo">
          <label>Período</label>
          <select value={periodo} onChange={(e) => elegirPeriodo(e.target.value)}>
            {PERIODOS.map((p) => <option key={p.id} value={p.id}>{p.texto}</option>)}
          </select>
        </div>
        {periodo === 'personalizado' && (
          <>
            <div className="campo">
              <label>Desde</label>
              <input type="date" value={rango.desde} max={rango.hasta} onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))} />
            </div>
            <div className="campo">
              <label>Hasta</label>
              <input type="date" value={rango.hasta} min={rango.desde} onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))} />
            </div>
          </>
        )}
        <div className="campo">
          <label>Agrupar por</label>
          <select value={agrupacion} onChange={(e) => setAgrupacion(e.target.value)}>
            {periodo === 'personalizado' && <option value="auto">Automático</option>}
            {AGRUPACIONES.map((a) => <option key={a.valor} value={a.valor}>{a.texto}</option>)}
          </select>
        </div>
        <div className="campo">
          <label>Comparar con</label>
          <select value={comparar} onChange={(e) => setComparar(e.target.value)}>
            {COMPARACIONES.map((c) => <option key={c.valor} value={c.valor}>{c.texto}</option>)}
          </select>
        </div>
        <div className="separador-filtros" />
        <div className="campo">
          <label>Inversor</label>
          <select value={filtros.inversor} onChange={setFiltro('inversor')}>
            <option value="">Todos</option>
            {opciones.inversores.map((i) => <option key={i}>{i}</option>)}
          </select>
        </div>
        <div className="campo">
          <label>Portafolio</label>
          <select value={filtros.portafolio} onChange={setFiltro('portafolio')}>
            <option value="">Todos</option>
            {opciones.portafolios.map((p) => <option key={p}>{p}</option>)}
          </select>
        </div>
        <div className="campo">
          <label>Etapa de la granja</label>
          <select value={filtros.etapa} onChange={setFiltro('etapa')}>
            <option value="">Todas</option>
            {(opciones.etapasGranja || []).map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
          </select>
        </div>
        <div className="campo">
          <label>Tipo de pérdida</label>
          <select value={filtros.tipo} onChange={setFiltro('tipo')}>
            <option value="">Todos</option>
            {opciones.tiposElemento.map((t) => <option key={t.valor} value={t.valor}>{t.texto}</option>)}
          </select>
        </div>
        <div className="campo">
          <label>Vigilancia</label>
          <select value={filtros.vigilante} onChange={setFiltro('vigilante')}>
            <option value="">Todos</option>
            <option value="si">Con vigilante</option>
            <option value="no">Sin vigilante</option>
          </select>
        </div>
        {hayFiltros && <button className="btn btn-sm" onClick={() => setFiltros(FILTROS_INICIALES)}>Limpiar</button>}
      </div>

      {error && <div className="estado-error">{error}</div>}
      {!d && !error && <div className="estado-cargando"><span className="spinner" />Cargando</div>}

      {d && (
        <div className={'dashboard-cuerpo' + (cargando ? ' recargando' : '')}>
          <Kpis k={d.kpis} hayComp={hayComp} esAdmin={usuario.esAdmin} />

          {sinDatos ? (
            <div className="seccion vacio-dashboard">
              <h2>No hay robos registrados en este período</h2>
              <p>Cambia el período o los filtros, o registra el primer robo.</p>
              {usuario.esEditor && <button className="btn btn-primario" onClick={() => irA('eventos')}>Ir a Eventos</button>}
            </div>
          ) : (
            <>
              <Seccion
                titulo={`${metrica === 'robos' ? 'Robos' : 'Valor perdido'} por ${NOMBRE_AGRUPACION[d.agrupacion]}`}
                acciones={
                  <div className="btn-grupo">
                    <Segmentado
                      valor={metrica} onCambio={setMetrica}
                      opciones={[{ valor: 'robos', texto: 'Robos' }, { valor: 'valor', texto: 'Valor perdido' }]}
                    />
                    <Segmentado
                      valor={vista} onCambio={setVista}
                      opciones={[{ valor: 'grafica', texto: 'Gráfica' }, { valor: 'tabla', texto: 'Tabla' }]}
                    />
                  </div>
                }
              >
                {vista === 'grafica' ? (
                  <GraficaComparada
                    datos={d.serie.map((s) => ({
                      etiqueta: s.etiqueta,
                      valor: metrica === 'robos' ? s.robos : s.valor,
                      etiquetaComp: s.etiqueta_comp,
                      valorComp: hayComp ? (metrica === 'robos' ? s.robos_comp ?? 0 : s.valor_comp ?? 0) : undefined,
                    }))}
                    formato={metrica === 'robos' ? (v) => `${v} robo${v === 1 ? '' : 's'}` : formatPesos}
                    formatoEje={metrica === 'robos' ? (v) => (Number.isInteger(v) ? v : v.toFixed(1)) : formatPesosCorto}
                    nombreActual={nombreActual}
                    nombreComp={nombreComp}
                  />
                ) : (
                  <TablaSerie serie={d.serie} hayComp={hayComp} />
                )}
              </Seccion>

              <div className="grid-2">
                <Seccion titulo="Granjas más afectadas" nota="Top 15 por valor perdido" sinPadding>
                  <TablaDesglose filas={d.por_granja} hayComp={hayComp} etiqueta="Granja" sub={(f) => f.inversor} />
                </Seccion>
                <Seccion titulo="Pérdida por inversor" sinPadding>
                  <TablaDesglose filas={d.por_inversor} hayComp={hayComp} etiqueta="Inversor" />
                </Seccion>
              </div>

              <div className="grid-2">
                <Seccion titulo="Pérdida por tipo de elemento" sinPadding>
                  <TablaDesglose
                    filas={d.por_tipo.map((t) => ({ ...t, nombre: t.texto, clave: t.tipo }))}
                    hayComp={hayComp} etiqueta="Elemento"
                  />
                </Seccion>
                <Seccion titulo="Pérdida por etapa de la granja" nota={usuario.esAdmin ? 'En construcción la asume Solenium' : null} sinPadding>
                  <TablaDesglose
                    filas={d.por_etapa}
                    hayComp={hayComp} etiqueta="Etapa"
                    sub={usuario.esAdmin ? (f) => (f.clave === 'construccion' ? 'Asume Solenium' : 'No asume Solenium') : undefined}
                  />
                </Seccion>
              </div>

              <Seccion titulo="Robos por día de la semana" nota={nombreActual}>
                <GraficaComparada
                  datos={DIAS.map((dia, i) => ({ etiqueta: dia, valor: d.por_dia_semana[i] }))}
                  formato={(v) => `${v} robo${v === 1 ? '' : 's'}`}
                  formatoEje={(v) => (Number.isInteger(v) ? v : v.toFixed(1))}
                  alto={180}
                />
              </Seccion>
            </>
          )}

          <AnalisisVigilancia v={d.vigilancia} />
        </div>
      )}
    </>
  )
}

function Kpis({ k, hayComp, esAdmin }) {
  const a = k.actual
  const c = k.comparacion
  const pctSin = a.robos ? Math.round((a.sin_vigilante / a.robos) * 100) : 0
  const pctSolenium = a.valor ? Math.round((a.valor_solenium / a.valor) * 100) : 0
  const tarjetas = [
    {
      label: 'Robos', valor: a.robos.toLocaleString('es-CO'),
      extra: a.robos ? `En ${a.granjas_afectadas} granja${a.granjas_afectadas === 1 ? '' : 's'}` : null,
      act: a.robos, ant: c?.robos, antTxt: c?.robos?.toLocaleString('es-CO'),
    },
    { label: 'Valor perdido', valor: formatPesosCorto(a.valor), titulo: formatPesos(a.valor), act: a.valor, ant: c?.valor, antTxt: c && formatPesosCorto(c.valor) },
    // Solo administradores ven quién asume la pérdida; el resto ve las granjas afectadas
    esAdmin ? {
      label: 'Pérdida asumida por Solenium', valor: formatPesosCorto(a.valor_solenium), titulo: formatPesos(a.valor_solenium),
      extra: a.robos ? `${pctSolenium} % del valor · ${a.robos_construccion} en construcción` : null,
      act: a.valor_solenium, ant: c?.valor_solenium, antTxt: c && formatPesosCorto(c.valor_solenium),
    } : {
      label: 'Granjas afectadas', valor: a.granjas_afectadas,
      act: a.granjas_afectadas, ant: c?.granjas_afectadas, antTxt: c?.granjas_afectadas,
    },
    { label: 'Costo promedio por robo', valor: formatPesosCorto(a.costo_promedio), act: a.costo_promedio, ant: c?.costo_promedio, antTxt: c && formatPesosCorto(c.costo_promedio) },
    {
      label: 'Robos sin vigilante', valor: `${a.sin_vigilante}`, extra: a.robos ? `${pctSin} % del total` : null,
      act: a.sin_vigilante, ant: c?.sin_vigilante, antTxt: c?.sin_vigilante,
    },
  ]
  return (
    <div className="kpi-grid cinco">
      {tarjetas.map((t) => (
        <div className="kpi-card" key={t.label} title={t.titulo}>
          <div className="kpi-label">{t.label}</div>
          <div className="kpi-valor">{t.valor}</div>
          {t.extra && <div className="kpi-sub">{t.extra}</div>}
          {hayComp && (
            <div className="kpi-comp">
              <Variacion valor={variacion(t.act, t.ant)} />
              <span className="muted"> vs {t.antTxt}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function Segmentado({ valor, opciones, onCambio }) {
  return (
    <div className="segmentado" role="group">
      {opciones.map((o) => (
        <button key={o.valor} className={o.valor === valor ? 'activo' : ''} onClick={() => onCambio(o.valor)} aria-pressed={o.valor === valor}>
          {o.texto}
        </button>
      ))}
    </div>
  )
}

function TablaSerie({ serie, hayComp }) {
  const total = serie.reduce((t, s) => ({
    robos: t.robos + s.robos, valor: t.valor + s.valor,
    robos_comp: t.robos_comp + (s.robos_comp ?? 0), valor_comp: t.valor_comp + (s.valor_comp ?? 0),
  }), { robos: 0, valor: 0, robos_comp: 0, valor_comp: 0 })
  return (
    <div className="tabla-wrap">
      <table>
        <thead>
          <tr>
            <th>Período</th>
            <th className="num">Robos</th>
            <th className="num">Valor perdido</th>
            {hayComp && <><th>Comparación</th><th className="num">Robos</th><th className="num">Valor perdido</th><th className="num">Var. valor</th></>}
          </tr>
        </thead>
        <tbody>
          {serie.map((s) => (
            <tr key={s.inicio}>
              <td>{s.etiqueta}</td>
              <td className="num">{s.robos}</td>
              <td className="num">{formatPesos(s.valor)}</td>
              {hayComp && (
                <>
                  <td className="muted">{s.etiqueta_comp}</td>
                  <td className="num">{s.robos_comp ?? ''}</td>
                  <td className="num">{s.valor_comp != null ? formatPesos(s.valor_comp) : ''}</td>
                  <td className="num"><Variacion valor={variacion(s.valor, s.valor_comp)} /></td>
                </>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Total</td>
            <td className="num">{total.robos}</td>
            <td className="num">{formatPesos(total.valor)}</td>
            {hayComp && (
              <>
                <td />
                <td className="num">{total.robos_comp}</td>
                <td className="num">{formatPesos(total.valor_comp)}</td>
                <td className="num"><Variacion valor={variacion(total.valor, total.valor_comp)} /></td>
              </>
            )}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function TablaDesglose({ filas, hayComp, etiqueta, sub }) {
  if (!filas.length) return <div className="estado-vacio">Sin datos en el período</div>
  const max = Math.max(1, ...filas.map((f) => f.valor))
  return (
    <div className="tabla-wrap">
      <table className="tabla-desglose">
        <thead>
          <tr>
            <th>{etiqueta}</th>
            <th className="num">Robos</th>
            <th>Valor perdido</th>
            {hayComp && <th className="num">Var. valor</th>}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave}>
              <td>
                {f.nombre}
                {sub && sub(f) && <div className="muted">{sub(f)}</div>}
              </td>
              <td className="num" title={hayComp ? `Comparación: ${f.robos_comp}` : undefined}>{f.robos}</td>
              <td className="celda-barra" title={hayComp ? `Comparación: ${formatPesos(f.valor_comp)}` : undefined}>
                <div className="mini-barra"><div style={{ width: `${(f.valor / max) * 100}%` }} /></div>
                <span>{formatPesosCorto(f.valor)}</span>
              </td>
              {hayComp && <td className="num"><Variacion valor={variacion(f.valor, f.valor_comp)} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function AnalisisVigilancia({ v }) {
  const t = v.totales
  return (
    <Seccion
      titulo="Retiro de vigilancia: ahorro frente a pérdidas"
      nota={`Vigilancia activa hoy: ${formatPesos(v.costo_vigilancia_activa_mensual)} / mes`}
      sinPadding
    >
      {v.granjas.length === 0 ? (
        <div className="estado-vacio">
          Ninguna granja tiene fecha de retiro de vigilancia. Regístrala en Minigranjas para ver esta comparación.
        </div>
      ) : (
        <div className="tabla-wrap">
          <table>
            <thead>
              <tr>
                <th>Granja</th>
                <th>Retiro</th>
                <th className="num">Meses</th>
                <th className="num">Ahorro / mes</th>
                <th className="num">Robos antes</th>
                <th className="num">Robos después</th>
                <th className="num">Pérdida después</th>
                <th className="num">Ahorro acumulado</th>
                <th className="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              {v.granjas.map((g) => (
                <tr key={g.granja_id}>
                  <td>{g.granja}<div className="muted">{g.inversor}</div></td>
                  <td>{formatFecha(g.fecha_retiro)}</td>
                  <td className="num">{g.meses_desde_retiro}</td>
                  <td className="num">{formatPesos(g.costo_mensual)}</td>
                  <td className="num">{g.robos_antes}</td>
                  <td className={'num' + (g.robos_despues > g.robos_antes ? ' rojo fuerte' : '')}>{g.robos_despues}</td>
                  <td className="num">{formatPesos(g.valor_despues)}</td>
                  <td className="num">{formatPesos(g.ahorro_acumulado)}</td>
                  <td className={'num fuerte' + (g.balance < 0 ? ' rojo' : '')}>{formatPesos(g.balance)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>Total ({t.granjas_sin_vigilancia} granjas)</td>
                <td className="num">{formatPesos(t.ahorro_mensual)}</td>
                <td className="num">{t.robos_antes}</td>
                <td className="num">{t.robos_despues}</td>
                <td className="num">{formatPesos(t.valor_despues)}</td>
                <td className="num">{formatPesos(t.ahorro_acumulado)}</td>
                <td className={'num' + (t.balance < 0 ? ' rojo' : '')}>{formatPesos(t.balance)}</td>
              </tr>
            </tfoot>
          </table>
          <div className="seccion-cuerpo muted" style={{ fontSize: 11 }}>
            No depende del período elegido arriba. "Robos antes" cuenta un período de igual duración previo al retiro.
            Balance = ahorro acumulado en vigilancia menos el valor robado desde el retiro; si es negativo, los robos
            ya costaron más de lo que se ahorró.
          </div>
        </div>
      )}
    </Seccion>
  )
}

function exportarCSV(d) {
  if (!d) return
  const hayComp = !!d.comparacion
  const cab = ['Periodo', 'Desde', 'Hasta', 'Robos', 'Valor perdido']
  if (hayComp) cab.push('Periodo comparacion', 'Robos comparacion', 'Valor comparacion')
  const celda = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const filas = [cab.map(celda).join(';')]
  d.serie.forEach((s) => {
    const f = [s.etiqueta, s.inicio, s.fin, s.robos, s.valor]
    if (hayComp) f.push(s.etiqueta_comp, s.robos_comp, s.valor_comp)
    filas.push(f.map(celda).join(';'))
  })
  const blob = new Blob(['﻿' + filas.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `robos_${d.periodo.desde}_${d.periodo.hasta}_por_${d.agrupacion}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}
