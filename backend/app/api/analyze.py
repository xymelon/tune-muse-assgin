"""
Analysis API routes.

Provides two core endpoints:
- POST /api/v1/analyze: Process client-extracted audio features
- POST /api/v1/upload: Accept audio file upload, extract features server-side then run the same analysis pipeline

Both endpoints share the same analysis pipeline (vocal_analyzer -> recommendation -> llm_client -> DB).
"""

from typing import Optional

from fastapi import APIRouter, File, Header, HTTPException, UploadFile
from app.models.schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    AudioFeaturesInput,
    LowQualityErrorResponse,
    ErrorResponse,
    PitchContourStats,
    SessionStatus,
    SourceType,
)
from app.config import get_settings
from app.db.init import get_connection
from app.db import queries
from app.services.vocal_analyzer import analyze_features
from app.services.recommendation import get_recommendations
from app.services.llm_client import refine_recommendations
from app.services.auth import verify_token
from app.services.audio_extractor import (
    extract_features as extract_audio_features,
    SUPPORTED_FORMATS,
    MAX_FILE_SIZE,
)

router = APIRouter()


def _extract_optional_user_id(authorization: Optional[str]) -> Optional[str]:
    """
    Extract an optional user_id from the Authorization header.

    Unlike _get_user_id in sessions.py, this function allows anonymous access:
    - Returns user_id when a valid token is present (session will be associated with the user)
    - Returns None when no token or invalid token is provided (anonymous session, user_id=NULL)

    Args:
        authorization: HTTP Authorization header value, may be None

    Returns:
        user_id string, or None (anonymous user)
    """
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization[7:]
    return verify_token(token)


@router.post(
    "/analyze",
    response_model=AnalyzeResponse,
    responses={
        400: {"model": ErrorResponse},
        422: {"model": LowQualityErrorResponse},
    },
)
async def analyze(request: AnalyzeRequest, authorization: Optional[str] = Header(None)):
    """
    Analyze audio features and generate a vocal profile and recommendations.

    Processing flow:
    1. Validate signal quality (>= 0.3, otherwise return 422)
    2. Call vocal_analyzer to generate vocal profile
    3. Call recommendation rule engine to generate candidates
    4. Call llm_client to refine recommendations (with fallback)
    5. Save session data to database
    6. Return complete results
    """
    settings = get_settings()

    # Step 1: Signal quality check
    if request.features.signal_quality_score < settings.min_signal_quality:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "low_quality_audio",
                "message": "The audio signal quality is too low for reliable analysis. Please re-record in a quieter environment.",
                "signal_quality_score": request.features.signal_quality_score,
                "minimum_required": settings.min_signal_quality,
            },
        )

    # Step 2: Generate vocal profile
    vocal_profile = await analyze_features(request)

    # Step 3: Rule engine recommendations
    candidates = await get_recommendations(vocal_profile)

    # Step 4: LLM refinement (with fallback)
    recommendations = await refine_recommendations(vocal_profile, candidates)

    # Step 5: Save to database
    # Optional auth: if a valid JWT token is provided, associate the session with the user
    user_id = _extract_optional_user_id(authorization)

    db = await get_connection()
    try:
        session_id = await queries.create_session(
            db,
            source_type=request.source_type.value,
            audio_duration_sec=request.duration_seconds,
            signal_quality_score=request.features.signal_quality_score,
            user_id=user_id,
        )

        # Save vocal profile
        profile_data = {
            "pitch_min_hz": request.features.pitch_min_hz,
            "pitch_max_hz": request.features.pitch_max_hz,
            "pitch_min_note": vocal_profile.pitch.range_low,
            "pitch_max_note": vocal_profile.pitch.range_high,
            "pitch_median_hz": request.features.pitch_median_hz,
            "pitch_stability": vocal_profile.pitch.stability,
            "rhythm_tempo_bpm": vocal_profile.rhythm.tempo_bpm,
            "rhythm_regularity": vocal_profile.rhythm.regularity,
            "mood_valence": vocal_profile.mood.valence,
            "mood_energy": vocal_profile.mood.energy,
            "mood_tension": vocal_profile.mood.tension,
            "mood_label": vocal_profile.mood.label,
            "timbre_warmth": vocal_profile.timbre.warmth,
            "timbre_brightness": vocal_profile.timbre.brightness,
            "timbre_breathiness": vocal_profile.timbre.breathiness,
            "timbre_label": vocal_profile.timbre.label,
            "expression_vibrato": vocal_profile.expression.vibrato,
            "expression_dynamic_range": vocal_profile.expression.dynamic_range,
            "expression_articulation": vocal_profile.expression.articulation,
            "confidence_overall": vocal_profile.confidence,
        }
        await queries.create_vocal_profile(
            db, session_id, profile_data, request.features.model_dump()
        )

        # Save recommendations
        rec_dicts = [
            {
                "rank": r.rank,
                "genre": r.genre,
                "sub_style": r.sub_style,
                "tempo_range_low": r.tempo_range.low,
                "tempo_range_high": r.tempo_range.high,
                "vocal_difficulty": r.vocal_difficulty,
                "mood_alignment": r.mood_alignment,
                "match_explanation": r.match_explanation,
                "confidence": r.confidence.value,
                "reference_songs": r.reference_songs,
                "match_score": r.match_score,
            }
            for r in recommendations
        ]
        await queries.create_recommendations(db, session_id, rec_dicts)

        # Update session status
        await queries.update_session_status(db, session_id, "completed")
    finally:
        await db.close()

    return AnalyzeResponse(
        session_id=session_id,
        status=SessionStatus.COMPLETED,
        vocal_profile=vocal_profile,
        recommendations=recommendations,
    )


@router.post(
    "/upload",
    response_model=AnalyzeResponse,
    responses={
        400: {"model": ErrorResponse},
        413: {"model": ErrorResponse},
        422: {"model": LowQualityErrorResponse},
    },
)
async def upload_audio(file: UploadFile = File(...), authorization: Optional[str] = Header(None)):
    """
    Upload an audio file for analysis.

    Accepts multipart/form-data file upload, extracts features server-side using librosa,
    then runs the same analysis pipeline as /analyze (vocal_analyzer -> recommendation -> llm_client).

    Supported formats: mp3, wav, m4a, ogg
    File size limit: 10MB

    Processing flow:
    1. Validate Content-Type for supported audio format
    2. Read file bytes and validate size (<= 10MB)
    3. Call audio_extractor to extract feature vectors
    4. Construct AnalyzeRequest and run standard analysis pipeline
    5. Return the same response format as /analyze

    Error codes:
    - 400: Unsupported audio format
    - 413: File exceeds 10MB
    - 422: No vocal content or signal quality too low
    """
    settings = get_settings()

    # Step 1: Validate Content-Type
    content_type = file.content_type or ""
    if content_type not in SUPPORTED_FORMATS:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "unsupported_format",
                "message": f"Unsupported audio format: {content_type}. "
                f"Supported formats: {', '.join(sorted(set(SUPPORTED_FORMATS.values())))}",
            },
        )

    # Step 2: Read file and validate size
    file_bytes = await file.read()
    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail={
                "error": "file_too_large",
                "message": f"File size ({len(file_bytes)} bytes) exceeds "
                f"maximum allowed size ({MAX_FILE_SIZE} bytes / "
                f"{MAX_FILE_SIZE // (1024 * 1024)}MB).",
            },
        )

    # Step 3: Extract audio features using librosa
    try:
        features_dict = await extract_audio_features(file_bytes, content_type)
    except ValueError as e:
        error_msg = str(e)
        # No vocal content -> 422
        if "No vocal content" in error_msg:
            raise HTTPException(
                status_code=422,
                detail={
                    "error": "no_vocal_content",
                    "message": error_msg,
                    "signal_quality_score": 0.0,
                    "minimum_required": settings.min_signal_quality,
                },
            )
        # Other extraction errors -> 400
        raise HTTPException(
            status_code=400,
            detail={
                "error": "audio_processing_error",
                "message": error_msg,
            },
        )

    # Step 4: Construct AnalyzeRequest object
    # Convert pitch_contour_stats dict to PitchContourStats model
    features_dict["pitch_contour_stats"] = PitchContourStats(
        **features_dict["pitch_contour_stats"]
    )
    audio_features = AudioFeaturesInput(**features_dict)

    # Calculate actual analysis duration (librosa processes up to 60 seconds)
    # duration_seconds is determined by the internal trimming logic in extract_features
    duration = min(len(file_bytes) / 16000, 60.0)  # rough estimate
    # Ensure it satisfies AnalyzeRequest's 5-180 second constraint
    duration = max(5.0, min(duration, 180.0))

    request = AnalyzeRequest(
        source_type=SourceType.UPLOAD,
        duration_seconds=duration,
        features=audio_features,
    )

    # Step 5: Signal quality check
    if request.features.signal_quality_score < settings.min_signal_quality:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "low_quality_audio",
                "message": "The audio signal quality is too low for reliable "
                "analysis. Please re-record in a quieter environment.",
                "signal_quality_score": request.features.signal_quality_score,
                "minimum_required": settings.min_signal_quality,
            },
        )

    # Step 6: Run the same analysis pipeline as /analyze
    vocal_profile = await analyze_features(request)
    candidates = await get_recommendations(vocal_profile)
    recommendations = await refine_recommendations(vocal_profile, candidates)

    # Step 7: Save to database
    # Optional auth: if a valid JWT token is provided, associate the session with the user
    user_id = _extract_optional_user_id(authorization)

    db = await get_connection()
    try:
        session_id = await queries.create_session(
            db,
            source_type=request.source_type.value,
            audio_duration_sec=request.duration_seconds,
            signal_quality_score=request.features.signal_quality_score,
            user_id=user_id,
        )

        # Save vocal profile
        profile_data = {
            "pitch_min_hz": request.features.pitch_min_hz,
            "pitch_max_hz": request.features.pitch_max_hz,
            "pitch_min_note": vocal_profile.pitch.range_low,
            "pitch_max_note": vocal_profile.pitch.range_high,
            "pitch_median_hz": request.features.pitch_median_hz,
            "pitch_stability": vocal_profile.pitch.stability,
            "rhythm_tempo_bpm": vocal_profile.rhythm.tempo_bpm,
            "rhythm_regularity": vocal_profile.rhythm.regularity,
            "mood_valence": vocal_profile.mood.valence,
            "mood_energy": vocal_profile.mood.energy,
            "mood_tension": vocal_profile.mood.tension,
            "mood_label": vocal_profile.mood.label,
            "timbre_warmth": vocal_profile.timbre.warmth,
            "timbre_brightness": vocal_profile.timbre.brightness,
            "timbre_breathiness": vocal_profile.timbre.breathiness,
            "timbre_label": vocal_profile.timbre.label,
            "expression_vibrato": vocal_profile.expression.vibrato,
            "expression_dynamic_range": vocal_profile.expression.dynamic_range,
            "expression_articulation": vocal_profile.expression.articulation,
            "confidence_overall": vocal_profile.confidence,
        }
        await queries.create_vocal_profile(
            db, session_id, profile_data, request.features.model_dump()
        )

        # Save recommendations
        rec_dicts = [
            {
                "rank": r.rank,
                "genre": r.genre,
                "sub_style": r.sub_style,
                "tempo_range_low": r.tempo_range.low,
                "tempo_range_high": r.tempo_range.high,
                "vocal_difficulty": r.vocal_difficulty,
                "mood_alignment": r.mood_alignment,
                "match_explanation": r.match_explanation,
                "confidence": r.confidence.value,
                "reference_songs": r.reference_songs,
                "match_score": r.match_score,
            }
            for r in recommendations
        ]
        await queries.create_recommendations(db, session_id, rec_dicts)

        # Update session status
        await queries.update_session_status(db, session_id, "completed")
    finally:
        await db.close()

    return AnalyzeResponse(
        session_id=session_id,
        status=SessionStatus.COMPLETED,
        vocal_profile=vocal_profile,
        recommendations=recommendations,
    )
