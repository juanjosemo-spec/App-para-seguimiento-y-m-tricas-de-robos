"""Carga la lista inicial de minigranjas (inversor, nombre).

Sirve mientras no haya token de Solarverse, o como base que luego
`sincronizar_solarverse` enlaza con los proyectos reales por nombre.
Es idempotente: no duplica granjas ya existentes.
"""
from django.contrib.auth.models import Group
from django.conf import settings
from django.core.management.base import BaseCommand

from robos.models import Granja

GRANJAS = [
    ("Sol De la Sierra", "El Paseo"),
    ("Sol De la Sierra", "Girón Occidente"),
    ("Sol De la Sierra", "Girón Sur 1"),
    ("Sol De la Sierra", "Girón Sur 2"),
    ("Sol De la Sierra", "Confines Occidente 1"),
    ("Sol De la Sierra", "Confines Occidente 2"),
    ("Biofermil", "Villa Sol 1"),
    ("KLIMA", "Galapa 1"),
    ("SIA", "Galapa 1"),
    ("CFM", "San Martin Norte 1"),
    ("CFM", "San Martin Norte 2"),
    ("CFM", "Mompox Norte 1"),
    ("CFM", "Mompox Norte 2"),
    ("CFM", "Magangue Occidente 1"),
    ("CFM", "Magangue Occidente 2"),
    ("CFM", "Magangue Occidente 3"),
    ("CFM", "Tamalameque 1 (ORIENTE)"),
    ("CFM", "Tamalameque 2"),
    ("CFM", "Tamalameque 3"),
    ("CFM", "Santo Tomás Sur 2"),
    ("CFM", "Santo Tomás Sur 1"),
    ("CFM", "Santo Tomás Sur 3"),
    ("CFM", "Gamarra Norte 1"),
    ("CFM", "Gamarra Norte 2"),
    ("CFM", "Gamarra Norte 3"),
    ("CFM", "Villanueva"),
    ("CFM", "Urumita"),
    ("CFM", "Sabana Larga Occidente/Piojo Sur"),
    ("CFM", "Molino Occidente 1"),
    ("CFM", "Molino Occidente 2"),
    ("CFM", "Molino Occidente 3"),
    ("Skandia", "Coddazi"),
    ("Skandia", "Agustin Codazzi 2"),
    ("Skandia", "Curuamani 1"),
    ("Skandia", "Curuamani 2"),
    ("Skandia", "Curumani 3"),
    ("Skandia", "Chiriguana 4"),
    ("Skandia", "Chiriguana 2"),
    ("Skandia", "Giron 1 (Oriente)"),
    ("Skandia", "Giron 2 (Oriente)"),
    ("Skandia", "San Juan del cesar 1"),
    ("Skandia", "San Juan del cesar 2"),
    ("Skandia", "San Juan del cesar 3"),
    ("KLIMA (Debe estar a nombre del PA)", "Sabana de Torres"),
    ("COX", "Chima 1"),
    ("COX", "Chima 2"),
    ("COX", "Chiriguana"),
    ("COX", "Galeras"),
    ("COX", "Monterrubio"),
    ("COX", "Chinu Sur 4"),
    ("COX", "El Paso Norte"),
    ("COX", "Chinú Sur 1"),
    ("COX", "Chinu Sur 3"),
    ("COX", "Chinu Sur 5"),
    ("Bancolombia Renting", "San Luis del Since 1"),
    ("Bancolombia Renting", "San Luis del Sincé 2"),
    ("Bancolombia Renting", "San Luis del Sincé 3"),
    ("Proeléctrica", "El Roble"),
    ("GreenYellow", "Ladrillera del Meta"),
    ("PA Sol de la Sierra", "Copey Occidente 1"),
    ("PA Sol de la Sierra", "El Joropo"),
    ("PA Sol de la Sierra", "Valencia Oriente 2"),
    ("PA Sol de la Sierra", "San Diego Sur"),
    ("PA Serranía de Perijá", "La Cacica"),
    ("PA Serranía de Perijá", "Molina / Las Piloneras"),
    ("PA Farallones Energea", "Merecumbe"),
    ("Bancolombia Renting", "Heliconia 1"),
    ("Bancolombia Renting", "Heliconia 2"),
    ("Bancolombia Renting", "Heliconia 3"),
]


class Command(BaseCommand):
    help = "Carga las minigranjas iniciales y crea el grupo de Editores."

    def handle(self, *args, **options):
        Group.objects.get_or_create(name=settings.GRUPO_EDITORES)
        creadas = 0
        for inversor, nombre in GRANJAS:
            _, nueva = Granja.objects.get_or_create(inversor=inversor.strip(), nombre=" ".join(nombre.split()))
            creadas += int(nueva)
        self.stdout.write(self.style.SUCCESS(
            f"{creadas} granjas nuevas, {len(GRANJAS) - creadas} ya existían. Grupo '{settings.GRUPO_EDITORES}' listo."
        ))
