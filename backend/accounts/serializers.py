from rest_framework import serializers


class LoginInput(serializers.Serializer):
    username = serializers.CharField(max_length=254)
    password = serializers.CharField(max_length=4096, trim_whitespace=False)


class NewAccountInput(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    password = serializers.CharField(max_length=4096, trim_whitespace=False)


class ClubRegistrationInput(NewAccountInput):
    club_name = serializers.CharField(max_length=100)
    city = serializers.CharField(max_length=100)
    email = serializers.EmailField(max_length=254)
