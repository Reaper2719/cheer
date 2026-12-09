import math

from rest_framework import serializers

from .models import Octave, Participant, Position, Routine


class ParticipantOutput(serializers.ModelSerializer):
    class Meta:
        model = Participant
        fields = ["id", "name", "number"]


class PositionOutput(serializers.ModelSerializer):
    participant_id = serializers.IntegerField()

    class Meta:
        model = Position
        fields = ["participant_id", "x", "y"]


class OctaveOutput(serializers.ModelSerializer):
    positions = PositionOutput(many=True)

    class Meta:
        model = Octave
        fields = ["id", "name", "positions"]


class RoutineOutput(serializers.ModelSerializer):
    participants = ParticipantOutput(many=True)
    octaves = OctaveOutput(many=True)

    class Meta:
        model = Routine
        fields = ["id", "name", "participants", "octaves"]


class NewRoutineInput(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    athlete_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), min_length=1, max_length=100)

    def validate_athlete_ids(self, ids):
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError("Cada atleta debe estar incluido una sola vez.")
        return ids


class NewOctaveInput(serializers.Serializer):
    name = serializers.CharField(max_length=50)
    source_id = serializers.IntegerField(min_value=1, required=False)


class Coordinate(serializers.FloatField):
    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if not math.isfinite(value):
            raise serializers.ValidationError("La coordenada debe ser un número finito.")
        return value


class PositionInput(serializers.Serializer):
    participant_id = serializers.IntegerField(min_value=1)
    x = Coordinate(min_value=0, max_value=1)
    y = Coordinate(min_value=0, max_value=1)


class FormationInput(serializers.Serializer):
    positions = PositionInput(many=True, min_length=1, max_length=100)
