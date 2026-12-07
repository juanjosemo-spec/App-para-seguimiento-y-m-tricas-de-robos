from django.conf import settings
from rest_framework.permissions import SAFE_METHODS, BasePermission


def es_editor(user) -> bool:
    return bool(
        user and user.is_authenticated
        and (user.is_staff or user.groups.filter(name=settings.GRUPO_EDITORES).exists())
    )


def es_admin(user) -> bool:
    return bool(user and user.is_authenticated and user.is_staff)


class LecturaOEditor(BasePermission):
    """Todos los usuarios autenticados leen; editores y administradores escriben. Solo admin elimina."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return True
        if request.method == "DELETE":
            return es_admin(request.user)
        return es_editor(request.user)


class LecturaOAdmin(BasePermission):
    """Todos leen; solo el administrador (is_staff) modifica."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        return request.method in SAFE_METHODS or es_admin(request.user)


class SoloAdmin(BasePermission):
    def has_permission(self, request, view):
        return es_admin(request.user)
