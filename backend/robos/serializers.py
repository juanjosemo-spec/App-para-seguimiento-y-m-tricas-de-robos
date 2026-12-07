from datetime import date

from django.db import transaction
from rest_framework import serializers

from .models import Bitacora, ElementoRobado, Evento, Granja


class GranjaSerializer(serializers.ModelSerializer):
    total_robos = serializers.IntegerField(read_only=True, default=0)
    valor_perdido = serializers.DecimalField(max_digits=16, decimal_places=0, read_only=True, default=0)
    ultimo_robo = serializers.DateField(read_only=True, default=None)

    class Meta:
        model = Granja
        fields = [
            "id", "solarverse_id", "nombre", "nombre_solarverse", "inversor", "municipio", "departamento",
            "direccion", "codigo_planta", "latitud", "longitud", "portafolio", "operador_red",
            "estado_proyecto", "fase_ejecucion",
            "tiene_vigilante", "cantidad_vigilantes", "costo_vigilancia_mensual",
            "fecha_retiro_vigilancia", "activa", "notas", "sincronizado_en",
            "total_robos", "valor_perdido", "ultimo_robo",
        ]
        read_only_fields = [
            "nombre_solarverse", "codigo_planta", "latitud", "longitud", "portafolio", "operador_red",
            "estado_proyecto", "fase_ejecucion", "sincronizado_en",
        ]

    def validate_solarverse_id(self, valor):
        # Permite enlazar a mano una granja con su ID de Solarverse; vacío = sin enlazar
        valor = (valor or "").strip()
        return valor or None


class ElementoRobadoSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)

    class Meta:
        model = ElementoRobado
        fields = ["id", "tipo", "descripcion", "cantidad", "unidad", "valor_estimado"]


class EventoSerializer(serializers.ModelSerializer):
    elementos = ElementoRobadoSerializer(many=True)
    granja_nombre = serializers.CharField(source="granja.nombre", read_only=True)
    granja_inversor = serializers.CharField(source="granja.inversor", read_only=True)
    valor_total = serializers.SerializerMethodField()
    creado_por_nombre = serializers.SerializerMethodField()

    class Meta:
        model = Evento
        fields = [
            "id", "granja", "granja_nombre", "granja_inversor", "etapa_granja", "asume_solenium",
            "fecha", "hora_aproximada",
            "habia_vigilante", "descripcion", "responsable", "notas", "evidencia_url",
            "elementos", "valor_total",
            "creado_por_nombre", "creado_en", "actualizado_en",
        ]
        read_only_fields = ["creado_en", "actualizado_en"]
        extra_kwargs = {
            "etapa_granja": {"error_messages": {
                "required": "Indica si la minigranja estaba operativa o en construcción.",
                "blank": "Indica si la minigranja estaba operativa o en construcción.",
            }},
        }

    asume_solenium = serializers.BooleanField(read_only=True)

    def to_representation(self, obj):
        datos = super().to_representation(obj)
        # Quién asume la pérdida es información reservada: solo la ven los administradores
        request = self.context.get("request")
        if not (request and request.user.is_staff):
            datos.pop("asume_solenium", None)
        return datos

    def get_valor_total(self, obj):
        # Usa los elementos ya precargados (prefetch) para no hacer una consulta por fila
        return sum(int(e.valor_estimado or 0) for e in obj.elementos.all())

    def get_creado_por_nombre(self, obj):
        u = obj.creado_por
        return (u.get_full_name() or u.username) if u else ""

    def validate(self, attrs):
        fecha = attrs.get("fecha", getattr(self.instance, "fecha", None))
        if fecha and fecha > date.today():
            raise serializers.ValidationError({"fecha": "La fecha del robo no puede ser futura."})
        elementos = attrs.get("elementos")
        if elementos is not None and len(elementos) == 0:
            raise serializers.ValidationError({"elementos": "Registra al menos un elemento robado."})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        elementos = validated_data.pop("elementos", [])
        evento = Evento.objects.create(**validated_data)
        for e in elementos:
            e.pop("id", None)
            ElementoRobado.objects.create(evento=evento, **e)
        return evento

    @transaction.atomic
    def update(self, instance, validated_data):
        elementos = validated_data.pop("elementos", None)
        for campo, valor in validated_data.items():
            setattr(instance, campo, valor)
        instance.save()
        if elementos is not None:
            conservar = []
            for e in elementos:
                eid = e.pop("id", None)
                if eid and instance.elementos.filter(id=eid).exists():
                    ElementoRobado.objects.filter(id=eid).update(**e)
                    conservar.append(eid)
                else:
                    conservar.append(ElementoRobado.objects.create(evento=instance, **e).id)
            instance.elementos.exclude(id__in=conservar).delete()
        return instance


class BitacoraSerializer(serializers.ModelSerializer):
    usuario_nombre = serializers.SerializerMethodField()

    class Meta:
        model = Bitacora
        fields = ["id", "fecha", "usuario_nombre", "accion", "entidad", "entidad_id", "resumen", "cambios"]

    def get_usuario_nombre(self, obj):
        u = obj.usuario
        return (u.get_full_name() or u.username) if u else "sistema"
