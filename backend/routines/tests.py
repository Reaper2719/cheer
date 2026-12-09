import json

from django.contrib.auth import get_user_model
from django.test import Client, TestCase

from teams.models import Athlete, Club, Membership, Team


class RoutineAPITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.coach = user_model.objects.create_user(
            username="diego", password="demo-coach-password", first_name="Diego"
        )
        cls.viewer = user_model.objects.create_user(username="vista")
        cls.other_coach = user_model.objects.create_user(username="valeria")
        cls.revoked_coach = user_model.objects.create_user(username="revocado")
        club = Club.objects.create(name="Cali Sport")
        cls.team = Team.objects.create(club=club, name="Halcones", level="Nivel 1")
        cls.other_team = Team.objects.create(
            club=club, name="Águilas", level="Nivel 1"
        )
        Membership.objects.create(user=cls.coach, team=cls.team, role="coach")
        Membership.objects.create(user=cls.viewer, team=cls.team, role="viewer")
        Membership.objects.create(
            user=cls.other_coach, team=cls.other_team, role="coach"
        )
        Membership.objects.create(
            user=cls.revoked_coach, team=cls.team, role="coach", active=False
        )
        cls.athlete = Athlete.objects.create(team=cls.team, name="Ana", number=1)
        cls.teammate = Athlete.objects.create(team=cls.team, name="Juana", number=2)
        cls.other_athlete = Athlete.objects.create(
            team=cls.other_team, name="Laura", number=1
        )

    def send(self, method, path, payload, *, client=None, **headers):
        return getattr(client or self.client, method)(
            path, data=json.dumps(payload), content_type="application/json", **headers
        )

    def create_routine(self, team, athletes, name="Apertura"):
        response = self.send(
            "post",
            f"/api/teams/{team.pk}/routines/",
            {"name": name, "athlete_ids": [athlete.pk for athlete in athletes]},
        )
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()

    def routine_url(self, team, routine):
        return f"/api/teams/{team.pk}/routines/{routine['id']}/"

    def test_session_login_requires_csrf_and_limits_team_list(self):
        client = Client(enforce_csrf_checks=True)
        payload = {"username": "diego", "password": "demo-coach-password"}
        response = client.get("/api/session/")
        self.assertEqual(response.json(), {"user": None, "teams": [], "clubs": []})
        self.assertEqual(
            self.send("post", "/api/login/", payload, client=client).status_code, 403
        )
        response = self.send(
            "post",
            "/api/login/",
            payload,
            client=client,
            HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
        )
        self.assertEqual(response.status_code, 200)
        session = client.get("/api/session/").json()
        self.assertEqual(session["user"]["username"], "diego")
        self.assertEqual([team["id"] for team in session["teams"]], [self.team.pk])
        self.assertEqual(session["teams"][0]["role"], "coach")
        response = self.send(
            "post",
            "/api/logout/",
            {},
            client=client,
            HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
        )
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(client.get("/api/session/").json()["user"])

    def test_team_access_requires_active_membership(self):
        path = f"/api/teams/{self.team.pk}/"
        self.assertIn(self.client.get(path).status_code, (401, 403))
        self.client.force_login(self.revoked_coach)
        self.assertEqual(self.client.get("/api/session/").json()["teams"], [])
        self.assertEqual(self.client.get(path).status_code, 404)
        self.client.force_login(self.coach)
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        self.assertCountEqual(
            [athlete["id"] for athlete in response.json()["athletes"]],
            [self.athlete.pk, self.teammate.pk],
        )
        self.assertEqual(
            self.client.get(f"/api/teams/{self.other_team.pk}/").status_code, 404
        )

    def test_foreign_routine_cannot_be_read_or_mutated_using_either_team_url(self):
        self.client.force_login(self.other_coach)
        routine = self.create_routine(self.other_team, [self.other_athlete])
        self.client.force_login(self.coach)
        for team in (self.team, self.other_team):
            path = self.routine_url(team, routine)
            with self.subTest(team=team.pk):
                self.assertEqual(self.client.get(path).status_code, 404)
                self.assertEqual(
                    self.send("post", f"{path}octaves/", {"name": "Baile"}).status_code,
                    404,
                )
                octave = routine["octaves"][0]
                response = self.send(
                    "put",
                    f"{path}octaves/{octave['id']}/positions/",
                    {"positions": octave["positions"]},
                )
                self.assertEqual(response.status_code, 404)

    def test_viewer_can_read_but_cannot_change_team_or_editor_data(self):
        self.client.force_login(self.coach)
        routine = self.create_routine(self.team, [self.athlete])
        self.client.force_login(self.viewer)
        team_path = f"/api/teams/{self.team.pk}/"
        routine_path = self.routine_url(self.team, routine)
        octave = routine["octaves"][0]
        self.assertEqual(self.client.get(team_path).status_code, 200)
        self.assertEqual(self.client.get(routine_path).status_code, 200)
        for method, path, payload in (
            ("post", f"{team_path}athletes/", {"name": "Sara", "number": 3}),
            (
                "post",
                f"{team_path}routines/",
                {"name": "Competencia", "athlete_ids": [self.athlete.pk]},
            ),
            ("post", f"{routine_path}octaves/", {"name": "Baile"}),
            (
                "put",
                f"{routine_path}octaves/{octave['id']}/positions/",
                {"positions": octave["positions"]},
            ),
        ):
            with self.subTest(path=path):
                self.assertEqual(self.send(method, path, payload).status_code, 403)

    def test_routine_rejects_athlete_from_another_team(self):
        self.client.force_login(self.coach)
        team_path = f"/api/teams/{self.team.pk}/"
        response = self.send(
            "post",
            f"{team_path}routines/",
            {
                "name": "Competencia",
                "athlete_ids": [self.athlete.pk, self.other_athlete.pk],
            },
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.get(team_path).json()["routines"], [])

    def test_formation_persists_and_duplicate_is_independent(self):
        self.client.force_login(self.coach)
        routine = self.create_routine(self.team, [self.athlete, self.teammate])
        path = self.routine_url(self.team, routine)
        self.assertCountEqual(
            [participant["number"] for participant in routine["participants"]], [1, 2]
        )
        original = routine["octaves"][0]
        original_path = f"{path}octaves/{original['id']}/positions/"
        positions = [
            {"participant_id": participant["id"], "x": 0.2 + index / 4, "y": 0.8}
            for index, participant in enumerate(routine["participants"])
        ]
        response = self.send("put", original_path, {"positions": positions})
        self.assertEqual(response.status_code, 200, response.content)
        response = self.send(
            "post", f"{path}octaves/", {"name": "Baile", "source_id": original["id"]}
        )
        self.assertEqual(response.status_code, 201, response.content)
        saved_first, duplicate = response.json()["octaves"]
        self.assertNotEqual(saved_first["id"], duplicate["id"])
        self.assertEqual(duplicate["name"], "Baile")
        self.assertCountEqual(saved_first["positions"], positions)
        self.assertCountEqual(duplicate["positions"], positions)
        changed = [dict(position, y=0.3) for position in positions]
        response = self.send(
            "put", f"{path}octaves/{duplicate['id']}/positions/", {"positions": changed}
        )
        self.assertEqual(response.status_code, 200, response.content)
        saved_first, saved_second = self.client.get(path).json()["octaves"]
        self.assertCountEqual(saved_first["positions"], positions)
        self.assertCountEqual(saved_second["positions"], changed)

    def test_rejects_foreign_participant_and_octave_source(self):
        self.client.force_login(self.coach)
        routine = self.create_routine(self.team, [self.athlete])
        another_routine = self.create_routine(self.team, [self.teammate], "Otra")
        path = self.routine_url(self.team, routine)
        octave = routine["octaves"][0]
        foreign_participant = another_routine["participants"][0]["id"]
        response = self.send(
            "put",
            f"{path}octaves/{octave['id']}/positions/",
            {"positions": [{"participant_id": foreign_participant, "x": 0.5, "y": 0.5}]},
        )
        self.assertEqual(response.status_code, 400)
        response = self.send(
            "post",
            f"{path}octaves/",
            {"name": "Baile", "source_id": another_routine["octaves"][0]["id"]},
        )
        self.assertIn(response.status_code, (400, 404))
        self.assertEqual(self.client.get(path).json()["octaves"], routine["octaves"])
