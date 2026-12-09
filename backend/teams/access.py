from dataclasses import dataclass

from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied

from .models import ClubMembership, Membership, Team


@dataclass(frozen=True)
class TeamAccess:
    team: Team
    role: str


def club_memberships(user):
    return ClubMembership.objects.filter(user=user, active=True, role=ClubMembership.Role.ADMIN)


def team_accesses(user, managed_club_ids):
    access = {
        item.team_id: TeamAccess(item.team, item.role)
        for item in Membership.objects.filter(user=user, active=True).select_related("team__club")
    }
    for team in Team.objects.filter(club_id__in=managed_club_ids).select_related("club"):
        access[team.pk] = TeamAccess(team, Membership.Role.ADMIN)
    return sorted(access.values(), key=lambda item: (item.team.name.casefold(), item.team.pk))


def get_club_membership(user, club_id, *, edit=False):
    memberships = club_memberships(user).filter(club_id=club_id).select_related("club")
    if edit:
        memberships = memberships.select_for_update(of=("self",))
    return get_object_or_404(memberships)


def get_membership(user, team_id, *, edit=False):
    team = get_object_or_404(Team.objects.select_related("club"), pk=team_id)
    administrators = club_memberships(user).filter(club_id=team.club_id)
    memberships = Membership.objects.filter(user=user, team=team, active=True)
    if edit:
        # Write handlers wrap their entire operation in a transaction.
        administrators = administrators.select_for_update()
        memberships = memberships.select_for_update()

    if administrators.first() is not None:
        return TeamAccess(team, Membership.Role.ADMIN)
    membership = memberships.first()
    if membership is None:
        raise Http404
    if edit and membership.role not in (Membership.Role.ADMIN, Membership.Role.COACH):
        raise PermissionDenied("Tu membresía permite consultar este equipo.")
    return TeamAccess(team, membership.role)


def team_info(membership):
    team = membership.team
    return {
        "id": team.pk,
        "name": team.name,
        "club": team.club.name,
        "club_id": team.club_id,
        "level": team.level,
        "role": membership.role,
    }
