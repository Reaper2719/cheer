from django.db import transaction
from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from teams.access import get_membership

from . import services
from .models import Routine
from .serializers import FormationInput, NewOctaveInput, NewRoutineInput, RoutineOutput


def get_routine(request, team_id, routine_id, *, edit=False):
    membership = get_membership(request.user, team_id, edit=edit)
    routines = membership.team.routines.all()
    if edit:
        routines = routines.select_for_update()
    return get_object_or_404(routines, pk=routine_id)


def routine_data(routine_id):
    routine = Routine.objects.prefetch_related("participants", "octaves__positions").get(pk=routine_id)
    return RoutineOutput(routine).data


def validated(serializer, data):
    incoming = serializer(data=data)
    incoming.is_valid(raise_exception=True)
    return incoming.validated_data


@never_cache
@api_view(["POST"])
@transaction.atomic
def create_routine(request, team_id):
    membership = get_membership(request.user, team_id, edit=True)
    data = validated(NewRoutineInput, request.data)
    routine = services.create_routine(membership.team, **data)
    return Response(routine_data(routine.pk), status=status.HTTP_201_CREATED)


@never_cache
@api_view(["GET"])
def routine_detail(request, team_id, routine_id):
    routine = get_routine(request, team_id, routine_id)
    return Response(routine_data(routine.pk))


@never_cache
@api_view(["POST"])
@transaction.atomic
def add_octave(request, team_id, routine_id):
    routine = get_routine(request, team_id, routine_id, edit=True)
    data = validated(NewOctaveInput, request.data)
    services.add_octave(routine, **data)
    return Response(routine_data(routine.pk), status=status.HTTP_201_CREATED)


@never_cache
@api_view(["PUT"])
@transaction.atomic
def save_formation(request, team_id, routine_id, octave_id):
    routine = get_routine(request, team_id, routine_id, edit=True)
    octave = get_object_or_404(routine.octaves, pk=octave_id)
    data = validated(FormationInput, request.data)
    services.replace_positions(routine, octave, data["positions"])
    return Response(routine_data(routine.pk))
