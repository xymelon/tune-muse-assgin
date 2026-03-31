/**
 * @file TuneMuse Shared TypeScript Types
 *
 * Defines all TypeScript interfaces needed for frontend-backend API interaction.
 * All interfaces are consistent with the API contract in contracts/api.md.
 *
 * Main categories:
 * - Audio feature extraction (client-side)
 * - Analysis request / response
 * - Vocal profile
 * - Recommendation
 * - Session management
 * - Authentication
 * - Error handling
 * - Client state
 */

// ---------------------------------------------------------------------------
// Audio Feature Extraction (Client-side)
// ---------------------------------------------------------------------------

/**
 * Statistical summary of pitch contour.
 * Produced by the client-side audio analysis pipeline to describe the central tendency
 * and dispersion of pitch distribution.
 */
export interface PitchContourStats {
  /** Mean pitch (Hz) */
  mean: number;
  /** Pitch standard deviation (Hz) */
  std: number;
  /** 25th percentile of pitch (Hz) */
  quartile_25: number;
  /** 75th percentile of pitch (Hz) */
  quartile_75: number;
}

/**
 * Complete audio feature set extracted by the client.
 * Covers MFCC, pitch, rhythm, spectral, chroma, and other acoustic features,
 * sent as the core payload of AnalyzeRequest to the backend.
 */
export interface AudioFeatures {
  /** MFCC mean vector, 13 coefficients */
  mfcc_mean: number[];
  /** MFCC standard deviation vector, 13 coefficients */
  mfcc_std: number[];
  /** Minimum pitch (Hz) */
  pitch_min_hz: number;
  /** Maximum pitch (Hz) */
  pitch_max_hz: number;
  /** Median pitch (Hz) */
  pitch_median_hz: number;
  /** Pitch stability, range 0.0 ~ 1.0, higher is more stable */
  pitch_stability: number;
  /** Pitch contour statistics */
  pitch_contour_stats: PitchContourStats;
  /** Tempo BPM, null when undetectable */
  tempo_bpm: number | null;
  /** Rhythm regularity, range 0.0 ~ 1.0 */
  rhythm_regularity: number;
  /** Spectral centroid mean (Hz), reflects sound "brightness" */
  spectral_centroid_mean: number;
  /** Spectral centroid standard deviation (Hz) */
  spectral_centroid_std: number;
  /** Spectral flatness mean, range 0.0 ~ 1.0, higher means closer to white noise */
  spectral_flatness_mean: number;
  /** Spectral rolloff frequency mean (Hz) */
  spectral_rolloff_mean: number;
  /** Zero crossing rate mean */
  zero_crossing_rate_mean: number;
  /** RMS energy mean */
  rms_mean: number;
  /** RMS energy standard deviation */
  rms_std: number;
  /** Chroma feature mean vector, 12 pitch classes (C, C#, D, ..., B) */
  chroma_mean: number[];
  /** Signal quality score, range 0.0 ~ 1.0, low values should prompt re-recording */
  signal_quality_score: number;
}

// ---------------------------------------------------------------------------
// Analysis Request
// ---------------------------------------------------------------------------

/**
 * Request body sent to POST /api/v1/analyze.
 * Contains audio source info and client-extracted audio features.
 */
export interface AnalyzeRequest {
  /** Audio source: live recording or file upload */
  source_type: 'recording' | 'upload';
  /** Audio duration (seconds) */
  duration_seconds: number;
  /** Client-extracted audio features */
  features: AudioFeatures;
}

// ---------------------------------------------------------------------------
// Vocal Profile Sub-structures
// ---------------------------------------------------------------------------

/**
 * Vocal profile - Pitch dimension.
 * Describes the user's vocal range, comfort zone, and stability.
 */
export interface VocalProfilePitch {
  /** Lower bound of vocal range, e.g., "A2" */
  range_low: string;
  /** Upper bound of vocal range, e.g., "E5" */
  range_high: string;
  /** Comfortable zone description, e.g., "C3-G4" */
  comfortable_zone: string;
  /** Pitch stability, range 0.0 ~ 1.0 */
  stability: number;
  /** Natural language description of the user's pitch ability */
  description: string;
}

/**
 * Vocal profile - Rhythm dimension.
 * Describes the user's sense of rhythm and tempo preference during singing.
 */
export interface VocalProfileRhythm {
  /** Detected tempo BPM, null when undetectable */
  tempo_bpm: number | null;
  /** Rhythm regularity, range 0.0 ~ 1.0 */
  regularity: number;
  /** Natural language description of the user's rhythm ability */
  description: string;
}

/**
 * Vocal profile - Mood dimension.
 * Emotional state inferred from acoustic features.
 */
export interface VocalProfileMood {
  /** Emotional valence (positive/negative), range -1.0 ~ 1.0 */
  valence: number;
  /** Energy level, range 0.0 ~ 1.0 */
  energy: number;
  /** Tension level, range 0.0 ~ 1.0 */
  tension: number;
  /** Mood label, e.g., "calm", "energetic", "melancholic" */
  label: string;
  /** Natural language description of the mood state */
  description: string;
}

/**
 * Vocal profile - Timbre dimension.
 * Describes the color and texture of the user's voice.
 */
export interface VocalProfileTimbre {
  /** Warmth, range 0.0 ~ 1.0 */
  warmth: number;
  /** Brightness, range 0.0 ~ 1.0 */
  brightness: number;
  /** Breathiness, range 0.0 ~ 1.0 */
  breathiness: number;
  /** Timbre label, e.g., "warm", "bright", "breathy" */
  label: string;
  /** Natural language description of the timbre characteristics */
  description: string;
}

/**
 * Vocal profile - Expression dimension.
 * Describes dynamic performance and technique usage in singing.
 */
export interface VocalProfileExpression {
  /** Vibrato intensity, range 0.0 ~ 1.0 */
  vibrato: number;
  /** Dynamic range, range 0.0 ~ 1.0 */
  dynamic_range: number;
  /** Articulation clarity description, e.g., "clear", "soft", "crisp" */
  articulation: string;
  /** Natural language description of expressiveness */
  description: string;
}

/**
 * Complete vocal profile.
 * Generated by the backend analysis pipeline from AudioFeatures,
 * covering five dimensions: pitch, rhythm, mood, timbre, and expression.
 */
export interface VocalProfile {
  /** Pitch dimension analysis */
  pitch: VocalProfilePitch;
  /** Rhythm dimension analysis */
  rhythm: VocalProfileRhythm;
  /** Mood dimension analysis */
  mood: VocalProfileMood;
  /** Timbre dimension analysis */
  timbre: VocalProfileTimbre;
  /** Expression dimension analysis */
  expression: VocalProfileExpression;
  /** Overall analysis confidence, range 0.0 ~ 1.0 */
  confidence: number;
}

// ---------------------------------------------------------------------------
// Recommendation
// ---------------------------------------------------------------------------

/**
 * Single music recommendation result.
 * Generated by the backend matching against the vocal profile, sorted by rank.
 */
export interface Recommendation {
  /** Recommendation rank, starting from 1 */
  rank: number;
  /** Recommended genre, e.g., "Pop", "R&B", "Jazz" */
  genre: string;
  /** Sub-style, e.g., "Indie Pop", may be null */
  sub_style: string | null;
  /** Suggested tempo range (BPM) */
  tempo_range: { low: number; high: number };
  /** Vocal difficulty, 1 (easy) to 5 (hard) */
  vocal_difficulty: number;
  /** Mood alignment description */
  mood_alignment: string;
  /** Detailed explanation of match reasoning */
  match_explanation: string;
  /** Match confidence level */
  confidence: 'high' | 'medium' | 'exploratory';
  /** Reference song list */
  reference_songs: string[];
  /** Overall match score, range 0.0 ~ 1.0 */
  match_score: number;
}

// ---------------------------------------------------------------------------
// Analysis Response
// ---------------------------------------------------------------------------

/**
 * Complete response body of POST /api/v1/analyze.
 * Contains session ID, processing status, vocal profile, and recommendation list.
 */
export interface AnalyzeResponse {
  /** Unique session ID for this analysis */
  session_id: string;
  /** Analysis status: completed / processing / failed */
  status: 'completed' | 'processing' | 'failed';
  /** Vocal profile */
  vocal_profile: VocalProfile;
  /** Recommendation list, sorted by rank */
  recommendations: Recommendation[];
}

// ---------------------------------------------------------------------------
// Session Management
// ---------------------------------------------------------------------------

/**
 * Session summary for list display.
 * Used in GET /api/v1/sessions response items,
 * containing only key fields to reduce payload size.
 */
export interface SessionSummary {
  /** Unique session ID */
  id: string;
  /** Audio source type */
  source_type: 'recording' | 'upload';
  /** Analysis status */
  status: 'completed' | 'processing' | 'failed';
  /** Audio duration (seconds) */
  audio_duration_sec: number;
  /** Vocal profile summary for quick list preview */
  vocal_profile_summary: {
    /** Pitch range, e.g., "A2-E5" */
    pitch_range: string;
    /** Mood label */
    mood_label: string;
    /** Timbre label */
    timbre_label: string;
  };
  /** Number of recommendations */
  recommendation_count: number;
  /** Creation time, ISO 8601 format */
  created_at: string;
}

/**
 * Paginated response body of GET /api/v1/sessions.
 * Supports offset-based pagination.
 */
export interface SessionListResponse {
  /** Session summary list for the current page */
  sessions: SessionSummary[];
  /** Total number of matching sessions */
  total: number;
  /** Page size limit */
  limit: number;
  /** Current offset */
  offset: number;
}

/**
 * Full session detail for GET /api/v1/sessions/:id.
 * Extends AnalyzeResponse with source, duration, and timestamp info.
 */
export interface SessionDetail extends AnalyzeResponse {
  /** Audio source type */
  source_type: 'recording' | 'upload';
  /** Audio duration (seconds) */
  audio_duration_sec: number;
  /** Creation time, ISO 8601 format */
  created_at: string;
  /** Completion time, ISO 8601 format; null if not yet completed */
  completed_at: string | null;
}

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

/**
 * Login request body for POST /api/v1/auth/login.
 */
export interface AuthRequest {
  /** User email */
  email: string;
  /** User password */
  password: string;
}

/**
 * Registration request body for POST /api/v1/auth/register.
 * Extends AuthRequest with optional display name and locale preference.
 */
export interface RegisterRequest extends AuthRequest {
  /** User display name (optional) */
  display_name?: string;
  /** UI language preference (optional) */
  locale?: 'en' | 'zh-CN';
}

/**
 * Authentication success response body, shared by login and register.
 */
export interface AuthResponse {
  /** Unique user ID */
  user_id: string;
  /** JWT access token */
  token: string;
  /** User email (optionally returned) */
  email?: string;
  /** User display name (optionally returned) */
  display_name?: string;
}

// ---------------------------------------------------------------------------
// Error Handling
// ---------------------------------------------------------------------------

/**
 * API unified error response format.
 * All non-2xx responses follow this structure.
 */
export interface ErrorResponse {
  /** Error code, e.g., "VALIDATION_ERROR", "UNAUTHORIZED" */
  error: string;
  /** Human-readable error description */
  message: string;
  /** Field-level detailed error info (optional), used for form validation feedback */
  details?: Array<{ field: string; issue: string }>;
}

// ---------------------------------------------------------------------------
// Client State
// ---------------------------------------------------------------------------

/**
 * Client-side audio quality check result.
 * Executed by the frontend audio pipeline before submitting analysis,
 * to determine if recording quality meets analysis requirements.
 */
export interface QualityResult {
  /** Whether the quality check passed */
  passed: boolean;
  /** List of issue descriptions when not passed */
  issues: string[];
  /** Overall quality score, range 0.0 ~ 1.0 */
  score: number;
}

/**
 * Complete client-side analysis session state.
 * Used for frontend state management, tracking the full flow from recording to result display.
 */
export interface AnalysisSession {
  /** Backend-returned session ID */
  sessionId: string;
  /** Current status: idle / recording / processing / completed / error */
  status: 'idle' | 'recording' | 'processing' | 'completed' | 'error';
  /** Vocal profile after analysis (optional) */
  vocalProfile?: VocalProfile;
  /** Recommendation list after analysis (optional) */
  recommendations?: Recommendation[];
  /** Error message (optional) */
  error?: string;
}
