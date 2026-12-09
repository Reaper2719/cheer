from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from routines.services import add_octave, create_routine

from .models import Athlete, Club, Membership, Team


class AthleteRenameTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        users = get_user_model()
        cls.coach = users.objects.create_user("coach")
        cls.viewer = users.objects.create_user("reviewer")
        cls.staff = users.objects.create_user("staff", is_staff=True)
        cls.admin = users.objects.create_superuser("platform", password="test-admin-password")
        club = Club.objects.create(name="Cali Sport")
        cls.team = Team.objects.create(club=club, name="Halcones", level="Nivel 1")
        cls.other_team = Team.objects.create(club=club, name="Halcones Juvenil", level="Nivel 2")
        Membership.objects.create(team=cls.team, user=cls.coach, role=Membership.Role.COACH)
        Membership.objects.create(team=cls.team, user=cls.viewer, role=Membership.Role.VIEWER)
        cls.athlete = Athlete.objects.create(team=cls.team, number=3, name="Atleta 03")
        cls.other_athlete = Athlete.objects.create(team=cls.other_team, number=3, name="Atleta 03")
        cls.routine = create_routine(cls.team, "Rutina de prueba", [cls.athlete.pk])
        add_octave(cls.routine, "Cambio")

    def test_coach_updates_name_in_existing_routines_without_moving_athlete(self):
        client = APIClient()
        client.force_login(self.coach)
        positions = list(self.routine.octaves.values_list("positions__x", "positions__y", "positions__participant_id"))
        response = client.patch(f"/api/teams/{self.team.pk}/athletes/{self.athlete.pk}/", {"name": " Lina "}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"id": self.athlete.pk, "name": "Lina", "number": 3})
        self.assertEqual(self.routine.participants.get().name, "Lina")
        self.assertEqual(list(self.routine.octaves.values_list("positions__x", "positions__y", "positions__participant_id")), positions)
        self.other_athlete.refresh_from_db()
        self.assertEqual(self.other_athlete.name, "Atleta 03")

    def test_scoped_team_role_and_name_only(self):
        client = APIClient()
        client.force_login(self.viewer)
        url = f"/api/teams/{self.team.pk}/athletes/{self.athlete.pk}/"
        self.assertEqual(client.patch(url, {"name": "Lina"}, format="json").status_code, 403)
        client.force_login(self.coach)
        other_url = f"/api/teams/{self.team.pk}/athletes/{self.other_athlete.pk}/"
        self.assertEqual(client.patch(other_url, {"name": "Lina"}, format="json").status_code, 404)
        self.assertEqual(client.patch(url, {"name": "Lina", "number": 4}, format="json").status_code, 400)
        self.athlete.refresh_from_db()
        self.assertEqual((self.athlete.name, self.athlete.number), ("Atleta 03", 3))

    def test_platform_admin_is_superuser_only_and_propagates_renames(self):
        url = reverse("admin:teams_athlete_change", args=[self.athlete.pk])
        self.client.force_login(self.staff)
        self.assertRedirects(self.client.get(url), reverse("admin:login") + f"?next={url}", fetch_redirect_response=False)
        self.client.force_login(self.admin)
        self.assertContains(self.client.get(reverse("admin:auth_user_changelist")), "Administración de plataforma")
        self.assertEqual(self.client.post(url, {"name": "Lina", "_save": "1"}).status_code, 302)
        self.athlete.refresh_from_db()
        self.assertEqual((self.athlete.name, self.athlete.number), ("Lina", 3))
        self.assertEqual(self.routine.participants.get().name, "Lina")
