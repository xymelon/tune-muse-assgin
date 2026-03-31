"""
recommendation Service unit testing is recommended.

Test rule engine scoring logic, recommendation quantity constraints, confidence assignments, and explanation template population.

Module under test:
    backend/app/services/recommendation.py
    - async def get_recommendations(profile: VocalProfileResponse) -> list[RecommendationResponse]
    - def _assign_confidence(score: float, rank: int) -> ConfidenceLevel
    - def _generate_explanation(profile, direction, score) -> str
    - and the internal five-dimensional scoring function

Test strategy:
    - Scoring logic test: Construct a specific vocal portrait and assert a specific direction to obtain high scores
    - Constraint testing: Verify that the recommended number is in 3-8 between
    - Confidence test: Verification score to high/medium/exploratory mapping
    - Explain template testing: verify the replacement of portrait features in the template
    - LLM Fallback Testing: Verification LLM Fallback to the rule engine when exception occurs

dependent Pydantic Model:
    - VocalProfileResponse(Full audio image)
    - RecommendationResponse(recommended results)
    - ConfidenceLevel(confidence enumeration)

How to run:
    cd backend && pytest tests/unit/test_recommendation.py -v
"""

import pytest

# ---------------------------------------------------------------------------
# Cancel the following import comments after the recommended service is improved.
# ---------------------------------------------------------------------------
# from app.services.recommendation import (
#     get_recommendations,
#     _assign_confidence,
#     _generate_explanation,
#     _score_pitch_match,
#     _score_timbre_match,
#     _score_mood_match,
#     _score_rhythm_match,
#     _score_expression_match,
# )
# from app.models.schemas import (
#     VocalProfileResponse,
#     VocalProfilePitch,
#     VocalProfileRhythm,
#     VocalProfileMood,
#     VocalProfileTimbre,
#     VocalProfileExpression,
#     RecommendationResponse,
#     ConfidenceLevel,
# )


# ---------------------------------------------------------------------------
# Testing Aids: Constructing Standards VocalProfileResponse dictionary
# ---------------------------------------------------------------------------

def _make_pitch(
    range_low: str = "C3",
    range_high: str = "C5",
    comfortable_zone: str = "E3-E4",
    stability: float = 0.75,
    description: str = "Mid-range voice with good stability",
) -> dict:
    """
    Construct a legal VocalProfilePitch dictionary.

    The default value represents the pitch profile of a typical medium voice.

    Args:
        range_low: lowest nickname
        range_high: highest note
        comfortable_zone: Comfortable range
        stability: pitch stability (0.0-1.0)
        description: Description text

    Returns:
        dict: Can be passed directly to VocalProfilePitch(**dict) dictionary
    """
    return {
        "range_low": range_low,
        "range_high": range_high,
        "comfortable_zone": comfortable_zone,
        "stability": stability,
        "description": description,
    }


def _make_timbre(
    warmth: float = 0.7,
    brightness: float = 0.4,
    breathiness: float = 0.3,
    label: str = "Warm & Clear",
    description: str = "A warm voice with clear projection",
) -> dict:
    """
    Construct a legal VocalProfileTimbre dictionary.

    The default value represents a warm and clear timbre character.

    Args:
        warmth: Warmth (0.0-1.0)
        brightness: brightness (0.0-1.0)
        breathiness: Breathing level (0.0-1.0)
        label: Tone tag
        description: Description text

    Returns:
        dict: Can be passed directly to VocalProfileTimbre(**dict) dictionary
    """
    return {
        "warmth": warmth,
        "brightness": brightness,
        "breathiness": breathiness,
        "label": label,
        "description": description,
    }


def _make_mood(
    valence: float = 0.6,
    energy: float = 0.4,
    tension: float = 0.3,
    label: str = "Reflective & Gentle",
    description: str = "A calm reflective mood",
) -> dict:
    """
    Construct a legal VocalProfileMood dictionary.

    The default value represents the emotional characteristics of calm reflection.

    Args:
        valence: positive/negative emotions (0.0-1.0)
        energy: energy level (0.0-1.0)
        tension: tension (0.0-1.0)
        label: Emotion tags
        description: Description text

    Returns:
        dict: Can be passed directly to VocalProfileMood(**dict) dictionary
    """
    return {
        "valence": valence,
        "energy": energy,
        "tension": tension,
        "label": label,
        "description": description,
    }


def _make_rhythm(
    tempo_bpm: float | None = 90.0,
    regularity: float = 0.6,
    description: str = "Moderate tempo with flexible rhythm",
) -> dict:
    """
    Construct a legal VocalProfileRhythm dictionary.

    The default value represents a medium-speed, moderately regular rhythm characteristic.

    Args:
        tempo_bpm: beat tempo (BPM), which can be None
        regularity: rhythmic regularity (0.0-1.0)
        description: Description text

    Returns:
        dict: Can be passed directly to VocalProfileRhythm(**dict) dictionary
    """
    return {
        "tempo_bpm": tempo_bpm,
        "regularity": regularity,
        "description": description,
    }


def _make_expression(
    vibrato: float = 0.5,
    dynamic_range: float = 0.5,
    articulation: str = "legato",
    description: str = "Moderate expression with smooth phrasing",
) -> dict:
    """
    Construct a legal VocalProfileExpression dictionary.

    The default value represents moderate expressiveness characteristics.

    Args:
        vibrato: vibrato intensity (0.0-1.0)
        dynamic_range: dynamic range (0.0-1.0)
        articulation: pronunciation (legato/staccato/mixed)
        description: Description text

    Returns:
        dict: Can be passed directly to VocalProfileExpression(**dict) dictionary
    """
    return {
        "vibrato": vibrato,
        "dynamic_range": dynamic_range,
        "articulation": articulation,
        "description": description,
    }


def _make_vocal_profile(**overrides) -> dict:
    """
    construct a complete VocalProfileResponse dictionary.

    The default values ​​represent a typical portrait of a medium-sized female voice, and all dimensions use the default values ​​of the above auxiliary functions.
    Passable overrides Override top-level fields (pitch/rhythm/mood/timbre/expression/confidence).

    Args:
        **overrides: Field key-value pairs that need to be covered, for example
            _make_vocal_profile(
                timbre=_make_timbre(warmth=0.9),
                confidence=0.85,
            )

    Returns:
        dict: Can be passed directly to VocalProfileResponse(**dict) dictionary
    """
    base = {
        "pitch": _make_pitch(),
        "rhythm": _make_rhythm(),
        "mood": _make_mood(),
        "timbre": _make_timbre(),
        "expression": _make_expression(),
        "confidence": 0.8,
    }
    base.update(overrides)
    return base


def _make_direction(**overrides) -> dict:
    """
    Construct a dictionary of song direction knowledge base entries to simulate knowledge base data.

    The default value represents a Ballad(lyrical song) direction, suitable for warm tones,
    Calm mood and medium range.

    Args:
        **overrides: Field key-value pairs that need to be covered

    Returns:
        dict: and directions.json A dictionary with consistent entry structure in
    """
    base = {
        "genre": "Ballad",
        "sub_style": "Classic Ballad",
        "active": True,
        "key_range": {"low": "C3", "high": "A4"},
        "timbre_affinity": {
            "warmth": [0.5, 1.0],
            "brightness": [0.2, 0.6],
            "breathiness": [0.1, 0.5],
        },
        "mood_affinity": {
            "valence": [0.3, 0.7],
            "energy": [0.2, 0.5],
            "tension": [0.1, 0.4],
        },
        "rhythm_requirements": {"regularity_min": 0.4},
        "tempo_range": {"low": 60, "high": 100},
        "expression_traits": ["vibrato", "dynamic_range", "legato"],
        "vocal_difficulty": 3,
        "example_songs": [
            "Someone Like You - Adele",
            "All of Me - John Legend",
        ],
        "explanation_templates": [
            "Your {timbre_label} voice and {mood_label} mood are a natural fit for classic ballads. "
            "With a range of {pitch_range} and {rhythm_description}, you can deliver emotional depth.",
        ],
    }
    base.update(overrides)
    return base


# ===========================================================================
# TestRuleEngineScoring -- Recommended scoring logic
# ===========================================================================


class TestRuleEngineScoring:
    """
    Test recommendation scoring logic.

    Verify that the rule engine can correctly determine the appropriate direction under different vocal portrait inputs.
    Assign a higher match score. The scoring is based on a five-dimensional weighted model:
    - Pitch range matching (30%)
    - timbre affinity (25%)
    - emotional fit (20%)
    - Rhythm Adaptability (15%)
    - expressive matching (10%)
    """

    @pytest.mark.skip(reason="Need to mock knowledge base")
    async def test_warm_timbre_scores_high_for_ballad(self):
        """
        Warm timbre image should be in Ballad Directions get high scores.

        Create a high degree of warmth (warmth=0.85) portrait to verify its relationship with Ballad direction
        (timbre_affinity.warmth=[0.5, 1.0]) to obtain high-pitched color points when matched.

        expected:
        - _score_timbre_match return value > 0.7
        - In the final recommendation results Ballad Relevant directions rank high
        """
        # profile = VocalProfileResponse(**_make_vocal_profile(
        #     timbre=_make_timbre(warmth=0.85, brightness=0.4, breathiness=0.3),
        # ))
        # direction = _make_direction()
        # timbre_score = _score_timbre_match(profile, direction)
        # assert timbre_score > 0.7, (
        #     f"Warm timbre (warmth=0.85) should score > 0.7 for Ballad, got {timbre_score}"
        # )
        pass

    @pytest.mark.skip(reason="Need to mock knowledge base")
    async def test_fast_rhythm_scores_high_for_dance_pop(self):
        """
        Fast-paced portraits should be Dance Pop Directions get high scores.

        Create a fast pace (tempo_bpm=128, regularity=0.8) portrait,
        Verify it is consistent with Dance Pop direction(tempo_range=[120, 140]) when matching
        Get high tempo points.

        expected:
        - _score_rhythm_match return value > 0.7
        """
        # profile = VocalProfileResponse(**_make_vocal_profile(
        #     rhythm=_make_rhythm(tempo_bpm=128.0, regularity=0.8),
        # ))
        # dance_pop_direction = _make_direction(
        #     genre="Dance Pop",
        #     sub_style="Electro Pop",
        #     tempo_range={"low": 120, "high": 140},
        #     rhythm_requirements={"regularity_min": 0.6},
        # )
        # rhythm_score = _score_rhythm_match(profile, dance_pop_direction)
        # assert rhythm_score > 0.7, (
        #     f"Fast rhythm (128 BPM) should score > 0.7 for Dance Pop, got {rhythm_score}"
        # )
        pass

    @pytest.mark.skip(reason="Need to mock knowledge base")
    async def test_recommendation_count_3_to_8(self):
        """
        The recommended quantity should be within 3-8 between.

        No matter how many directions there are in the knowledge base,get_recommendations Returned recommendation list
        The length should meet AnalyzeResponse constraints (min_length=3, max_length=8).

        expected:
        - 3 <= len(recommendations) <= 8
        - Each recommendation rank from 1 Start increasing continuously
        """
        # profile = VocalProfileResponse(**_make_vocal_profile())
        # recommendations = await get_recommendations(profile)
        # assert 3 <= len(recommendations) <= 8, (
        #     f"Expected 3-8 recommendations, got {len(recommendations)}"
        # )
        # # verify rank Continuously increasing
        # ranks = [r.rank for r in recommendations]
        # assert ranks == list(range(1, len(recommendations) + 1)), (
        #     f"Ranks should be sequential from 1, got {ranks}"
        # )
        pass

    @pytest.mark.skip(reason="Need to mock knowledge base")
    async def test_confidence_high_threshold(self):
        """
        Fraction >= 0.7 and rank <= 3 should be allocated 'high' Confidence.

        according to _assign_confidence Rules:
        - score >= 0.7 and rank <= 3 -> ConfidenceLevel.HIGH

        expected:
        - _assign_confidence(0.85, 1) == ConfidenceLevel.HIGH
        - _assign_confidence(0.75, 3) == ConfidenceLevel.HIGH
        """
        # assert _assign_confidence(0.85, 1) == ConfidenceLevel.HIGH
        # assert _assign_confidence(0.75, 3) == ConfidenceLevel.HIGH
        # assert _assign_confidence(0.70, 3) == ConfidenceLevel.HIGH
        pass

    @pytest.mark.skip(reason="Need to mock knowledge base")
    async def test_confidence_medium_threshold(self):
        """
        Fraction 0.5-0.7(or >= 0.7 but ranking > 3) should be allocated 'medium' Confidence.

        according to _assign_confidence Rules:
        - score >= 0.5 -> ConfidenceLevel.MEDIUM(When not satisfied HIGH condition)

        expected:
        - _assign_confidence(0.60, 2) == ConfidenceLevel.MEDIUM
        - _assign_confidence(0.80, 5) == ConfidenceLevel.MEDIUM (Ranking > 3)
        """
        # assert _assign_confidence(0.60, 2) == ConfidenceLevel.MEDIUM
        # assert _assign_confidence(0.55, 1) == ConfidenceLevel.MEDIUM
        # # High scores but low rankings MEDIUM
        # assert _assign_confidence(0.80, 5) == ConfidenceLevel.MEDIUM
        pass

    @pytest.mark.skip(reason="Need to mock knowledge base")
    async def test_confidence_exploratory_threshold(self):
        """
        Fraction < 0.5 should be allocated 'exploratory' Confidence.

        according to _assign_confidence Rules:
        - score < 0.5 -> ConfidenceLevel.EXPLORATORY

        expected:
        - _assign_confidence(0.40, 1) == ConfidenceLevel.EXPLORATORY
        - _assign_confidence(0.30, 6) == ConfidenceLevel.EXPLORATORY
        """
        # assert _assign_confidence(0.40, 1) == ConfidenceLevel.EXPLORATORY
        # assert _assign_confidence(0.30, 6) == ConfidenceLevel.EXPLORATORY
        # assert _assign_confidence(0.49, 3) == ConfidenceLevel.EXPLORATORY
        pass

    @pytest.mark.skip(reason="Need to mock knowledge base")
    async def test_explanation_references_profile_traits(self):
        """
        The explanatory text should contain specific features of the vocal portrait.

        _generate_explanation Populate placeholders using a template, resulting in explanatory text
        Key characteristic information in user portraits should be included:
        - {timbre_label} -> Tone tag
        - {pitch_range} -> vocal range
        - {mood_label} -> Emotion tags
        - {rhythm_description} -> rhythm description

        expected:
        - included in the explanation timbre.label value
        - included in the explanation pitch.range_low and pitch.range_high
        - included in the explanation mood.label value
        """
        # profile = VocalProfileResponse(**_make_vocal_profile(
        #     timbre=_make_timbre(label="Warm & Clear"),
        #     pitch=_make_pitch(range_low="C3", range_high="C5"),
        #     mood=_make_mood(label="Reflective & Gentle"),
        # ))
        # direction = _make_direction()
        # explanation = _generate_explanation(profile, direction, 0.75)
        #
        # # Verify that template placeholders have been replaced with actual characteristic values
        # assert "Warm & Clear" in explanation, (
        #     f"Explanation should contain timbre label 'Warm & Clear', got: {explanation}"
        # )
        # assert "C3" in explanation and "C5" in explanation, (
        #     f"Explanation should contain pitch range 'C3-C5', got: {explanation}"
        # )
        # assert "Reflective & Gentle" in explanation, (
        #     f"Explanation should contain mood label, got: {explanation}"
        # )
        pass

    @pytest.mark.skip(reason="Need to mock LLM")
    async def test_fallback_when_llm_raises(self):
        """
        LLM In case of exception, fallback to the rule engine results.

        when LLM layer(Claude API When calling) an exception is thrown, the system should gracefully
        Falling back to the scoring and sorting results of the pure rules engine does not affect the usability of recommendations.

        expected:
        - even though LLM The call failed,get_recommendations Still returns valid results
        - The length of the returned recommendation list is still 3-8 between
        - Each recommendation match_explanation There is still valid content (from template population)
        - Recommended button match_score Descending order
        """
        # simulation LLM Client throws exception
        # with patch("app.services.recommendation.llm_client.chat", side_effect=Exception("LLM unavailable")):
        #     profile = VocalProfileResponse(**_make_vocal_profile())
        #     recommendations = await get_recommendations(profile)
        #
        #     # Should still return valid recommendations
        #     assert 3 <= len(recommendations) <= 8, (
        #         f"Fallback should still produce 3-8 recommendations, got {len(recommendations)}"
        #     )
        #     # Each recommendation should have a non-empty explanation
        #     for rec in recommendations:
        #         assert len(rec.match_explanation) > 0, (
        #             f"Recommendation rank {rec.rank} should have non-empty explanation"
        #         )
        #     # Validation is sorted in descending order by score
        #     scores = [r.match_score for r in recommendations]
        #     assert scores == sorted(scores, reverse=True), (
        #         f"Recommendations should be sorted by score descending, got {scores}"
        #     )
        pass
