from django.urls import path

from . import club_views

urlpatterns = [
    path("<int:club_id>/", club_views.detail),
    path("<int:club_id>/teams/", club_views.add_team),
    path("<int:club_id>/invitations/", club_views.send_invitation),
    path("<int:club_id>/invitations/<int:invitation_id>/", club_views.revoke_invitation),
    path("<int:club_id>/coaches/<int:user_id>/", club_views.assign_coach),
]
