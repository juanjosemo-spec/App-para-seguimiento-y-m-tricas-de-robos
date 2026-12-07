// Períodos predefinidos del Dashboard. Todo se calcula contra la fecha de hoy,
// así que en 2027 "Este año" es 2027 y "Año anterior" es 2026 sin tocar nada.

const iso = (d) => {
  const x = new Date(d)
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset())
  return x.toISOString().slice(0, 10)
}
const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }
const sumarDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const inicioMes = (d) => new Date(d.getFullYear(), d.getMonth(), 1)
const finMes = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0)
const inicioTrimestre = (d) => new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1)

export const PERIODOS = [
  { id: 'ult30', texto: 'Últimos 30 días', agrupacion: 'dia', rango: () => [sumarDias(hoy(), -29), hoy()] },
  {
    // Arranca en lunes para que la primera semana no quede cortada
    id: 'ult90', texto: 'Últimos 90 días', agrupacion: 'semana',
    rango: () => { const i = sumarDias(hoy(), -89); return [sumarDias(i, -((i.getDay() + 6) % 7)), hoy()] },
  },
  { id: 'este_mes', texto: 'Este mes', agrupacion: 'dia', rango: () => [inicioMes(hoy()), hoy()] },
  {
    id: 'mes_anterior', texto: 'Mes anterior', agrupacion: 'dia',
    rango: () => { const m = new Date(hoy().getFullYear(), hoy().getMonth() - 1, 1); return [m, finMes(m)] },
  },
  { id: 'este_trimestre', texto: 'Este trimestre', agrupacion: 'semana', rango: () => [inicioTrimestre(hoy()), hoy()] },
  {
    id: 'trimestre_anterior', texto: 'Trimestre anterior', agrupacion: 'semana',
    rango: () => {
      const t = inicioTrimestre(hoy()); const i = new Date(t.getFullYear(), t.getMonth() - 3, 1)
      return [i, sumarDias(t, -1)]
    },
  },
  { id: 'este_anio', texto: 'Este año', agrupacion: 'mes', rango: () => [new Date(hoy().getFullYear(), 0, 1), hoy()] },
  {
    id: 'anio_anterior', texto: 'Año anterior', agrupacion: 'mes',
    rango: () => { const a = hoy().getFullYear() - 1; return [new Date(a, 0, 1), new Date(a, 11, 31)] },
  },
  {
    id: 'ult12', texto: 'Últimos 12 meses', agrupacion: 'mes',
    rango: () => [new Date(hoy().getFullYear(), hoy().getMonth() - 11, 1), hoy()],
  },
  { id: 'personalizado', texto: 'Personalizado', agrupacion: 'auto', rango: null },
]

export function rangoDe(periodoId) {
  const p = PERIODOS.find((x) => x.id === periodoId)
  if (!p?.rango) return null
  const [d, h] = p.rango()
  return { desde: iso(d), hasta: iso(h), agrupacion: p.agrupacion }
}

export const AGRUPACIONES = [
  { valor: 'dia', texto: 'Día' },
  { valor: 'semana', texto: 'Semana' },
  { valor: 'mes', texto: 'Mes' },
  { valor: 'trimestre', texto: 'Trimestre' },
]

export const COMPARACIONES = [
  { valor: 'anio_anterior', texto: 'Mismo período del año anterior' },
  { valor: 'anterior', texto: 'Período anterior' },
  { valor: 'ninguno', texto: 'Sin comparación' },
]

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export function textoRango(desde, hasta) {
  if (!desde || !hasta) return ''
  const [a1, m1, d1] = desde.split('-').map(Number)
  const [a2, m2, d2] = hasta.split('-').map(Number)
  const ini = a1 === a2 ? `${d1} ${MESES[m1 - 1]}` : `${d1} ${MESES[m1 - 1]} ${a1}`
  return `${ini} – ${d2} ${MESES[m2 - 1]} ${a2}`
}

/** Variación porcentual con signo, o null si no hay base para comparar. */
export function variacion(actual, anterior) {
  if (anterior == null) return null
  if (anterior === 0) return actual === 0 ? 0 : null
  return ((actual - anterior) / anterior) * 100
}
