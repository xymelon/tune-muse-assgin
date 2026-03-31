"""
Server-side audio feature extraction service.

Uses librosa to extract the same feature set from uploaded audio files as the client,
ensuring upload and recording paths produce comparable analysis results.

Key features:
- Supports common audio formats like mp3, wav, m4a, ogg
- Automatically trims excessively long audio (analyzes only the first 60 seconds)
- Detects vocal content, rejects purely instrumental audio
- Extracts MFCC, pitch, rhythm, spectral, and other feature vectors

Usage example:
    from app.services.audio_extractor import extract_features

    features = await extract_features(file_bytes, "audio/wav")
    # features is a dict, structure corresponds to AudioFeaturesInput schema
"""

import os
import tempfile

import librosa
import numpy as np

# ---------------------------------------------------------------------------
# Constants — Supported formats, size limits, analysis parameters
# ---------------------------------------------------------------------------

# Supported audio MIME types and their corresponding file extensions
SUPPORTED_FORMATS: dict[str, str] = {
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/wave": ".wav",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/m4a": ".m4a",
    "audio/ogg": ".ogg",
    "audio/vorbis": ".ogg",
}

MAX_FILE_SIZE: int = 10 * 1024 * 1024  # 10 MB maximum file size
MAX_ANALYSIS_DURATION: float = 60.0  # Maximum analysis duration (seconds), excess will be trimmed
TARGET_SR: int = 22050  # librosa standard sample rate

# Vocal detection threshold: RMS energy below this value is considered to have no valid vocal content
_MIN_RMS_THRESHOLD: float = 0.005


async def extract_features(file_bytes: bytes, content_type: str) -> dict:
    """
    Extract feature vectors from uploaded audio file.

    Complete processing flow:
    1. Validate format and file size
    2. Write to temporary file for librosa to read
    3. Load audio and trim to under 60 seconds
    4. Detect vocal content (based on RMS energy and pitch detection)
    5. Extract all features including MFCC, pitch, rhythm, spectral, etc.
    6. Return a dict matching the AudioFeaturesInput schema

    Args:
        file_bytes: Raw byte data of the audio file
        content_type: HTTP Content-Type MIME type, e.g. "audio/wav"

    Returns:
        dict: Feature dictionary matching AudioFeaturesInput schema structure, containing:
            - mfcc_mean / mfcc_std: Statistics of 13-dimensional MFCC coefficients
            - pitch_min_hz / pitch_max_hz / pitch_median_hz: Pitch range
            - pitch_stability: Pitch stability (0-1)
            - pitch_contour_stats: Pitch contour statistics summary
            - tempo_bpm: Tempo (BPM)
            - rhythm_regularity: Rhythm regularity (0-1)
            - spectral_*: Spectral features
            - rms_mean / rms_std: RMS energy statistics
            - chroma_mean: 12-dimensional chroma vector
            - signal_quality_score: Signal quality score (0-1)

    Raises:
        ValueError: Unsupported format, file too large, no vocal content, or corrupted file
    """
    # ------------------------------------------------------------------
    # Step 1: Format and size validation
    # ------------------------------------------------------------------
    if content_type not in SUPPORTED_FORMATS:
        raise ValueError(f"Unsupported audio format: {content_type}")

    if len(file_bytes) > MAX_FILE_SIZE:
        raise ValueError(
            f"File too large: {len(file_bytes)} bytes (max {MAX_FILE_SIZE})"
        )

    # ------------------------------------------------------------------
    # Step 2: Write to temporary file (librosa needs file path to read audio)
    # ------------------------------------------------------------------
    suffix = SUPPORTED_FORMATS[content_type]
    tmp = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
    try:
        tmp.write(file_bytes)
        tmp.flush()
        tmp.close()

        # --------------------------------------------------------------
        # Step 3: Load audio and trim
        # --------------------------------------------------------------
        y, sr = librosa.load(tmp.name, sr=TARGET_SR, mono=True)

        # For audio exceeding MAX_ANALYSIS_DURATION seconds, take only the first part
        max_samples = int(MAX_ANALYSIS_DURATION * sr)
        if len(y) > max_samples:
            y = y[:max_samples]

        # --------------------------------------------------------------
        # Step 4: Vocal detection — based on RMS energy
        # --------------------------------------------------------------
        rms = librosa.feature.rms(y=y)[0]
        mean_rms = float(np.mean(rms))
        if mean_rms < _MIN_RMS_THRESHOLD:
            raise ValueError(
                "No vocal content detected in the uploaded audio."
            )

        # --------------------------------------------------------------
        # Step 5: Extract various audio features
        # --------------------------------------------------------------

        # --- MFCC (Mel-frequency cepstral coefficients, 13 dimensions) ---
        mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=13)
        mfcc_mean = [float(x) for x in np.mean(mfcc, axis=1)]
        mfcc_std = [float(x) for x in np.std(mfcc, axis=1)]

        # --- Pitch detection (using pyin algorithm) ---
        f0, voiced_flag, voiced_probs = librosa.pyin(
            y,
            fmin=librosa.note_to_hz("C2"),
            fmax=librosa.note_to_hz("C6"),
            sr=sr,
        )
        # Filter out NaN values (frames where pitch is not detected)
        valid_f0 = f0[~np.isnan(f0)]

        if len(valid_f0) == 0:
            raise ValueError(
                "No vocal content detected in the uploaded audio."
            )

        pitch_min = float(np.min(valid_f0))
        pitch_max = float(np.max(valid_f0))
        pitch_median = float(np.median(valid_f0))

        # Pitch stability: The smaller the standard deviation relative to the mean, the higher the stability
        pitch_stability = (
            float(1.0 - min(np.std(valid_f0) / np.mean(valid_f0), 1.0))
            if np.mean(valid_f0) > 0
            else 0.0
        )

        # Pitch contour statistics summary
        sorted_f0 = np.sort(valid_f0)
        pitch_contour_stats = {
            "mean": float(np.mean(valid_f0)),
            "std": float(np.std(valid_f0)),
            "quartile_25": (
                float(sorted_f0[int(len(sorted_f0) * 0.25)])
                if len(sorted_f0) > 0
                else pitch_median
            ),
            "quartile_75": (
                float(sorted_f0[int(len(sorted_f0) * 0.75)])
                if len(sorted_f0) > 0
                else pitch_median
            ),
        }

        # --- Beat detection ---
        tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
        tempo_bpm = float(tempo) if tempo is not None else None
        # In some versions of librosa, beat_track returns a numpy array, need to take the first element
        if tempo_bpm is not None and hasattr(tempo_bpm, "__len__"):
            tempo_bpm = float(tempo[0]) if len(tempo) > 0 else None

        # --- Spectral features ---
        spectral_centroid = librosa.feature.spectral_centroid(y=y, sr=sr)[0]
        spectral_flatness = librosa.feature.spectral_flatness(y=y)[0]
        spectral_rolloff = librosa.feature.spectral_rolloff(y=y, sr=sr)[0]
        zcr = librosa.feature.zero_crossing_rate(y=y)[0]

        # --- Chroma features (12 pitch classes, C to B) ---
        chroma = librosa.feature.chroma_stft(y=y, sr=sr)
        chroma_mean = [float(x) for x in np.mean(chroma, axis=1)]

        # --- Rhythm regularity (stability based on onset strength) ---
        onset_env = librosa.onset.onset_strength(y=y, sr=sr)
        rhythm_regularity = float(
            1.0
            - min(
                np.std(onset_env) / (np.mean(onset_env) + 1e-6) * 0.5, 1.0
            )
        )

        # --- Signal quality score (combining volume and noise level) ---
        spectral_flatness_mean = float(np.mean(spectral_flatness))
        # Volume score: Higher RMS energy indicates stronger signal
        volume_score = min(mean_rms * 10, 1.0)
        # Noise score: Flatter spectrum indicates more noise (white noise spectrum is nearly flat)
        noise_score = max(1.0 - spectral_flatness_mean * 2, 0.0)
        # Weighted composite signal quality score
        signal_quality = volume_score * 0.6 + noise_score * 0.4

        # ------------------------------------------------------------------
        # Step 6: Assemble return results
        # ------------------------------------------------------------------
        return {
            "mfcc_mean": mfcc_mean,
            "mfcc_std": mfcc_std,
            "pitch_min_hz": pitch_min,
            "pitch_max_hz": max(pitch_max, pitch_min + 1),  # ensure max > min
            "pitch_median_hz": pitch_median,
            "pitch_stability": max(0.0, min(1.0, pitch_stability)),
            "pitch_contour_stats": pitch_contour_stats,
            "tempo_bpm": tempo_bpm,
            "rhythm_regularity": max(0.0, min(1.0, rhythm_regularity)),
            "spectral_centroid_mean": float(np.mean(spectral_centroid)),
            "spectral_centroid_std": float(np.std(spectral_centroid)),
            "spectral_flatness_mean": max(
                0.0, min(1.0, spectral_flatness_mean)
            ),
            "spectral_rolloff_mean": float(np.mean(spectral_rolloff)),
            "zero_crossing_rate_mean": float(np.mean(zcr)),
            "rms_mean": mean_rms,
            "rms_std": float(np.std(rms)),
            "chroma_mean": chroma_mean,
            "signal_quality_score": max(0.0, min(1.0, signal_quality)),
        }
    except librosa.util.exceptions.ParameterError as e:
        raise ValueError(f"Failed to process audio file: {e}")
    finally:
        # Always clean up temporary file whether successful or not
        if os.path.exists(tmp.name):
            os.unlink(tmp.name)
