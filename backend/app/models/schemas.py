"""
Pydantic schemas for API request/response models.

Defines all request and response models used by the TuneMuse API endpoints,
matching the contract specification in contracts/api.md.

Each model includes:
- Field-level validation constraints (ranges, lengths, patterns)
- Cross-field validators where business rules apply (e.g. pitch_max > pitch_min)
- Detailed docstrings explaining the purpose of each model and field

Usage example:
    from app.models.schemas import AnalyzeRequest, AnalyzeResponse

    # Validate request data
    request = AnalyzeRequest(**payload)

    # Build response data
    response = AnalyzeResponse(session_id="...", status="completed", ...)
"""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, field_validator


# ---------------------------------------------------------------------------
# Enums — All enum definitions for field constraints
# ---------------------------------------------------------------------------


class SourceType(str, Enum):
    """
    Audio input source type.

    - RECORDING: User records audio in real-time in the browser
    - UPLOAD: User uploads an existing audio file
    """

    RECORDING = "recording"
    UPLOAD = "upload"


class ConfidenceLevel(str, Enum):
    """
    Confidence level of recommendation results.

    - HIGH: High confidence, feature matching is very clear
    - MEDIUM: Medium confidence, based on reasonable inference
    - EXPLORATORY: Exploratory recommendation, encouraging users to try new styles
    """

    HIGH = "high"
    MEDIUM = "medium"
    EXPLORATORY = "exploratory"


class SessionStatus(str, Enum):
    """
    Processing status of an analysis session.

    - PROCESSING: Currently processing
    - COMPLETED: Analysis completed
    - FAILED: Analysis failed
    """

    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"


# ---------------------------------------------------------------------------
# Request Models — Request bodies submitted by client
# ---------------------------------------------------------------------------


class PitchContourStats(BaseModel):
    """
    Statistical summary of pitch contour.

    Describes the statistical distribution of fundamental frequency (F0) over time in the recording,
    used to evaluate user's pitch stability and variation range.

    Attributes:
        mean: Mean of pitch contour (Hz)
        std: Standard deviation of pitch contour (Hz), reflecting pitch fluctuation
        quartile_25: 25th percentile (Hz), lower bound of vocal range
        quartile_75: 75th percentile (Hz), upper bound of vocal range
    """

    mean: float = Field(..., description="Mean of pitch contour (Hz)")
    std: float = Field(..., description="Standard deviation of pitch contour (Hz)")
    quartile_25: float = Field(..., description="25th percentile (Hz)")
    quartile_75: float = Field(..., description="75th percentile (Hz)")


class AudioFeaturesInput(BaseModel):
    """
    Audio feature vector extracted by client.

    Extracted by frontend via Meyda.js + pitchfinder, contains five major feature categories:
    1. MFCC (Mel-frequency cepstral coefficients) — Describes timbre
    2. Pitch — Describes vocal range and stability
    3. Rhythm — Describes tempo and regularity
    4. Spectral — Describes frequency distribution of sound
    5. Quality — Signal quality assessment

    Attributes:
        mfcc_mean: Mean vector of 13 MFCC coefficients
        mfcc_std: Std vector of 13 MFCC coefficients
        pitch_min_hz: Lowest detected fundamental frequency (Hz)
        pitch_max_hz: Highest detected fundamental frequency (Hz), must be greater than pitch_min_hz
        pitch_median_hz: Median fundamental frequency (Hz)
        pitch_stability: Pitch stability score (0.0-1.0)
        pitch_contour_stats: Statistical summary of pitch contour
        tempo_bpm: Estimated tempo in BPM, may be None
        rhythm_regularity: Rhythm regularity score (0.0-1.0)
        spectral_centroid_mean: Mean spectral centroid (Hz)
        spectral_centroid_std: Std of spectral centroid (Hz)
        spectral_flatness_mean: Mean spectral flatness (0.0-1.0)
        spectral_rolloff_mean: Mean spectral rolloff frequency (Hz)
        zero_crossing_rate_mean: Mean zero crossing rate
        rms_mean: Mean RMS energy
        rms_std: Std of RMS energy
        chroma_mean: Mean 12D chroma vector (corresponding to 12 pitch classes)
        signal_quality_score: Signal quality score (0.0-1.0)
    """

    mfcc_mean: list[float] = Field(
        ...,
        min_length=13,
        max_length=13,
        description="Mean of 13 MFCC coefficients",
    )
    mfcc_std: list[float] = Field(
        ...,
        min_length=13,
        max_length=13,
        description="Std deviation of 13 MFCC coefficients",
    )
    pitch_min_hz: float = Field(
        ..., gt=0, description="Lowest detected fundamental frequency (Hz)"
    )
    pitch_max_hz: float = Field(
        ..., gt=0, description="Highest detected fundamental frequency (Hz)"
    )
    pitch_median_hz: float = Field(..., gt=0, description="Median pitch frequency (Hz)")
    pitch_stability: float = Field(
        ..., ge=0.0, le=1.0, description="Pitch stability score (0=unstable, 1=stable)"
    )
    pitch_contour_stats: PitchContourStats = Field(
        ..., description="Statistical summary of pitch contour over time"
    )
    tempo_bpm: Optional[float] = Field(
        None, gt=0, description="Estimated tempo in BPM (null if not detectable)"
    )
    rhythm_regularity: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="Rhythm regularity score (0=irregular, 1=metronomic)",
    )
    spectral_centroid_mean: float = Field(
        ..., ge=0, description="Mean spectral centroid (Hz)"
    )
    spectral_centroid_std: float = Field(
        ..., ge=0, description="Std of spectral centroid (Hz)"
    )
    spectral_flatness_mean: float = Field(
        ..., ge=0.0, le=1.0, description="Mean spectral flatness (0=tonal, 1=noisy)"
    )
    spectral_rolloff_mean: float = Field(
        ..., ge=0, description="Mean spectral rolloff frequency (Hz)"
    )
    zero_crossing_rate_mean: float = Field(
        ..., ge=0, description="Mean zero crossing rate"
    )
    rms_mean: float = Field(..., ge=0, description="Mean RMS energy")
    rms_std: float = Field(..., ge=0, description="Std of RMS energy")
    chroma_mean: list[float] = Field(
        ...,
        min_length=12,
        max_length=12,
        description="Mean chroma vector (12 pitch classes, C through B)",
    )
    signal_quality_score: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="Signal quality assessment (0=poor, 1=excellent)",
    )

    @field_validator("pitch_max_hz")
    @classmethod
    def pitch_max_must_exceed_min(cls, v: float, info) -> float:
        """
        Ensure pitch_max_hz is strictly greater than pitch_min_hz.

        This is a physical constraint: highest fundamental frequency must be greater than lowest,
        otherwise it indicates an error in audio feature extraction.
        """
        if "pitch_min_hz" in info.data and v <= info.data["pitch_min_hz"]:
            raise ValueError("pitch_max_hz must be greater than pitch_min_hz")
        return v


class AnalyzeRequest(BaseModel):
    """
    Request body for POST /api/v1/analyze.

    Client submits feature vector to this endpoint after completing audio feature extraction in browser,
    backend generates vocal profile and song recommendations accordingly.

    Attributes:
        source_type: Audio input source type (recording / upload)
        duration_seconds: Duration of analyzed audio (5-180 seconds)
        features: Extracted audio feature vector
    """

    source_type: SourceType = Field(
        ..., description="Audio input source: 'recording' or 'upload'"
    )
    duration_seconds: float = Field(
        ...,
        ge=5.0,
        le=180.0,
        description="Duration of analyzed audio in seconds (5-180)",
    )
    features: AudioFeaturesInput = Field(
        ..., description="Extracted audio features from client-side analysis"
    )


# ---------------------------------------------------------------------------
# Response Models — Vocal Profile Sub-models
# ---------------------------------------------------------------------------


class VocalProfilePitch(BaseModel):
    """
    Pitch analysis results.

    Generates a description of the user's vocal range based on the detected
    fundamental frequency range and stability.

    Attributes:
        range_low: Lowest note name, e.g. 'C3'
        range_high: Highest note name, e.g. 'A4'
        comfortable_zone: Comfortable pitch range, e.g. 'E3-E4'
        stability: Pitch stability score (0.0-1.0)
        description: Human-readable natural language description
    """

    range_low: str = Field(..., description="Lowest note name, e.g. 'C3'")
    range_high: str = Field(..., description="Highest note name, e.g. 'A4'")
    comfortable_zone: str = Field(
        ..., description="Comfortable pitch range, e.g. 'E3-E4'"
    )
    stability: float = Field(..., ge=0.0, le=1.0, description="Pitch stability score")
    description: str = Field(..., description="Human-readable pitch analysis summary")


class VocalProfileRhythm(BaseModel):
    """
    Rhythm analysis results.

    Describes the user's rhythmic characteristics based on beat detection
    and rhythm regularity scoring.

    Attributes:
        tempo_bpm: Detected tempo in BPM (None if undetectable)
        regularity: Rhythm regularity score (0.0-1.0)
        description: Human-readable natural language description
    """

    tempo_bpm: Optional[float] = Field(
        None, description="Detected tempo in BPM (null if not detectable)"
    )
    regularity: float = Field(
        ..., ge=0.0, le=1.0, description="Rhythm regularity score"
    )
    description: str = Field(..., description="Human-readable rhythm analysis summary")


class VocalProfileMood(BaseModel):
    """
    Mood analysis results (inferred from acoustic features).

    Uses a 3D valence-energy-tension model to describe the emotional
    characteristics conveyed by the voice, and generates a human-readable mood label.

    Attributes:
        valence: Positive vs negative mood (0=negative, 1=positive)
        energy: High vs low energy (0=calm, 1=energetic)
        tension: Tense vs relaxed (0=relaxed, 1=tense)
        label: Human-readable mood summary, e.g. 'Reflective & Gentle'
        description: Human-readable natural language description
    """

    valence: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="Positive vs negative mood (0=negative, 1=positive)",
    )
    energy: float = Field(
        ..., ge=0.0, le=1.0, description="High vs low energy (0=calm, 1=energetic)"
    )
    tension: float = Field(
        ..., ge=0.0, le=1.0, description="Tense vs relaxed (0=relaxed, 1=tense)"
    )
    label: str = Field(
        ..., description="Human-readable mood summary, e.g. 'Reflective & Gentle'"
    )
    description: str = Field(..., description="Human-readable mood analysis summary")


class VocalProfileTimbre(BaseModel):
    """
    Timbre analysis results.

    Infers voice timbre characteristics based on spectral features (MFCC,
    spectral centroid, etc.), using a warmth-brightness-breathiness 3D model.

    Attributes:
        warmth: Voice warmth (0=cold, 1=warm)
        brightness: Voice brightness (0=dark, 1=bright)
        breathiness: Breathiness level (0=clear, 1=breathy)
        label: Human-readable timbre summary, e.g. 'Warm & Breathy'
        description: Human-readable natural language description
    """

    warmth: float = Field(
        ..., ge=0.0, le=1.0, description="Voice warmth (0=cold, 1=warm)"
    )
    brightness: float = Field(
        ..., ge=0.0, le=1.0, description="Voice brightness (0=dark, 1=bright)"
    )
    breathiness: float = Field(
        ..., ge=0.0, le=1.0, description="Breathiness level (0=clear, 1=breathy)"
    )
    label: str = Field(
        ..., description="Human-readable timbre summary, e.g. 'Warm & Breathy'"
    )
    description: str = Field(..., description="Human-readable timbre analysis summary")


class VocalProfileExpression(BaseModel):
    """
    Expression analysis results.

    Describes the user's vocal expression based on vibrato detection,
    dynamic range, and articulation style.

    Attributes:
        vibrato: Vibrato intensity (0=none, 1=strong)
        dynamic_range: Dynamic range (0=flat, 1=wide)
        articulation: Articulation style, e.g. 'legato', 'staccato', 'mixed'
        description: Human-readable natural language description
    """

    vibrato: float = Field(
        ..., ge=0.0, le=1.0, description="Vibrato intensity (0=none, 1=strong)"
    )
    dynamic_range: float = Field(
        ..., ge=0.0, le=1.0, description="Dynamic range (0=flat, 1=wide)"
    )
    articulation: str = Field(
        ..., description="Articulation style, e.g. 'legato', 'staccato', 'mixed'"
    )
    description: str = Field(
        ..., description="Human-readable expression analysis summary"
    )


class VocalProfileResponse(BaseModel):
    """
    Complete vocal profile containing five feature dimensions.

    This is one of the core outputs of TuneMuse, summarizing the user's vocal
    characteristics into five dimensions: pitch, rhythm, mood, timbre, and expression,
    along with an overall confidence score.

    Attributes:
        pitch: Pitch analysis results
        rhythm: Rhythm analysis results
        mood: Mood analysis results
        timbre: Timbre analysis results
        expression: Expression analysis results
        confidence: Overall analysis confidence score (0.0-1.0)
    """

    pitch: VocalProfilePitch = Field(..., description="Pitch analysis result")
    rhythm: VocalProfileRhythm = Field(..., description="Rhythm analysis result")
    mood: VocalProfileMood = Field(..., description="Mood analysis result")
    timbre: VocalProfileTimbre = Field(..., description="Timbre analysis result")
    expression: VocalProfileExpression = Field(
        ..., description="Expression analysis result"
    )
    confidence: float = Field(
        ..., ge=0.0, le=1.0, description="Overall analysis confidence score"
    )


# ---------------------------------------------------------------------------
# Response Models — Recommendations
# ---------------------------------------------------------------------------


class TempoRange(BaseModel):
    """
    Recommended tempo range for songs.

    Attributes:
        low: Recommended lower bound of tempo (BPM)
        high: Recommended upper bound of tempo (BPM)
    """

    low: int = Field(..., description="Lower bound of recommended tempo (BPM)")
    high: int = Field(..., description="Upper bound of recommended tempo (BPM)")


class RecommendationResponse(BaseModel):
    """
    A single song direction recommendation.

    Each recommendation describes a musical style direction suitable for the user's
    vocal characteristics, including genre, difficulty, mood alignment, and reference songs.

    Attributes:
        rank: Recommendation rank (1-8), 1 is the best match
        genre: Recommended genre, e.g. 'Ballad', 'Folk'
        sub_style: Sub-style within genre, e.g. 'Classic Ballad' (optional)
        tempo_range: Recommended tempo range in BPM
        vocal_difficulty: Vocal difficulty rating (1=easy, 5=hard)
        mood_alignment: How this recommendation aligns with user's detected mood
        match_explanation: Detailed explanation of why this genre suits the user
        confidence: Recommendation confidence level
        reference_songs: List of reference songs
        match_score: Numerical match score (0.0-1.0)
    """

    rank: int = Field(..., ge=1, le=8, description="Recommendation rank (1=best match)")
    genre: str = Field(..., description="Recommended genre, e.g. 'Ballad', 'Folk'")
    sub_style: Optional[str] = Field(
        None, description="Sub-style within genre, e.g. 'Classic Ballad'"
    )
    tempo_range: TempoRange = Field(..., description="Recommended tempo range in BPM")
    vocal_difficulty: int = Field(
        ..., ge=1, le=5, description="Vocal difficulty rating (1=easy, 5=hard)"
    )
    mood_alignment: str = Field(
        ..., description="How this recommendation aligns with user's detected mood"
    )
    match_explanation: str = Field(
        ..., description="Detailed explanation of why this genre suits the user's voice"
    )
    confidence: ConfidenceLevel = Field(
        ..., description="Recommendation confidence level"
    )
    reference_songs: list[str] = Field(
        default_factory=list,
        description="Reference songs for this recommendation, e.g. 'Someone Like You - Adele'",
    )
    match_score: float = Field(
        ..., ge=0.0, le=1.0, description="Numerical match score (0=poor, 1=perfect)"
    )


# ---------------------------------------------------------------------------
# Response Models — Analyze Endpoint Responses
# ---------------------------------------------------------------------------


class AnalyzeResponse(BaseModel):
    """
    Response body for POST /api/v1/analyze and POST /api/v1/upload.

    Contains the session ID, processing status, complete vocal profile,
    and 3-8 song direction recommendations.

    Attributes:
        session_id: Unique analysis session identifier
        status: Session processing status
        vocal_profile: Complete vocal profile with 5 trait dimensions
        recommendations: 3-8 song direction recommendations, ranked by match score
    """

    session_id: str = Field(..., description="Unique analysis session identifier")
    status: SessionStatus = Field(..., description="Analysis session status")
    vocal_profile: VocalProfileResponse = Field(
        ..., description="Complete vocal profile with 5 trait dimensions"
    )
    recommendations: list[RecommendationResponse] = Field(
        ...,
        min_length=3,
        max_length=8,
        description="Song direction recommendations (3-8 items, ranked by match score)",
    )


# ---------------------------------------------------------------------------
# Response Models — Session History
# ---------------------------------------------------------------------------


class VocalProfileSummary(BaseModel):
    """
    Vocal profile summary for brief display in the session list.

    Attributes:
        pitch_range: Pitch range string, e.g. 'C3-A4'
        mood_label: Mood label, e.g. 'Reflective & Gentle'
        timbre_label: Timbre label, e.g. 'Warm & Breathy'
    """

    pitch_range: str = Field(..., description="Pitch range string, e.g. 'C3-A4'")
    mood_label: str = Field(..., description="Mood label, e.g. 'Reflective & Gentle'")
    timbre_label: str = Field(..., description="Timbre label, e.g. 'Warm & Breathy'")


class SessionSummaryResponse(BaseModel):
    """
    Single session summary in the session list.

    Used as an element in the sessions array of the GET /api/v1/sessions response,
    providing key information for each historical analysis session.

    Attributes:
        id: Session unique identifier
        source_type: Audio input source type
        status: Session processing status
        audio_duration_sec: Duration of analyzed audio in seconds
        vocal_profile_summary: Abbreviated vocal profile
        recommendation_count: Number of recommendations generated
        created_at: Session creation timestamp (UTC)
    """

    id: str = Field(..., description="Session unique identifier")
    source_type: SourceType = Field(..., description="Audio input source type")
    status: SessionStatus = Field(..., description="Session processing status")
    audio_duration_sec: float = Field(
        ..., description="Duration of analyzed audio in seconds"
    )
    vocal_profile_summary: VocalProfileSummary = Field(
        ..., description="Abbreviated vocal profile for list display"
    )
    recommendation_count: int = Field(
        ..., ge=0, description="Number of recommendations generated"
    )
    created_at: datetime = Field(..., description="Session creation timestamp (UTC)")


class SessionListResponse(BaseModel):
    """
    Response body for GET /api/v1/sessions.

    Returns a paginated list of session history, including total count and
    pagination parameters.

    Attributes:
        sessions: List of session summaries
        total: Total number of sessions for this user
        limit: Maximum number of sessions returned in this request
        offset: Pagination offset for this request
    """

    sessions: list[SessionSummaryResponse] = Field(
        ..., description="List of session summaries"
    )
    total: int = Field(..., ge=0, description="Total number of sessions for this user")
    limit: int = Field(..., ge=1, description="Maximum number of sessions returned")
    offset: int = Field(..., ge=0, description="Pagination offset")


class SessionDetailResponse(AnalyzeResponse):
    """
    Response body for GET /api/v1/sessions/:id.

    Inherits from AnalyzeResponse, adding session metadata
    (source type, duration, timestamps).

    Attributes:
        source_type: Audio input source type
        audio_duration_sec: Duration of analyzed audio in seconds
        created_at: Session creation timestamp (UTC)
        completed_at: Analysis completion timestamp (UTC), null if not yet completed
    """

    source_type: SourceType = Field(..., description="Audio input source type")
    audio_duration_sec: float = Field(
        ..., description="Duration of analyzed audio in seconds"
    )
    created_at: datetime = Field(..., description="Session creation timestamp (UTC)")
    completed_at: Optional[datetime] = Field(
        None,
        description="Analysis completion timestamp (UTC), null if not yet completed",
    )


# ---------------------------------------------------------------------------
# Auth Models — Authentication Models
# ---------------------------------------------------------------------------


class AuthRequest(BaseModel):
    """
    Request body for POST /api/v1/auth/login.

    Attributes:
        email: User email address
        password: User password (minimum 8 characters)
    """

    email: str = Field(..., description="User email address")
    password: str = Field(
        ..., min_length=8, description="User password (minimum 8 characters)"
    )


class RegisterRequest(AuthRequest):
    """
    Request body for POST /api/v1/auth/register.

    Inherits from AuthRequest (contains email and password), additionally supports
    display_name and locale optional fields.

    Attributes:
        display_name: User display name (optional)
        locale: UI locale preference, supports 'en' and 'zh-CN', defaults to 'en'
    """

    display_name: Optional[str] = Field(
        None, description="User display name (optional)"
    )
    locale: Optional[str] = Field(
        "en",
        pattern=r"^(en|zh-CN)$",
        description="UI locale preference: 'en' or 'zh-CN'",
    )


class AuthResponse(BaseModel):
    """
    Response body for authentication endpoints (shared by login and register).

    Attributes:
        user_id: Unique user identifier
        token: JWT authentication token
        email: User email (included in registration response)
        display_name: User display name (if set)
    """

    user_id: str = Field(..., description="Unique user identifier")
    token: str = Field(..., description="JWT authentication token")
    email: Optional[str] = Field(
        None, description="User email (included in registration response)"
    )
    display_name: Optional[str] = Field(None, description="User display name (if set)")


# ---------------------------------------------------------------------------
# Error Models — Error Response Models
# ---------------------------------------------------------------------------


class ErrorDetail(BaseModel):
    """
    Single validation error detail.

    Used as an element in the details array of a 400 Bad Request response,
    indicating which specific field has what issue.

    Attributes:
        field: Field path that caused the error, e.g. 'features.pitch_min_hz'
        issue: Description of the validation issue, e.g. 'must be less than pitch_max_hz'
    """

    field: str = Field(..., description="Field path that caused the error")
    issue: str = Field(..., description="Description of the validation issue")


class ErrorResponse(BaseModel):
    """
    Standard error response body.

    All 4xx/5xx responses use this format, ensuring the client can handle errors uniformly.

    Attributes:
        error: Error code, e.g. 'validation_error', 'not_found'
        message: Human-readable error message
        details: List of validation error details (only included in 400 responses)
    """

    error: str = Field(..., description="Error code, e.g. 'validation_error'")
    message: str = Field(..., description="Human-readable error message")
    details: Optional[list[ErrorDetail]] = Field(
        None, description="Validation error details (only for 400 responses)"
    )


class LowQualityErrorResponse(BaseModel):
    """
    422 error response body when audio quality is too low.

    Returned when signal_quality_score is below the minimum threshold,
    prompting the user to re-record in a quieter environment.

    Attributes:
        error: Always 'low_quality_audio'
        message: Human-readable error message suggesting re-recording
        signal_quality_score: Actual signal quality score detected
        minimum_required: Minimum required signal quality score (default 0.3)
    """

    error: str = Field(
        "low_quality_audio", description="Error code (always 'low_quality_audio')"
    )
    message: str = Field(
        ..., description="Human-readable error message suggesting re-recording"
    )
    signal_quality_score: float = Field(
        ..., description="Actual signal quality score detected"
    )
    minimum_required: float = Field(
        0.3, description="Minimum required signal quality score"
    )


# ---------------------------------------------------------------------------
# Health Check Model — Health Check
# ---------------------------------------------------------------------------


class HealthResponse(BaseModel):
    """
    Response body for GET /api/v1/health.

    Used for health checks by load balancers and monitoring systems.

    Attributes:
        status: Service status, 'ok' when healthy
        version: API version string
    """

    status: str = Field("ok", description="Service status ('ok' when healthy)")
    version: str = Field("0.1.0", description="API version string")
