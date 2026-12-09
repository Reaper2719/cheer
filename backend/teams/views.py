from django.db import IntegrityError, transaction
from django.db.models import Count, OuterRef, Prefetch, Q, Subquery
from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache
from rest_framework import serializers, status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from routines.models import Octave, Position, Routine

from .access import club_memberships, get_membership, team_accesses, team_info
from .models import Athlete, Team
from .services import rename_athlete


class AthleteNameInput(serializers.Serializer):
    name = serializers.CharField(max_length=100)


class AthleteInput(AthleteNameInput):
    number = serializers.IntegerField(min_value=1, max_value=32767)


def athlete_info(athlete):
    return {"id": athlete.pk, "name": athlete.name, "number": athlete.number}


@never_cache
@api_view(["GET"])
def team_detail(request, team_id):
    membership = get_membership(request.user, team_id)
    return Response(
        {
            **team_info(membership),
            "athletes": [athlete_info(athlete) for athlete in membership.team.athletes.filter(active=True)],
            "routines": list(membership.team.routines.order_by("id").values("id", "name")),
        }
    )


@never_cache
@api_view(["GET"])
def team_overview(request):
    access = team_accesses(
        request.user, club_memberships(request.user).values_list("club_id", flat=True),
    )
    team_ids = [item.team.pk for item in access]
    latest = Routine.objects.filter(team_id=OuterRef("pk")).order_by("-id")
    summaries = Team.objects.filter(pk__in=team_ids).annotate(
        athlete_count=Count("athletes", filter=Q(athletes__active=True), distinct=True),
        routine_count=Count("routines", distinct=True),
        latest_routine_id=Subquery(latest.values("id")[:1]),
    ).in_bulk()
    first_octaves = Octave.objects.filter(
        routine_id__in=[item.latest_routine_id for item in summaries.values() if item.latest_routine_id],
    ).order_by("routine_id", "order", "id").distinct("routine_id").select_related("routine").prefetch_related(
        Prefetch("positions", queryset=Position.objects.select_related("participant").order_by("participant__number"))
    )
    previews = {
        octave.routine.team_id: {
            "routine_name": octave.routine.name,
            "octave_name": octave.name,
            "positions": [
                {"number": position.participant.number, "x": position.x, "y": position.y}
                for position in octave.positions.all()
            ],
        }
        for octave in first_octaves
    }
    return Response([
        {
            **team_info(item),
            "athlete_count": summaries[item.team.pk].athlete_count,
            "routine_count": summaries[item.team.pk].routine_count,
            "preview": previews.get(item.team.pk),
        }
        for item in access if item.team.pk in summaries
    ])


@never_cache
@api_view(["POST"])
@transaction.atomic
def add_athlete(request, team_id):
    membership = get_membership(request.user, team_id, edit=True)
    data = AthleteInput(data=request.data)
    data.is_valid(raise_exception=True)
    try:
        with transaction.atomic():
            athlete = Athlete.objects.create(team=membership.team, **data.validated_data)
    except IntegrityError:
        raise serializers.ValidationError({"number": "Ya existe un atleta con ese número en este equipo."})
    return Response(athlete_info(athlete), status=status.HTTP_201_CREATED)


@never_cache
@api_view(["PATCH", "DELETE"])
@transaction.atomic
def update_athlete(request, team_id, athlete_id):
    membership = get_membership(request.user, team_id, edit=True)
    athlete = get_object_or_404(membership.team.athletes.select_for_update(), pk=athlete_id)
    if request.method == "DELETE":
        if athlete.active:
            athlete.active = False
            athlete.save(update_fields=["active"])
        return Response(status=status.HTTP_204_NO_CONTENT)
    if not athlete.active:
        raise serializers.ValidationError({"detail": "Este deportista ya fue retirado del equipo."})
    if isinstance(request.data, dict) and request.data.keys() - {"name"}:
        raise serializers.ValidationError({"detail": "En este formulario solo se puede cambiar el nombre."})
    data = AthleteNameInput(data=request.data)
    data.is_valid(raise_exception=True)
    updated = rename_athlete(athlete.pk, data.validated_data["name"])
    return Response(athlete_info(updated))
