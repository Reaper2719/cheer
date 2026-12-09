from django import forms
from django.contrib import admin
from django.contrib.admin.models import LogEntry
from django.contrib.auth import get_user_model
from django.contrib.auth.admin import UserAdmin
from django.db.models import Prefetch

from .models import Athlete, Club, ClubMembership, Invitation, Membership, Team
from .services import rename_athlete


class SchoolDirectorInline(admin.TabularInline):
    model = ClubMembership
    fields = ("user", "active")
    autocomplete_fields = ("user",)
    verbose_name = "Director de escuela"
    verbose_name_plural = "Directores de escuela"
    extra = 1


@admin.register(Club)
class ClubAdmin(admin.ModelAdmin):
    list_display = ("name", "city")
    search_fields = ("name", "city")
    inlines = (SchoolDirectorInline,)


@admin.register(Team)
class TeamAdmin(admin.ModelAdmin):
    list_display = ("name", "club", "level")
    list_filter = ("club", "level")
    list_select_related = ("club",)
    search_fields = ("name", "club__name", "level")
    autocomplete_fields = ("club",)


class AthleteAdminForm(forms.ModelForm):
    def clean_active(self):
        active = self.cleaned_data["active"]
        if active and self.instance.pk and Athlete.objects.filter(
            team_id=self.instance.team_id, number=self.instance.number, active=True,
        ).exclude(pk=self.instance.pk).exists():
            raise forms.ValidationError("Otro deportista activo ya tiene este número.")
        return active


@admin.register(Athlete)
class AthleteAdmin(admin.ModelAdmin):
    form = AthleteAdminForm
    list_display = ("number", "name", "team", "active")
    list_filter = ("team__club", "team", "active")
    list_select_related = ("team__club",)
    search_fields = ("name", "team__name", "team__club__name")
    autocomplete_fields = ("team",)

    def get_readonly_fields(self, request, obj=None):
        return ("team", "number") if obj else ()

    def save_model(self, request, obj, form, change):
        if change:
            athlete = rename_athlete(obj.pk, obj.name)
            if athlete.active != obj.active:
                athlete.active = obj.active
                athlete.save(update_fields=["active"])
        else:
            super().save_model(request, obj, form, change)


@admin.register(Membership)
class MembershipAdmin(admin.ModelAdmin):
    list_display = ("team", "user", "role", "active")
    list_filter = ("team__club", "team", "role", "active")
    list_select_related = ("team__club", "user")
    search_fields = ("team__name", "team__club__name", "user__username", "user__email")
    autocomplete_fields = ("team", "user")


@admin.register(ClubMembership)
class ClubMembershipAdmin(admin.ModelAdmin):
    list_display = ("club", "user", "role", "active")
    list_filter = ("club", "role", "active")
    list_select_related = ("club", "user")
    search_fields = ("club__name", "user__username", "user__email")
    autocomplete_fields = ("club", "user")


class ReadOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Invitation)
class InvitationAdmin(ReadOnlyAdmin):
    list_display = ("email", "club", "invitation_status", "created_at", "expires_at")
    list_filter = ("club", "created_at")
    list_select_related = ("club",)
    search_fields = ("email", "club__name")
    fields = ("email", "club", "invitation_teams", "invitation_status", "created_at", "expires_at", "accepted_at",
              "revoked_at", "invited_by", "accepted_by")
    readonly_fields = fields

    @admin.display(description="Estado")
    def invitation_status(self, obj):
        return {"pending": "Pendiente", "accepted": "Aceptada", "revoked": "Revocada", "expired": "Vencida"}.get(obj.status, obj.status)

    @admin.display(description="Equipos")
    def invitation_teams(self, obj):
        return ", ".join(str(team) for team in obj.teams.select_related("club"))


@admin.register(LogEntry)
class AuditLogAdmin(ReadOnlyAdmin):
    list_display = ("action_time", "user", "content_type", "object_repr", "get_change_message")
    list_filter = ("action_flag", "content_type", "action_time")
    list_select_related = ("user", "content_type")
    search_fields = ("user__username", "object_repr")
    date_hierarchy = "action_time"


User = get_user_model()
admin.site.unregister(User)


@admin.register(User)
class PlatformUserAdmin(UserAdmin):
    list_display = ("account_name", "email", "platform_access", "assigned_clubs", "account_status")
    list_filter = ("is_staff", "is_superuser", "is_active")

    def changelist_view(self, request, extra_context=None):
        return super().changelist_view(request, extra_context={
            **(extra_context or {}), "title": "Usuarios y permisos",
        })

    @admin.display(description="Usuario", ordering="first_name")
    def account_name(self, user):
        return user.get_full_name() or user.get_username()

    @admin.display(description="Estado", ordering="is_active")
    def account_status(self, user):
        return "Activo" if user.is_active else "Inactivo"

    def get_queryset(self, request):
        return super().get_queryset(request).prefetch_related(
            Prefetch("team_memberships", queryset=Membership.objects.filter(active=True).select_related("team__club"),
                     to_attr="active_teams"),
            Prefetch("club_memberships", queryset=ClubMembership.objects.filter(active=True).select_related("club"),
                     to_attr="active_clubs"),
        )

    @admin.display(description="Acceso")
    def platform_access(self, user):
        if user.is_staff and user.is_superuser:
            return "Superusuario"
        if user.active_clubs:
            return "Director de escuela"
        return ", ".join(sorted({membership.get_role_display() for membership in user.active_teams})) or "Sin membresía"

    @admin.display(description="Clubes")
    def assigned_clubs(self, user):
        names = {membership.club.name for membership in user.active_clubs}
        names.update(membership.team.club.name for membership in user.active_teams)
        return ", ".join(sorted(names)) or "—"
