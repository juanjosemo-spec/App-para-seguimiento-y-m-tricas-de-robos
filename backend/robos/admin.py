from django.contrib import admin

from .models import Bitacora, ElementoRobado, Evento, Granja


@admin.register(Granja)
class GranjaAdmin(admin.ModelAdmin):
    list_display = ("nombre", "inversor", "codigo_planta", "municipio", "departamento", "tiene_vigilante",
                    "costo_vigilancia_mensual", "fecha_retiro_vigilancia", "solarverse_id", "activa")
    list_filter = ("inversor", "departamento", "tiene_vigilante", "activa")
    search_fields = ("nombre", "nombre_solarverse", "inversor", "municipio", "codigo_planta", "solarverse_id")


class ElementoInline(admin.TabularInline):
    model = ElementoRobado
    extra = 0


@admin.register(Evento)
class EventoAdmin(admin.ModelAdmin):
    list_display = ("id", "fecha", "granja", "etapa_granja", "habia_vigilante", "responsable")
    list_filter = ("etapa_granja", "habia_vigilante", "granja__inversor")
    search_fields = ("granja__nombre", "descripcion", "responsable", "notas")
    date_hierarchy = "fecha"
    inlines = [ElementoInline]


@admin.register(Bitacora)
class BitacoraAdmin(admin.ModelAdmin):
    list_display = ("fecha", "usuario", "accion", "entidad", "entidad_id", "resumen")
    list_filter = ("accion", "entidad")
    readonly_fields = [f.name for f in Bitacora._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
