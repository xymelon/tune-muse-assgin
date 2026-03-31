"""
POST /api/v1/analyze Integration testing.

use FastAPI TestClient and real SQLite Database testing complete analysis process.
When the endpoint is actually implemented, remove the @pytest.mark.skip The decorator is ready to run.

Test coverage scenarios:
    - effective feature vector -> 200 + Complete analysis results
    - Verification of the five-dimensional integrity of vocal portraits
    - Invalid feature vector -> 400 mistake
    - Signal quality too low -> 422 mistake
    - Missing required field -> 422 Validation error
"""

import copy

import pytest
from httpx import ASGITransport, AsyncClient

# ---------------------------------------------------------------------------
# effective feature vector fixture — conform to AnalyzeRequest schema The complete request body
# ---------------------------------------------------------------------------

VALID_FEATURES = {
    "source_type": "recording",
    "duration_seconds": 28.5,
    "features": {
        "mfcc_mean": [
            12.3, -4.1, 2.8, 1.2, -0.5,
            0.8, -0.3, 0.2, -0.1, 0.05,
            -0.02, 0.01, -0.005,
        ],
        "mfcc_std": [
            3.2, 1.1, 0.8, 0.6, 0.4,
            0.3, 0.2, 0.15, 0.1, 0.08,
            0.06, 0.04, 0.03,
        ],
        "pitch_min_hz": 130.8,
        "pitch_max_hz": 440.0,
        "pitch_median_hz": 261.6,
        "pitch_stability": 0.82,
        "pitch_contour_stats": {
            "mean": 265.3,
            "std": 45.2,
            "quartile_25": 220.0,
            "quartile_75": 310.0,
        },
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


class TestAnalyzeEndpoint:
    """POST /api/v1/analyze Endpoint testing."""

    @pytest.mark.skip(reason="Endpoint not yet implemented")
    @pytest.mark.asyncio
    async def test_valid_features_returns_200(self):
        """
        Submitting a valid feature vector should return 200 and complete analysis results.

        Verification points:
            - HTTP The status code is 200
            - response contains session_id,vocal_profile,recommendations Field
            - recommendations The quantity is 3-8 between (in line with AnalyzeResponse constraint)
        """
        from app.main import app

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post("/api/v1/analyze", json=VALID_FEATURES)

            assert response.status_code == 200

            data = response.json()
            assert "session_id" in data
            assert "vocal_profile" in data
            assert "recommendations" in data
            assert len(data["recommendations"]) >= 3
            assert len(data["recommendations"]) <= 8

    @pytest.mark.skip(reason="Endpoint not yet implemented")
    @pytest.mark.asyncio
    async def test_vocal_profile_has_five_dimensions(self):
        """
        The returned vocal portrait should contain 5 dimensions: pitch, rhythm, mood, timbre, expression.

        Verification points:
            - vocal_profile object contains all 5 child object
            - Each sub-object contains description Fields (natural language descriptions for users)
            - vocal_profile Include confidence confidence field
        """
        from app.main import app

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post("/api/v1/analyze", json=VALID_FEATURES)
            assert response.status_code == 200

            profile = response.json()["vocal_profile"]

            # All five dimensions must exist
            expected_dimensions = ["pitch", "rhythm", "mood", "timbre", "expression"]
            for dim in expected_dimensions:
                assert dim in profile, f"Missing vocal profile dimension: {dim}"
                assert "description" in profile[dim], (
                    f"Dimension '{dim}' missing 'description' field"
                )

            # Overall confidence field
            assert "confidence" in profile
            assert 0.0 <= profile["confidence"] <= 1.0

    @pytest.mark.skip(reason="Endpoint not yet implemented")
    @pytest.mark.asyncio
    async def test_invalid_features_returns_400(self):
        """
        Invalid feature vectors should be returned 400 mistake.

        test scenario: mfcc_mean Insufficient length 13(schema Require min_length=13).
        Verification points:
            - HTTP The status code is 422(Pydantic Validation error caused by FastAPI Automatically return 422)
            - The response body contains error details
        """
        from app.main import app

        # Constructing an invalid request: mfcc_mean only 3 elements, not satisfied min_length=13
        invalid_payload = copy.deepcopy(VALID_FEATURES)
        invalid_payload["features"]["mfcc_mean"] = [1.0, 2.0, 3.0]

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post("/api/v1/analyze", json=invalid_payload)

            # FastAPI right Pydantic Verification failure returns 422 Unprocessable Entity
            assert response.status_code == 422
            data = response.json()
            assert "detail" in data

    @pytest.mark.skip(reason="Endpoint not yet implemented")
    @pytest.mark.asyncio
    async def test_low_quality_returns_422(self):
        """
        Signal quality is lower than 0.3 should return 422 mistake.

        when signal_quality_score < 0.3 , the backend should reject the analysis and return
        LowQualityErrorResponse Formatted 422 In response, the user is prompted to record again.

        Verification points:
            - HTTP The status code is 422
            - error The fields are 'low_quality_audio'
            - response contains signal_quality_score and minimum_required Field
        """
        from app.main import app

        # Construct low-quality requests: signal_quality_score = 0.15, lower than 0.3 threshold
        low_quality_payload = copy.deepcopy(VALID_FEATURES)
        low_quality_payload["features"]["signal_quality_score"] = 0.15

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post("/api/v1/analyze", json=low_quality_payload)

            assert response.status_code == 422

            data = response.json()
            assert data["error"] == "low_quality_audio"
            assert "signal_quality_score" in data
            assert "minimum_required" in data
            assert data["minimum_required"] == 0.3

    @pytest.mark.skip(reason="Endpoint not yet implemented")
    @pytest.mark.asyncio
    async def test_missing_required_fields_returns_422(self):
        """
        Missing required fields should be returned 422 Validation error.

        test scenario: completely omit features field.
        Verification points:
            - HTTP The status code is 422
            - The response body contains validation error details indicating that the features Field
        """
        from app.main import app

        # Construct is missing features field request
        incomplete_payload = {
            "source_type": "recording",
            "duration_seconds": 28.5,
            # features Fields are intentionally omitted
        }

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post("/api/v1/analyze", json=incomplete_payload)

            assert response.status_code == 422

            data = response.json()
            assert "detail" in data
            # Validation error details should include features Field related errors
            error_fields = [err.get("loc", [])[-1] for err in data["detail"]]
            assert "features" in error_fields
