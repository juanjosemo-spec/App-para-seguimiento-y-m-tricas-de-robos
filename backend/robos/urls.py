from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("granjas", views.GranjaViewSet, basename="granja")
router.register("eventos", views.EventoViewSet, basename="evento")

urlpatterns = [
    path("auth/login/", views.login),
    path("auth/logout/", views.logout),
    path("auth/yo/", views.yo),
    path("opciones/", views.opciones),
    path("analisis/", views.analisis_view),
    path("bitacora/", views.bitacora),
    path("solarverse/proyectos/", views.solarverse_proyectos),
    path("", include(router.urls)),
]
