import hashlib
import json
import re

from django.contrib.auth import authenticate, login, logout
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST, require_http_methods

from teams.access import TeamAccess, club_memberships, team_info
from teams.models import Club, ClubMembership, Invitation, Membership, Team
from teams.presentation import club_info, club_team_info

from .identity import create_account, normalize_email, user_by_email
from .serializers import ClubRegistrationInput, LoginInput, NewAccountInput


def session_data(user):
    if not user.is_authenticated:
        return {"user": None, "teams": [], "clubs": []}
    clubs = list(club_memberships(user).select_related("club").order_by("club__name", "club_id"))
    access = {
        item.team_id: item
        for item in Membership.objects.filter(user=user, active=True).select_related("team__club")
    }
    for team in Team.objects.filter(club_id__in=[item.club_id for item in clubs]).select_related("club"):
        access[team.pk] = TeamAccess(team, Membership.Role.ADMIN)
    sorted_access = sorted(access.values(), key=lambda item: (item.team.name.casefold(), item.team.pk))
    return {
        "user": {
            "id": user.pk,
            "username": user.get_username(),
            "name": user.get_full_name() or user.get_username(),
            "email": user.email,
        },
        "teams": [team_info(membership) for membership in sorted_access],
        "clubs": [club_info(membership.club) for membership in clubs],
    }


def parse_object(request):
    if request.content_type != "application/json":
        return None, JsonResponse({"detail": "Envía los datos en formato JSON."}, status=415)
    try:
        data = json.loads(request.body)
    except (UnicodeDecodeError, ValueError):
        return None, JsonResponse({"detail": "El contenido no es JSON válido."}, status=400)
    if not isinstance(data, dict):
        return None, JsonResponse({"detail": "El contenido debe ser un objeto JSON."}, status=400)
    return data, None


def parse_fields(request, serializer_type):
    data, error = parse_object(request)
    if error is not None:
        return None, error
    serializer = serializer_type(data=data)
    if not serializer.is_valid():
        return None, JsonResponse(serializer.errors, status=400)
    return serializer.validated_data, None


@never_cache
@require_GET
@ensure_csrf_cookie
def session_view(request):
    return JsonResponse(session_data(request.user))


@never_cache
@require_POST
@csrf_protect
def login_view(request):
    data, error = parse_fields(request, LoginInput)
    if error is not None:
        return error
    username = data["username"]
    if "@" in username:
        match = user_by_email(username)
        if match is not None:
            username = match.get_username()
    user = authenticate(request, username=username, password=data["password"])
    if user is None:
        return JsonResponse({"detail": "Usuario o contraseña incorrectos."}, status=401)
    login(request, user)
    return JsonResponse(session_data(user))


@never_cache
@require_POST
@csrf_protect
def logout_view(request):
    logout(request)
    return JsonResponse(session_data(request.user))


@never_cache
@require_POST
@csrf_protect
@transaction.atomic
def register_club(request):
    if request.user.is_authenticated:
        return JsonResponse({"detail": "Cierra sesión para registrar un club con una cuenta nueva."}, status=409)
    data, error = parse_fields(request, ClubRegistrationInput)
    if error is not None:
        return error
    club_name = data.pop("club_name")
    city = data.pop("city")
    try:
        user = create_account(**data)
    except ValidationError as error:
        return JsonResponse(error.message_dict, status=400)
    club = Club.objects.create(name=club_name, city=city)
    ClubMembership.objects.create(club=club, user=user)
    login(request, user)
    return JsonResponse(session_data(user), status=201)


def invitation_not_available():
    return JsonResponse({"detail": "Esta invitación ya no está disponible."}, status=404)


def accept_invitation(request, invitation, teams):
    existing = user_by_email(invitation.email)
    if request.user.is_authenticated:
        if normalize_email(request.user.email) != invitation.email:
            return JsonResponse({"detail": "Entra con la cuenta del correo invitado."}, status=403)
        user = request.user
    elif existing is not None:
        return JsonResponse({"detail": "Inicia sesión con el correo invitado para aceptar."}, status=401)
    else:
        data, error = parse_fields(request, NewAccountInput)
        if error is not None:
            return error
        try:
            user = create_account(email=invitation.email, **data)
        except ValidationError as error:
            return JsonResponse(error.message_dict, status=400)

    for team in teams:
        membership, _ = Membership.objects.get_or_create(user=user, team=team, defaults={"role": Membership.Role.COACH})
        fields = []
        if not membership.active:
            membership.active = True
            fields.append("active")
        if membership.role == Membership.Role.VIEWER:
            membership.role = Membership.Role.COACH
            fields.append("role")
        if fields:
            membership.save(update_fields=fields)
    invitation.accepted_by = user
    invitation.accepted_at = timezone.now()
    invitation.save(update_fields=["accepted_by", "accepted_at"])
    if not request.user.is_authenticated:
        login(request, user)
    return JsonResponse(session_data(user))


@never_cache
@require_http_methods(["GET", "POST"])
@csrf_protect
@ensure_csrf_cookie
@transaction.atomic
def invitation_view(request, token):
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        return invitation_not_available()
    token_digest = hashlib.sha256(token.encode("ascii")).hexdigest()
    invitation = Invitation.objects.filter(token_digest=token_digest).select_related("club").first()
    if invitation is None:
        return invitation_not_available()
    if request.method == "POST":
        # Club writes and acceptance lock the same club before changing invitations or team grants.
        Club.objects.select_for_update().get(pk=invitation.club_id)
        invitation = get_object_or_404(Invitation.objects.select_for_update(), pk=invitation.pk)
    teams = list(invitation.teams.filter(club_id=invitation.club_id).order_by("name", "id"))
    if invitation.status != "pending" or not teams:
        return invitation_not_available()
    if request.method == "POST":
        return accept_invitation(request, invitation, teams)
    return JsonResponse(
        {
            "email": invitation.email,
            "club": club_info(invitation.club),
            "teams": [club_team_info(team) for team in teams],
            "requires_account": user_by_email(invitation.email) is None,
        }
    )
