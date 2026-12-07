const fmtPesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

export function formatPesos(valor) {
  return fmtPesos.format(Number(valor) || 0)
}

// Versión corta para tarjetas y gráficas: $1,2 M / $350 mil
export function formatPesosCorto(valor) {
  const v = Number(valor) || 0
  const abs = Math.abs(v)
  if (abs >= 1e9) return `$${(v / 1e9).toLocaleString('es-CO', { maximumFractionDigits: 1 })} mil M`
  if (abs >= 1e6) return `$${(v / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (abs >= 1e3) return `$${Math.round(v / 1e3).toLocaleString('es-CO')} mil`
  return `$${Math.round(v).toLocaleString('es-CO')}`
}

export function formatFecha(iso) {
  if (!iso) return ''
  const [a, m, d] = String(iso).slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export function formatFechaHora(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })
}

export function hoyISO() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

export function texto(opciones, valor) {
  return opciones?.find((o) => o.valor === valor)?.texto ?? valor
}

export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
export const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
