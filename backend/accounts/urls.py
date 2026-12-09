from django.urls import path

from . import views

urlpatterns = [
    path("session/", views.session_view),
    path("login/", views.login_view),
    path("logout/", views.logout_view),
    path("invitations/<str:token>/", views.invitation_view),
]
