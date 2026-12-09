from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models


class Club(models.Model):
    name = models.CharField(max_length=100)

    def __str__(self):
        return self.name


class Team(models.Model):
    club = models.ForeignKey(Club, on_delete=models.PROTECT, related_name="teams")
    name = models.CharField(max_length=100)
    level = models.CharField(max_length=50)

    def __str__(self):
        return f"{self.club} · {self.name}"


class Membership(models.Model):
    class Role(models.TextChoices):
        ADMIN = "admin", "Administrador"
        COACH = "coach", "Entrenador"
        VIEWER = "viewer", "Consulta"

    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="team_memberships")
    role = models.CharField(max_length=10, choices=Role.choices)
    active = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["team", "user"], name="unique_team_membership"),
            models.CheckConstraint(condition=models.Q(role__in=["admin", "coach", "viewer"]), name="known_team_role"),
        ]


class Athlete(models.Model):
    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="athletes")
    name = models.CharField(max_length=100)
    number = models.PositiveSmallIntegerField(validators=[MinValueValidator(1)])

    class Meta:
        ordering = ["number", "id"]
        constraints = [
            models.UniqueConstraint(fields=["team", "number"], name="unique_athlete_number_per_team"),
            models.CheckConstraint(condition=models.Q(number__gte=1), name="positive_athlete_number"),
        ]

    def __str__(self):
        return f"{self.number:02} · {self.name}"
