/**
 * Audio signal quality checking service.
 *
 * Assess recording quality before submitting for analysis, detecting common issues (too quiet, too noisy,
 * insufficient sound variation) and provide user-friendly feedback suggestions.
 */

import type { AudioFeatures, QualityResult } from '../types';

/** lowest RMS Energy threshold (below this value is considered"too quiet") */
const MIN_RMS_THRESHOLD = 0.01;

/** Maximum spectral flatness threshold (above this value is considered"Too much noise") */
const MAX_SPECTRAL_FLATNESS_THRESHOLD = 0.6;

/** Minimum pitch range (Hz, a value lower than this is regarded as"Insufficient sound variation") */
const MIN_PITCH_RANGE_HZ = 20;

/** Minimum overall quality score (below this value it is recommended to re-record) */
const MIN_QUALITY_SCORE = 0.3;

/**
 * Check whether the audio characteristics meet the analysis quality requirements.
 *
 * Assess three dimensions:
 * 1. volume adequacy (RMS energy)
 * 2. Noise level (spectral flatness)
 * 3. Sound variation (pitch range)
 *
 * @param features - from audioAnalyzer Extracted audio features
 * @returns QualityResult Contains pass/fail, question list, and total score
 */
export function checkQuality(features: AudioFeatures): QualityResult {
  const issues: string[] = [];

  // examine 1: Is the volume enough?
  if (features.rms_mean < MIN_RMS_THRESHOLD) {
    issues.push(
      'The recording is too quiet. Please sing louder or move closer to the microphone.'
    );
  }

  // examine 2: Whether the noise is too high
  if (features.spectral_flatness_mean > MAX_SPECTRAL_FLATNESS_THRESHOLD) {
    issues.push(
      'Too much background noise detected. Please try recording in a quieter environment.'
    );
  }

  // examine 3: Is the sound change sufficient?
  const pitchRange = features.pitch_max_hz - features.pitch_min_hz;
  if (pitchRange < MIN_PITCH_RANGE_HZ) {
    issues.push(
      'Not enough vocal variation detected. Please try singing a melody with more pitch changes.'
    );
  }

  // overall quality assessment
  const score = features.signal_quality_score;
  const passed = score >= MIN_QUALITY_SCORE && issues.length === 0;

  if (!passed && issues.length === 0 && score < MIN_QUALITY_SCORE) {
    issues.push(
      'The overall audio quality is below the minimum threshold. Please try re-recording in better conditions.'
    );
  }

  return {
    passed,
    issues,
    score,
  };
}
