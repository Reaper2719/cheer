import hashlib
import logging
import secrets
from datetime import timedelta
from smtplib import SMTPException
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import BadHeaderError, send_mail
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.cache import never_cache
from rest_framework import serializers, status
from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from accounts.identity import normalize_email

from .access import get_club_membership
from .models import Club, ClubMembership, Membership, Team
from .presentation import club_detail, invitation_info


logger = logging.getLogger(__name__)


class ClubTeamInput(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    level = serializers.CharField(max_length=50)


class CoachTeamsInput(serializers.Serializer):
    team_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), max_length=100)


class InviteInput(CoachTeamsInput):
    email = serializers.EmailField(max_length=254)
    team_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), min_length=1, max_length=100)


def validated(serializer, data):
    incoming = serializer(data=data)
    incoming.is_valid(raise_exception=True)
    return incoming.validated_data


def current_club(request, club_id, *, edit=False):
    membership = get_club_membership(request.user, club_id, edit=edit)
    if edit:
        return Club.objects.select_for_update().get(pk=club_id)
    return membership.club


def selected_teams(club, team_ids):
    if len(set(team_ids)) != len(team_ids):
        raise ValidationError({"team_ids": "Selecciona cada equipo una sola vez."})
    teams = list(club.teams.filter(pk__in=team_ids).order_by("name", "id"))
    if len(teams) != len(team_ids):
        raise ValidationError({"team_ids": "Selecciona solo equipos de este club."})
    return teams


def revoke_prior_invitations(club, email):
    now = timezone.now()
    club.invitations.filter(
        email=normalize_email(email), accepted_at__isnull=True, revoked_at__isnull=True, expires_at__gt=now
    ).update(revoked_at=now)


def deliver_invitation(invitation, url):
    if not settings.PEDANA_SEND_INVITATION_EMAIL:
        return "link"
    try:
        sent = send_mail(
            "Invitación a Pedana",
            (
                f"{invitation.club.name} te invitó a entrenar en Pedana. "
                f"Abre este enlace para aceptar la invitación: {url}\n\n"
                "El enlace vence después de 7 días."
            ),
            settings.DEFAULT_FROM_EMAIL,
            [invitation.email],
        )
        return "email" if sent else "link"
    except (BadHeaderError, SMTPException, OSError):
        logger.warning("No se pudo enviar una invitación de Pedana por correo.")
        return "link"


@never_cache
@api_view(["GET"])
def detail(request, club_id):
    return Response(club_detail(current_club(request, club_id)))


@never_cache
@api_view(["POST"])
@transaction.atomic
def add_team(request, club_id):
    club = current_club(request, club_id, edit=True)
    data = validated(ClubTeamInput, request.data)
    if club.teams.filter(name__iexact=data["name"], level__iexact=data["level"]).exists():
        raise ValidationError({"name": "Ya existe un equipo con ese nombre y nivel."})
    Team.objects.create(club=club, **data)
    return Response(club_detail(club), status=status.HTTP_201_CREATED)


@never_cache
@api_view(["POST"])
def send_invitation(request, club_id):
    with transaction.atomic():
        club = current_club(request, club_id, edit=True)
        data = validated(InviteInput, request.data)
        email = normalize_email(data["email"])
        teams = selected_teams(club, data["team_ids"])
        revoke_prior_invitations(club, email)
        token = secrets.token_urlsafe(32)
        invitation = club.invitations.create(
            email=email,
            invited_by=request.user,
            token_digest=hashlib.sha256(token.encode("ascii")).hexdigest(),
            expires_at=timezone.now() + timedelta(days=7),
        )
        invitation.teams.set(teams)

    path = "/?" + urlencode({"invite": token})
    url = settings.PEDANA_PUBLIC_ORIGIN + path if settings.PEDANA_PUBLIC_ORIGIN else request.build_absolute_uri(path)
    return Response(
        {"invitation_url": url, "delivery": deliver_invitation(invitation, url), "invitation": invitation_info(invitation)},
        status=status.HTTP_201_CREATED,
    )


@never_cache
@api_view(["PATCH"])
@transaction.atomic
def assign_coach(request, club_id, user_id):
    club = current_club(request, club_id, edit=True)
    data = validated(CoachTeamsInput, request.data)
    teams = selected_teams(club, data["team_ids"])
    coach = get_object_or_404(
        get_user_model().objects.filter(
            team_memberships__team__club=club,
            team_memberships__role__in=[Membership.Role.COACH, Membership.Role.ADMIN],
        ).distinct(),
        pk=user_id,
    )
    if ClubMembership.objects.filter(club=club, user=coach, role=ClubMembership.Role.ADMIN, active=True).exists():
        raise ValidationError({"team_ids": "La administración del club ya tiene acceso a todos sus equipos."})

    retained_ids = [team.pk for team in teams]
    Membership.objects.filter(
        team__club=club, user=coach, role__in=[Membership.Role.COACH, Membership.Role.ADMIN]
    ).exclude(team_id__in=retained_ids).update(active=False)
    for team in teams:
        membership, _ = Membership.objects.get_or_create(team=team, user=coach, defaults={"role": Membership.Role.COACH})
        fields = []
        if not membership.active:
            membership.active = True
            fields.append("active")
        if membership.role == Membership.Role.VIEWER:
            membership.role = Membership.Role.COACH
            fields.append("role")
        if fields:
            membership.save(update_fields=fields)

    if coach.email:
        revoke_prior_invitations(club, coach.email)
    return Response(club_detail(club))


@never_cache
@api_view(["DELETE"])
@transaction.atomic
def revoke_invitation(request, club_id, invitation_id):
    club = current_club(request, club_id, edit=True)
    invitation = get_object_or_404(club.invitations.all(), pk=invitation_id)
    if invitation.status not in ("pending", "revoked"):
        raise ValidationError({"detail": "Solo puedes revocar una invitación pendiente."})
    if invitation.revoked_at is None:
        invitation.revoked_at = timezone.now()
        invitation.save(update_fields=["revoked_at"])
    return Response(club_detail(club))
