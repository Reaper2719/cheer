from .models import ClubMembership, Membership


def club_team_info(team):
    return {"id": team.pk, "name": team.name, "level": team.level}


def club_info(club):
    return {"id": club.pk, "name": club.name, "city": club.city}


def invitation_info(invitation):
    return {
        "id": invitation.pk,
        "email": invitation.email,
        "status": invitation.status,
        "teams": [
            club_team_info(team) for team in invitation.teams.all() if team.club_id == invitation.club_id
        ],
    }


def club_detail(club):
    teams = list(club.teams.order_by("name", "id"))
    visible_teams = [club_team_info(team) for team in teams]
    coaches = {}

    def describe(user, is_club_admin):
        return {
            "id": user.pk,
            "name": user.get_full_name() or user.get_username(),
            "email": user.email,
            "teams": visible_teams.copy() if is_club_admin else [],
            "is_club_admin": is_club_admin,
        }

    administrators = ClubMembership.objects.filter(
        club=club, active=True, role=ClubMembership.Role.ADMIN, user__is_active=True
    ).select_related("user")
    for administrator in administrators:
        coaches[administrator.user_id] = describe(administrator.user, True)

    memberships = (
        Membership.objects.filter(
            team__club=club, role__in=[Membership.Role.COACH, Membership.Role.ADMIN], user__is_active=True
        )
        .select_related("team", "user")
        .order_by("team__name", "team_id")
    )
    for membership in memberships:
        if membership.user_id not in coaches:
            coaches[membership.user_id] = describe(membership.user, False)
        coach = coaches[membership.user_id]
        if membership.active and not coach["is_club_admin"]:
            coach["teams"].append(club_team_info(membership.team))

    invitations = club.invitations.prefetch_related("teams").order_by("-created_at", "-id")
    return {
        **club_info(club),
        "teams": visible_teams,
        "coaches": sorted(coaches.values(), key=lambda coach: (coach["name"].casefold(), coach["id"])),
        "invitations": [invitation_info(invitation) for invitation in invitations],
    }
