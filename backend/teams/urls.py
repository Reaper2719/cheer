from django.urls import path

from . import views

urlpatterns = [
    path("<int:team_id>/", views.team_detail),
    path("<int:team_id>/athletes/", views.add_athlete),
]
