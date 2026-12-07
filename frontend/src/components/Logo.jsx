import logo from '../assets/logo-sole.jpg'

// El archivo es un cuadrado de 200 px con el wordmark en x 37–163, y 76–123 sobre fondo #152644.
// Se recorta al wordmark con un pequeño margen para usarlo a cualquier alto.
const RECORTE = { x: 29, y: 68, ancho: 142, alto: 63 }

export default function Logo({ alto = 30 }) {
  const escala = alto / RECORTE.alto
  return (
    <span
      className="logo-sole"
      style={{ width: Math.round(RECORTE.ancho * escala), height: alto }}
      role="img"
      aria-label="Solé"
    >
      <img
        src={logo}
        alt=""
        style={{ width: 200 * escala, left: -RECORTE.x * escala, top: -RECORTE.y * escala }}
      />
    </span>
  )
}
