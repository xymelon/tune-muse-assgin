"""
Vocal Analysis Service.

Converts audio feature vectors extracted by the client into human-readable vocal profiles (VocalProfile).
Includes pitch->note mapping, timbre classification, mood inference, and expression evaluation.

Core flow:
    1. Receive AnalyzeRequest (containing full audio feature vector)
    2. Calculate pitch profile from frequency data (range, comfortable zone, stability)
    3. Classify timbre from spectral features (warmth, brightness, breathiness)
    4. Infer mood from acoustic features (valence, energy, tension)
    5. Evaluate expression from dynamic and articulation features (vibrato, dynamic range, articulation style)
    6. Return complete VocalProfileResponse

Usage example:
    from app.services.vocal_analyzer import analyze_features

    response = await analyze_features(request)
    print(response.pitch.range_low)   # e.g. "C3"
    print(response.timbre.label)      # e.g. "Warm & Bright"
"""

import math

from app.models.schemas import (
    AnalyzeRequest,
    VocalProfileResponse,
    VocalProfilePitch,
    VocalProfileRhythm,
    VocalProfileMood,
    VocalProfileTimbre,
    VocalProfileExpression,
)

# Note name mapping table (based on A4 = 440 Hz, equal temperament)
# Index 0 = C, 1 = C#, ..., 11 = B
NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def hz_to_note(frequency: float) -> str:
    """
    Convert frequency (Hz) to note name (e.g. "C4", "A#3").

    Uses A4 = 440 Hz as reference frequency, based on equal temperament.
    Algorithm:
        1. Calculate semitones from A4: 12 * log2(freq / 440)
        2. Add A4 MIDI number (69) to get MIDI number
        3. MIDI number modulo 12 gives note index, integer division by 12 minus 1 gives octave

    Args:
        frequency: Frequency (Hz), must be > 0

    Returns:
        Note name string, e.g. "C4", "G#3"
    """
    if frequency <= 0:
        return "C4"  # Fallback: return Middle C for invalid frequency

    # Calculate semitones from A4 (440 Hz)
    semitones_from_a4 = 12 * math.log2(frequency / 440.0)
    midi_number = round(69 + semitones_from_a4)

    # Convert MIDI number to note name + octave
    note_index = midi_number % 12
    octave = (midi_number // 12) - 1
    return f"{NOTE_NAMES[note_index]}{octave}"


def _compute_comfortable_zone(
    pitch_min_hz: float, pitch_max_hz: float, pitch_median_hz: float
) -> str:
    """
    Calculate comfortable zone (approx 4 semitones above and below median).

    Comfortable zone is the user's most natural and relaxed singing range,
    usually located in a narrower range around the median frequency.

    Args:
        pitch_min_hz: Detected minimum frequency (Hz)
        pitch_max_hz: Detected maximum frequency (Hz)
        pitch_median_hz: Median frequency (Hz)

    Returns:
        Comfortable zone string, format like "E3\u2013E4"
    """
    # Semitone ratio (equal temperament)
    semitone_ratio = 2 ** (1 / 12)

    # 4 semitones above and below median, but not exceeding actual detected range
    low = pitch_median_hz / (semitone_ratio ** 4)
    high = pitch_median_hz * (semitone_ratio ** 4)
    low = max(low, pitch_min_hz)
    high = min(high, pitch_max_hz)

    return f"{hz_to_note(low)}\u2013{hz_to_note(high)}"


def _classify_timbre(
    mfcc_mean: list[float],
    spectral_centroid_mean: float,
    spectral_flatness_mean: float,
) -> tuple[float, float, float, str]:
    """
    Classify timbre from spectral features.

    Three dimensions of timbre:
    - warmth: Lower spectral centroid -> warmer sound (low frequency energy dominant)
    - brightness: Higher spectral centroid -> brighter sound (high frequency energy dominant)
    - breathiness: Higher spectral flatness -> more breathy (more noise components)

    Args:
        mfcc_mean: Mean of 13 MFCC coefficients (describes spectral envelope shape)
        spectral_centroid_mean: Mean spectral centroid (Hz), reflects spectral center of gravity
        spectral_flatness_mean: Mean spectral flatness (0-1), reflects noise characteristics of the signal

    Returns:
        (warmth, brightness, breathiness, label) tuple,
        first three values in range [0.0, 1.0], label is a human-readable timbre label
    """
    # Warmth: Low spectral centroid -> warm (5000 Hz as normalization upper bound)
    warmth = max(0.0, min(1.0, 1.0 - (spectral_centroid_mean / 5000.0)))

    # Brightness: High spectral centroid -> bright (4000 Hz as normalization upper bound)
    brightness = max(0.0, min(1.0, spectral_centroid_mean / 4000.0))

    # Breathiness: High spectral flatness -> breathy (multiply by 2.5 to expand to more obvious range)
    breathiness = max(0.0, min(1.0, spectral_flatness_mean * 2.5))

    # Generate descriptive label based on the three dimensions
    traits: list[str] = []
    if warmth > 0.6:
        traits.append("Warm")
    elif warmth < 0.3:
        traits.append("Cool")

    if brightness > 0.6:
        traits.append("Bright")
    elif brightness < 0.3:
        traits.append("Dark")

    if breathiness > 0.5:
        traits.append("Breathy")
    elif breathiness < 0.2:
        traits.append("Clear")

    label = " & ".join(traits) if traits else "Balanced"

    return warmth, brightness, breathiness, label


def brightness_factor(spectral_centroid: float) -> float:
    """
    Spectral brightness factor (used for positive mood correction in mood inference).

    Higher spectral centroid (brighter sound) contributes slightly positively to valence.
    Returns value in range [0.0, 0.2], acting as a fine-tuning term in valence calculation.

    Args:
        spectral_centroid: Spectral centroid (Hz)

    Returns:
        Brightness factor, range [0.0, 0.2]
    """
    return max(0.0, min(0.2, (spectral_centroid - 2000) / 10000))


def _infer_mood(
    chroma_mean: list[float],
    rms_mean: float,
    spectral_centroid_mean: float,
    spectral_flatness_mean: float,
) -> tuple[float, float, float, str]:
    """
    Infer mood from acoustic features.

    Uses valence-energy-tension 3D mood model:
    - valence (positivity): Major vs minor key color + brightness
    - energy: RMS volume energy
    - tension: Spectral flatness + negative mood factor

    Args:
        chroma_mean: 12D chroma vector (energy of C, C#, D, ..., B pitch classes)
        rms_mean: RMS energy mean (reflects volume)
        spectral_centroid_mean: Spectral centroid mean (Hz)
        spectral_flatness_mean: Spectral flatness mean (0-1)

    Returns:
        (valence, energy, tension, label) tuple,
        first three values in range [0.0, 1.0], label is a human-readable mood label
    """
    # Valence (Positive mood): Judged by comparing average energy of major and minor pitch classes
    # Major pitch class indices: C(0), D(2), E(4), F(5), G(7), A(9), B(11)
    major_weight = sum(chroma_mean[i] for i in [0, 2, 4, 5, 7, 9, 11]) / 7
    # Minor pitch class indices: C(0), D(2), Eb(3), F(5), G(7), Ab(8), Bb(10)
    minor_weight = sum(chroma_mean[i] for i in [0, 2, 3, 5, 7, 8, 10]) / 7

    # Baseline 0.3 + amplified major/minor difference + spectral brightness correction
    valence = max(
        0.0,
        min(
            1.0,
            0.3
            + (major_weight - minor_weight) * 2
            + brightness_factor(spectral_centroid_mean),
        ),
    )

    # Energy: RMS energy normalized (multiply by 5 to expand to [0, 1] range)
    energy = max(0.0, min(1.0, rms_mean * 5))

    # Tension: Spectral flatness (noise feel) + negative mood correction
    tension = max(0.0, min(1.0, spectral_flatness_mean + (1 - valence) * 0.3))

    # Generate mood label based on combination of valence and energy
    if valence > 0.6 and energy > 0.6:
        label = "Bright & Energetic"
    elif valence > 0.6 and energy <= 0.6:
        label = "Warm & Uplifting"
    elif valence <= 0.4 and energy > 0.6:
        label = "Intense & Passionate"
    elif valence <= 0.4 and energy <= 0.4:
        label = "Reflective & Gentle"
    elif tension > 0.6:
        label = "Dramatic & Expressive"
    else:
        label = "Balanced & Versatile"

    return valence, energy, tension, label


def _assess_expression(
    pitch_stability: float,
    rms_mean: float,
    rms_std: float,
    zero_crossing_rate_mean: float,
) -> tuple[float, float, str]:
    """
    Evaluate singing expression.

    Three dimensions of expression:
    - vibrato: Moderate pitch instability suggests natural vibrato
    - dynamic_range: Range of volume changes
    - articulation: Connected (legato) vs detached (staccato)

    Args:
        pitch_stability: Pitch stability score (0-1)
        rms_mean: RMS energy mean
        rms_std: RMS energy standard deviation (reflects volume fluctuation)
        zero_crossing_rate_mean: Zero crossing rate mean (reflects "sharpness" of sound)

    Returns:
        (vibrato, dynamic_range, articulation) tuple
    """
    # Vibrato: Vibrato is most obvious when pitch stability is around 0.7
    # Very stable (>0.9) -> straight tone, very unstable (<0.3) -> out of tune rather than vibrato
    vibrato = max(0.0, min(1.0, 1.0 - abs(pitch_stability - 0.7) * 2))

    # Dynamic range: Ratio of RMS std to mean (coefficient of variation), multiply by 2 to expand
    dynamic_range = max(0.0, min(1.0, (rms_std / max(rms_mean, 0.001)) * 2))

    # Articulation: High zero crossing rate -> more consonants/staccato style, low -> vowel dominant/legato style
    if zero_crossing_rate_mean > 0.15:
        articulation = "staccato"
    elif zero_crossing_rate_mean < 0.05:
        articulation = "legato"
    else:
        articulation = "mixed"

    return vibrato, dynamic_range, articulation


# ---------------------------------------------------------------------------
# Natural language description generation functions for each dimension
# ---------------------------------------------------------------------------


def _generate_pitch_description(range_low: str, range_high: str, stability: float) -> str:
    """
    Generate text description for pitch dimension.

    Args:
        range_low: Lowest note name (e.g. "C3")
        range_high: Highest note name (e.g. "A4")
        stability: Pitch stability score (0-1)

    Returns:
        User-facing pitch description string
    """
    stability_desc = (
        "excellent" if stability > 0.8 else "good" if stability > 0.6 else "developing"
    )
    return f"Your voice spans from {range_low} to {range_high} with {stability_desc} pitch control."


def _generate_rhythm_description(tempo_bpm: float | None, regularity: float) -> str:
    """
    Generate text description for rhythm dimension.

    Args:
        tempo_bpm: Detected BPM (may be None)
        regularity: Rhythm regularity score (0-1)

    Returns:
        User-facing rhythm description string
    """
    tempo_desc = f"around {int(tempo_bpm)} BPM" if tempo_bpm else "a free, unmeasured"
    reg_desc = (
        "steady" if regularity > 0.7 else "relaxed" if regularity > 0.4 else "free-flowing"
    )
    return f"You naturally gravitate toward {tempo_desc} tempo with a {reg_desc} rhythmic feel."


def _generate_mood_description(valence: float, energy: float, label: str) -> str:
    """
    Generate text description for mood dimension.

    Args:
        valence: Positive/negative mood dimension (0-1)
        energy: Energy dimension (0-1)
        label: Mood label (e.g. "Reflective & Gentle")

    Returns:
        User-facing mood description string
    """
    return (
        f"Your singing conveys a {label.lower()} quality with "
        f"{'high' if energy > 0.5 else 'gentle'} emotional intensity."
    )


def _generate_timbre_description(label: str, warmth: float) -> str:
    """
    Generate text description for timbre dimension.

    Args:
        label: Timbre label (e.g. "Warm & Bright")
        warmth: Warmth score (0-1)

    Returns:
        User-facing timbre description string
    """
    feel = "an intimate, personal" if warmth > 0.6 else "a clear, crisp"
    return f"Your voice has a {label.lower()} quality that creates {feel} feel."


def _generate_expression_description(
    vibrato: float, dynamic_range: float, articulation: str
) -> str:
    """
    Generate text description for expression dimension.

    Args:
        vibrato: Vibrato intensity (0-1)
        dynamic_range: Dynamic range (0-1)
        articulation: Articulation style ("legato" / "staccato" / "mixed")

    Returns:
        User-facing expression description string
    """
    vib_desc = (
        "prominent vibrato"
        if vibrato > 0.6
        else "gentle vibrato"
        if vibrato > 0.3
        else "straight tone"
    )
    dyn_desc = (
        "wide" if dynamic_range > 0.6 else "moderate" if dynamic_range > 0.3 else "subtle"
    )
    return f"You use {vib_desc} and {articulation} phrasing with {dyn_desc} dynamic variation."


def _compute_confidence(signal_quality_score: float, pitch_count_ratio: float = 0.5) -> float:
    """
    Calculate overall confidence of the analysis results.

    Comprehensively considers signal quality and pitch detection coverage:
    - Signal quality weight 70%: Impact of recording environment and equipment quality
    - Pitch detection coverage weight 30%: Ratio of valid pitch frames to total frames

    Args:
        signal_quality_score: Signal quality score (0-1)
        pitch_count_ratio: Pitch detection coverage (0-1), default 0.5

    Returns:
        Confidence score, range [0.0, 1.0]
    """
    return max(0.0, min(1.0, signal_quality_score * 0.7 + pitch_count_ratio * 0.3))


# ---------------------------------------------------------------------------
# Main entry point: Feature vector -> Vocal profile
# ---------------------------------------------------------------------------


async def analyze_features(request: AnalyzeRequest) -> VocalProfileResponse:
    """
    Convert audio feature vector into vocal profile.

    This is the core function of the vocal analysis service. It receives audio features
    extracted by the client, calculates the profile across five dimensions (pitch, rhythm,
    timbre, mood, expression), and attaches an overall confidence score.

    Args:
        request: Analysis request containing full audio features (AnalyzeRequest)

    Returns:
        VocalProfileResponse containing 5 dimensions of analysis results and confidence

    Usage example:
        request = AnalyzeRequest(
            source_type="recording",
            duration_seconds=30.0,
            features=AudioFeaturesInput(...)
        )
        profile = await analyze_features(request)
    """
    f = request.features

    # === 1. Pitch analysis ===
    range_low = hz_to_note(f.pitch_min_hz)
    range_high = hz_to_note(f.pitch_max_hz)
    comfortable_zone = _compute_comfortable_zone(
        f.pitch_min_hz, f.pitch_max_hz, f.pitch_median_hz
    )

    pitch = VocalProfilePitch(
        range_low=range_low,
        range_high=range_high,
        comfortable_zone=comfortable_zone,
        stability=f.pitch_stability,
        description=_generate_pitch_description(range_low, range_high, f.pitch_stability),
    )

    # === 2. Rhythm analysis ===
    rhythm = VocalProfileRhythm(
        tempo_bpm=f.tempo_bpm,
        regularity=f.rhythm_regularity,
        description=_generate_rhythm_description(f.tempo_bpm, f.rhythm_regularity),
    )

    # === 3. Timbre analysis ===
    warmth, brightness, breathiness, timbre_label = _classify_timbre(
        f.mfcc_mean, f.spectral_centroid_mean, f.spectral_flatness_mean
    )
    timbre = VocalProfileTimbre(
        warmth=warmth,
        brightness=brightness,
        breathiness=breathiness,
        label=timbre_label,
        description=_generate_timbre_description(timbre_label, warmth),
    )

    # === 4. Mood analysis ===
    valence, energy, tension, mood_label = _infer_mood(
        f.chroma_mean, f.rms_mean, f.spectral_centroid_mean, f.spectral_flatness_mean
    )
    mood = VocalProfileMood(
        valence=valence,
        energy=energy,
        tension=tension,
        label=mood_label,
        description=_generate_mood_description(valence, energy, mood_label),
    )

    # === 5. Expression analysis ===
    vibrato, dynamic_range, articulation = _assess_expression(
        f.pitch_stability, f.rms_mean, f.rms_std, f.zero_crossing_rate_mean
    )
    expression = VocalProfileExpression(
        vibrato=vibrato,
        dynamic_range=dynamic_range,
        articulation=articulation,
        description=_generate_expression_description(vibrato, dynamic_range, articulation),
    )

    # === 6. Overall confidence ===
    confidence = _compute_confidence(f.signal_quality_score)

    return VocalProfileResponse(
        pitch=pitch,
        rhythm=rhythm,
        mood=mood,
        timbre=timbre,
        expression=expression,
        confidence=confidence,
    )
