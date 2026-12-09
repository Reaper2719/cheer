import math

from rest_framework.exceptions import ValidationError

from .models import Octave, Participant, Position, Routine


def initial_grid(count):
    columns = math.ceil(math.sqrt(count * 1.4))
    rows = math.ceil(count / columns)
    for index in range(count):
        row, column = divmod(index, columns)
        in_row = min(columns, count - row * columns)
        yield (
            0.5 + (column - (in_row - 1) / 2) * min(0.135, 0.85 / columns),
            0.5 + (row - (rows - 1) / 2) * min(0.21, 0.8 / rows),
        )


def create_routine(team, name, athlete_ids):
    # Keep the roster snapshot stable during routine creation.
    athletes = list(team.athletes.select_for_update().filter(pk__in=athlete_ids, active=True))
    if len(athletes) != len(athlete_ids):
        raise ValidationError({"athlete_ids": "Selecciona solo atletas de este equipo."})
    routine = Routine.objects.create(team=team, name=name)
    participants = Participant.objects.bulk_create(
        [Participant(routine=routine, athlete=athlete, name=athlete.name, number=athlete.number) for athlete in athletes]
    )
    octave = Octave.objects.create(routine=routine, name="Entrada", order=1)
    Position.objects.bulk_create(
        [
            Position(octave=octave, participant=participant, x=x, y=y)
            for participant, (x, y) in zip(participants, initial_grid(len(participants)), strict=True)
        ]
    )
    return routine


def add_octave(routine, name, source_id=None):
    # Callers lock the routine row before choosing the next order or reading its formation.
    last = routine.octaves.last()
    source = last
    if source_id is not None:
        source = routine.octaves.filter(pk=source_id).first()
        if source is None:
            raise ValidationError({"source_id": "Selecciona una octava de esta rutina."})
    octave = Octave.objects.create(routine=routine, name=name, order=last.order + 1 if last else 1)
    if source is not None:
        Position.objects.bulk_create(
            [
                Position(octave=octave, participant_id=position.participant_id, x=position.x, y=position.y)
                for position in source.positions.all()
            ]
        )
    else:
        participants = list(routine.participants.all())
        Position.objects.bulk_create(
            [
                Position(octave=octave, participant=participant, x=x, y=y)
                for participant, (x, y) in zip(participants, initial_grid(len(participants)), strict=True)
            ]
        )
    return octave


def replace_positions(routine, octave, positions):
    participant_ids = set(routine.participants.values_list("id", flat=True))
    submitted_ids = [position["participant_id"] for position in positions]
    if len(submitted_ids) != len(participant_ids) or set(submitted_ids) != participant_ids:
        raise ValidationError({"positions": "Envía una posición por cada participante de la rutina."})
    Position.objects.bulk_create(
        [Position(octave=octave, **position) for position in positions],
        update_conflicts=True,
        update_fields=["x", "y"],
        unique_fields=["octave", "participant"],
    )
