from urllib.parse import parse_qs, urlsplit

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from teams.models import Club, ClubMembership, Team


def client_with_cookie():
    client = APIClient(enforce_csrf_checks=True)
    client.get("/api/session/")
    return client


def write(client, method, url, data=None):
    return getattr(client, method)(
        url,
        data=data or {},
        format="json",
        HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
    )


@override_settings(PEDANA_SEND_INVITATION_EMAIL=False, PEDANA_PUBLIC_ORIGIN="")
class ClubOnboardingTests(TestCase):
    password = "Tr!angulo-Verbena-84"

    def setUp(self):
        self.admin = client_with_cookie()

    def set_up_club_and_teams(self):
        club = Club.objects.create(name="Cali Sport", city="Cali")
        account = get_user_model().objects.create_user(
            "diego", first_name="Diego", email="diego@example.com", password=self.password,
        )
        ClubMembership.objects.create(club=club, user=account)
        response = write(self.admin, "post", "/api/login/", {"username": "DIEGO@example.com", "password": self.password})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["clubs"][0]["id"], club.pk)
        self.club = club.pk
        self.club_url = f"/api/clubs/{self.club}/"
        for name, level in (("Halcones", "Nivel 1"), ("Fénix", "Nivel 3")):
            response = write(self.admin, "post", self.club_url + "teams/", {"name": name, "level": level})
            self.assertEqual(response.status_code, 201, response.content)
        self.teams = {team["name"]: team["id"] for team in response.json()["teams"]}

    def invite(self, email, team_ids):
        response = write(self.admin, "post", self.club_url + "invitations/", {
            "email": email, "team_ids": team_ids
        })
        self.assertEqual(response.status_code, 201, response.content)
        data = response.json()
        self.assertEqual(data["delivery"], "link")
        token = parse_qs(urlsplit(data["invitation_url"]).query)["invite"][0]
        return f"/api/invitations/{token}/", data["invitation"]["id"]

    def test_director_logs_in_without_platform_privileges_and_public_signup_is_closed(self):
        self.assertEqual(write(self.admin, "post", "/api/register-club/").status_code, 404)
        self.set_up_club_and_teams()
        account = get_user_model().objects.get(email="diego@example.com")
        self.assertFalse(account.is_superuser)
        self.assertFalse(account.is_staff)
        self.assertEqual(ClubMembership.objects.get(user=account).club.city, "Cali")
        self.assertEqual(len(self.admin.get("/api/session/").json()["teams"]), 2)

        other = client_with_cookie()
        response = write(other, "post", "/api/register-club/")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(Club.objects.count(), 1)
        response = write(other, "post", "/api/login/", {"username": "DIEGO@example.com", "password": self.password})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["clubs"][0]["id"], self.club)

    def test_invitation_only_grants_selected_teams_and_is_single_use(self):
        self.set_up_club_and_teams()
        halcones, fenix = self.teams["Halcones"], self.teams["Fénix"]
        outsider = Team.objects.create(club=Club.objects.create(name="Otro club"), name="Leonas", level="Nivel 2")
        invalid = write(self.admin, "post", self.club_url + "invitations/", {
            "email": "laura@example.com", "team_ids": [outsider.pk]
        })
        self.assertEqual(invalid.status_code, 400)
        token_url, _ = self.invite("Laura@EXAMPLE.COM", [halcones])
        coach = client_with_cookie()
        self.assertEqual(coach.get(token_url).json()["teams"], [
            {"id": halcones, "name": "Halcones", "level": "Nivel 1"}
        ])
        self.assertEqual(write(self.admin, "post", token_url).status_code, 403)
        response = write(coach, "post", token_url, {"name": "Laura", "password": self.password})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual([team["id"] for team in response.json()["teams"]], [halcones])
        self.assertEqual(coach.get(token_url).status_code, 404)
        self.assertEqual(coach.get(self.club_url).status_code, 404)
        self.assertEqual(coach.get(f"/api/teams/{fenix}/").status_code, 404)
        self.assertEqual(coach.get(f"/api/teams/{outsider.pk}/").status_code, 404)

        coach_id = response.json()["user"]["id"]
        response = write(self.admin, "patch", self.club_url + f"coaches/{coach_id}/", {"team_ids": [fenix]})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(coach.get(f"/api/teams/{halcones}/").status_code, 404)
        self.assertEqual(coach.get(f"/api/teams/{fenix}/").status_code, 200)
        response = write(self.admin, "patch", self.club_url + f"coaches/{coach_id}/", {"team_ids": []})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(coach.get("/api/session/").json()["teams"], [])

    def test_existing_coach_must_authenticate_and_revoked_invite_stays_closed(self):
        self.set_up_club_and_teams()
        team = self.teams["Halcones"]
        get_user_model().objects.create_user("coach", email="coach@example.com", password=self.password)
        old, _ = self.invite("coach@example.com", [team])
        token_url, invite = self.invite("coach@example.com", [team])
        coach = client_with_cookie()
        self.assertEqual(coach.get(old).status_code, 404)
        self.assertFalse(coach.get(token_url).json()["requires_account"])
        self.assertEqual(write(coach, "post", token_url).status_code, 401)
        self.assertEqual(write(coach, "post", "/api/login/", {"username": "coach", "password": self.password}).status_code, 200)
        revoke_url = self.club_url + f"invitations/{invite}/"
        self.assertEqual(write(self.admin, "delete", revoke_url).status_code, 200)
        self.assertEqual(write(coach, "post", token_url).status_code, 404)
