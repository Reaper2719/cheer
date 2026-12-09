import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured


SECRET_KEY = os.environ.get("PEDANA_SECRET_KEY")
if not SECRET_KEY:
    raise ImproperlyConfigured("PEDANA_SECRET_KEY is required.")

DEBUG = os.environ.get("PEDANA_DEBUG") == "1"
BASE_DIR = Path(__file__).resolve().parent.parent
ALLOWED_HOSTS = os.environ.get("PEDANA_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
CSRF_TRUSTED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get("PEDANA_CSRF_TRUSTED_ORIGINS", "").split(",")
    if origin.strip()
]
if os.environ.get("PEDANA_TRUST_PROXY") == "1":
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
if os.environ.get("PEDANA_SECURE_COOKIES") == "1":
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True

ROOT_URLCONF = "pedana.urls"
WSGI_APPLICATION = "pedana.wsgi.application"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
INSTALLED_APPS = [
    "pedana.admin_config.PedanaAdminConfig",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "teams",
    "routines",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("PEDANA_DB_NAME", "pedana"),
        "USER": os.environ.get("PEDANA_DB_USER", "pedana"),
        "PASSWORD": os.environ.get("PEDANA_DB_PASSWORD", ""),
        "HOST": os.environ.get("PEDANA_DB_HOST", "127.0.0.1"),
        "PORT": os.environ.get("PEDANA_DB_PORT", "5432"),
    }
}
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
}
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": f"django.contrib.auth.password_validation.{validator}"}
    for validator in (
        "UserAttributeSimilarityValidator",
        "MinimumLengthValidator",
        "CommonPasswordValidator",
        "NumericPasswordValidator",
    )
]

PEDANA_PUBLIC_ORIGIN = os.environ.get("PEDANA_PUBLIC_ORIGIN", "").rstrip("/")
PEDANA_SEND_INVITATION_EMAIL = os.environ.get("PEDANA_SEND_INVITATION_EMAIL") == "1"
EMAIL_BACKEND = os.environ.get(
    "PEDANA_EMAIL_BACKEND", "django.core.mail.backends.smtp.EmailBackend"
)
EMAIL_HOST = os.environ.get("PEDANA_EMAIL_HOST", "localhost")
EMAIL_PORT = int(os.environ.get("PEDANA_EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("PEDANA_EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("PEDANA_EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.environ.get("PEDANA_EMAIL_USE_TLS", "1") == "1"
EMAIL_USE_SSL = os.environ.get("PEDANA_EMAIL_USE_SSL", "0") == "1"
EMAIL_TIMEOUT = 8
DEFAULT_FROM_EMAIL = os.environ.get("PEDANA_FROM_EMAIL", "Pedana <pedana@localhost>")

LANGUAGE_CODE = "es-co"
TIME_ZONE = "America/Bogota"
USE_TZ = True
STATIC_URL = "/static/"
