"""
LLM Client Service.

Uses Anthropic Claude Sonnet API to optimize rule engine recommendation candidates:
- Re-ranking: Consider diversity and complementarity among candidates
- Generate natural language explanations: Reference specific vocal features
- Supplement missing directions: Discover matches the rule engine might have missed

Designed as a degradable service: Falls back to rule engine template explanations when LLM is unavailable.

Usage example:
    from app.services.llm_client import refine_recommendations

    refined = await refine_recommendations(profile, candidates)
    # If LLM call succeeds, refined will contain more natural explanations and re-ranked order
    # If LLM call fails, refined is just the original candidates (lossless degradation)
"""

import json
import asyncio

import anthropic

from app.config import get_settings
from app.models.schemas import (
    VocalProfileResponse,
    RecommendationResponse,
    ConfidenceLevel,
)


async def refine_recommendations(
    profile: VocalProfileResponse,
    candidates: list[RecommendationResponse],
) -> list[RecommendationResponse]:
    """
    Optimize recommendation results using LLM.

    Calls Claude Sonnet API to process the candidate list produced by the rule engine:
    1. Re-ranking — Consider style diversity and complementarity among candidates
    2. Explanation optimization — Generate natural language explanations referencing specific vocal features
    3. Confidence adjustment — Correct confidence based on LLM's semantic understanding

    Degradation strategy:
    - No API Key → Return original candidates directly
    - API call timeout (5 seconds) → Return original candidates
    - Response parsing failure → Return original candidates
    - Less than 3 results → Return original candidates

    Args:
        profile: User's complete vocal profile
        candidates: Candidate recommendation list produced by rule engine

    Returns:
        Optimized recommendation list (3-8 items), or downgraded to original candidate list
    """
    settings = get_settings()

    if not settings.anthropic_api_key:
        return candidates  # No API Key, skip LLM optimization

    try:
        client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)

        # Build prompt context
        profile_summary = _build_profile_summary(profile)
        candidates_text = _build_candidates_text(candidates)

        # Use asyncio.wait_for to implement timeout control
        message = await asyncio.wait_for(
            client.messages.create(
                model="claude-sonnet-4-20250514",
                max_tokens=1500,
                messages=[
                    {
                        "role": "user",
                        "content": (
                            "You are a vocal coach and music recommendation expert.\n\n"
                            f"A singer's vocal profile:\n{profile_summary}\n\n"
                            "The rule engine produced these candidate song directions "
                            f"(ranked by match score):\n{candidates_text}\n\n"
                            "Please:\n"
                            "1. Re-rank these candidates considering diversity and complementarity\n"
                            f"2. For each of the top {min(len(candidates), 8)} candidates, "
                            "write a personalized 1-2 sentence explanation referencing "
                            "specific vocal traits\n"
                            '3. Return a JSON array of objects with: rank, genre, sub_style, '
                            'match_explanation, confidence ("high"/"medium"/"exploratory")\n\n'
                            "Return ONLY the JSON array, no other text."
                        ),
                    }
                ],
            ),
            timeout=settings.llm_timeout,
        )

        # Parse LLM response and update candidates
        return _parse_llm_response(message.content[0].text, candidates)

    except (asyncio.TimeoutError, anthropic.APIError, anthropic.APIConnectionError):
        # Timeout or API error: silently downgrade, return rule engine results
        return candidates
    except Exception:
        # Other unexpected exceptions: also downgrade
        return candidates


def _build_profile_summary(profile: VocalProfileResponse) -> str:
    """
    Build vocal profile summary for LLM prompt.

    Condenses the five dimensions of VocalProfileResponse into structured text,
    helping LLM understand user's vocal characteristics to optimize recommendation explanations.

    Args:
        profile: User's complete vocal profile

    Returns:
        Formatted vocal profile summary string
    """
    return (
        f"- Pitch range: {profile.pitch.range_low} to {profile.pitch.range_high} "
        f"(stability: {profile.pitch.stability:.2f})\n"
        f"- Rhythm: {profile.rhythm.description}\n"
        f"- Mood: {profile.mood.label} "
        f"(valence: {profile.mood.valence:.2f}, energy: {profile.mood.energy:.2f})\n"
        f"- Timbre: {profile.timbre.label} "
        f"(warmth: {profile.timbre.warmth:.2f}, brightness: {profile.timbre.brightness:.2f})\n"
        f"- Expression: vibrato {profile.expression.vibrato:.2f}, "
        f"dynamic range {profile.expression.dynamic_range:.2f}, "
        f"{profile.expression.articulation}"
    )


def _build_candidates_text(candidates: list[RecommendationResponse]) -> str:
    """
    Build candidate list text.

    Formats RecommendationResponse list into ordered text readable by LLM,
    including rank, style, match score and difficulty information.

    Args:
        candidates: Candidate recommendation list produced by rule engine

    Returns:
        Formatted candidate list string
    """
    lines = []
    for c in candidates:
        lines.append(
            f"{c.rank}. {c.genre} - {c.sub_style or 'General'} "
            f"(score: {c.match_score:.2f}, difficulty: {c.vocal_difficulty})"
        )
    return "\n".join(lines)


def _parse_llm_response(
    text: str,
    original_candidates: list[RecommendationResponse],
) -> list[RecommendationResponse]:
    """
    Parse LLM JSON response, update candidate explanations and rankings.

    Extracts JSON array from LLM returned text, maps match_explanation
    and confidence back to original candidate objects. Matches using
    genre + sub_style combination key.

    Degradation strategy:
    - JSON parsing failure → Return original candidates
    - Less than 3 matched results → Return original candidates

    Args:
        text: Raw text returned by LLM (should contain JSON array)
        original_candidates: Original candidate list from rule engine

    Returns:
        Updated recommendation list, or original candidate list
    """
    try:
        # Extract JSON array from response text
        start = text.find("[")
        end = text.rfind("]") + 1
        if start == -1 or end == 0:
            return original_candidates

        items = json.loads(text[start:end])

        # Build lookup table with genre|sub_style as key
        candidate_map = {
            f"{c.genre}|{c.sub_style}": c for c in original_candidates
        }

        updated: list[RecommendationResponse] = []
        for i, item in enumerate(items[:8]):
            key = f"{item.get('genre', '')}|{item.get('sub_style', '')}"
            if key in candidate_map:
                orig = candidate_map[key]
                updated.append(
                    RecommendationResponse(
                        rank=i + 1,
                        genre=orig.genre,
                        sub_style=orig.sub_style,
                        tempo_range=orig.tempo_range,
                        vocal_difficulty=orig.vocal_difficulty,
                        mood_alignment=orig.mood_alignment,
                        match_explanation=item.get(
                            "match_explanation", orig.match_explanation
                        ),
                        confidence=ConfidenceLevel(
                            item.get("confidence", orig.confidence.value)
                        ),
                        reference_songs=orig.reference_songs,
                        match_score=orig.match_score,
                    )
                )

        # Downgrade to original candidates if less than 3 results
        return updated if len(updated) >= 3 else original_candidates

    except (json.JSONDecodeError, KeyError, ValueError):
        return original_candidates
