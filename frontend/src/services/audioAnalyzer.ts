/**
 * Audio feature analysis service.
 *
 * use Meyda.js and pitchfinder from AudioBuffer Extract audio features from
 * Generate a match API contractual AudioFeatures data structure.
 *
 * Feature extraction is done on the client side and only the derived feature vectors are sent to the server,
 * Raw audio data is not transmitted (compliant with FR-008 and SC-007).
 *
 * @example
 * ```ts
 * // Extract features from decoded files
 * const audioCtx = new AudioContext();
 * const arrayBuffer = await file.arrayBuffer();
 * const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
 * const features = await analyzeAudio(audioBuffer);
 * // features Can be used directly AnalyzeRequest.features
 * ```
 */

import Meyda from 'meyda';
import { YIN } from 'pitchfinder';
import type { AudioFeatures, PitchContourStats } from '../types';

// ---------------------------------------------------------------------------
// constant configuration
// ---------------------------------------------------------------------------

/** Number of samples per analysis frame (2048 exist 44.1kHz Make an appointment 46ms, the frequency resolution is about 21.5Hz) */
const FRAME_SIZE = 2048;

/** number of step samples between frames (50% overlap, balancing time resolution and computational effort) */
const HOP_SIZE = 1024;

/** MFCC The number of coefficients is consistent with the back-end model agreement. */
const NUM_MFCC_COEFFICIENTS = 13;

/** Number of chromaticity feature dimensions (12 a semitone,C arrive B) */
const NUM_CHROMA_BANDS = 12;

/** Effective pitch frequency lower limit (Hz), below this value is considered detection noise */
const PITCH_MIN_VALID_HZ = 50;

/** Effective pitch frequency upper limit (Hz), a value higher than this is regarded as detection noise */
const PITCH_MAX_VALID_HZ = 2000;

/** onset Detected energy jump ratio threshold */
const ONSET_ENERGY_RATIO = 1.5;

/** efficient IOI(frame interval) corresponding to the minimum number of seconds (corresponding to approx. 300 BPM) */
const MIN_IOI_SECONDS = 0.2;

/** efficient IOI The corresponding maximum number of seconds (corresponding to approx. 30 BPM) */
const MAX_IOI_SECONDS = 2.0;

/** BPM Lower limit of allowable range */
const MIN_BPM = 30;

/** BPM upper limit of allowed range */
const MAX_BPM = 300;

// ---------------------------------------------------------------------------
// internal type
// ---------------------------------------------------------------------------

/**
 * All extracted from a single frame Meyda feature.
 * Will do aggregate statistics after frame-by-frame processing.
 */
interface FrameFeatures {
  mfcc: number[];
  rms: number;
  spectralCentroid: number;
  spectralFlatness: number;
  spectralRolloff: number;
  zcr: number;
  chroma: number[];
}

// ---------------------------------------------------------------------------
// public API
// ---------------------------------------------------------------------------

/**
 * from AudioBuffer Extract the complete set of audio features.
 *
 * Processing flow:
 * 1. Take the first channel (mono)of PCM data
 * 2. use Meyda Extract spectrum frame by frame / MFCC / Characteristics such as chroma
 * 3. use pitchfinder YIN Algorithm detects pitch frame by frame
 * 4. Aggregate all frame-level features into summary statistics
 * 5. Estimating rhythm and rhythmic regularity from energy envelopes
 * 6. Calculate signal quality score
 *
 * @param audioBuffer - Web Audio API AudioBuffer(from recording or file decoding)
 * @returns AudioFeatures object, which can be directly used as AnalyzeRequest.features Send to backend
 * @throws when audioBuffer Throws an error if the length is less than one frame
 */
export async function analyzeAudio(
  audioBuffer: AudioBuffer,
): Promise<AudioFeatures> {
  const channelData = audioBuffer.getChannelData(0); // Take mono or first channel
  const sampleRate = audioBuffer.sampleRate;

  // Verification: The audio length must cover at least one frame
  if (channelData.length < FRAME_SIZE) {
    throw new Error(
      `Audio data too short: requires at least ${FRAME_SIZE} sampling points (approximately ${((FRAME_SIZE / sampleRate) * 1000).toFixed(0)}ms),` +
        `Actually only ${channelData.length} sampling points`,
    );
  }

  // ---- Step 1: Extract frame by frame Meyda feature ----
  const frames = extractFrameFeatures(channelData, sampleRate);

  // ---- Step 2: Frame by frame YIN pitch detection ----
  const pitchContour = extractPitchContour(channelData, sampleRate);

  // ---- Step 3: Aggregate frame-level features ----
  const mfccMean = aggregateMean(frames.map((f) => f.mfcc));
  const mfccStd = aggregateStd(frames.map((f) => f.mfcc));

  const rmsValues = frames.map((f) => f.rms);
  const spectralCentroidValues = frames.map((f) => f.spectralCentroid);
  const spectralFlatnessValues = frames.map((f) => f.spectralFlatness);
  const spectralRolloffValues = frames.map((f) => f.spectralRolloff);
  const zcrValues = frames.map((f) => f.zcr);
  const chromaFrames = frames.map((f) => f.chroma);

  // ---- Step 4: Pitch Statistics ----
  // Filter invalid pitches (null,0, beyond the human voice range)
  const validPitches = pitchContour.filter(
    (p): p is number =>
      p !== null && p > PITCH_MIN_VALID_HZ && p < PITCH_MAX_VALID_HZ,
  );

  // Use center when there is no valid pitch C Nearby default
  const pitchMin =
    validPitches.length > 0 ? Math.min(...validPitches) : 130.8; // C3
  const pitchMax =
    validPitches.length > 0 ? Math.max(...validPitches) : 440.0; // A4
  const pitchMedian =
    validPitches.length > 0 ? median(validPitches) : 261.6; // C4
  const pitchStability = computePitchStability(validPitches);
  const pitchContourStats = computePitchContourStats(validPitches);

  // ---- Step 5: Rhythm Estimation ----
  const tempoBpm = estimateTempo(channelData, sampleRate);
  const rhythmRegularity = estimateRhythmRegularity(rmsValues);

  // ---- Step Six: Signal Quality ----
  const rmsMean = mean(rmsValues);
  const rmsStdVal = std(rmsValues);
  const spectralFlatnessMean = mean(spectralFlatnessValues);
  const signalQualityScore = computeSignalQuality(
    rmsMean,
    spectralFlatnessMean,
  );

  return {
    mfcc_mean: mfccMean,
    mfcc_std: mfccStd,
    pitch_min_hz: pitchMin,
    pitch_max_hz: Math.max(pitchMax, pitchMin + 1), // ensure max > min
    pitch_median_hz: pitchMedian,
    pitch_stability: pitchStability,
    pitch_contour_stats: pitchContourStats,
    tempo_bpm: tempoBpm,
    rhythm_regularity: rhythmRegularity,
    spectral_centroid_mean: mean(spectralCentroidValues),
    spectral_centroid_std: std(spectralCentroidValues),
    spectral_flatness_mean: spectralFlatnessMean,
    spectral_rolloff_mean: mean(spectralRolloffValues),
    zero_crossing_rate_mean: mean(zcrValues),
    rms_mean: rmsMean,
    rms_std: rmsStdVal,
    chroma_mean: aggregateMean(chromaFrames),
    signal_quality_score: signalQualityScore,
  };
}

// ---------------------------------------------------------------------------
// Frame level feature extraction
// ---------------------------------------------------------------------------

/**
 * use Meyda Extract acoustic features from the signal frame by frame.
 *
 * Meyda of extract() It is a stateless global method and needs to be set first
 * Meyda.bufferSize / sampleRate / numberOfMFCCCoefficients Wait for attributes to configure parameters,
 * and then call Meyda.extract(featureNames, signal) to extract features.
 *
 * @param channelData - single channel PCM float32 data
 * @param sampleRate  - sampling rate (Hz)
 * @returns Feature array for each frame
 */
function extractFrameFeatures(
  channelData: Float32Array,
  sampleRate: number,
): FrameFeatures[] {
  // Configuration Meyda global parameters (extract is stateless but relies on these properties)
  Meyda.bufferSize = FRAME_SIZE;
  Meyda.sampleRate = sampleRate;
  Meyda.numberOfMFCCCoefficients = NUM_MFCC_COEFFICIENTS;

  const frames: FrameFeatures[] = [];
  const numFrames =
    Math.floor((channelData.length - FRAME_SIZE) / HOP_SIZE) + 1;

  // List of features to be extracted
  const featureNames = [
    'mfcc',
    'rms',
    'spectralCentroid',
    'spectralFlatness',
    'spectralRolloff',
    'zcr',
    'chroma',
  ] as const;

  for (let i = 0; i < numFrames; i++) {
    const start = i * HOP_SIZE;
    const frame = channelData.slice(start, start + FRAME_SIZE);

    // Meyda.extract return Partial<MeydaFeaturesObject> | null
    const features = Meyda.extract(
      featureNames as unknown as Parameters<typeof Meyda.extract>[0],
      frame,
    );

    if (features) {
      frames.push({
        mfcc: Array.isArray(features.mfcc)
          ? features.mfcc
          : new Array(NUM_MFCC_COEFFICIENTS).fill(0),
        rms: typeof features.rms === 'number' ? features.rms : 0,
        spectralCentroid:
          typeof features.spectralCentroid === 'number'
            ? features.spectralCentroid
            : 0,
        spectralFlatness:
          typeof features.spectralFlatness === 'number'
            ? features.spectralFlatness
            : 0,
        spectralRolloff:
          typeof features.spectralRolloff === 'number'
            ? features.spectralRolloff
            : 0,
        zcr: typeof features.zcr === 'number' ? features.zcr : 0,
        chroma: Array.isArray(features.chroma)
          ? features.chroma
          : new Array(NUM_CHROMA_BANDS).fill(0),
      });
    }
  }

  return frames;
}

// ---------------------------------------------------------------------------
// pitch detection (pitchfinder YIN)
// ---------------------------------------------------------------------------

/**
 * use YIN The algorithm detects pitch frame by frame and generates pitch contours.
 *
 * YIN It is a fundamental frequency detection algorithm based on autocorrelation and has good accuracy for human voices.
 * Return to array null Indicates that no reliable pitch (such as a segment of silence or noise) was detected for this frame.
 *
 * @param channelData - single channel PCM float32 data
 * @param sampleRate  - sampling rate (Hz)
 * @returns Detected pitch per frame (Hz)or null
 */
function extractPitchContour(
  channelData: Float32Array,
  sampleRate: number,
): (number | null)[] {
  const detector = YIN({ sampleRate });
  const contour: (number | null)[] = [];
  const numFrames =
    Math.floor((channelData.length - FRAME_SIZE) / HOP_SIZE) + 1;

  for (let i = 0; i < numFrames; i++) {
    const start = i * HOP_SIZE;
    const frame = channelData.slice(start, start + FRAME_SIZE);
    const pitch = detector(frame);
    contour.push(pitch);
  }

  return contour;
}

/**
 * Calculate pitch stability (0~1).
 *
 * Use the coefficient of variation (CV = std / mean) inverted value:CV The smaller it is, the more stable the pitch is.
 * If there is insufficient pitch data 2 frame is returned 0(Unable to judge stability).
 *
 * @param pitches - Array of valid pitch values ​​(filtered null and outliers)
 * @returns 0.0 ~ 1.0 stability score between
 */
function computePitchStability(pitches: number[]): number {
  if (pitches.length < 2) return 0;
  const pitchStdVal = std(pitches);
  const pitchMean = mean(pitches);
  if (pitchMean === 0) return 0;
  // Invert the coefficient of variation:CV The smaller -> stability The higher
  const cv = pitchStdVal / pitchMean;
  return clamp(1 - cv, 0, 1);
}

/**
 * Calculate statistics (mean, standard deviation, quartiles) for pitch contours.
 *
 * @param pitches - Array of valid pitch values
 * @returns PitchContourStats object
 */
function computePitchContourStats(pitches: number[]): PitchContourStats {
  if (pitches.length === 0) {
    return { mean: 261.6, std: 0, quartile_25: 261.6, quartile_75: 261.6 };
  }
  const sorted = [...pitches].sort((a, b) => a - b);
  return {
    mean: mean(pitches),
    std: std(pitches),
    quartile_25: sorted[Math.floor(sorted.length * 0.25)] ?? sorted[0],
    quartile_75:
      sorted[Math.floor(sorted.length * 0.75)] ?? sorted[sorted.length - 1],
  };
}

// ---------------------------------------------------------------------------
// Rhythm estimation
// ---------------------------------------------------------------------------

/**
 * based on energy envelope onset detection to estimate tempo BPM.
 *
 * Algorithm steps:
 * 1. Calculate short-term energy for each frame
 * 2. Detect energy sudden increase point (onset): current frame energy > previous frame * ONSET_ENERGY_RATIO
 * 3. Calculate neighbor onset time interval (IOI, Inter-Onset Interval)
 * 4. Filter within a reasonable range IOI, take the average and convert to BPM
 *
 * @param channelData - single channel PCM float32 data
 * @param sampleRate  - sampling rate (Hz)
 * @returns estimated BPM Value (rounded), returned if undetectable null
 */
function estimateTempo(
  channelData: Float32Array,
  sampleRate: number,
): number | null {
  const energies: number[] = [];

  // Calculate short-term energy (mean square value) frame by frame
  for (let i = 0; i <= channelData.length - FRAME_SIZE; i += HOP_SIZE) {
    let energy = 0;
    for (let j = 0; j < FRAME_SIZE; j++) {
      energy += channelData[i + j] * channelData[i + j];
    }
    energies.push(energy / FRAME_SIZE);
  }

  // Detection onset: The energy has a significant jump compared to the previous frame and is a local peak.
  const onsets: number[] = [];
  for (let i = 1; i < energies.length - 1; i++) {
    if (
      energies[i] > energies[i - 1] * ONSET_ENERGY_RATIO &&
      energies[i] > energies[i + 1]
    ) {
      onsets.push(i);
    }
  }

  if (onsets.length < 2) return null;

  // calculate IOI(frame interval converted to seconds) and filtered to reasonable BPM scope
  const intervals: number[] = [];
  for (let i = 1; i < onsets.length; i++) {
    const intervalSec =
      ((onsets[i] - onsets[i - 1]) * HOP_SIZE) / sampleRate;
    if (intervalSec > MIN_IOI_SECONDS && intervalSec < MAX_IOI_SECONDS) {
      intervals.push(intervalSec);
    }
  }

  if (intervals.length === 0) return null;

  const avgInterval = mean(intervals);
  const bpm = 60 / avgInterval;
  return Math.round(clamp(bpm, MIN_BPM, MAX_BPM));
}

/**
 * based on RMS Coefficient of variation of energy series estimates rhythmic regularity.
 *
 * Idea: A regular rhythm will follow RMS produces periodic patterns in the envelope,
 * coefficient of variation (CV) lower. pass 1 - CV * 0.5 mapped to 0~1 scope.
 *
 * @param rmsValues - frame by frame RMS Energy value array
 * @returns 0.0 ~ 1.0 regularity score between
 */
function estimateRhythmRegularity(rmsValues: number[]): number {
  if (rmsValues.length < 4) return 0.5;
  const rmsStdVal = std(rmsValues);
  const rmsMeanVal = mean(rmsValues);
  if (rmsMeanVal === 0) return 0;
  const cv = rmsStdVal / rmsMeanVal;
  return clamp(1 - cv * 0.5, 0, 1);
}

// ---------------------------------------------------------------------------
// Signal quality assessment
// ---------------------------------------------------------------------------

/**
 * Comprehensive evaluation of signal quality.
 *
 * Weighted according to two dimensions:
 * - volume dimension (60%):RMS The mean is scaled and mapped to 0~1. Too low means the recording is too quiet.
 * - noise dimension (40%): Inversion of spectral flatness. High flatness -> close to white noise -> Poor quality.
 *
 * @param rmsMean               - RMS energy mean
 * @param spectralFlatnessMean  - Spectral flatness mean
 * @returns 0.0 ~ 1.0 quality score between
 */
function computeSignalQuality(
  rmsMean: number,
  spectralFlatnessMean: number,
): number {
  // RMS Zoom: Typical Vocal RMS exist 0.01~0.3 between, multiplied by 10 mapped to 0.1~3.0 back clamp
  const volumeScore = clamp(rmsMean * 10, 0, 1);
  // Spectral flatness inversion:flatness 0 = Pure tone (good),1 = White noise (poor)
  const noiseScore = clamp(1 - spectralFlatnessMean * 2, 0, 1);
  return clamp(volumeScore * 0.6 + noiseScore * 0.4, 0, 1);
}

// ---------------------------------------------------------------------------
// Math utility functions
// ---------------------------------------------------------------------------

/**
 * Calculate the arithmetic mean of an array.
 * Empty array returns 0.
 */
function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Calculate the population standard deviation (non-sample standard deviation) of an array.
 * Not enough elements 2 Return in time 0.
 */
function std(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  const variance =
    values.reduce((sum, v) => sum + (v - m) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Calculate the median of an array.
 * When the length is an even number, the average of the two middle values ​​is taken.
 */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Limit the value to [min, max] within the range.
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Calculates the mean for each dimension of a two-dimensional array.
 * For example: pass in N length is 13 of MFCC Vector, the length returned is 13 mean vector.
 *
 * @param arrays - A collection of equal-length numeric arrays
 * @returns mean of each dimension
 */
function aggregateMean(arrays: number[][]): number[] {
  if (arrays.length === 0) return [];
  const len = arrays[0].length;
  const result = new Array<number>(len).fill(0);
  for (const arr of arrays) {
    for (let i = 0; i < len; i++) {
      result[i] += arr[i] ?? 0;
    }
  }
  return result.map((v) => v / arrays.length);
}

/**
 * Calculates the population standard deviation for each dimension of a two-dimensional array.
 *
 * @param arrays - A collection of equal-length numeric arrays
 * @returns standard deviation of each dimension
 */
function aggregateStd(arrays: number[][]): number[] {
  if (arrays.length < 2) return new Array(arrays[0]?.length ?? 0).fill(0);
  const means = aggregateMean(arrays);
  const len = means.length;
  const result = new Array<number>(len).fill(0);
  for (const arr of arrays) {
    for (let i = 0; i < len; i++) {
      result[i] += ((arr[i] ?? 0) - means[i]) ** 2;
    }
  }
  return result.map((v) => Math.sqrt(v / arrays.length));
}
