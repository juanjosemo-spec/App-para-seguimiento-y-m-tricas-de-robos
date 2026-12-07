"""Cliente de la API de Solarverse: GET /project_management/v2/

El token vive solo en el servidor (variable SOLARVERSE_TOKEN). El navegador nunca lo ve.

Forma de la respuesta real (verificada):
    {"message": null | "texto", "results": [ {proyecto}, ... ], "count": 123,
     "next": "...?page=2", "previous": null, "page_size": 100}
La documentación muestra los proyectos anidados en listas y objetos {message, results};
`_aplanar` acepta ambas formas sin importar la profundidad.
Si el usuario del token no tiene proyectos asignados, llega results vacío y
message = "Sin proyectos asociados al usuario en sesión". Cada proyecto trae, entre otros:
    id, name, base_name, city, department, address, lat, lon, plant_code,
    is_minifarm, investors[{id, name, code}], grid_operator{...}, portfolio{id, name}
"""
from __future__ import annotations

import logging
import re

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

PARAMS_PERMITIDOS = {
    "direction", "filters", "grid_operator_id", "investor_id", "order", "order_by",
    "page", "page_size", "portfolio_empty", "portfolio_id", "q", "q_fields",
}

# "Minigranja 0095 - La Jagua de Ibirico Norte" -> "La Jagua de Ibirico Norte"
# También cubre "MiniGranja 0033 -", "Minigraja 0108 -", "Minigranja - X" y "Minigranja Bachué".
PREFIJO_MINIGRANJA = re.compile(r"^\s*mini\s*gran?ja\b\s*\d*\s*[-–—:]?\s*", re.IGNORECASE)
# Proyectos aún sin nombre comercial: "COLCEST27P3_SAN-MARTIN_NORTE" -> "San Martin Norte 3"
NOMBRE_CODIGO = re.compile(r"^[A-Z]{6}T\d+P(\d+)_(.+)$")


class SolarverseError(Exception):
    pass


def _config():
    return settings.SOLARVERSE


def configurado() -> bool:
    return bool(_config()["TOKEN"])


def _get(path: str, params: dict | None = None) -> dict | list:
    cfg = _config()
    if not cfg["TOKEN"]:
        raise SolarverseError("Falta SOLARVERSE_TOKEN en el archivo .env del backend.")
    url = f"{cfg['BASE_URL']}/{path.strip('/')}/"
    limpios = {k: v for k, v in (params or {}).items() if k in PARAMS_PERMITIDOS and v not in (None, "")}
    try:
        resp = requests.get(
            url,
            params=limpios,
            headers={"Authorization": f"Token {cfg['TOKEN']}", "Accept": "application/json"},
            timeout=cfg["TIMEOUT"],
        )
    except requests.RequestException as exc:
        raise SolarverseError(f"No se pudo conectar con Solarverse: {exc}") from exc
    if resp.status_code in (401, 403):
        raise SolarverseError("Solarverse rechazó el token (401/403). Revisa SOLARVERSE_TOKEN.")
    if resp.status_code == 400:
        raise SolarverseError(f"Parámetro inválido para Solarverse: {resp.text[:300]}")
    if not resp.ok:
        raise SolarverseError(f"Solarverse respondió {resp.status_code}: {resp.text[:300]}")
    try:
        return resp.json()
    except ValueError as exc:
        raise SolarverseError("Solarverse no devolvió JSON.") from exc


def _es_proyecto(obj) -> bool:
    return isinstance(obj, dict) and "id" in obj and "name" in obj


def _aplanar(obj) -> list[dict]:
    """Extrae los proyectos de listas anidadas y de envoltorios {message, results}."""
    if _es_proyecto(obj):
        return [obj]
    if isinstance(obj, list):
        return [p for item in obj for p in _aplanar(item)]
    if isinstance(obj, dict) and isinstance(obj.get("results"), list):
        return _aplanar(obj["results"])
    return []


def _extraer_lista(data) -> tuple[list[dict], bool]:
    """Devuelve (proyectos, hay_mas_paginas)."""
    proyectos = _aplanar(data)
    hay_mas = isinstance(data, dict) and bool(data.get("next"))
    return proyectos, hay_mas


def listar_proyectos(**params) -> dict:
    """Una página de proyectos, tal como la devuelve Solarverse (para diagnóstico)."""
    return _get("project_management/v2", params)


def listar_minigranjas(**params) -> list[dict]:
    """Todas las páginas, solo proyectos marcados como minigranja (is_minifarm)."""
    cfg = _config()
    params.setdefault("page_size", cfg["PAGE_SIZE"])
    for clave, ajuste in (("portfolio_id", "PORTFOLIO_ID"), ("investor_id", "INVESTOR_ID"), ("filters", "FILTERS")):
        if cfg.get(ajuste):
            params.setdefault(clave, cfg[ajuste])

    todos, vistos, pagina = [], set(), 1
    while True:
        data = _get("project_management/v2", {**params, "page": pagina})
        proyectos, hay_mas = _extraer_lista(data)
        if pagina == 1 and not proyectos:
            # Ej.: "Sin proyectos asociados al usuario en sesión" cuando el token no tiene proyectos asignados
            mensaje = data.get("message") if isinstance(data, dict) else None
            raise SolarverseError(
                f"Solarverse no devolvió proyectos{': ' + mensaje if mensaje else ''}. "
                "Revisa que el usuario del token tenga las minigranjas asignadas."
            )
        for p in proyectos:
            if p["id"] in vistos:
                continue
            vistos.add(p["id"])
            # Si el campo no viene se conserva el proyecto; si viene en false se descarta
            if p.get("is_minifarm") is False and cfg.get("SOLO_MINIGRANJAS", True):
                continue
            todos.append(p)
        if not hay_mas or not proyectos or pagina >= 500:
            break
        pagina += 1
    return todos


def nombre_corto(nombre: str) -> str:
    nombre = " ".join((nombre or "").split())
    codigo = NOMBRE_CODIGO.match(nombre)
    if codigo:
        numero, resto = codigo.groups()
        texto = re.sub(r"[-_]+", " ", resto).title()
        return texto if int(numero) == 1 else f"{texto} {int(numero)}"
    return PREFIJO_MINIGRANJA.sub("", nombre).strip() or nombre


def _nombres(lista) -> str:
    """Nombres de inversores. Hoy la API envía solo IDs ([72, 73]); si algún día envía
    objetos {id, name}, se usan los nombres."""
    if not isinstance(lista, list):
        return ""
    return ", ".join(sorted({str(i.get("name", "")).strip() for i in lista if isinstance(i, dict) and i.get("name")}))


def _ids(lista) -> list:
    if not isinstance(lista, list):
        return []
    return [i.get("id") if isinstance(i, dict) else i for i in lista if i is not None]


def _num(valor):
    try:
        return None if valor in (None, "") else float(valor)
    except (TypeError, ValueError):
        return None


def normalizar_proyecto(p: dict) -> dict:
    portafolio = p.get("portfolio") if isinstance(p.get("portfolio"), dict) else {}
    operador = p.get("grid_operator") if isinstance(p.get("grid_operator"), dict) else {}
    return {
        "solarverse_id": str(p.get("id", "")).strip(),
        "nombre": nombre_corto(p.get("name", "")),
        "nombre_solarverse": (p.get("name") or "").strip(),
        "inversor": _nombres(p.get("investors")),
        "inversores_ids": _ids(p.get("investors")),
        "estado_codigo": str(p.get("state", "")),
        "estado_proyecto": (p.get("state_description") or "").strip(),
        "fase_ejecucion": (p.get("execution_phase_description") or "").strip(),
        "municipio": (p.get("city") or "").strip(),
        "departamento": (p.get("department") or "").strip(),
        "direccion": (p.get("address") or "").strip(),
        "codigo_planta": (p.get("plant_code") or "").strip(),
        "latitud": _num(p.get("lat")),
        "longitud": _num(p.get("lon")),
        "portafolio": (portafolio.get("name") or "").strip(),
        "operador_red": (operador.get("name") or "").strip(),
    }
