import { useEffect } from 'react'

export default function Modal({ titulo, onCerrar, children, pie, ancho = false }) {
  useEffect(() => {
    const alTeclear = (e) => e.key === 'Escape' && onCerrar()
    document.addEventListener('keydown', alTeclear)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', alTeclear)
      document.body.style.overflow = ''
    }
  }, [onCerrar])

  return (
    <div className="modal-fondo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className={'modal-caja' + (ancho ? ' ancho' : '')} role="dialog" aria-modal="true">
        <div className="modal-cabecera">
          <span className="modal-cabecera-titulo">{titulo}</span>
          <button className="modal-cerrar" onClick={onCerrar} aria-label="Cerrar">&times;</button>
        </div>
        <div className="modal-cuerpo">{children}</div>
        {pie && <div className="modal-pie">{pie}</div>}
      </div>
    </div>
  )
}
