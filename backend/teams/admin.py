from django.contrib import admin

from .models import Athlete, Club, Membership, Team


@admin.register(Membership)
class MembershipAdmin(admin.ModelAdmin):
    list_display = ("team", "user", "role", "active")
    list_filter = ("team", "role", "active")


admin.site.register([Club, Team, Athlete])
