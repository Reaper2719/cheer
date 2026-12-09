from django.db import models

from teams.models import Athlete, Team


class Routine(models.Model):
    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="routines")
    name = models.CharField(max_length=100)

    def __str__(self):
        return self.name


class Participant(models.Model):
    routine = models.ForeignKey(Routine, on_delete=models.CASCADE, related_name="participants")
    athlete = models.ForeignKey(Athlete, on_delete=models.SET_NULL, related_name="routine_entries", null=True)
    # Preserve the roster used to create the routine when the team changes later.
    name = models.CharField(max_length=100)
    number = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["number", "id"]
        constraints = [
            models.UniqueConstraint(fields=["routine", "number"], name="unique_participant_number_per_routine")
        ]


class Octave(models.Model):
    routine = models.ForeignKey(Routine, on_delete=models.CASCADE, related_name="octaves")
    name = models.CharField(max_length=50)
    order = models.PositiveIntegerField()

    class Meta:
        ordering = ["order", "id"]
        constraints = [models.UniqueConstraint(fields=["routine", "order"], name="unique_octave_order_per_routine")]


class Position(models.Model):
    octave = models.ForeignKey(Octave, on_delete=models.CASCADE, related_name="positions")
    participant = models.ForeignKey(Participant, on_delete=models.CASCADE, related_name="positions")
    x = models.FloatField()
    y = models.FloatField()

    class Meta:
        ordering = ["participant_id"]
        constraints = [
            models.UniqueConstraint(fields=["octave", "participant"], name="one_position_per_participant_and_octave"),
            models.CheckConstraint(
                condition=models.Q(x__gte=0, x__lte=1, y__gte=0, y__lte=1),
                name="position_within_normalized_mat",
            ),
        ]
