from django.contrib.admin.apps import AdminConfig


class PedanaAdminConfig(AdminConfig):
    default_site = "pedana.admin.PedanaAdminSite"
