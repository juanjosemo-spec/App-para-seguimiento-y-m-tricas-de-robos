import { useCallback, useEffect, useRef, useState } from 'react'
import { api, getToken, onSesionExpirada, setToken } from './api.js'
import { AppContext } from './contexto.js'
import Logo from './components/Logo.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Eventos from './pages/Eventos.jsx'
import Granjas from './pages/Granjas.jsx'

const PANTALLAS = [
  { id: 'dashboard', titulo: 'Dashboard', Componente: Dashboard },
  { id: 'eventos', titulo: 'Eventos', Componente: Eventos },
  { id: 'granjas', titulo: 'Minigranjas', Componente: Granjas },
]

function pantallaDesdeHash() {
  const id = window.location.hash.replace('#', '')
  return PANTALLAS.some((p) => p.id === id) ? id : 'dashboard'
}

export default function App() {
  const [usuario, setUsuario] = useState(null)
  const [verificando, setVerificando] = useState(!!getToken())
  const [pantalla, setPantalla] = useState(pantallaDesdeHash)
  const [opciones, setOpciones] = useState(null)
  const [toast, setToast] = useState(null)
  // Permite que una pantalla abra otra con un evento concreto (p. ej. Minigranjas -> Eventos)
  const [eventoPorAbrir, setEventoPorAbrir] = useState(null)

  const temporizador = useRef(null)
  const avisar = useCallback((mensaje, tipo = 'ok') => {
    setToast({ mensaje, tipo })
    window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => setToast(null), 3500)
  }, [])

  useEffect(() => {
    onSesionExpirada(() => setUsuario(null))
    if (!getToken()) return
    api.get('/auth/yo/')
      .then(setUsuario)
      .catch(() => setToken(null))
      .finally(() => setVerificando(false))
  }, [])

  useEffect(() => {
    if (!usuario) return
    api.get('/opciones/').then(setOpciones).catch((e) => avisar(e.message, 'error'))
  }, [usuario, avisar])

  useEffect(() => {
    const alCambiar = () => setPantalla(pantallaDesdeHash())
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])

  const irA = (id, eventoId = null) => {
    setEventoPorAbrir(eventoId)
    window.location.hash = id
    setPantalla(id)
  }

  const salir = async () => {
    try { await api.post('/auth/logout/') } catch { /* ya expirada */ }
    setToken(null)
    setUsuario(null)
  }

  const recargarOpciones = () => api.get('/opciones/').then(setOpciones)

  if (verificando) return <div className="estado-cargando"><span className="spinner" />Cargando</div>
  if (!usuario) return <Login onIngreso={(u) => setUsuario(u)} />

  const Actual = PANTALLAS.find((p) => p.id === pantalla).Componente

  return (
    <AppContext.Provider value={{ usuario, opciones, avisar, irA, recargarOpciones, eventoPorAbrir, setEventoPorAbrir }}>
      <header className="navbar">
        <div className="navbar-marca">
          <Logo alto={28} />
          <span className="marca-titulo">Control Robos Minigranjas</span>
        </div>
        <nav className="navbar-tabs">
          {PANTALLAS.map((p) => (
            <button key={p.id} className={'tab' + (p.id === pantalla ? ' activo' : '')} onClick={() => irA(p.id)}>
              {p.titulo}
            </button>
          ))}
        </nav>
        <div className="navbar-usuario">
          <span>{usuario.nombre}</span>
          <button onClick={salir}>Salir</button>
        </div>
      </header>

      <main className="contenido">
        {opciones ? <Actual /> : <div className="estado-cargando"><span className="spinner" />Cargando</div>}
      </main>

      {toast && <div className={'toast' + (toast.tipo === 'error' ? ' error' : '')}>{toast.mensaje}</div>}
    </AppContext.Provider>
  )
}
