from django.contrib.admin import AdminSite
from django.contrib.admin.forms import AdminAuthenticationForm
from django.core.exceptions import ValidationError


class PlatformAuthenticationForm(AdminAuthenticationForm):
    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if not user.is_superuser:
            raise ValidationError(
                "Este acceso requiere una cuenta de administración de plataforma.",
                code="platform_admin_required",
            )


class PedanaAdminSite(AdminSite):
    site_header = "Pedana"
    site_title = "Administración de Pedana"
    index_title = "Administración de plataforma"
    login_form = PlatformAuthenticationForm

    def has_permission(self, request):
        return super().has_permission(request) and request.user.is_superuser

    def get_app_list(self, request, app_label=None):
        labels = {
            "admin": ("Registro de cambios", {"LogEntry": "Cambios en el administrador"}),
            "auth": ("Usuarios y permisos", {"User": "Usuarios"}),
            "teams": (
                "Clubes y equipos",
                {
                    "Club": "Clubes", "Team": "Equipos", "Athlete": "Deportistas",
                    "Membership": "Membresías de equipo", "ClubMembership": "Membresías de club",
                    "Invitation": "Invitaciones",
                },
            ),
            "routines": (
                "Datos de rutinas",
                {"Routine": "Rutinas", "Octave": "Octavas", "Participant": "Participantes", "Position": "Posiciones"},
            ),
        }
        apps = super().get_app_list(request, app_label)
        for app in apps:
            if app["app_label"] in labels:
                app["name"], model_labels = labels[app["app_label"]]
                for model in app["models"]:
                    model["name"] = model_labels.get(model["object_name"], model["name"])
        return apps
