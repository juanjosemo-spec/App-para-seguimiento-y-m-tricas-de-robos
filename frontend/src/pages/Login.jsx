import { useState } from 'react'
import { api, setToken } from '../api.js'
import Logo from '../components/Logo.jsx'

export default function Login({ onIngreso }) {
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const enviar = async (e) => {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      const r = await api.post('/auth/login/', { usuario, clave })
      setToken(r.token)
      onIngreso(r.usuario)
    } catch (err) {
      setError(err.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="login-fondo">
      <form className="login-caja" onSubmit={enviar}>
        <div className="login-cabecera"><Logo alto={40} /></div>
        <div className="login-form">
        <h1>Control Robos Minigranjas</h1>
        <p>Registro de robos en minigranjas</p>
        {error && <div className="error-form">{error}</div>}
        <div className="campo">
          <label htmlFor="usuario">Usuario</label>
          <input id="usuario" autoComplete="username" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoFocus required />
        </div>
        <div className="campo">
          <label htmlFor="clave">Clave</label>
          <input id="clave" type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required />
        </div>
        <button className="btn btn-primario" disabled={enviando}>{enviando ? 'Ingresando' : 'Ingresar'}</button>
        </div>
      </form>
    </div>
  )
}
