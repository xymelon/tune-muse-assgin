"""
Database query module.

Provides asynchronous CRUD functions for all database operations in the TuneMuse app.
All functions take an aiosqlite.Connection as the first parameter and internally
handle parameter validation and transaction committing.

Usage example:
    import aiosqlite
    from app.db.queries import create_session, get_session_by_id

    async with aiosqlite.connect("tunemuse.db") as db:
        db.row_factory = aiosqlite.Row
        session_id = await create_session(
            db,
            source_type="recording",
            audio_duration_sec=30.0,
            signal_quality_score=0.85,
        )
        session = await get_session_by_id(db, session_id)
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Optional

import aiosqlite


# ---------------------------------------------------------------------------
# Internal Utility Functions
# ---------------------------------------------------------------------------


def _generate_id() -> str:
    """
    Generate a UUID string as a database primary key.

    Returns:
        A 36-character standard UUID v4 string, e.g. '550e8400-e29b-41d4-a716-446655440000'
    """
    return str(uuid.uuid4())


def _now_iso() -> str:
    """
    Return the current UTC time as an ISO 8601 string.

    All timestamps use the UTC timezone uniformly to avoid ambiguity.

    Returns:
        ISO 8601 formatted UTC time string, e.g. '2026-03-29T10:30:00+00:00'
    """
    return datetime.now(timezone.utc).isoformat()


def _validate_status(status: str) -> None:
    """
    Validate if the session status value is legal.

    Args:
        status: The status string to validate

    Raises:
        ValueError: Thrown when the status value is not in the allowed range
    """
    allowed = {"processing", "completed", "failed"}
    if status not in allowed:
        raise ValueError(
            f"Invalid session status '{status}', allowed values are: {', '.join(sorted(allowed))}"
        )


def _validate_sort(sort: str) -> str:
    """
    Validate and convert the sort parameter to a SQL ORDER BY direction.

    Args:
        sort: Sort direction string, 'asc' or 'desc'

    Returns:
        SQL sort keyword 'ASC' or 'DESC'

    Raises:
        ValueError: Thrown when the sort value is not in the allowed range
    """
    sort_lower = sort.lower()
    if sort_lower not in ("asc", "desc"):
        raise ValueError(f"Invalid sort direction '{sort}', allowed values are: 'asc', 'desc'")
    return "ASC" if sort_lower == "asc" else "DESC"

# ---------------------------------------------------------------------------
# Analysis Session CRUD
# ---------------------------------------------------------------------------


async def create_session(
    db: aiosqlite.Connection,
    source_type: str,
    audio_duration_sec: float,
    signal_quality_score: float,
    audio_format: Optional[str] = None,
    user_id: Optional[str] = None,
) -> str:
    """
    Create a new analysis session record.

    Called after the user submits audio features, initial status is 'processing'.
    Status is later updated to 'completed' or 'failed' via update_session_status().

    Args:
        db: aiosqlite database connection
        source_type: Audio source type, must be 'recording' or 'upload'
        audio_duration_sec: Audio duration in seconds, valid range 5.0 - 180.0
        signal_quality_score: Signal quality score, valid range 0.0 - 1.0
        audio_format: Audio file format (only for upload), e.g. 'mp3', 'wav'
        user_id: Associated user ID; None for anonymous users

    Returns:
        UUID string of the newly created session

    Raises:
        ValueError: Invalid source_type or numeric parameters out of bounds
        aiosqlite.IntegrityError: Foreign key constraint failed (e.g. user_id not found)
    """
    # Parameter validation
    if source_type not in ("recording", "upload"):
        raise ValueError(
            f"Invalid source_type '{source_type}', allowed values: 'recording', 'upload'"
        )
    if not (5.0 <= audio_duration_sec <= 180.0):
        raise ValueError(
            f"audio_duration_sec ({audio_duration_sec}) out of valid range [5.0, 180.0]"
        )
    if not (0.0 <= signal_quality_score <= 1.0):
        raise ValueError(
            f"signal_quality_score ({signal_quality_score}) out of valid range [0.0, 1.0]"
        )

    session_id = _generate_id()
    now = _now_iso()
    await db.execute(
        """INSERT INTO analysis_sessions
           (id, user_id, source_type, audio_duration_sec, audio_format,
            signal_quality_score, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'processing', ?)""",
        (
            session_id,
            user_id,
            source_type,
            audio_duration_sec,
            audio_format,
            signal_quality_score,
            now,
        ),
    )
    await db.commit()
    return session_id


async def update_session_status(
    db: aiosqlite.Connection,
    session_id: str,
    status: str,
    error_message: Optional[str] = None,
) -> None:
    """
    Update the processing status of a session.

    Status transition rules: processing -> completed or processing -> failed.
    The completed_at timestamp is automatically set upon update.

    Args:
        db: aiosqlite database connection
        session_id: The session ID to update
        status: New status, must be 'completed' or 'failed'
        error_message: Reason for failure (only required if status='failed')

    Raises:
        ValueError: Invalid status
        RuntimeError: The specified session_id does not exist
    """
    _validate_status(status)

    now = _now_iso()
    if status == "completed":
        cursor = await db.execute(
            "UPDATE analysis_sessions SET status = ?, completed_at = ? WHERE id = ?",
            (status, now, session_id),
        )
    elif status == "failed":
        cursor = await db.execute(
            """UPDATE analysis_sessions
               SET status = ?, error_message = ?, completed_at = ?
               WHERE id = ?""",
            (status, error_message, now, session_id),
        )
    else:
        # The processing status is usually set in create_session, but explicit setting is also allowed
        cursor = await db.execute(
            "UPDATE analysis_sessions SET status = ? WHERE id = ?",
            (status, session_id),
        )

    if cursor.rowcount == 0:
        raise RuntimeError(f"Session '{session_id}' does not exist, unable to update status")

    await db.commit()


# ---------------------------------------------------------------------------
# Vocal Profile CRUD
# ---------------------------------------------------------------------------


async def create_vocal_profile(
    db: aiosqlite.Connection,
    session_id: str,
    profile_data: dict,
    raw_features_json: dict,
) -> str:
    """
    Create a vocal profile record.

    Each analysis session corresponds to one vocal profile (1:1 relationship),
    containing analysis results across five dimensions: pitch, rhythm, mood,
    timbre, and expression, along with the raw feature vector for result reproducibility.

    Args:
        db: aiosqlite database connection
        session_id: Associated analysis session ID (must already exist)
        profile_data: Dictionary containing all profile fields, must include:
            - pitch_min_hz (float): Lowest fundamental frequency Hz
            - pitch_max_hz (float): Highest fundamental frequency Hz
            - pitch_min_note (str): Lowest note name, e.g. 'C3'
            - pitch_max_note (str): Highest note name, e.g. 'G4'
            - pitch_median_hz (float): Median fundamental frequency Hz
            - pitch_stability (float): Pitch stability 0.0-1.0
            - rhythm_tempo_bpm (float | None): Tempo BPM, None if undetectable
            - rhythm_regularity (float): Rhythm regularity 0.0-1.0
            - mood_valence (float): Positive/negative mood 0.0-1.0
            - mood_energy (float): High/low energy 0.0-1.0
            - mood_tension (float): Tense/relaxed 0.0-1.0
            - mood_label (str): Mood label, e.g. 'Reflective & Gentle'
            - timbre_warmth (float): Warmth 0.0-1.0
            - timbre_brightness (float): Brightness 0.0-1.0
            - timbre_breathiness (float): Breathiness 0.0-1.0
            - timbre_label (str): Timbre label, e.g. 'Warm & Breathy'
            - expression_vibrato (float): Vibrato intensity 0.0-1.0
            - expression_dynamic_range (float): Dynamic range 0.0-1.0
            - expression_articulation (str): Articulation 'legato'/'staccato'/'mixed'
            - confidence_overall (float): Overall confidence 0.0-1.0
        raw_features_json: Raw feature vector dict extracted by client, saved completely for reproducibility

    Returns:
        UUID string of the newly created profile

    Raises:
        KeyError: Required fields missing in profile_data
        aiosqlite.IntegrityError: session_id does not exist or already has an associated profile (unique constraint)
    """
    # Validate required fields
    required_fields = [
        "pitch_min_hz", "pitch_max_hz", "pitch_min_note", "pitch_max_note",
        "pitch_median_hz", "pitch_stability", "rhythm_regularity",
        "mood_valence", "mood_energy", "mood_tension", "mood_label",
        "timbre_warmth", "timbre_brightness", "timbre_breathiness", "timbre_label",
        "expression_vibrato", "expression_dynamic_range", "expression_articulation",
        "confidence_overall",
    ]
    missing = [f for f in required_fields if f not in profile_data]
    if missing:
        raise KeyError(f"profile_data missing required fields: {', '.join(missing)}")

    profile_id = _generate_id()
    now = _now_iso()
    await db.execute(
        """INSERT INTO vocal_profiles
           (id, session_id, pitch_min_hz, pitch_max_hz, pitch_min_note, pitch_max_note,
            pitch_median_hz, pitch_stability, rhythm_tempo_bpm, rhythm_regularity,
            mood_valence, mood_energy, mood_tension, mood_label,
            timbre_warmth, timbre_brightness, timbre_breathiness, timbre_label,
            expression_vibrato, expression_dynamic_range, expression_articulation,
            confidence_overall, raw_features_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            profile_id,
            session_id,
            profile_data["pitch_min_hz"],
            profile_data["pitch_max_hz"],
            profile_data["pitch_min_note"],
            profile_data["pitch_max_note"],
            profile_data["pitch_median_hz"],
            profile_data["pitch_stability"],
            profile_data.get("rhythm_tempo_bpm"),  # Optional field, None if undetectable
            profile_data["rhythm_regularity"],
            profile_data["mood_valence"],
            profile_data["mood_energy"],
            profile_data["mood_tension"],
            profile_data["mood_label"],
            profile_data["timbre_warmth"],
            profile_data["timbre_brightness"],
            profile_data["timbre_breathiness"],
            profile_data["timbre_label"],
            profile_data["expression_vibrato"],
            profile_data["expression_dynamic_range"],
            profile_data["expression_articulation"],
            profile_data["confidence_overall"],
            json.dumps(raw_features_json, ensure_ascii=False),
            now,
        ),
    )
    await db.commit()
    return profile_id


# ---------------------------------------------------------------------------
# Recommendation CRUD
# ---------------------------------------------------------------------------


async def create_recommendations(
    db: aiosqlite.Connection,
    session_id: str,
    recommendations: list[dict],
) -> list[str]:
    """
    Batch create recommendation records.

    Each analysis session should contain 3-8 recommendations, sorted by rank. All recommendations
    are written in the same transaction to ensure data consistency — either all succeed or all rollback.

    Args:
        db: aiosqlite database connection
        session_id: Associated analysis session ID (must already exist)
        recommendations: List of recommendation data (3-8 items), each dict must contain:
            - rank (int): Recommendation rank 1-8, unique within session
            - genre (str): Recommended genre, e.g. 'Ballad'
            - sub_style (str | None): Sub-style, e.g. 'Classic Ballad' (optional)
            - tempo_range_low (int): Suggested tempo lower bound BPM
            - tempo_range_high (int): Suggested tempo upper bound BPM
            - vocal_difficulty (int): Vocal difficulty 1-5
            - mood_alignment (str): Mood alignment description
            - match_explanation (str): Detailed explanation of match reasons
            - confidence (str): Confidence level 'high'/'medium'/'exploratory'
            - reference_songs (list[str] | None): List of reference songs (optional)
            - match_score (float): Match score 0.0-1.0

    Returns:
        List of UUID strings of newly created recommendation records, in the same order as input

    Raises:
        ValueError: Number of recommendations is not within 3-8
        KeyError: Recommendation data is missing required fields
        aiosqlite.IntegrityError: session_id does not exist or rank is duplicated
    """
    # Validate recommendation count (3-8)
    if not (3 <= len(recommendations) <= 8):
        raise ValueError(
            f"Recommendation count ({len(recommendations)}) out of valid range [3, 8]"
        )

    # Validate required fields for each recommendation
    required_fields = [
        "rank", "genre", "tempo_range_low", "tempo_range_high",
        "vocal_difficulty", "mood_alignment", "match_explanation",
        "confidence", "match_score",
    ]

    ids: list[str] = []
    now = _now_iso()

    for i, rec in enumerate(recommendations):
        missing = [f for f in required_fields if f not in rec]
        if missing:
            raise KeyError(
                f"Recommendation at index {i} missing required fields: {', '.join(missing)}"
            )

        rec_id = _generate_id()
        ids.append(rec_id)

        # Serialize reference_songs to JSON string if it's a list, otherwise store NULL
        reference_songs_json = (
            json.dumps(rec["reference_songs"], ensure_ascii=False)
            if rec.get("reference_songs")
            else None
        )

        await db.execute(
            """INSERT INTO recommendations
               (id, session_id, rank, genre, sub_style, tempo_range_low, tempo_range_high,
                vocal_difficulty, mood_alignment, match_explanation, confidence,
                reference_songs, match_score, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                rec_id,
                session_id,
                rec["rank"],
                rec["genre"],
                rec.get("sub_style"),
                rec["tempo_range_low"],
                rec["tempo_range_high"],
                rec["vocal_difficulty"],
                rec["mood_alignment"],
                rec["match_explanation"],
                rec["confidence"],
                reference_songs_json,
                rec["match_score"],
                now,
            ),
        )

    await db.commit()
    return ids


# ---------------------------------------------------------------------------
# Session Queries
# ---------------------------------------------------------------------------


async def get_session_by_id(
    db: aiosqlite.Connection,
    session_id: str,
) -> Optional[dict]:
    """
    Get complete session details, including vocal profile and recommendations.

    This is an aggregate query that returns all associated data for a session at once,
    suitable for displaying on the session details page.
    It executes 3 queries internally: main session table -> vocal profile -> recommendations.

    Args:
        db: aiosqlite database connection (must have row_factory = aiosqlite.Row)
        session_id: Session UUID to query

    Returns:
        Dictionary containing complete session data, structured as:
        {
            "id": "...",
            "user_id": "..." | None,
            "source_type": "recording" | "upload",
            "audio_duration_sec": 30.0,
            "status": "completed",
            ...
            "vocal_profile": { ... } | None,   # Vocal profile, None if status is processing
            "recommendations": [ ... ],          # Recommendations, sorted by rank ascending
        }
        Returns None if session_id does not exist
    """
    # Query main session table
    cursor = await db.execute(
        "SELECT * FROM analysis_sessions WHERE id = ?",
        (session_id,),
    )
    session_row = await cursor.fetchone()
    if not session_row:
        return None

    session_dict = dict(session_row)

    # Query associated vocal profile (1:1 relationship, may not exist)
    cursor = await db.execute(
        "SELECT * FROM vocal_profiles WHERE session_id = ?",
        (session_id,),
    )
    profile_row = await cursor.fetchone()
    if profile_row:
        profile_dict = dict(profile_row)
        # Deserialize raw_features_json field so the caller can use it as a dict
        if profile_dict.get("raw_features_json"):
            try:
                profile_dict["raw_features_json"] = json.loads(
                    profile_dict["raw_features_json"]
                )
            except (json.JSONDecodeError, TypeError):
                pass  # Keep original string to avoid query failure due to corrupted data
        session_dict["vocal_profile"] = profile_dict
    else:
        session_dict["vocal_profile"] = None

    # Query associated recommendations (1:N relationship, sorted by rank ascending)
    cursor = await db.execute(
        "SELECT * FROM recommendations WHERE session_id = ? ORDER BY rank",
        (session_id,),
    )
    rec_rows = await cursor.fetchall()
    recs = []
    for row in rec_rows:
        rec_dict = dict(row)
        # Deserialize reference_songs field
        if rec_dict.get("reference_songs"):
            try:
                rec_dict["reference_songs"] = json.loads(rec_dict["reference_songs"])
            except (json.JSONDecodeError, TypeError):
                pass
        recs.append(rec_dict)
    session_dict["recommendations"] = recs

    return session_dict


async def get_sessions_by_user(
    db: aiosqlite.Connection,
    user_id: str,
    limit: int = 20,
    offset: int = 0,
    sort: str = "desc",
) -> tuple[list[dict], int]:
    """
    Get paginated list of analysis sessions for a user.

    Returns a list of sessions with vocal profile summaries and the total count,
    suitable for displaying on the history page.
    Uses LEFT JOIN to merge profile summaries and a subquery to count recommendations,
    avoiding the N+1 query problem.

    Args:
        db: aiosqlite database connection (must have row_factory = aiosqlite.Row)
        user_id: User UUID
        limit: Max records per page, default 20, valid range [1, 100]
        offset: Pagination offset, default 0, must be >= 0
        sort: Sort direction by creation time, 'desc' (newest first) or 'asc' (oldest first)

    Returns:
        Tuple (sessions_list, total_count):
        - sessions_list: List of session summary dicts, each containing:
            - All fields from the main session table
            - pitch_min_note, pitch_max_note: Pitch range
            - mood_label: Mood label
            - timbre_label: Timbre label
            - recommendation_count: Number of recommendations
        - total_count: Total number of sessions for this user (for pagination)

    Raises:
        ValueError: Invalid sort parameter
    """
    # Normalize and validate parameters
    limit = min(max(limit, 1), 100)
    offset = max(offset, 0)
    order = _validate_sort(sort)

    # Query total count (for frontend pagination)
    cursor = await db.execute(
        "SELECT COUNT(*) FROM analysis_sessions WHERE user_id = ?",
        (user_id,),
    )
    count_row = await cursor.fetchone()
    total = count_row[0] if count_row else 0

    # Query session list, LEFT JOIN profile summary, subquery for recommendation count
    # Uses parameterized ORDER BY direction (validated by _validate_sort, safe from injection)
    cursor = await db.execute(
        f"""SELECT s.*,
                   vp.pitch_min_note,
                   vp.pitch_max_note,
                   vp.mood_label,
                   vp.timbre_label,
                   (SELECT COUNT(*) FROM recommendations r WHERE r.session_id = s.id)
                       AS recommendation_count
            FROM analysis_sessions s
            LEFT JOIN vocal_profiles vp ON vp.session_id = s.id
            WHERE s.user_id = ?
            ORDER BY s.created_at {order}
            LIMIT ? OFFSET ?""",
        (user_id, limit, offset),
    )
    rows = await cursor.fetchall()
    sessions = [dict(row) for row in rows]

    return sessions, total


# ---------------------------------------------------------------------------
# User CRUD
# ---------------------------------------------------------------------------


async def create_user(
    db: aiosqlite.Connection,
    email: str,
    password_hash: str,
    display_name: Optional[str] = None,
    locale: str = "en",
) -> str:
    """
    Create a new registered user.

    Passwords must be hashed by the caller before passing in (this function does not handle plaintext passwords).
    Anonymous users do not need to call this function; they are tracked via browser localStorage.

    Args:
        db: aiosqlite database connection
        email: User email address (has unique constraint in DB)
        password_hash: bcrypt/argon2 hash of the password (plaintext passwords prohibited)
        display_name: User display name (optional)
        locale: UI locale preference, 'en' or 'zh-CN', defaults to 'en'

    Returns:
        UUID string of the newly created user

    Raises:
        ValueError: Invalid locale
        aiosqlite.IntegrityError: Email already registered (unique constraint violation)
    """
    # Validate locale
    if locale not in ("en", "zh-CN"):
        raise ValueError(f"Invalid locale '{locale}', allowed values: 'en', 'zh-CN'")

    user_id = _generate_id()
    now = _now_iso()
    await db.execute(
        """INSERT INTO users
           (id, email, password_hash, display_name, locale, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (user_id, email, password_hash, display_name, locale, now, now),
    )
    await db.commit()
    return user_id


async def get_user_by_email(
    db: aiosqlite.Connection,
    email: str,
) -> Optional[dict]:
    """
    Query a user by email address.

    Primarily used for user authentication during login. Emails have a unique constraint
    in the database, so at most one record is returned.

    Args:
        db: aiosqlite database connection (must have row_factory = aiosqlite.Row)
        email: Email address to query

    Returns:
        User information dict (contains id, email, password_hash, display_name, etc.),
        or None if the email is not registered
    """
    cursor = await db.execute(
        "SELECT * FROM users WHERE email = ?",
        (email,),
    )
    row = await cursor.fetchone()
    return dict(row) if row else None


async def get_user_by_id(
    db: aiosqlite.Connection,
    user_id: str,
) -> Optional[dict]:
    """
    Query a user by UUID.

    Primarily used for loading user information after JWT token validation.

    Args:
        db: aiosqlite database connection (must have row_factory = aiosqlite.Row)
        user_id: User UUID string

    Returns:
        User information dict (contains id, email, password_hash, display_name, etc.),
        or None if the user does not exist
    """
    cursor = await db.execute(
        "SELECT * FROM users WHERE id = ?",
        (user_id,),
    )
    row = await cursor.fetchone()
    return dict(row) if row else None


# ---------------------------------------------------------------------------
# Vocal Profile Queries
# ---------------------------------------------------------------------------


async def get_vocal_profile_by_session(
    db: aiosqlite.Connection,
    session_id: str,
) -> Optional[dict]:
    """
    Get vocal profile by session ID.

    Use this function when only the profile data is needed (not the recommendation list),
    as it is lighter than get_session_by_id.

    Args:
        db: aiosqlite database connection (must have row_factory = aiosqlite.Row)
        session_id: Associated analysis session UUID

    Returns:
        Vocal profile dict (raw_features_json deserialized to dict),
        or None if the profile does not exist
    """
    cursor = await db.execute(
        "SELECT * FROM vocal_profiles WHERE session_id = ?",
        (session_id,),
    )
    row = await cursor.fetchone()
    if not row:
        return None

    profile_dict = dict(row)
    # Deserialize raw_features_json
    if profile_dict.get("raw_features_json"):
        try:
            profile_dict["raw_features_json"] = json.loads(
                profile_dict["raw_features_json"]
            )
        except (json.JSONDecodeError, TypeError):
            pass
    return profile_dict


# ---------------------------------------------------------------------------
# Recommendation Queries
# ---------------------------------------------------------------------------


async def get_recommendations_by_session(
    db: aiosqlite.Connection,
    session_id: str,
) -> list[dict]:
    """
    Get recommendation list by session ID.

    Returns recommendation data sorted by rank ascending. The reference_songs field
    is automatically deserialized into a list.

    Args:
        db: aiosqlite database connection (must have row_factory = aiosqlite.Row)
        session_id: Associated analysis session UUID

    Returns:
        List of recommendation dicts (sorted by rank ascending),
        or empty list if no recommendations exist
    """
    cursor = await db.execute(
        "SELECT * FROM recommendations WHERE session_id = ? ORDER BY rank",
        (session_id,),
    )
    rows = await cursor.fetchall()

    recs = []
    for row in rows:
        rec_dict = dict(row)
        # Deserialize reference_songs
        if rec_dict.get("reference_songs"):
            try:
                rec_dict["reference_songs"] = json.loads(rec_dict["reference_songs"])
            except (json.JSONDecodeError, TypeError):
                pass
        recs.append(rec_dict)
    return recs


# ---------------------------------------------------------------------------
# Delete Operations
# ---------------------------------------------------------------------------


async def delete_session(
    db: aiosqlite.Connection,
    session_id: str,
) -> bool:
    """
    Delete an analysis session and all its associated data (profile + recommendations).

    Performs a cascading delete: first deletes recommendation records and vocal profile,
    then deletes the main session record.
    The entire operation is completed in a single transaction to ensure data consistency.

    Args:
        db: aiosqlite database connection
        session_id: Session UUID to delete

    Returns:
        True if deletion was successful, False if the session does not exist
    """
    # Delete child records first (avoid foreign key constraint conflicts)
    await db.execute(
        "DELETE FROM recommendations WHERE session_id = ?",
        (session_id,),
    )
    await db.execute(
        "DELETE FROM vocal_profiles WHERE session_id = ?",
        (session_id,),
    )

    # Delete main session record
    cursor = await db.execute(
        "DELETE FROM analysis_sessions WHERE id = ?",
        (session_id,),
    )

    await db.commit()
    return cursor.rowcount > 0
