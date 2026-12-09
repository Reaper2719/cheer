import json

from django.contrib.auth import authenticate, login, logout
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from teams.access import team_info
from teams.models import Membership


def session_data(user):
    if not user.is_authenticated:
        return {"user": None, "teams": []}
    memberships = Membership.objects.filter(user=user, active=True).select_related("team__club").order_by("team__name", "id")
    return {
        "user": {"username": user.get_username(), "name": user.get_full_name() or user.get_username()},
        "teams": [team_info(membership) for membership in memberships],
    }


@never_cache
@require_GET
@ensure_csrf_cookie
def session_view(request):
    return JsonResponse(session_data(request.user))


@never_cache
@require_POST
@csrf_protect
def login_view(request):
    if request.content_type != "application/json":
        return JsonResponse({"detail": "Envía los datos en formato JSON."}, status=415)
    try:
        body = json.loads(request.body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JsonResponse({"detail": "El contenido no es JSON válido."}, status=400)
    if not isinstance(body, dict) or any(not isinstance(body.get(key), str) for key in ("username", "password")):
        return JsonResponse({"detail": "Ingresa tu usuario y contraseña."}, status=400)
    user = authenticate(request, username=body["username"].strip(), password=body["password"])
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
