const BASE = '/api'
const CLAVE_TOKEN = 'robos_token'

let alExpirar = () => {}

export function onSesionExpirada(fn) {
  alExpirar = fn
}

export function getToken() {
  try { return localStorage.getItem(CLAVE_TOKEN) } catch { return null }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(CLAVE_TOKEN, token)
    else localStorage.removeItem(CLAVE_TOKEN)
  } catch { /* almacenamiento no disponible */ }
}

function mensajeError(data, status) {
  if (!data) return `Error ${status}`
  if (typeof data === 'string') return data
  if (data.detail) return data.detail
  return Object.entries(data)
    .map(([campo, msg]) => `${campo}: ${Array.isArray(msg) ? msg.join(' ') : typeof msg === 'object' ? JSON.stringify(msg) : msg}`)
    .join(' · ')
}

async function request(method, path, body, params) {
  let url = BASE + path
  if (params) {
    const limpios = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null))
    const qs = new URLSearchParams(limpios).toString()
    if (qs) url += '?' + qs
  }
  const headers = { Accept: 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Token ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const resp = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
  if (resp.status === 401) {
    setToken(null)
    alExpirar()
    throw new Error('La sesión expiró. Ingresa de nuevo.')
  }
  if (resp.status === 204) return null
  const texto = await resp.text()
  let data = null
  try { data = texto ? JSON.parse(texto) : null } catch { data = texto }
  if (!resp.ok) throw new Error(mensajeError(data, resp.status))
  return data
}

export const api = {
  get: (path, params) => request('GET', path, undefined, params),
  post: (path, body) => request('POST', path, body ?? {}),
  put: (path, body) => request('PUT', path, body),
  patch: (path, body) => request('PATCH', path, body),
  del: (path) => request('DELETE', path),
}
