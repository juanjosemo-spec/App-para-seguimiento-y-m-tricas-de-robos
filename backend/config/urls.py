from django.contrib import admin
from django.urls import include, path, re_path

from robos.views import FrontendView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("robos.urls")),
    # Cualquier otra ruta la resuelve React (build en frontend/dist)
    re_path(r"^(?!api/|admin/|static/).*$", FrontendView.as_view()),
]
