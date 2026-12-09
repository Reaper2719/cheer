from django.db import transaction

from .models import Athlete


@transaction.atomic
def rename_athlete(athlete_id, name):
    athlete = Athlete.objects.select_for_update().get(pk=athlete_id)
    if athlete.name != name:
        athlete.name = name
        athlete.save(update_fields=["name"])
    athlete.routine_entries.exclude(name=name).update(name=name)
    return athlete
