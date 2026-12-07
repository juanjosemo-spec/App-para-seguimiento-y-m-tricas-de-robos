"""Sincroniza las minigranjas con Solarverse.

Uso:
    python manage.py sincronizar_solarverse --muestra   # un proyecto crudo y cómo se interpreta
    python manage.py sincronizar_solarverse --simular   # qué granja local se enlazaría con cada proyecto (no guarda)
    python manage.py sincronizar_solarverse             # sincroniza

Se puede programar (Programador de tareas de Windows o cron) para correr cada noche.
"""
import json

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from robos import services, solarverse
from robos.models import Granja


class Command(BaseCommand):
    help = "Trae las minigranjas de Solarverse y actualiza las granjas locales."

    def add_arguments(self, parser):
        parser.add_argument("--muestra", action="store_true", help="Muestra el primer proyecto sin guardar nada.")
        parser.add_argument("--simular", action="store_true", help="Muestra el emparejamiento sin guardar nada.")

    def handle(self, *args, **options):
        try:
            if options["muestra"]:
                return self._muestra()
            if options["simular"]:
                return self._simular()
            resultado = services.sincronizar_granjas()
        except solarverse.SolarverseError as exc:
            raise CommandError(str(exc))

        self.stdout.write(self.style.SUCCESS(
            f"{resultado['proyectos_recibidos']} proyectos · {resultado['creadas']} nuevas · "
            f"{resultado['actualizadas']} actualizadas ({resultado['enlazadas_por_nombre']} enlazadas por nombre)"
        ))
        for clave, titulo in (("conflictos", "Conflictos de nombre"), ("omitidas", "Omitidas"),
                              ("no_creadas_por_estado", "No creadas por su estado"),
                              ("sin_enlazar", "Granjas locales sin enlazar")):
            if resultado[clave]:
                self.stdout.write(self.style.WARNING(f"\n{titulo} ({len(resultado[clave])}):"))
                for nombre in resultado[clave]:
                    self.stdout.write(f"  {nombre}")

    def _muestra(self):
        data = solarverse.listar_proyectos(page=1, page_size=1)
        proyectos, _ = solarverse._extraer_lista(data)
        self.stdout.write(f"count: {data.get('count') if isinstance(data, dict) else 'n/d'}")
        if not proyectos:
            self.stdout.write(json.dumps(data, indent=2, ensure_ascii=False, default=str)[:4000])
            self.stdout.write(self.style.ERROR("No se encontraron proyectos en la respuesta."))
            return
        self.stdout.write(json.dumps(proyectos[0], indent=2, ensure_ascii=False, default=str)[:6000])
        self.stdout.write(self.style.SUCCESS("\nInterpretado:"))
        self.stdout.write(json.dumps(solarverse.normalizar_proyecto(proyectos[0]), indent=2, ensure_ascii=False))

    def _simular(self):
        proyectos = [solarverse.normalizar_proyecto(p) for p in solarverse.listar_minigranjas()]
        enlazadas = set(Granja.objects.exclude(solarverse_id__isnull=True).values_list("solarverse_id", flat=True))
        pendientes = [d for d in proyectos if d["solarverse_id"] not in enlazadas]
        locales = list(Granja.objects.filter(solarverse_id__isnull=True))
        asignados = services._emparejar(pendientes, locales)

        self.stdout.write(f"{len(proyectos)} minigranjas en Solarverse, {len(proyectos) - len(pendientes)} ya enlazadas.\n")
        self.stdout.write(self.style.SUCCESS("Se enlazarían por nombre:"))
        for d in pendientes:
            g = asignados.get(d["solarverse_id"])
            if g:
                self.stdout.write(f"  {g.nombre} ({g.inversor})  <-  {d['nombre_solarverse']} [{d['portafolio']}]")
        excluidos = settings.SOLARVERSE.get("ESTADOS_EXCLUIDOS", [])
        sin_pareja = [d for d in pendientes if d["solarverse_id"] not in asignados]
        self.stdout.write(self.style.WARNING("\nSe crearían como nuevas:"))
        for d in sin_pareja:
            if d["estado_codigo"] not in excluidos:
                self.stdout.write(f"  {d['nombre']}  <- {d['nombre_solarverse']} [{d['portafolio']}] · {d['estado_proyecto']}")
        self.stdout.write(self.style.WARNING("\nNo se crearían por su estado (SOLARVERSE_ESTADOS_EXCLUIDOS):"))
        for d in sin_pareja:
            if d["estado_codigo"] in excluidos:
                self.stdout.write(f"  {d['nombre_solarverse']} · {d['estado_proyecto']}")
        usadas = {g.id for g in asignados.values()}
        self.stdout.write(self.style.WARNING("\nGranjas locales que quedarían sin enlazar:"))
        for g in locales:
            if g.id not in usadas:
                self.stdout.write(f"  {g.nombre} ({g.inversor})")
