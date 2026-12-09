from django.urls import path

from . import views

urlpatterns = [
    path("overview/", views.team_overview),
    path("<int:team_id>/", views.team_detail),
    path("<int:team_id>/athletes/", views.add_athlete),
    path("<int:team_id>/athletes/<int:athlete_id>/", views.update_athlete),
]
