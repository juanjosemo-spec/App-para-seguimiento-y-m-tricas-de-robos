import re
import unicodedata
from datetime import date
from difflib import SequenceMatcher

from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from . import solarverse
from .models import Bitacora, ElementoRobado, Evento, Granja


# ---------------------------------------------------------------- bitácora

def registrar(usuario, accion, entidad, entidad_id="", resumen="", cambios=None):
    Bitacora.objects.create(
        usuario=usuario if usuario and usuario.is_authenticated else None,
        accion=accion,
        entidad=entidad,
        entidad_id=str(entidad_id or ""),
        resumen=resumen[:255],
        cambios=cambios or {},
    )


def diferencias(antes: dict, despues: dict) -> dict:
    ignorar = {"actualizado_en", "creado_en", "dias_abierto", "valor_total"}
    return {
        k: {"antes": antes.get(k), "despues": v}
        for k, v in despues.items()
        if k not in ignorar and antes.get(k) != v
    }


# ---------------------------------------------------------------- granjas

PALABRAS_VACIAS = {"de", "del", "la", "las", "el", "los", "y", "minigranja", "granja", "pa"}
CARDINALES = {"norte", "sur", "oriente", "occidente"}
ROMANOS = {"i": "1", "ii": "2", "iii": "3", "iv": "4", "v": "5"}
UMBRAL_PARECIDO = 0.82


def normalizar_texto(texto: str) -> str:
    texto = unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", texto.lower()).strip()


def _palabras(texto: str) -> list[str]:
    return [p for p in normalizar_texto(texto).split() if p not in PALABRAS_VACIAS]


def _componentes(nombre: str) -> tuple[list[str], set[str], set[str]]:
    """Divide un nombre en (palabras base, números, puntos cardinales).

    - Lo que va entre paréntesis se ignora salvo los cardinales: "Tamalameque 1 (ORIENTE)",
      "Villanueva (los suspiros)", "Sabana de Torres (La Reserva 2)".
    - Sin número equivale a 1: en Solarverse la primera unidad no lleva número
      ("Girón Sur" es la "Girón Sur 1" de la lista local).
    """
    nombre = nombre or ""
    parentesis = " ".join(re.findall(r"\((.*?)\)", nombre))
    principal = re.sub(r"\(.*?\)", " ", nombre)
    palabras = _palabras(principal)
    cardinales = {p for p in palabras + _palabras(parentesis) if p in CARDINALES}
    numeros = {str(int(p)) for p in palabras if p.isdigit()} | {ROMANOS[p] for p in palabras if p in ROMANOS}
    base = [p for p in palabras if not p.isdigit() and p not in ROMANOS and p not in CARDINALES]
    return base, numeros or {"1"}, cardinales


def parecido(nombre_a: str, nombre_b: str) -> float:
    """Como `_parecido_simple`, pero si un nombre trae alternativas separadas por "/"
    ("Molina / Las Piloneras", "Sabana Larga Occidente/Piojo Sur") toma la mejor."""
    partes_a = [p for p in (nombre_a or "").split("/") if p.strip()] or [nombre_a]
    partes_b = [p for p in (nombre_b or "").split("/") if p.strip()] or [nombre_b]
    return max(_parecido_simple(a, b) for a in partes_a for b in partes_b)


def _parecido_simple(nombre_a: str, nombre_b: str) -> float:
    """Similitud 0..1 entre dos nombres de granja.

    Reglas:
    - Los números deben coincidir ("Girón Sur 1" nunca empareja con "Girón Sur 2").
    - Si ambos tienen punto cardinal, deben compartirlo ("Girón Oriente" no es "Girón Occidente");
      si solo uno lo tiene, se acepta con una pequeña penalización ("Tamalameque 2" ~ "Tamalameque Oriente 2").
    - Tolera tildes, mayúsculas, orden de palabras, palabras pegadas ("Sabana Larga" ~ "Sabanalarga")
      y errores de digitación ("Curuamani" ~ "Curumaní").
    """
    base_a, num_a, card_a = _componentes(nombre_a)
    base_b, num_b, card_b = _componentes(nombre_b)
    if not base_a or not base_b or num_a != num_b:
        return 0.0
    if card_a and card_b and card_a.isdisjoint(card_b):
        return 0.0
    if set(base_a) == set(base_b):
        similitud = 1.0
    else:
        similitud = max(
            SequenceMatcher(None, " ".join(sorted(base_a)), " ".join(sorted(base_b))).ratio(),
            SequenceMatcher(None, "".join(base_a), "".join(base_b)).ratio(),
        )
    return similitud * (1.0 if card_a == card_b else 0.95)


def _mismo_inversor(local: str, *remotos: str) -> bool:
    pa = set(_palabras(local)) - {"1", "2", "3"}
    return any(pa & set(_palabras(r)) for r in remotos if r)


def _emparejar(proyectos: list[dict], locales: list[Granja]) -> dict[str, Granja]:
    """Asigna cada proyecto de Solarverse a lo sumo a una granja local sin enlazar, por mejor puntaje."""
    pares = []
    for d in proyectos:
        for g in locales:
            puntaje = parecido(d["nombre"], g.nombre)
            if puntaje >= UMBRAL_PARECIDO:
                if _mismo_inversor(g.inversor, d["inversor"], d.get("portafolio", "")):
                    puntaje += 0.1
                pares.append((puntaje, d["solarverse_id"], g))
    pares.sort(key=lambda x: -x[0])

    asignados, usadas = {}, set()
    for _, sid, g in pares:
        if sid in asignados or g.id in usadas:
            continue
        asignados[sid] = g
        usadas.add(g.id)
    return asignados


def _valor_libre(granja: Granja, nombre: str, inversor: str) -> bool:
    """True si (inversor, nombre) no lo usa otra granja (restricción única)."""
    return not Granja.objects.filter(nombre=nombre, inversor=inversor).exclude(pk=granja.pk).exists()


@transaction.atomic
def sincronizar_granjas(usuario=None) -> dict:
    """Trae las minigranjas de Solarverse y crea o actualiza las granjas locales.

    1. Si la granja ya tiene solarverse_id, se actualiza.
    2. Si no, se busca entre las granjas sin enlazar la de nombre más parecido.
    3. Si no hay ninguna, se crea.
    Solarverse manda en ubicación, código, portafolio y estado; las granjas ya conocidas
    conservan el nombre e inversor locales. Los datos de vigilancia
    (vigilante, costo, fecha de retiro) nunca se tocan: se gestionan en esta aplicación.
    """
    proyectos = solarverse.listar_minigranjas()
    ahora = timezone.now()
    creadas = actualizadas = 0
    omitidas, conflictos, no_creadas = [], [], []

    datos_por_id = {}
    for p in proyectos:
        d = solarverse.normalizar_proyecto(p)
        if not d["solarverse_id"] or not d["nombre"]:
            omitidas.append(p.get("name") or str(p.get("id")))
            continue
        datos_por_id[d["solarverse_id"]] = (d, p)

    enlazadas = {g.solarverse_id: g for g in Granja.objects.filter(solarverse_id__in=list(datos_por_id))}
    pendientes = [d for sid, (d, _) in datos_por_id.items() if sid not in enlazadas]
    por_nombre = _emparejar(pendientes, list(Granja.objects.filter(solarverse_id__isnull=True)))

    for sid, (d, crudo) in datos_por_id.items():
        granja = enlazadas.get(sid) or por_nombre.get(sid)
        nueva = granja is None
        if nueva and d["estado_codigo"] in settings.SOLARVERSE.get("ESTADOS_EXCLUIDOS", []):
            # Proyectos que aún no existen en campo (p. ej. Debida diligencia) no se crean,
            # pero si ya estaban en la lista local sí se enlazan.
            no_creadas.append(f"{d['nombre_solarverse']} ({d['estado_proyecto']})")
            continue
        if nueva:
            # Granja que no estaba en la lista local: nombre de Solarverse y, mientras la API
            # entregue los inversores solo como IDs, el portafolio como agrupador.
            granja = Granja()
            nombre, inversor = d["nombre"], d["inversor"] or d["portafolio"]
        else:
            # Granja ya conocida: se conserva el nombre que usa el equipo ("Girón Sur 1");
            # el nombre oficial queda en nombre_solarverse.
            nombre = granja.nombre or d["nombre"]
            inversor = d["inversor"] or granja.inversor or d["portafolio"]

        if not _valor_libre(granja, nombre, inversor):
            # Dos proyectos con el mismo nombre corto e inversor: se usa el nombre completo
            nombre = d["nombre_solarverse"] or f"{d['nombre']} ({sid})"
            if not _valor_libre(granja, nombre, inversor):
                conflictos.append(d["nombre_solarverse"])
                continue

        granja.solarverse_id = sid
        granja.nombre = nombre
        granja.inversor = inversor
        for campo in ("nombre_solarverse", "municipio", "departamento", "direccion",
                      "codigo_planta", "portafolio", "operador_red", "estado_proyecto", "fase_ejecucion"):
            setattr(granja, campo, d[campo] or getattr(granja, campo))
        granja.inversores_ids = d["inversores_ids"]
        granja.latitud = d["latitud"] if d["latitud"] is not None else granja.latitud
        granja.longitud = d["longitud"] if d["longitud"] is not None else granja.longitud
        granja.datos_solarverse = crudo
        granja.sincronizado_en = ahora
        granja.save()
        if nueva:
            creadas += 1
        else:
            actualizadas += 1

    sin_enlazar = [
        f"{g.nombre} ({g.inversor})" if g.inversor else g.nombre
        for g in Granja.objects.filter(solarverse_id__isnull=True).order_by("inversor", "nombre")
    ]
    resultado = {
        "proyectos_recibidos": len(proyectos),
        "creadas": creadas,
        "actualizadas": actualizadas,
        "enlazadas_por_nombre": len(por_nombre),
        "omitidas": omitidas,
        "no_creadas_por_estado": no_creadas,
        "conflictos": conflictos,
        "sin_enlazar": sin_enlazar,
    }
    registrar(
        usuario, "sincronizar", "granja", "",
        f"Solarverse: {creadas} nuevas, {actualizadas} actualizadas, {len(sin_enlazar)} locales sin enlazar",
        resultado,
    )
    return resultado


# ---------------------------------------------------------------- vigilancia

def _valor_eventos(qs) -> int:
    total = ElementoRobado.objects.filter(evento__in=qs).aggregate(t=Sum("valor_estimado"))["t"]
    return int(total or 0)


def _meses_entre(inicio: date, fin: date) -> float:
    return max((fin - inicio).days, 0) / 30.4375


def analisis_vigilancia() -> dict:
    """Compara, por granja a la que se le retiró la vigilancia, los robos antes y después
    del retiro frente a lo que se ahorra mensualmente en seguridad.

    La ventana "antes" tiene la misma duración que la ventana "después" para que sean comparables.
    """
    hoy = date.today()
    filas = []
    for g in Granja.objects.filter(fecha_retiro_vigilancia__isnull=False):
        retiro = g.fecha_retiro_vigilancia
        dias_despues = max((hoy - retiro).days, 0)
        inicio_antes = date.fromordinal(retiro.toordinal() - dias_despues) if dias_despues else retiro

        antes = Evento.objects.filter(granja=g, fecha__gte=inicio_antes, fecha__lt=retiro)
        despues = Evento.objects.filter(granja=g, fecha__gte=retiro)
        valor_antes = _valor_eventos(antes)
        valor_despues = _valor_eventos(despues)
        meses = _meses_entre(retiro, hoy)
        ahorro = round(int(g.costo_vigilancia_mensual or 0) * meses)
        filas.append({
            "granja_id": g.id,
            "granja": g.nombre,
            "inversor": g.inversor,
            "fecha_retiro": retiro,
            "meses_desde_retiro": round(meses, 1),
            "costo_mensual": int(g.costo_vigilancia_mensual or 0),
            "robos_antes": antes.count(),
            "valor_antes": valor_antes,
            "robos_despues": despues.count(),
            "valor_despues": valor_despues,
            "ahorro_acumulado": ahorro,
            "balance": ahorro - valor_despues,
        })

    filas.sort(key=lambda f: f["balance"])
    total = lambda k: sum(f[k] for f in filas)  # noqa: E731
    return {
        "granjas": filas,
        "totales": {
            "granjas_sin_vigilancia": len(filas),
            "ahorro_mensual": total("costo_mensual"),
            "ahorro_acumulado": total("ahorro_acumulado"),
            "robos_antes": total("robos_antes"),
            "robos_despues": total("robos_despues"),
            "valor_antes": total("valor_antes"),
            "valor_despues": total("valor_despues"),
            "balance": total("balance"),
        },
        "costo_vigilancia_activa_mensual": sum(
            int(c or 0) for c in Granja.objects.filter(tiene_vigilante=True).values_list("costo_vigilancia_mensual", flat=True)
        ),
    }
