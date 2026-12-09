from django.contrib import admin

from teams.admin import ReadOnlyAdmin

from .models import Octave, Participant, Position, Routine


class ExistingRecordAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False


@admin.register(Routine)
class RoutineAdmin(ExistingRecordAdmin):
    list_display = ("name", "team")
    list_filter = ("team__club", "team")
    list_select_related = ("team__club",)
    search_fields = ("name", "team__name", "team__club__name")
    readonly_fields = ("team",)


@admin.register(Participant)
class ParticipantAdmin(ReadOnlyAdmin):
    list_display = ("number", "name", "routine", "athlete")
    list_select_related = ("routine", "athlete")
    list_filter = ("routine__team",)
    search_fields = ("name", "routine__name")


@admin.register(Octave)
class OctaveAdmin(ExistingRecordAdmin):
    list_display = ("order", "name", "routine")
    list_select_related = ("routine",)
    list_filter = ("routine__team",)
    search_fields = ("name", "routine__name")
    readonly_fields = ("routine", "order")

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Position)
class PositionAdmin(ReadOnlyAdmin):
    list_display = ("octave_order", "octave_name", "routine_name", "participant_name", "x", "y")
    list_select_related = ("octave__routine", "participant")
    list_filter = ("octave__routine__team",)
    search_fields = ("octave__name", "octave__routine__name", "participant__name")

    @admin.display(description="Conteo", ordering="octave__order")
    def octave_order(self, position):
        return position.octave.order

    @admin.display(description="Octava", ordering="octave__name")
    def octave_name(self, position):
        return position.octave.name

    @admin.display(description="Rutina", ordering="octave__routine__name")
    def routine_name(self, position):
        return position.octave.routine.name

    @admin.display(description="Participante", ordering="participant__name")
    def participant_name(self, position):
        return position.participant.name
