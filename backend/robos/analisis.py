"""Análisis de robos por período, con agrupación temporal y comparación.

Un período es [desde, hasta] (ambos inclusive). Se agrupa por día, semana (lunes a domingo),
mes o trimestre, y se compara contra:
  - "anterior": el período inmediatamente previo de igual duración (si el período son meses
    completos, los meses completos anteriores);
  - "anio_anterior": el mismo período un año antes (por semanas se desplaza 52 semanas para
    que coincidan los días de la semana);
  - "ninguno".
La serie comparada se alinea por posición: el bucket i del período actual con el bucket i
de la comparación.
"""
from __future__ import annotations

import calendar
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

from .models import ElementoRobado, Evento

MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
AGRUPACIONES = ("dia", "semana", "mes", "trimestre")
COMPARACIONES = ("anterior", "anio_anterior", "ninguno")
MAX_BUCKETS = 400


class ParametroInvalido(ValueError):
    pass


@dataclass
class Bucket:
    inicio: date
    fin: date
    etiqueta: str


# ---------------------------------------------------------------- fechas

def _fin_de_mes(d: date) -> date:
    return d.replace(day=calendar.monthrange(d.year, d.month)[1])


def _sumar_meses(d: date, meses: int) -> date:
    total = d.year * 12 + (d.month - 1) + meses
    anio, mes = divmod(total, 12)
    dia = min(d.day, calendar.monthrange(anio, mes + 1)[1])
    return date(anio, mes + 1, dia)


def _es_meses_completos(desde: date, hasta: date) -> bool:
    return desde.day == 1 and hasta == _fin_de_mes(hasta)


def _meses_en(desde: date, hasta: date) -> int:
    return (hasta.year - desde.year) * 12 + hasta.month - desde.month + 1


def agrupacion_automatica(desde: date, hasta: date) -> str:
    dias = (hasta - desde).days + 1
    if dias <= 31:
        return "dia"
    if dias <= 120:
        return "semana"
    if dias <= 900:
        return "mes"
    return "trimestre"


def periodo_comparacion(desde: date, hasta: date, tipo: str, agrupacion: str) -> tuple[date, date] | None:
    if tipo == "ninguno":
        return None
    if tipo == "anio_anterior":
        if agrupacion == "semana":
            return desde - timedelta(weeks=52), hasta - timedelta(weeks=52)
        fin = _sumar_meses(hasta, -12)
        if _es_meses_completos(desde, hasta):
            fin = _fin_de_mes(fin)  # p. ej. feb 2028 (29 días) contra feb 2027 (28)
        return _sumar_meses(desde, -12), fin
    # anterior
    dias = (hasta - desde).days + 1
    if agrupacion == "semana":
        # Se desplaza en semanas completas para que cada semana se compare lunes con lunes
        desplazamiento = timedelta(weeks=-(-dias // 7))
        return desde - desplazamiento, hasta - desplazamiento
    if desde.day == 1:
        # Meses completos o "a la fecha" (mes, trimestre o año en curso): mismos días del bloque previo.
        # 1–5 dic se compara con 1–5 nov; oct–dic con jul–sep.
        n = _meses_en(desde, hasta)
        inicio = _sumar_meses(desde, -n)
        fin = desde - timedelta(days=1) if _es_meses_completos(desde, hasta) else _sumar_meses(hasta, -n)
        return inicio, fin
    return desde - timedelta(days=dias), desde - timedelta(days=1)


def buckets(desde: date, hasta: date, agrupacion: str) -> list[Bucket]:
    lista: list[Bucket] = []
    if agrupacion == "dia":
        d = desde
        while d <= hasta:
            lista.append(Bucket(d, d, f"{d.day} {MESES[d.month - 1]}"))
            d += timedelta(days=1)
    elif agrupacion == "semana":
        d = desde - timedelta(days=desde.weekday())
        while d <= hasta:
            fin = d + timedelta(days=6)
            semana = d.isocalendar()[1]
            lista.append(Bucket(max(d, desde), min(fin, hasta), f"S{semana} · {d.day} {MESES[d.month - 1]}"))
            d = fin + timedelta(days=1)
    elif agrupacion == "mes":
        d = desde.replace(day=1)
        while d <= hasta:
            fin = _fin_de_mes(d)
            lista.append(Bucket(max(d, desde), min(fin, hasta), f"{MESES[d.month - 1]} {d.year}"))
            d = fin + timedelta(days=1)
    elif agrupacion == "trimestre":
        d = date(desde.year, 3 * ((desde.month - 1) // 3) + 1, 1)
        while d <= hasta:
            fin = _fin_de_mes(_sumar_meses(d, 2))
            lista.append(Bucket(max(d, desde), min(fin, hasta), f"T{(d.month - 1) // 3 + 1} {d.year}"))
            d = fin + timedelta(days=1)
    else:
        raise ParametroInvalido(f"Agrupación no válida: {agrupacion}")
    if len(lista) > MAX_BUCKETS:
        raise ParametroInvalido("El período es demasiado largo para esa agrupación. Usa una agrupación mayor.")
    return lista


# ---------------------------------------------------------------- datos

def _filtrar(qs, filtros: dict):
    if filtros.get("inversor"):
        qs = qs.filter(granja__inversor=filtros["inversor"])
    if filtros.get("portafolio"):
        qs = qs.filter(granja__portafolio=filtros["portafolio"])
    if filtros.get("granja"):
        qs = qs.filter(granja_id=filtros["granja"])
    if filtros.get("tipo"):
        qs = qs.filter(elementos__tipo=filtros["tipo"]).distinct()
    if filtros.get("vigilante") in ("si", "no"):
        qs = qs.filter(habia_vigilante=filtros["vigilante"] == "si")
    if filtros.get("etapa") in Evento.Etapa.values:
        qs = qs.filter(etapa_granja=filtros["etapa"])
    return qs


def _valor(evento, tipo: str = "") -> int:
    """Valor del robo. Si se filtra por tipo de elemento, solo cuenta ese tipo."""
    return sum(int(el.valor_estimado or 0) for el in evento.elementos.all() if not tipo or el.tipo == tipo)


def _resumen(eventos: list, tipo: str) -> dict:
    valor = sum(_valor(e, tipo) for e in eventos)
    con = sum(1 for e in eventos if e.habia_vigilante)
    construccion = [e for e in eventos if e.asume_solenium]
    return {
        "robos": len(eventos),
        "valor": valor,
        # Solo los robos en minigranjas en construcción son pérdida de Solenium
        "valor_solenium": sum(_valor(e, tipo) for e in construccion),
        "robos_construccion": len(construccion),
        "robos_operativa": len(eventos) - len(construccion),
        "costo_promedio": round(valor / len(eventos)) if eventos else 0,
        "granjas_afectadas": len({e.granja_id for e in eventos}),
        "con_vigilante": con,
        "sin_vigilante": len(eventos) - con,
    }


def _serie(eventos: list, lista: list[Bucket], tipo: str) -> list[dict]:
    filas = [{"robos": 0, "valor": 0} for _ in lista]
    # Los buckets son contiguos y ordenados: se ubica cada evento por búsqueda lineal acotada
    for e in eventos:
        for i, b in enumerate(lista):
            if b.inicio <= e.fecha <= b.fin:
                filas[i]["robos"] += 1
                filas[i]["valor"] += _valor(e, tipo)
                break
    return filas


def _agrupar(eventos: list, clave, tipo: str) -> dict:
    datos = defaultdict(lambda: {"robos": 0, "valor": 0})
    for e in eventos:
        k = clave(e)
        datos[k]["robos"] += 1
        datos[k]["valor"] += _valor(e, tipo)
    return datos


def _desglose(actual: list, comparado: list, clave, nombre, tipo: str, limite: int | None = None) -> list[dict]:
    a, c = _agrupar(actual, clave, tipo), _agrupar(comparado, clave, tipo)
    filas = []
    for k in set(a) | set(c):
        filas.append({
            "clave": k,
            **nombre(k),
            "robos": a[k]["robos"] if k in a else 0,
            "valor": a[k]["valor"] if k in a else 0,
            "robos_comp": c[k]["robos"] if k in c else 0,
            "valor_comp": c[k]["valor"] if k in c else 0,
        })
    filas.sort(key=lambda f: (-f["valor"], -f["robos"], -f["valor_comp"]))
    return filas[:limite] if limite else filas


def analisis(desde: date, hasta: date, agrupacion: str = "auto", comparar: str = "anterior",
             filtros: dict | None = None) -> dict:
    filtros = filtros or {}
    if hasta < desde:
        raise ParametroInvalido("La fecha final es anterior a la inicial.")
    if agrupacion == "auto":
        agrupacion = agrupacion_automatica(desde, hasta)
    if agrupacion not in AGRUPACIONES:
        raise ParametroInvalido(f"Agrupación no válida: {agrupacion}")
    if comparar not in COMPARACIONES:
        raise ParametroInvalido(f"Comparación no válida: {comparar}")
    tipo = filtros.get("tipo", "")

    lista = buckets(desde, hasta, agrupacion)
    rango_comp = periodo_comparacion(desde, hasta, comparar, agrupacion)
    lista_comp = buckets(*rango_comp, agrupacion) if rango_comp else []

    base = _filtrar(Evento.objects.select_related("granja").prefetch_related("elementos"), filtros)
    actual = list(base.filter(fecha__gte=desde, fecha__lte=hasta))
    comparado = list(base.filter(fecha__gte=rango_comp[0], fecha__lte=rango_comp[1])) if rango_comp else []

    serie_a = _serie(actual, lista, tipo)
    serie_c = _serie(comparado, lista_comp, tipo) if rango_comp else []
    serie = []
    for i, b in enumerate(lista):
        fila = {"etiqueta": b.etiqueta, "inicio": b.inicio, "fin": b.fin, **serie_a[i]}
        if i < len(lista_comp):
            fila.update({
                "etiqueta_comp": lista_comp[i].etiqueta,
                "inicio_comp": lista_comp[i].inicio,
                "fin_comp": lista_comp[i].fin,
                "robos_comp": serie_c[i]["robos"],
                "valor_comp": serie_c[i]["valor"],
            })
        serie.append(fila)

    # Elementos: valor y cantidad por tipo (respetando el filtro de tipo)
    def elementos_por_tipo(eventos):
        datos = defaultdict(lambda: {"valor": 0, "robos": set()})
        for e in eventos:
            for el in e.elementos.all():
                if tipo and el.tipo != tipo:
                    continue
                datos[el.tipo]["valor"] += int(el.valor_estimado or 0)
                datos[el.tipo]["robos"].add(e.id)
        return datos

    ea, ec = elementos_por_tipo(actual), elementos_por_tipo(comparado)
    textos = dict(ElementoRobado.Tipo.choices)
    por_tipo = sorted(
        (
            {
                "tipo": t, "texto": textos.get(t, t),
                "valor": ea[t]["valor"] if t in ea else 0, "robos": len(ea[t]["robos"]) if t in ea else 0,
                "valor_comp": ec[t]["valor"] if t in ec else 0, "robos_comp": len(ec[t]["robos"]) if t in ec else 0,
            }
            for t in set(ea) | set(ec)
        ),
        key=lambda f: -f["valor"],
    )

    dia_semana = [0] * 7  # lunes..domingo
    for e in actual:
        dia_semana[e.fecha.weekday()] += 1

    granjas = {e.granja_id: e.granja for e in actual + comparado}
    ultimo = _filtrar(Evento.objects.all(), filtros).order_by("-fecha").values_list("fecha", flat=True).first()

    return {
        "periodo": {"desde": desde, "hasta": hasta, "dias": (hasta - desde).days + 1},
        "comparacion": (
            {"tipo": comparar, "desde": rango_comp[0], "hasta": rango_comp[1]} if rango_comp else None
        ),
        "agrupacion": agrupacion,
        "kpis": {
            "actual": _resumen(actual, tipo),
            "comparacion": _resumen(comparado, tipo) if rango_comp else None,
        },
        "ultimo_robo": ultimo,
        "dias_sin_robo": (date.today() - ultimo).days if ultimo else None,
        "serie": serie,
        "por_granja": _desglose(
            actual, comparado, lambda e: e.granja_id,
            lambda k: {"nombre": granjas[k].nombre, "inversor": granjas[k].inversor}, tipo, limite=15,
        ),
        "por_inversor": _desglose(
            actual, comparado, lambda e: e.granja.inversor or "Sin inversor",
            lambda k: {"nombre": k}, tipo,
        ),
        "por_tipo": por_tipo,
        "por_etapa": _desglose(
            actual, comparado, lambda e: e.etapa_granja,
            lambda k: {"nombre": dict(Evento.Etapa.choices).get(k, k)}, tipo,
        ),
        "por_dia_semana": dia_semana,
    }
