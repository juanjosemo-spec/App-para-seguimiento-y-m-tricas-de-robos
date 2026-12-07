from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Sum


class Granja(models.Model):
    """Minigranja. Los datos base vienen de Solarverse; la vigilancia se gestiona aquí."""

    solarverse_id = models.CharField(max_length=64, unique=True, null=True, blank=True)
    nombre = models.CharField(max_length=200)
    inversor = models.CharField(max_length=200, blank=True)
    municipio = models.CharField(max_length=120, blank=True)
    departamento = models.CharField(max_length=120, blank=True)
    direccion = models.CharField(max_length=255, blank=True)
    codigo_planta = models.CharField(max_length=40, blank=True)
    latitud = models.FloatField(null=True, blank=True)
    longitud = models.FloatField(null=True, blank=True)
    portafolio = models.CharField(max_length=120, blank=True)
    operador_red = models.CharField(max_length=120, blank=True)
    nombre_solarverse = models.CharField(max_length=255, blank=True)
    inversores_ids = models.JSONField(default=list, blank=True, help_text="IDs de inversores en Solarverse")
    estado_proyecto = models.CharField(max_length=80, blank=True, help_text="Construcción, Operación y Mantenimiento…")
    fase_ejecucion = models.CharField(max_length=80, blank=True, help_text="Obra Civil, Comisionamiento, Operación…")

    tiene_vigilante = models.BooleanField(default=False)
    cantidad_vigilantes = models.PositiveSmallIntegerField(default=0)
    costo_vigilancia_mensual = models.DecimalField(max_digits=14, decimal_places=0, default=0)
    fecha_retiro_vigilancia = models.DateField(
        null=True, blank=True,
        help_text="Fecha en que se retiró la vigilancia. Sirve para comparar robos antes y después.",
    )

    activa = models.BooleanField(default=True)
    notas = models.TextField(blank=True)

    datos_solarverse = models.JSONField(default=dict, blank=True)
    sincronizado_en = models.DateTimeField(null=True, blank=True)

    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["inversor", "nombre"]
        constraints = [
            models.UniqueConstraint(fields=["inversor", "nombre"], name="granja_inversor_nombre_unica"),
        ]

    def __str__(self):
        return f"{self.nombre} ({self.inversor})" if self.inversor else self.nombre


class Evento(models.Model):
    class Etapa(models.TextChoices):
        CONSTRUCCION = "construccion", "En construcción"
        OPERATIVA = "operativa", "Operativa"

    granja = models.ForeignKey(Granja, on_delete=models.PROTECT, related_name="eventos")
    etapa_granja = models.CharField(
        "etapa de la granja", max_length=20, choices=Etapa.choices,
        help_text="Etapa de la minigranja el día del robo.",
    )
    fecha = models.DateField()
    hora_aproximada = models.TimeField(null=True, blank=True)
    habia_vigilante = models.BooleanField(default=False)
    descripcion = models.TextField(blank=True)

    responsable = models.CharField(max_length=120, blank=True)
    notas = models.TextField(blank=True)
    evidencia_url = models.URLField(blank=True, help_text="Enlace a la carpeta de Drive con fotos y documentos")

    creado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-fecha", "-id"]
        indexes = [models.Index(fields=["fecha"])]

    def __str__(self):
        return f"Robo {self.id} · {self.granja} · {self.fecha}"

    @property
    def asume_solenium(self):
        return self.etapa_granja == self.Etapa.CONSTRUCCION

    @property
    def valor_total(self):
        total = self.elementos.aggregate(t=Sum("valor_estimado"))["t"]
        return total or Decimal("0")


class ElementoRobado(models.Model):
    class Tipo(models.TextChoices):
        CABLE = "cable", "Cable"
        PANELES = "paneles", "Paneles"
        INVERSORES = "inversores", "Inversores"
        ESTRUCTURA = "estructura", "Estructura"
        OTRO = "otro", "Otro"

    evento = models.ForeignKey(Evento, on_delete=models.CASCADE, related_name="elementos")
    tipo = models.CharField(max_length=20, choices=Tipo.choices)
    descripcion = models.CharField(max_length=200, blank=True)
    cantidad = models.DecimalField(max_digits=12, decimal_places=2, default=1)
    unidad = models.CharField(max_length=20, blank=True, help_text="m, und, kg...")
    valor_estimado = models.DecimalField(max_digits=14, decimal_places=0, default=0)

    def __str__(self):
        return f"{self.get_tipo_display()} x {self.cantidad}"


class Bitacora(models.Model):
    fecha = models.DateTimeField(auto_now_add=True)
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    accion = models.CharField(max_length=20)  # crear, editar, eliminar, sincronizar
    entidad = models.CharField(max_length=40)  # evento, granja
    entidad_id = models.CharField(max_length=64, blank=True)
    resumen = models.CharField(max_length=255, blank=True)
    cambios = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-fecha"]
        verbose_name_plural = "Bitácora"

    def __str__(self):
        return f"{self.fecha:%Y-%m-%d %H:%M} {self.accion} {self.entidad} {self.entidad_id}"
