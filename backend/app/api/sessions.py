"""
Session history API routes.

Provides authenticated user's analysis session history endpoints:
    - GET /api/v1/sessions: Paginated list of user sessions (summaries)
    - GET /api/v1/sessions/:id: Full details of a single session

All endpoints require Authorization: Bearer <token> header authentication.
Users can only access their own session data -- attempting to access another user's
session returns 404 (not 403, to prevent information leakage).

Usage examples:
    # Get session list
    GET /api/v1/sessions?limit=10&offset=0&sort=desc
    Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
    -> 200 {"sessions": [...], "total": 42, "limit": 10, "offset": 0}

    # Get session details
    GET /api/v1/sessions/550e8400-e29b-41d4-a716-446655440000
    Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
    -> 200 {"session_id": "...", "status": "completed", "vocal_profile": {...}, ...}
"""

import json
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, Header

from app.models.schemas import (
    SessionListResponse,
    SessionDetailResponse,
    SessionSummaryResponse,
    VocalProfileSummary,
    VocalProfileResponse,
    VocalProfilePitch,
    VocalProfileRhythm,
    VocalProfileMood,
    VocalProfileTimbre,
    VocalProfileExpression,
    RecommendationResponse,
    TempoRange,
    ConfidenceLevel,
    SourceType,
    SessionStatus,
)
from app.services.auth import verify_token
from app.db.init import get_connection
from app.db import queries

router = APIRouter()


def _get_user_id(authorization: Optional[str]) -> str:
    """
    Extract and verify user_id from the Authorization header.

    Required format: "Bearer <jwt_token>"

    Args:
        authorization: HTTP Authorization header value

    Returns:
        Verified user_id (UUID string)

    Raises:
        HTTPException(401): header missing, malformed, or token invalid/expired
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail={
                "error": "unauthorized",
                "message": "Authentication required.",
            },
        )
    token = authorization[7:]
    user_id = verify_token(token)
    if not user_id:
        raise HTTPException(
            status_code=401,
            detail={
                "error": "unauthorized",
                "message": "Invalid or expired token.",
            },
        )
    return user_id


def _build_vocal_profile_summary(session_row: dict) -> VocalProfileSummary:
    """
    Build a vocal profile summary from a database session row.

    The database query uses LEFT JOIN on the vocal_profiles table to get
    pitch_min_note, pitch_max_note, mood_label, and timbre_label fields.

    Args:
        session_row: Session dict returned by get_sessions_by_user (includes JOINed profile fields)

    Returns:
        VocalProfileSummary instance
    """
    pitch_min = session_row.get("pitch_min_note", "?")
    pitch_max = session_row.get("pitch_max_note", "?")
    pitch_range = f"{pitch_min}-{pitch_max}" if pitch_min and pitch_max else "N/A"

    return VocalProfileSummary(
        pitch_range=pitch_range,
        mood_label=session_row.get("mood_label") or "Unknown",
        timbre_label=session_row.get("timbre_label") or "Unknown",
    )


def _build_vocal_profile_response(profile: dict) -> VocalProfileResponse:
    """
    Convert a database vocal_profiles row to a full VocalProfileResponse.

    Maps the flat column structure from the database to nested Pydantic model structure:
    - pitch_* fields -> VocalProfilePitch
    - rhythm_* fields -> VocalProfileRhythm
    - mood_* fields -> VocalProfileMood
    - timbre_* fields -> VocalProfileTimbre
    - expression_* fields -> VocalProfileExpression

    Args:
        profile: Full row dict from the vocal_profiles table

    Returns:
        VocalProfileResponse instance
    """
    # Build pitch dimension -- use comfortable_zone as range from min_note to max_note
    pitch = VocalProfilePitch(
        range_low=profile.get("pitch_min_note", "?"),
        range_high=profile.get("pitch_max_note", "?"),
        comfortable_zone=f"{profile.get('pitch_min_note', '?')}-{profile.get('pitch_max_note', '?')}",
        stability=profile.get("pitch_stability", 0.0),
        description=f"Vocal range from {profile.get('pitch_min_note', '?')} to {profile.get('pitch_max_note', '?')} "
                    f"with {profile.get('pitch_stability', 0.0):.0%} stability.",
    )

    # Build rhythm dimension
    rhythm = VocalProfileRhythm(
        tempo_bpm=profile.get("rhythm_tempo_bpm"),
        regularity=profile.get("rhythm_regularity", 0.0),
        description=f"Tempo: {profile.get('rhythm_tempo_bpm', 'N/A')} BPM, "
                    f"regularity: {profile.get('rhythm_regularity', 0.0):.0%}.",
    )

    # Build mood dimension
    mood = VocalProfileMood(
        valence=profile.get("mood_valence", 0.5),
        energy=profile.get("mood_energy", 0.5),
        tension=profile.get("mood_tension", 0.5),
        label=profile.get("mood_label", "Unknown"),
        description=f"Mood: {profile.get('mood_label', 'Unknown')}.",
    )

    # Build timbre dimension
    timbre = VocalProfileTimbre(
        warmth=profile.get("timbre_warmth", 0.5),
        brightness=profile.get("timbre_brightness", 0.5),
        breathiness=profile.get("timbre_breathiness", 0.5),
        label=profile.get("timbre_label", "Unknown"),
        description=f"Timbre: {profile.get('timbre_label', 'Unknown')}.",
    )

    # Build expression dimension
    expression = VocalProfileExpression(
        vibrato=profile.get("expression_vibrato", 0.0),
        dynamic_range=profile.get("expression_dynamic_range", 0.0),
        articulation=profile.get("expression_articulation", "mixed"),
        description=f"Articulation style: {profile.get('expression_articulation', 'mixed')}, "
                    f"vibrato: {profile.get('expression_vibrato', 0.0):.0%}.",
    )

    return VocalProfileResponse(
        pitch=pitch,
        rhythm=rhythm,
        mood=mood,
        timbre=timbre,
        expression=expression,
        confidence=profile.get("confidence_overall", 0.0),
    )


def _build_recommendation_response(rec: dict) -> RecommendationResponse:
    """
    Convert a database recommendation row to a RecommendationResponse.

    Handles deserialization of reference_songs (stored as JSON string in the database)
    and conversion of the confidence field from string to enum.

    Args:
        rec: Full row dict from the recommendations table

    Returns:
        RecommendationResponse instance
    """
    # reference_songs may already be deserialized in the queries layer, or may still be a JSON string
    reference_songs = rec.get("reference_songs") or []
    if isinstance(reference_songs, str):
        try:
            reference_songs = json.loads(reference_songs)
        except (json.JSONDecodeError, TypeError):
            reference_songs = []

    # confidence from string to enum
    confidence_str = rec.get("confidence", "medium")
    try:
        confidence = ConfidenceLevel(confidence_str)
    except ValueError:
        confidence = ConfidenceLevel.MEDIUM

    return RecommendationResponse(
        rank=rec["rank"],
        genre=rec["genre"],
        sub_style=rec.get("sub_style"),
        tempo_range=TempoRange(
            low=rec["tempo_range_low"],
            high=rec["tempo_range_high"],
        ),
        vocal_difficulty=rec["vocal_difficulty"],
        mood_alignment=rec["mood_alignment"],
        match_explanation=rec["match_explanation"],
        confidence=confidence,
        reference_songs=reference_songs,
        match_score=rec["match_score"],
    )


@router.get("/sessions", response_model=SessionListResponse)
async def list_sessions(
    limit: int = 20,
    offset: int = 0,
    sort: str = "desc",
    authorization: Optional[str] = Header(None),
):
    """
    Get the current user's analysis session list (paginated).

    Query parameters:
        - limit: Number of items per page, default 20, max 100
        - offset: Pagination offset, default 0
        - sort: Sort by creation time, 'desc' (newest first) or 'asc' (oldest first)

    Returns a session list containing vocal profile summaries and recommendation counts.
    """
    user_id = _get_user_id(authorization)
    db = await get_connection()
    try:
        sessions, total = await queries.get_sessions_by_user(
            db, user_id, limit, offset, sort
        )

        # Convert database rows to SessionSummaryResponse list
        session_summaries = []
        for s in sessions:
            # Parse created_at string to datetime object
            created_at_str = s.get("created_at", "")
            try:
                created_at = datetime.fromisoformat(created_at_str)
            except (ValueError, TypeError):
                created_at = datetime.now()

            summary = SessionSummaryResponse(
                id=s["id"],
                source_type=SourceType(s["source_type"]),
                status=SessionStatus(s["status"]),
                audio_duration_sec=s["audio_duration_sec"],
                vocal_profile_summary=_build_vocal_profile_summary(s),
                recommendation_count=s.get("recommendation_count", 0),
                created_at=created_at,
            )
            session_summaries.append(summary)

        return SessionListResponse(
            sessions=session_summaries,
            total=total,
            limit=limit,
            offset=offset,
        )
    finally:
        await db.close()


@router.get("/sessions/{session_id}", response_model=SessionDetailResponse)
async def get_session(
    session_id: str,
    authorization: Optional[str] = Header(None),
):
    """
    Get full details of a single session.

    Returns the complete vocal profile (5 dimensions) and recommendation list (3-8 items),
    along with session metadata (source type, duration, timestamps).

    Security: Only the session owner can access their own sessions.
    Attempting to access another user's session returns 404 (not 403, to prevent session ID enumeration).
    """
    user_id = _get_user_id(authorization)
    db = await get_connection()
    try:
        # Get full session data (including profile and recommendations list)
        session = await queries.get_session_by_id(db, session_id)

        # Session not found or doesn't belong to current user -> return 404
        if not session or session.get("user_id") != user_id:
            raise HTTPException(
                status_code=404,
                detail={
                    "error": "not_found",
                    "message": "Analysis session not found.",
                },
            )

        # Build vocal profile response
        vocal_profile_data = session.get("vocal_profile")
        if vocal_profile_data:
            vocal_profile = _build_vocal_profile_response(vocal_profile_data)
        else:
            # Session still processing, return placeholder profile (should not occur in normal flow)
            vocal_profile = VocalProfileResponse(
                pitch=VocalProfilePitch(
                    range_low="?", range_high="?", comfortable_zone="?-?",
                    stability=0.0, description="Analysis in progress.",
                ),
                rhythm=VocalProfileRhythm(
                    regularity=0.0, description="Analysis in progress.",
                ),
                mood=VocalProfileMood(
                    valence=0.5, energy=0.5, tension=0.5,
                    label="Unknown", description="Analysis in progress.",
                ),
                timbre=VocalProfileTimbre(
                    warmth=0.5, brightness=0.5, breathiness=0.5,
                    label="Unknown", description="Analysis in progress.",
                ),
                expression=VocalProfileExpression(
                    vibrato=0.0, dynamic_range=0.0, articulation="mixed",
                    description="Analysis in progress.",
                ),
                confidence=0.0,
            )

        # Build recommendations list response
        recommendations_data = session.get("recommendations", [])
        recommendations = [
            _build_recommendation_response(rec) for rec in recommendations_data
        ]

        # Parse timestamps
        try:
            created_at = datetime.fromisoformat(session.get("created_at", ""))
        except (ValueError, TypeError):
            created_at = datetime.now()

        completed_at = None
        if session.get("completed_at"):
            try:
                completed_at = datetime.fromisoformat(session["completed_at"])
            except (ValueError, TypeError):
                pass

        return SessionDetailResponse(
            session_id=session["id"],
            status=SessionStatus(session["status"]),
            vocal_profile=vocal_profile,
            recommendations=recommendations,
            source_type=SourceType(session["source_type"]),
            audio_duration_sec=session["audio_duration_sec"],
            created_at=created_at,
            completed_at=completed_at,
        )
    finally:
        await db.close()
