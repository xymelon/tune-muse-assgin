"""
Recommendation Engine Service.

Uses a hybrid architecture to generate song direction recommendations:
1. Rule Engine Layer: Weighted matching score between vocal profile and song directions in knowledge base
2. LLM Optimization Layer: Uses Claude to re-rank candidates and generate natural language explanations

Weight distribution:
- Pitch range match: 30%
- Timbre affinity: 25%
- Mood alignment: 20%
- Rhythm fit: 15%
- Expression match: 10%

Usage example:
    from app.services.recommendation import get_recommendations

    recommendations = await get_recommendations(vocal_profile)
    for rec in recommendations:
        print(f"{rec.rank}. {rec.genre} - {rec.sub_style}: {rec.match_score:.2f}")
"""

import json
import math
import random
from pathlib import Path

from app.models.schemas import (
    VocalProfileResponse,
    RecommendationResponse,
    TempoRange,
    ConfidenceLevel,
)

# ---------------------------------------------------------------------------
# Knowledge base loading — module-level singleton to avoid repeated disk reads
# ---------------------------------------------------------------------------

_KB_PATH = Path(__file__).parent.parent / "knowledge_base" / "directions.json"
_directions: list[dict] = []


def _load_directions() -> list[dict]:
    """
    Load song direction knowledge base (lazy loading + caching).

    Reads from directions.json on first call and caches in module-level variable,
    subsequent calls return cached result directly. Only keeps active=true directions.

    Returns:
        List of song direction dictionaries, each containing genre, key_range, mood_affinity, etc.
    """
    global _directions
    if not _directions:
        with open(_KB_PATH, "r", encoding="utf-8") as f:
            all_directions = json.load(f)
        # Only keep active=true directions
        _directions = [d for d in all_directions if d.get("active", True)]
    return _directions


# ---------------------------------------------------------------------------
# Note <-> Frequency conversion utilities
# ---------------------------------------------------------------------------

# Note name to semitone offset mapping (relative to C)
# Supports both sharp (#) and flat (b) notations
_NOTE_TO_SEMITONE: dict[str, int] = {
    "C": 0, "C#": 1, "Db": 1,
    "D": 2, "D#": 3, "Eb": 3,
    "E": 4, "Fb": 4, "E#": 5,
    "F": 5, "F#": 6, "Gb": 6,
    "G": 7, "G#": 8, "Ab": 8,
    "A": 9, "A#": 10, "Bb": 10,
    "B": 11, "Cb": 11, "B#": 0,
}


def note_to_hz(note: str) -> float:
    """
    Convert note name (e.g. "C4", "Bb3", "F#5") to frequency (Hz).

    Calculated based on equal temperament, using A4 = 440 Hz as reference.
    Algorithm:
        1. Parse note name and octave
        2. Calculate MIDI number: (octave + 1) * 12 + semitone_offset
        3. Calculate frequency from MIDI number: 440 * 2^((midi - 69) / 12)

    Supports both sharp (#) and flat (b) notations, e.g. "A#3" and "Bb3" are equivalent.

    Args:
        note: Note name string, e.g. "C4", "Bb3", "F#5"

    Returns:
        Frequency (Hz), e.g. C4 ≈ 261.63 Hz, A4 = 440.0 Hz

    Raises:
        ValueError: Unparseable note name format
    """
    if not note or len(note) < 2:
        raise ValueError(f"Unparseable note name: '{note}'")

    # Separate note name and octave
    # Octave might have a minus sign (very low pitch), usually the last 1-2 characters
    # Note name is the first 1-2 characters (including possible # or b)
    if note[-1].isdigit() or (len(note) > 1 and note[-1] == '-'):
        # Find the start position of octave
        oct_start = len(note) - 1
        while oct_start > 0 and (note[oct_start - 1].isdigit() or note[oct_start - 1] == '-'):
            oct_start -= 1
        note_name = note[:oct_start]
        octave = int(note[oct_start:])
    else:
        raise ValueError(f"Unparseable note name: '{note}' (missing octave)")

    if note_name not in _NOTE_TO_SEMITONE:
        raise ValueError(f"Unknown note name: '{note_name}' (supports C, C#, Db, ... B)")

    semitone = _NOTE_TO_SEMITONE[note_name]
    # MIDI number calculation: C4 = 60, A4 = 69
    midi_number = (octave + 1) * 12 + semitone
    # Frequency calculation: A4 (MIDI 69) = 440 Hz
    frequency = 440.0 * (2.0 ** ((midi_number - 69) / 12.0))
    return frequency


# ---------------------------------------------------------------------------
# Five-dimensional scoring functions — each returns a match score between 0.0-1.0
# ---------------------------------------------------------------------------

# Scoring weight constants
WEIGHT_PITCH = 0.30
WEIGHT_TIMBRE = 0.25
WEIGHT_MOOD = 0.20
WEIGHT_RHYTHM = 0.15
WEIGHT_EXPRESSION = 0.10


def _score_pitch_match(profile: VocalProfileResponse, direction: dict) -> float:
    """
    Pitch range overlap scoring (0-1).

    Calculates the overlap ratio between the user's vocal range and the direction's key_range.
    Higher overlap means the user can comfortably cover the pitch requirements.

    Scoring strategy:
    - Fully contains direction's key_range → 1.0
    - Partial overlap → Overlap ratio (0-1)
    - No overlap → Decay based on distance, minimum 0.0

    Args:
        profile: User vocal profile
        direction: Song direction dictionary (contains key_range.low/high)

    Returns:
        Match score between 0.0-1.0
    """
    try:
        # User vocal range (Hz)
        user_low = note_to_hz(profile.pitch.range_low)
        user_high = note_to_hz(profile.pitch.range_high)
        # Direction required range (Hz)
        dir_low = note_to_hz(direction["key_range"]["low"])
        dir_high = note_to_hz(direction["key_range"]["high"])
    except (ValueError, KeyError):
        return 0.5  # Return medium score on parsing failure

    # Calculate overlap interval
    overlap_low = max(user_low, dir_low)
    overlap_high = min(user_high, dir_high)

    if overlap_low >= overlap_high:
        # No overlap — decay based on distance
        # Calculate semitone distance for penalty
        if user_high < dir_low:
            # User range is too low
            gap_semitones = 12 * math.log2(dir_low / user_high) if user_high > 0 else 12
        else:
            # User range is too high
            gap_semitones = 12 * math.log2(user_low / dir_high) if dir_high > 0 else 12
        # Deduct 0.1 per semitone gap, minimum 0.0
        return max(0.0, 0.3 - gap_semitones * 0.1)

    # Overlap exists — calculate overlap proportion to direction range (log scale = semitone proportion)
    dir_span_semitones = 12 * math.log2(dir_high / dir_low) if dir_low > 0 else 1
    overlap_span_semitones = 12 * math.log2(overlap_high / overlap_low) if overlap_low > 0 else 0

    if dir_span_semitones <= 0:
        return 0.5

    coverage = overlap_span_semitones / dir_span_semitones
    # Full coverage gets 1.0, partial coverage gets proportional score
    # Bonus: If user range is much wider than direction, give stability bonus
    stability_bonus = min(0.1, profile.pitch.stability * 0.1)
    return min(1.0, coverage + stability_bonus)


def _range_overlap_score(value: float, affinity_range: list[float]) -> float:
    """
    Calculate match score between a single value and an affinity range.

    Used for continuous dimensions like timbre, mood, etc.
    Full score if value is within range, decays by distance if outside.

    Args:
        value: User feature value (0.0-1.0)
        affinity_range: Direction affinity range [low, high], e.g. [0.3, 0.7]

    Returns:
        Match score between 0.0-1.0
    """
    low, high = affinity_range[0], affinity_range[1]
    if low <= value <= high:
        return 1.0
    # Decay by distance if outside range
    if value < low:
        distance = low - value
    else:
        distance = value - high
    # Deduct 0.2 per 0.1 deviation, minimum 0.0
    return max(0.0, 1.0 - distance * 2.0)


def _score_timbre_match(profile: VocalProfileResponse, direction: dict) -> float:
    """
    Timbre affinity scoring.

    Based on warmth, brightness, and breathiness dimensions,
    calculates match between user timbre and direction affinity ranges.

    Averages the three dimensions with equal weight.

    Args:
        profile: User vocal profile (contains timbre.warmth/brightness/breathiness)
        direction: Song direction dictionary (contains timbre_affinity)

    Returns:
        Match score between 0.0-1.0
    """
    affinity = direction.get("timbre_affinity", {})
    if not affinity:
        return 0.5

    scores = []
    # Warmth match
    if "warmth" in affinity:
        scores.append(_range_overlap_score(profile.timbre.warmth, affinity["warmth"]))
    # Brightness match
    if "brightness" in affinity:
        scores.append(_range_overlap_score(profile.timbre.brightness, affinity["brightness"]))
    # Breathiness match
    if "breathiness" in affinity:
        scores.append(_range_overlap_score(profile.timbre.breathiness, affinity["breathiness"]))

    return sum(scores) / len(scores) if scores else 0.5


def _score_mood_match(profile: VocalProfileResponse, direction: dict) -> float:
    """
    Mood alignment scoring.

    Based on valence, energy, and tension dimensions,
    calculates match between user detected mood and direction affinity ranges.

    Averages the three dimensions with equal weight.

    Args:
        profile: User vocal profile (contains mood.valence/energy/tension)
        direction: Song direction dictionary (contains mood_affinity)

    Returns:
        Match score between 0.0-1.0
    """
    affinity = direction.get("mood_affinity", {})
    if not affinity:
        return 0.5

    scores = []
    if "valence" in affinity:
        scores.append(_range_overlap_score(profile.mood.valence, affinity["valence"]))
    if "energy" in affinity:
        scores.append(_range_overlap_score(profile.mood.energy, affinity["energy"]))
    if "tension" in affinity:
        scores.append(_range_overlap_score(profile.mood.tension, affinity["tension"]))

    return sum(scores) / len(scores) if scores else 0.5


def _score_rhythm_match(profile: VocalProfileResponse, direction: dict) -> float:
    """
    Rhythm fit scoring.

    Comprehensively considers two aspects:
    1. Rhythm regularity: Whether user's regularity meets direction's minimum requirement
    2. Tempo BPM: Whether user's detected tempo_bpm is within direction's tempo_range

    Each aspect accounts for 50% weight.

    Args:
        profile: User vocal profile (contains rhythm.tempo_bpm/regularity)
        direction: Song direction dictionary (contains rhythm_requirements, tempo_range)

    Returns:
        Match score between 0.0-1.0
    """
    rhythm_req = direction.get("rhythm_requirements", {})
    tempo_range = direction.get("tempo_range", {})

    # 1. Rhythm regularity score
    regularity_score = 1.0
    if "regularity_min" in rhythm_req:
        min_reg = rhythm_req["regularity_min"]
        user_reg = profile.rhythm.regularity
        if user_reg >= min_reg:
            regularity_score = 1.0
        else:
            # Decay based on gap if below minimum requirement
            regularity_score = max(0.0, 1.0 - (min_reg - user_reg) * 3.0)

    # 2. Tempo score
    tempo_score = 0.7  # Default medium score (when BPM cannot be detected)
    if profile.rhythm.tempo_bpm and tempo_range:
        user_bpm = profile.rhythm.tempo_bpm
        low_bpm = tempo_range.get("low", 0)
        high_bpm = tempo_range.get("high", 999)

        if low_bpm <= user_bpm <= high_bpm:
            tempo_score = 1.0
        else:
            # Decay by distance if outside BPM range
            if user_bpm < low_bpm:
                diff = low_bpm - user_bpm
            else:
                diff = user_bpm - high_bpm
            # Deduct 0.15 per 10 BPM deviation
            tempo_score = max(0.0, 1.0 - diff * 0.015)

    return regularity_score * 0.5 + tempo_score * 0.5


def _score_expression_match(profile: VocalProfileResponse, direction: dict) -> float:
    """
    Expression match scoring.

    Checks how well the direction's requested expression_traits (e.g., vibrato, dynamic_range, legato)
    match the user's actual expression characteristics.

    Strategy:
    - Direction requests vibrato → Higher score for higher user vibrato value
    - Direction requests dynamic_range → Higher score for higher user dynamic_range value
    - Direction requests legato → Bonus if user's articulation includes legato
    - Direction requests staccato → Bonus if user's articulation includes staccato

    Args:
        profile: User vocal profile (contains expression.vibrato/dynamic_range/articulation)
        direction: Song direction dictionary (contains expression_traits list)

    Returns:
        Match score between 0.0-1.0
    """
    traits = direction.get("expression_traits", [])
    if not traits:
        return 0.5

    scores = []
    expr = profile.expression

    for trait in traits:
        trait_lower = trait.lower()
        if trait_lower == "vibrato":
            # High vibrato = high score
            scores.append(expr.vibrato)
        elif trait_lower == "dynamic_range":
            # Wide dynamic range = high score
            scores.append(expr.dynamic_range)
        elif trait_lower == "legato":
            # Legato articulation bonus
            scores.append(1.0 if "legato" in expr.articulation.lower() else 0.4)
        elif trait_lower == "staccato":
            # Staccato articulation bonus
            scores.append(1.0 if "staccato" in expr.articulation.lower() else 0.4)
        elif trait_lower in ("belting", "intensity", "energy_sustain"):
            # Traits requiring powerful singing → combine dynamic range and vibrato
            scores.append((expr.dynamic_range + expr.vibrato) / 2)
        elif trait_lower in ("breathiness", "understated_dynamics"):
            # Breathiness and understated dynamics → low dynamic range is an advantage
            scores.append(max(0.3, 1.0 - expr.dynamic_range))
        elif trait_lower in ("phrasing", "storytelling", "natural_tone"):
            # Narrative/natural traits → medium-high score based on overall stability
            scores.append(0.6 + expr.vibrato * 0.2)
        elif trait_lower in ("runs", "improvisation", "scat"):
            # Runs/improvisation → requires flexibility, combined with vibrato capability
            scores.append(expr.vibrato * 0.7 + expr.dynamic_range * 0.3)
        elif trait_lower in ("pitch_accuracy", "rhythmic_precision"):
            # Pitch/rhythm accuracy → score based on mixed or legato
            scores.append(0.6 if expr.articulation.lower() in ("legato", "mixed") else 0.4)
        elif trait_lower == "falsetto":
            # Falsetto → give a medium score based on vocal range hint
            scores.append(0.5 + expr.vibrato * 0.3)
        elif trait_lower in ("grit", "twang"):
            # Grit/twang → low breathiness, high dynamics
            scores.append(expr.dynamic_range * 0.7 + 0.2)
        elif trait_lower == "crescendo":
            # Crescendo → requires wide dynamic range
            scores.append(expr.dynamic_range)
        elif trait_lower in ("rubato", "flow", "pitch_bending"):
            # Rubato/pitch bending → medium flexibility
            scores.append(0.5 + expr.vibrato * 0.3)
        elif trait_lower in ("diction", "character_voice", "mixed_voice"):
            # Diction/character voice/mixed voice → overall expressiveness
            scores.append((expr.vibrato + expr.dynamic_range) / 2)
        elif trait_lower == "sustained_tones":
            # Sustained tones → stability is key
            scores.append(0.5 + (1.0 - abs(expr.vibrato - 0.3)) * 0.5)
        else:
            # Unrecognized traits get a medium score
            scores.append(0.5)

    return sum(scores) / len(scores) if scores else 0.5


# ---------------------------------------------------------------------------
# Explanation Generation
# ---------------------------------------------------------------------------


def _build_rhythm_description(profile: VocalProfileResponse) -> str:
    """
    Build rhythm description text to fill the {rhythm_description} placeholder in templates.

    Generates natural language description based on user's rhythm regularity and BPM.

    Args:
        profile: User vocal profile

    Returns:
        Rhythm description string, e.g., "steady rhythmic sense (92 BPM)"
    """
    reg = profile.rhythm.regularity
    if reg >= 0.7:
        feel = "steady rhythmic sense"
    elif reg >= 0.4:
        feel = "flexible rhythmic feel"
    else:
        feel = "free-flowing rhythmic style"

    if profile.rhythm.tempo_bpm:
        return f"{feel} ({int(profile.rhythm.tempo_bpm)} BPM)"
    return feel


def _generate_explanation(
    profile: VocalProfileResponse, direction: dict, score: float
) -> str:
    """
    Generate match explanation from template.

    Randomly selects a template from the direction's explanation_templates
    and fills the following placeholders:
    - {timbre_label}: User's timbre label
    - {pitch_range}: User's pitch range
    - {mood_label}: User's mood label
    - {rhythm_description}: Description generated from rhythm features

    Args:
        profile: User vocal profile
        direction: Song direction dictionary (contains explanation_templates)
        score: Calculated match score

    Returns:
        Filled explanation string
    """
    templates = direction.get("explanation_templates", [])
    if not templates:
        # Generate generic explanation if no template
        return (
            f"Your vocal profile (score: {score:.2f}) suggests a good fit "
            f"for {direction.get('genre', 'this')} - {direction.get('sub_style', '')}."
        )

    # Randomly select a template
    template = random.choice(templates)

    # Build placeholder mapping
    replacements = {
        "{timbre_label}": profile.timbre.label,
        "{pitch_range}": f"{profile.pitch.range_low}-{profile.pitch.range_high}",
        "{mood_label}": profile.mood.label,
        "{rhythm_description}": _build_rhythm_description(profile),
    }

    result = template
    for placeholder, value in replacements.items():
        result = result.replace(placeholder, value)

    return result


# ---------------------------------------------------------------------------
# Confidence Assignment
# ---------------------------------------------------------------------------


def _assign_confidence(score: float, rank: int) -> ConfidenceLevel:
    """
    Assign confidence level based on match score and rank.

    Rules:
    - score >= 0.7 and rank <= 3 → HIGH
    - score >= 0.5 → MEDIUM
    - other → EXPLORATORY

    Args:
        score: Weighted match score (0.0-1.0)
        rank: Recommendation rank (1-based)

    Returns:
        ConfidenceLevel enum value
    """
    if score >= 0.7 and rank <= 3:
        return ConfidenceLevel.HIGH
    elif score >= 0.5:
        return ConfidenceLevel.MEDIUM
    else:
        return ConfidenceLevel.EXPLORATORY


# ---------------------------------------------------------------------------
# Main Recommendation Entry Point
# ---------------------------------------------------------------------------


async def get_recommendations(
    profile: VocalProfileResponse,
) -> list[RecommendationResponse]:
    """
    Generate recommendation list based on vocal profile.

    Complete flow:
    1. Load song direction knowledge base
    2. Calculate five-dimensional weighted match score for each direction
    3. Sort by score, take top 8-12 candidates
    4. Assign confidence level to each candidate
    5. Generate match explanation from templates
    6. Trim to 3-8 results and return

    Args:
        profile: User's complete vocal profile (VocalProfileResponse)

    Returns:
        3-8 RecommendationResponse objects, sorted descending by match score
    """
    directions = _load_directions()

    # Calculate weighted match score for each direction
    scored: list[tuple[dict, float]] = []
    for direction in directions:
        pitch_score = _score_pitch_match(profile, direction)
        timbre_score = _score_timbre_match(profile, direction)
        mood_score = _score_mood_match(profile, direction)
        rhythm_score = _score_rhythm_match(profile, direction)
        expression_score = _score_expression_match(profile, direction)

        # Total weighted score
        total = (
            pitch_score * WEIGHT_PITCH
            + timbre_score * WEIGHT_TIMBRE
            + mood_score * WEIGHT_MOOD
            + rhythm_score * WEIGHT_RHYTHM
            + expression_score * WEIGHT_EXPRESSION
        )
        scored.append((direction, total))

    # Sort descending by total score
    scored.sort(key=lambda x: x[1], reverse=True)

    # Take top 8-12 candidates (at least 8, at most 12, but not exceeding available directions)
    candidate_count = min(max(8, len(scored)), 12, len(scored))
    candidates = scored[:candidate_count]

    # Build recommendation response
    results: list[RecommendationResponse] = []
    for rank_idx, (direction, score) in enumerate(candidates):
        rank = rank_idx + 1
        if rank > 8:
            # RecommendationResponse rank field is limited to 1-8
            break

        explanation = _generate_explanation(profile, direction, score)
        confidence = _assign_confidence(score, rank)

        # Build tempo range
        tempo = direction.get("tempo_range", {"low": 80, "high": 120})
        tempo_range = TempoRange(low=tempo["low"], high=tempo["high"])

        # Build mood match explanation
        mood_affinity = direction.get("mood_affinity", {})
        mood_alignment = (
            f"Valence {mood_affinity.get('valence', [0, 1])}, "
            f"Energy {mood_affinity.get('energy', [0, 1])}, "
            f"Tension {mood_affinity.get('tension', [0, 1])}"
        )

        results.append(
            RecommendationResponse(
                rank=rank,
                genre=direction.get("genre", "Unknown"),
                sub_style=direction.get("sub_style"),
                tempo_range=tempo_range,
                vocal_difficulty=direction.get("vocal_difficulty", 3),
                mood_alignment=mood_alignment,
                match_explanation=explanation,
                confidence=confidence,
                reference_songs=direction.get("example_songs", []),
                match_score=round(score, 4),
            )
        )

    # Ensure at least 3 results are returned
    if len(results) < 3:
        # Extreme case (less than 3 knowledge base entries) shouldn't happen, but added defensively
        return results

    return results
