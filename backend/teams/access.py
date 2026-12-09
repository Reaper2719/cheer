from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied

from .models import Membership


def get_membership(user, team_id, *, edit=False):
    memberships = Membership.objects.filter(user=user, team_id=team_id, active=True).select_related("team__club")
    if edit:
        # Write handlers wrap their entire operation in a transaction.
        memberships = memberships.select_for_update(of=("self",))
    membership = get_object_or_404(memberships)
    if edit and membership.role not in (Membership.Role.ADMIN, Membership.Role.COACH):
        raise PermissionDenied("Tu membresía permite consultar este equipo.")
    return membership


def team_info(membership):
    team = membership.team
    return {
        "id": team.pk,
        "name": team.name,
        "club": team.club.name,
        "level": team.level,
        "role": membership.role,
    }
