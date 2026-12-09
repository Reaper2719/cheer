from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("accounts.urls")),
    path("api/clubs/", include("teams.club_urls")),
    path("api/teams/", include("teams.urls")),
    path("api/teams/<int:team_id>/routines/", include("routines.urls")),
]
