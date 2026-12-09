import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from routines.models import Routine
from routines.services import add_octave, create_routine, initial_grid, replace_positions
from teams.models import Athlete, Club, ClubMembership, Membership, Team


def example_formations():
    grid = list(initial_grid(12))
    partner = []
    for group, center_x in enumerate((0.23, 0.5, 0.77)):
        center_y = 0.37 if group == 1 else 0.56
        partner.extend((center_x + dx, center_y + dy) for dy in (-0.085, 0.085) for dx in (-0.04, 0.04))
    dance = [
        (0.5 + (column - (count - 1) / 2) * 0.155, 0.23 + row * 0.26)
        for row, count in enumerate((5, 4, 3))
        for column in range(count)
    ]
    return [
        ("Entrada", [(x, 0.3 + y * 0.6) for x, y in grid]),
        ("Entrada", grid),
        ("Partner", partner),
        ("Partner", [(x, y - 0.10) for x, y in partner]),
        ("Baile", dance),
        ("Baile", [(1 - x, y) for x, y in dance]),
    ]


class Command(BaseCommand):
    help = "Crea dos cuentas, dos equipos y formaciones ficticias para la demo."

    @transaction.atomic
    def handle(self, *args, **options):
        password = os.environ.get("PEDANA_DEMO_PASSWORD")
        if not password:
            raise CommandError("Define PEDANA_DEMO_PASSWORD para crear las cuentas de demostración.")

        halcones = self.seed_team(
            username="diego",
            first_name="Diego",
            club_name="Cali Sport",
            team_name="Halcones",
            level="Nivel 1",
            count=12,
            password=password,
            city="Cali, Colombia",
            club_admin=True,
        )
        leonas = self.seed_team(
            username="valeria",
            first_name="Valeria",
            club_name="Norte Cheer",
            team_name="Leonas",
            level="Nivel 2",
            count=8,
            password=password,
        )
        if not halcones.routines.filter(name="Rutina de competencia").exists():
            if halcones.athletes.filter(active=True).count() == 12:
                routine = self.setup_routine(halcones, "Rutina de competencia")
                for index, (name, points) in enumerate(example_formations()):
                    octave = routine.octaves.get(order=1) if index == 0 else add_octave(routine, name)
                    replace_positions(
                        routine,
                        octave,
                        [
                            {"participant_id": participant.pk, "x": x, "y": y}
                            for participant, (x, y) in zip(routine.participants.all(), points, strict=True)
                        ],
                    )
        if not leonas.routines.filter(name="Rutina de apertura").exists() and leonas.athletes.filter(active=True).exists():
            self.setup_routine(leonas, "Rutina de apertura")

        self.stdout.write(self.style.SUCCESS("Demo disponible para diego y valeria con la contraseña configurada al crearlas."))

    def seed_team(self, *, username, first_name, club_name, team_name, level, count, password, city="", club_admin=False):
        club, _ = Club.objects.get_or_create(name=club_name, defaults={"city": city})
        team, _ = Team.objects.get_or_create(club=club, name=team_name, level=level)
        user, created = get_user_model().objects.get_or_create(username=username, defaults={"first_name": first_name})
        if created:
            user.set_password(password)
            user.save(update_fields=["password"])
        elif not Membership.objects.filter(user=user, team=team).exists():
            raise CommandError(f"La cuenta {username} ya existe y pertenece a otra configuración.")
        Membership.objects.get_or_create(user=user, team=team, defaults={"role": Membership.Role.COACH})
        if club_admin:
            ClubMembership.objects.get_or_create(user=user, club=club)
        for number in range(1, count + 1):
            if not team.athletes.filter(number=number).exists():
                Athlete.objects.create(team=team, number=number, name=f"Deportista {number:02}")
        return team

    def setup_routine(self, team, name) -> Routine:
        return create_routine(team, name, list(team.athletes.filter(active=True).values_list("pk", flat=True)))
