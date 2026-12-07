export default function Badge({ valor, texto }) {
  return <span className={`badge badge-${valor}`}>{texto ?? valor}</span>
}
