from django.urls import path

from . import views

urlpatterns = [
    path("", views.create_routine),
    path("<int:routine_id>/", views.routine_detail),
    path("<int:routine_id>/octaves/", views.add_octave),
    path("<int:routine_id>/octaves/<int:octave_id>/positions/", views.save_formation),
]
