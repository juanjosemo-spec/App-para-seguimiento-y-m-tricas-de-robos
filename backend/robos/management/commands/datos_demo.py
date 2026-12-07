"""Carga o borra robos de demostración para explorar el Dashboard.

    python manage.py datos_demo            # crea ~180 robos entre ene-2025 y hoy, marcados [DEMO]
    python manage.py datos_demo --borrar   # elimina todos los robos marcados [DEMO]

Los robos de demostración no pasan por la bitácora y se identifican por la marca [DEMO]
en la descripción. No usar en producción.
"""
import random
from datetime import date, timedelta

from django.core.management.base import BaseCommand
from django.db import transaction

from robos.models import ElementoRobado, Evento, Granja

MARCA = "[DEMO]"

ELEMENTOS = [
    # tipo, descripción, unidad, cantidad (min, max), valor unitario (min, max)
    ("cable", "Cable de cobre 4 AWG", "m", (40, 400), (9_000, 16_000)),
    ("paneles", "Módulo 550 Wp", "und", (2, 24), (450_000, 650_000)),
    ("inversores", "Inversor string 100 kW", "und", (1, 1), (18_000_000, 32_000_000)),
    ("estructura", "Perfilería de aluminio", "kg", (20, 200), (14_000, 22_000)),
    ("otro", "Herramienta y candados", "und", (1, 6), (80_000, 400_000)),
]
PESOS_TIPO = [55, 20, 4, 14, 7]


class Command(BaseCommand):
    help = "Crea o borra robos de demostración marcados [DEMO]."

    def add_arguments(self, parser):
        parser.add_argument("--borrar", action="store_true")
        parser.add_argument("--desde", default="2025-01-01")
        parser.add_argument("--cantidad", type=int, default=180)

    @transaction.atomic
    def handle(self, *args, **options):
        if options["borrar"]:
            n, _ = Evento.objects.filter(descripcion__startswith=MARCA).delete()
            self.stdout.write(self.style.SUCCESS(f"Eliminados {n} registros de demostración (robos y elementos)."))
            return

        rnd = random.Random(2026)
        granjas = list(Granja.objects.filter(activa=True))
        if not granjas:
            self.stderr.write("No hay granjas. Ejecuta cargar_granjas primero.")
            return
        # Algunas granjas concentran más robos, como pasa en la realidad
        calientes = rnd.sample(granjas, k=min(8, len(granjas)))
        desde = date.fromisoformat(options["desde"])
        dias = (date.today() - desde).days

        for _ in range(options["cantidad"]):
            # Más robos en la parte final del período y en fines de semana
            offset = int(dias * (rnd.random() ** 0.8))
            fecha = desde + timedelta(days=offset)
            if fecha.weekday() < 4 and rnd.random() < 0.35:
                fecha += timedelta(days=(4 - fecha.weekday()))
            fecha = min(fecha, date.today())
            granja = rnd.choice(calientes) if rnd.random() < 0.55 else rnd.choice(granjas)
            evento = Evento.objects.create(
                granja=granja,
                fecha=fecha,
                habia_vigilante=granja.tiene_vigilante or rnd.random() < 0.3,
                etapa_granja=Evento.Etapa.CONSTRUCCION if rnd.random() < 0.6 else Evento.Etapa.OPERATIVA,
                descripcion=f"{MARCA} Robo de prueba generado automáticamente",
                responsable=rnd.choice(["", "Operación Cesar", "Operación Costa", "Seguridad"]),
            )
            for _ in range(rnd.choice([1, 1, 1, 2, 2, 3])):
                tipo, desc, unidad, (cmin, cmax), (vmin, vmax) = rnd.choices(ELEMENTOS, weights=PESOS_TIPO)[0]
                cantidad = rnd.randint(cmin, cmax)
                ElementoRobado.objects.create(
                    evento=evento, tipo=tipo, descripcion=desc, unidad=unidad, cantidad=cantidad,
                    valor_estimado=round(cantidad * rnd.randint(vmin, vmax), -3),
                )
        self.stdout.write(self.style.SUCCESS(
            f"Creados {options['cantidad']} robos [DEMO] desde {desde}. Bórralos con: manage.py datos_demo --borrar"
        ))
