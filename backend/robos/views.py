from datetime import date

from django.conf import settings
from django.contrib.auth import authenticate
from django.db.models import Count, Max, Q, Sum
from django.http import HttpResponse
from django.utils.cache import patch_cache_control
from django.views.generic import TemplateView
from rest_framework import status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action, api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from . import analisis, services, solarverse
from .models import Bitacora, ElementoRobado, Evento, Granja
from .permissions import LecturaOAdmin, LecturaOEditor, SoloAdmin, es_admin, es_editor
from .serializers import BitacoraSerializer, EventoSerializer, GranjaSerializer


# ---------------------------------------------------------------- autenticación

def _usuario_json(user):
    return {
        "id": user.id,
        "usuario": user.username,
        "nombre": user.get_full_name() or user.username,
        "esEditor": es_editor(user),
        "esAdmin": es_admin(user),
    }


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def login(request):
    user = authenticate(
        username=request.data.get("usuario", ""), password=request.data.get("clave", "")
    )
    if not user or not user.is_active:
        return Response({"detail": "Usuario o clave incorrectos."}, status=status.HTTP_400_BAD_REQUEST)
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key, "usuario": _usuario_json(user)})


@api_view(["POST"])
def logout(request):
    Token.objects.filter(user=request.user).delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET"])
def yo(request):
    return Response(_usuario_json(request.user))


# ---------------------------------------------------------------- catálogos

@api_view(["GET"])
def opciones(request):
    def choices(enum):
        return [{"valor": v, "texto": t} for v, t in enum.choices]

    return Response({
        "tiposElemento": choices(ElementoRobado.Tipo),
        "etapasGranja": choices(Evento.Etapa),
        "inversores": list(
            Granja.objects.exclude(inversor="").order_by("inversor").values_list("inversor", flat=True).distinct()
        ),
        "estadosProyecto": list(
            Granja.objects.exclude(estado_proyecto="").order_by("estado_proyecto")
            .values_list("estado_proyecto", flat=True).distinct()
        ),
        "portafolios": list(
            Granja.objects.exclude(portafolio="").order_by("portafolio").values_list("portafolio", flat=True).distinct()
        ),
        "solarverseConfigurado": solarverse.configurado(),
    })


# ---------------------------------------------------------------- granjas

class GranjaViewSet(viewsets.ModelViewSet):
    serializer_class = GranjaSerializer
    permission_classes = [LecturaOAdmin]

    def get_queryset(self):
        qs = Granja.objects.annotate(
            total_robos=Count("eventos", distinct=True),
            valor_perdido=Sum("eventos__elementos__valor_estimado"),
            ultimo_robo=Max("eventos__fecha"),
        ).order_by("inversor", "nombre")  # Meta.ordering no aplica en consultas con agregados
        p = self.request.query_params
        if p.get("inversor"):
            qs = qs.filter(inversor=p["inversor"])
        if p.get("vigilante") in ("si", "no"):
            qs = qs.filter(tiene_vigilante=p["vigilante"] == "si")
        if p.get("activa") in ("si", "no"):
            qs = qs.filter(activa=p["activa"] == "si")
        if p.get("estado_proyecto"):
            qs = qs.filter(estado_proyecto=p["estado_proyecto"])
        if p.get("portafolio"):
            qs = qs.filter(portafolio=p["portafolio"])
        if p.get("q"):
            q = p["q"]
            qs = qs.filter(
                Q(nombre__icontains=q) | Q(nombre_solarverse__icontains=q) | Q(inversor__icontains=q)
                | Q(municipio__icontains=q) | Q(codigo_planta__icontains=q) | Q(portafolio__icontains=q)
            )
        return qs

    def perform_create(self, serializer):
        g = serializer.save()
        services.registrar(self.request.user, "crear", "granja", g.id, str(g), serializer.data)

    def perform_update(self, serializer):
        antes = GranjaSerializer(serializer.instance).data
        g = serializer.save()
        cambios = services.diferencias(antes, GranjaSerializer(g).data)
        services.registrar(self.request.user, "editar", "granja", g.id, str(g), cambios)

    def destroy(self, request, *args, **kwargs):
        g = self.get_object()
        if g.eventos.exists():
            return Response(
                {"detail": "La granja tiene robos registrados. Márcala como inactiva en lugar de eliminarla."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        services.registrar(request.user, "eliminar", "granja", g.id, str(g))
        g.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["get"])
    def eventos(self, request, pk=None):
        g = self.get_object()
        qs = g.eventos.select_related("granja", "creado_por").prefetch_related("elementos")
        return Response(EventoSerializer(qs, many=True, context={"request": request}).data)

    @action(detail=False, methods=["post"], permission_classes=[SoloAdmin])
    def sincronizar(self, request):
        try:
            resultado = services.sincronizar_granjas(request.user)
        except solarverse.SolarverseError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
        return Response(resultado)


# ---------------------------------------------------------------- eventos

class EventoViewSet(viewsets.ModelViewSet):
    serializer_class = EventoSerializer
    permission_classes = [LecturaOEditor]

    def get_queryset(self):
        qs = Evento.objects.select_related("granja", "creado_por").prefetch_related("elementos")
        p = self.request.query_params
        if p.get("granja"):
            qs = qs.filter(granja_id=p["granja"])
        if p.get("inversor"):
            qs = qs.filter(granja__inversor=p["inversor"])
        if p.get("desde"):
            qs = qs.filter(fecha__gte=p["desde"])
        if p.get("hasta"):
            qs = qs.filter(fecha__lte=p["hasta"])
        if p.get("tipo"):
            qs = qs.filter(elementos__tipo=p["tipo"]).distinct()
        if p.get("vigilante") in ("si", "no"):
            qs = qs.filter(habia_vigilante=p["vigilante"] == "si")
        if p.get("etapa") in Evento.Etapa.values:
            qs = qs.filter(etapa_granja=p["etapa"])
        if p.get("q"):
            q = p["q"]
            qs = qs.filter(
                Q(granja__nombre__icontains=q) | Q(descripcion__icontains=q) | Q(notas__icontains=q)
                | Q(responsable__icontains=q)
            )
        return qs

    def perform_create(self, serializer):
        e = serializer.save(creado_por=self.request.user)
        services.registrar(self.request.user, "crear", "evento", e.id, str(e), serializer.data)

    def perform_update(self, serializer):
        antes = EventoSerializer(serializer.instance).data
        e = serializer.save()
        e.refresh_from_db()
        cambios = services.diferencias(antes, EventoSerializer(e).data)
        services.registrar(self.request.user, "editar", "evento", e.id, str(e), cambios)

    def perform_destroy(self, instance):
        services.registrar(
            self.request.user, "eliminar", "evento", instance.id, str(instance), EventoSerializer(instance).data
        )
        instance.delete()


# ---------------------------------------------------------------- tableros

@api_view(["GET"])
def analisis_view(request):
    """Análisis por período: ?desde=&hasta=&agrupacion=dia|semana|mes|trimestre|auto
    &comparar=anterior|anio_anterior|ninguno&inversor=&portafolio=&granja=&tipo=&vigilante=si|no
    &etapa=construccion|operativa"""
    p = request.query_params
    hoy = date.today()
    try:
        hasta = date.fromisoformat(p["hasta"]) if p.get("hasta") else hoy
        desde = date.fromisoformat(p["desde"]) if p.get("desde") else hasta.replace(day=1).replace(year=hasta.year - 1)
        datos = analisis.analisis(
            desde, hasta, p.get("agrupacion", "auto"), p.get("comparar", "anterior"),
            {k: p.get(k, "") for k in ("inversor", "portafolio", "granja", "tipo", "vigilante", "etapa")},
        )
    except (ValueError, analisis.ParametroInvalido) as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    datos["vigilancia"] = services.analisis_vigilancia()
    if not request.user.is_staff:
        # Quién asume la pérdida es información reservada para administradores
        for k in (datos["kpis"]["actual"], datos["kpis"]["comparacion"]):
            if k:
                k.pop("valor_solenium", None)
    return Response(datos)


@api_view(["GET"])
@permission_classes([IsAuthenticated, SoloAdmin])
def bitacora(request):
    qs = Bitacora.objects.select_related("usuario")
    if request.query_params.get("entidad"):
        qs = qs.filter(entidad=request.query_params["entidad"])
    if request.query_params.get("entidad_id"):
        qs = qs.filter(entidad_id=request.query_params["entidad_id"])
    return Response(BitacoraSerializer(qs[:500], many=True).data)


# ---------------------------------------------------------------- Solarverse

@api_view(["GET"])
@permission_classes([IsAuthenticated, SoloAdmin])
def solarverse_proyectos(request):
    """Consulta directa a Solarverse (una página). Útil para revisar el formato de los datos."""
    try:
        return Response(solarverse.listar_proyectos(**request.query_params.dict()))
    except solarverse.SolarverseError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)


# ---------------------------------------------------------------- frontend

class FrontendView(TemplateView):
    template_name = "index.html"

    def get(self, request, *args, **kwargs):
        if not (settings.FRONTEND_DIST / "index.html").exists():
            return HttpResponse(
                "El frontend no está compilado. En desarrollo abre http://localhost:5173 "
                "(npm run dev). En producción ejecuta npm run build dentro de frontend/.",
                content_type="text/plain; charset=utf-8",
            )
        respuesta = super().get(request, *args, **kwargs)
        # index.html no se guarda en caché: así cada versión nueva del frontend llega sin Ctrl+F5
        # (los archivos de assets llevan hash en el nombre y sí se pueden cachear)
        patch_cache_control(respuesta, no_cache=True, must_revalidate=True)
        return respuesta
