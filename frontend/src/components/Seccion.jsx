export default function Seccion({ titulo, nota, acciones, children, sinPadding = false }) {
  return (
    <section className="seccion">
      <div className="seccion-header">
        <span className="seccion-titulo">{titulo}</span>
        {nota && <span className="seccion-nota">{nota}</span>}
        {acciones}
      </div>
      <div className={sinPadding ? '' : 'seccion-cuerpo'}>{children}</div>
    </section>
  )
}
