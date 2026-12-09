from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache
from rest_framework import serializers, status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .access import get_membership, team_info
from .models import Athlete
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
            "athletes": [athlete_info(athlete) for athlete in membership.team.athletes.all()],
            "routines": list(membership.team.routines.order_by("id").values("id", "name")),
        }
    )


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
@api_view(["PATCH"])
@transaction.atomic
def update_athlete(request, team_id, athlete_id):
    membership = get_membership(request.user, team_id, edit=True)
    athlete = get_object_or_404(membership.team.athletes.select_for_update(), pk=athlete_id)
    if isinstance(request.data, dict) and request.data.keys() - {"name"}:
        raise serializers.ValidationError({"detail": "En este formulario solo se puede cambiar el nombre."})
    data = AthleteNameInput(data=request.data)
    data.is_valid(raise_exception=True)
    updated = rename_athlete(athlete.pk, data.validated_data["name"])
    return Response(athlete_info(updated))
