"""
POST /api/v1/analyze Contract Test.

verify Pydantic model with API contract document (contracts/api.md) consistency,
Make sure to request/response schema The changes will not break the front-end and back-end protocols.
"""

import pytest
from pydantic import ValidationError
from app.models.schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    AudioFeaturesInput,
    VocalProfileResponse,
    RecommendationResponse,
    ConfidenceLevel,
    SessionStatus,
    SourceType,
    ErrorResponse,
    LowQualityErrorResponse,
)


# valid request fixture,match contracts/api.md Examples in
VALID_REQUEST_DATA = {
    "source_type": "recording",
    "duration_seconds": 28.5,
    "features": {
        "mfcc_mean": [12.3, -4.1, 2.8, 1.2, -0.5, 0.8, -0.3, 0.2, -0.1, 0.05, -0.02, 0.01, -0.005],
        "mfcc_std": [3.2, 1.1, 0.8, 0.6, 0.4, 0.3, 0.2, 0.15, 0.1, 0.08, 0.06, 0.04, 0.03],
        "pitch_min_hz": 130.8,
        "pitch_max_hz": 440.0,
        "pitch_median_hz": 261.6,
        "pitch_stability": 0.82,
        "pitch_contour_stats": {"mean": 265.3, "std": 45.2, "quartile_25": 220.0, "quartile_75": 310.0},
        "tempo_bpm": 92,
        "rhythm_regularity": 0.75,
        "spectral_centroid_mean": 2100.5,
        "spectral_centroid_std": 450.2,
        "spectral_flatness_mean": 0.12,
        "spectral_rolloff_mean": 4200.0,
        "zero_crossing_rate_mean": 0.08,
        "rms_mean": 0.15,
        "rms_std": 0.04,
        "chroma_mean": [0.5, 0.3, 0.2, 0.4, 0.6, 0.3, 0.2, 0.5, 0.4, 0.3, 0.2, 0.4],
        "signal_quality_score": 0.88,
    },
}


class TestAnalyzeRequestContract:
    """verify AnalyzeRequest The model accepts all fields defined in the contract document."""

    def test_accepts_valid_request(self):
        """The request data in the contract example should be parsed successfully."""
        req = AnalyzeRequest(**VALID_REQUEST_DATA)
        assert req.source_type == SourceType.RECORDING
        assert req.duration_seconds == 28.5
        assert len(req.features.mfcc_mean) == 13

    def test_rejects_invalid_source_type(self):
        """Illegal ones should be rejected source_type value."""
        data = {**VALID_REQUEST_DATA, "source_type": "invalid"}
        with pytest.raises(ValidationError):
            AnalyzeRequest(**data)

    def test_rejects_duration_out_of_range(self):
        """should be refused to exceed 5-180 The duration in the seconds range."""
        data = {**VALID_REQUEST_DATA, "duration_seconds": 2.0}
        with pytest.raises(ValidationError):
            AnalyzeRequest(**data)

    def test_rejects_wrong_mfcc_length(self):
        """should be rejected 13 dimensional MFCC vector."""
        features = {**VALID_REQUEST_DATA["features"], "mfcc_mean": [1.0] * 10}
        data = {**VALID_REQUEST_DATA, "features": features}
        with pytest.raises(ValidationError):
            AnalyzeRequest(**data)

    def test_rejects_pitch_min_greater_than_max(self):
        """pitch_max_hz must be greater than pitch_min_hz."""
        features = {**VALID_REQUEST_DATA["features"], "pitch_min_hz": 500.0, "pitch_max_hz": 200.0}
        data = {**VALID_REQUEST_DATA, "features": features}
        with pytest.raises(ValidationError):
            AnalyzeRequest(**data)

    def test_accepts_null_tempo(self):
        """tempo_bpm can be null."""
        features = {**VALID_REQUEST_DATA["features"], "tempo_bpm": None}
        data = {**VALID_REQUEST_DATA, "features": features}
        req = AnalyzeRequest(**data)
        assert req.features.tempo_bpm is None


class TestAnalyzeResponseContract:
    """verify AnalyzeResponse The model matches the response structure of the contract document."""

    def test_response_schema_structure(self):
        """The response should contain session_id, status, vocal_profile, recommendations."""
        # Verify the model has the expected fields
        fields = AnalyzeResponse.model_fields
        assert "session_id" in fields
        assert "status" in fields
        assert "vocal_profile" in fields
        assert "recommendations" in fields

    def test_confidence_levels_match_contract(self):
        """The recommendation confidence level should be high/medium/exploratory."""
        assert ConfidenceLevel.HIGH == "high"
        assert ConfidenceLevel.MEDIUM == "medium"
        assert ConfidenceLevel.EXPLORATORY == "exploratory"

    def test_recommendation_count_constraint(self):
        """Recommended quantities should be limited to 3-8 indivual."""
        field = AnalyzeResponse.model_fields["recommendations"]
        assert field.metadata  # Should have min_length/max_length


class TestErrorResponseContract:
    """Validate error response model."""

    def test_error_response_structure(self):
        """ErrorResponse should contain error, message, details field."""
        err = ErrorResponse(error="validation_error", message="test")
        assert err.error == "validation_error"
        assert err.details is None

    def test_low_quality_error_response(self):
        """LowQualityErrorResponse should contain signal_quality_score."""
        err = LowQualityErrorResponse(
            message="Quality too low",
            signal_quality_score=0.18,
        )
        assert err.error == "low_quality_audio"
        assert err.minimum_required == 0.3
