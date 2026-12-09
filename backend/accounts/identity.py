import hashlib

from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction


def normalize_email(email):
    return email.strip().lower()


def user_by_email(email):
    return get_user_model().objects.filter(email__iexact=normalize_email(email)).first()


def create_account(*, name, email, password):
    email = normalize_email(email)
    if user_by_email(email) is not None:
        raise ValidationError({"email": "Ya existe una cuenta con ese correo."})
    # The unique username also prevents concurrent registrations of the same email.
    account_id = hashlib.sha256(email.encode("utf-8")).hexdigest()
    user = get_user_model()(username=f"pedana_{account_id}", first_name=name, email=email)
    try:
        password_validation.validate_password(password, user)
    except ValidationError as error:
        raise ValidationError({"password": error.messages}) from error
    user.set_password(password)
    try:
        with transaction.atomic():
            user.save()
    except IntegrityError as error:
        if user_by_email(email) is None:
            raise
        raise ValidationError({"email": "Ya existe una cuenta con ese correo."}) from error
    return user
