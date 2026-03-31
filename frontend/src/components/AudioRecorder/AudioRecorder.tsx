/**
 * AudioRecorder Audio recording component.
 *
 * Provides a record button, recording timer and status indicators.
 * After the recording is completed, audio feature extraction and quality inspection are automatically performed.
 *
 * Features:
 * - Click/space bar Start and stop recording
 * - Real-time display of recording duration in seconds
 * - Status indication:idle / recording / processing
 * - Mobile responsive layout, in line with WCAG Accessibility Specifications
 *
 * @example
 * ```tsx
 * <AudioRecorder
 *   onAnalysisComplete={(features, duration) => { ... }}
 *   onQualityError={(result) => { ... }}
 *   onError={(msg) => { ... }}
 * />
 * ```
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import { AudioRecorderService } from '../../services/audioRecorder.ts';
import { analyzeAudio } from '../../services/audioAnalyzer.ts';
import { checkQuality } from '../../services/qualityChecker.ts';
import type { AudioFeatures, QualityResult } from '../../types/index.ts';
import './AudioRecorder.css';

/** AudioRecorder component Props */
interface AudioRecorderProps {
  /** Analysis completion callback, returns the extracted audio features and recording duration (seconds) */
  onAnalysisComplete: (features: AudioFeatures, duration: number) => void;
  /** Quality inspection failure callback, return quality inspection results (including problem list) */
  onQualityError: (result: QualityResult) => void;
  /** General error callback that returns a user-friendly error message */
  onError: (message: string) => void;
}

/** Component internal recording status */
type RecorderState = 'idle' | 'recording' | 'processing';

/**
 * Format seconds as MM:SS show.
 *
 * @param totalSeconds - total seconds
 * @returns Formatted time string, such as "01:23"
 */
function formatTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * AudioRecorder components.
 *
 * Encapsulate the complete recording process: start recording -> Stop recording ->
 * Feature extraction -> Quality check -> Callback to notify the parent component.
 */
function AudioRecorder({
  onAnalysisComplete,
  onQualityError,
  onError,
}: AudioRecorderProps) {
  const [state, setState] = useState<RecorderState>('idle');
  const [elapsed, setElapsed] = useState(0);

  // Service instance reference (retained across render cycles)
  const recorderRef = useRef<AudioRecorderService | null>(null);
  // Timer interval ID
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /**
   * Clean up timer resources.
   * Called when recording is stopped or the component is uninstalled.
   */
  const cleanup = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  /**
   * Start recording.
   *
   * create AudioRecorderService Example, start recording,
   * and initialize the timer.
   */
  const startRecording = useCallback(async () => {
    try {
      const recorder = new AudioRecorderService({ maxDuration: 60 });
      recorderRef.current = recorder;

      await recorder.startRecording();
      setState('recording');
      setElapsed(0);

      // Start the seconds timer (every 100ms Update once to achieve smooth timing)
      timerRef.current = setInterval(() => {
        const duration = recorder.getRecordingDuration();
        setElapsed(duration);
      }, 100);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to start recording.';
      onError(message);
    }
  }, [onError]);

  /**
   * Stop recording and process the audio.
   *
   * After stopping recording, execute the following steps:
   * 1. get AudioBuffer
   * 2. Extract audio features (analyzeAudio)
   * 3. Quality Check (checkQuality)
   * 4. callback based on result onAnalysisComplete or onQualityError
   */
  const stopRecording = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;

    cleanup();
    setState('processing');

    try {
      // Get the current recording duration (recording before stopping)
      const duration = recorder.getRecordingDuration();

      // Stop recording and get the decoded AudioBuffer
      const audioBuffer = await recorder.stopRecording();

      // Extract audio features
      const features = await analyzeAudio(audioBuffer);

      // Quality check
      const qualityResult = checkQuality(features);

      if (qualityResult.passed) {
        // Quality passed, notifying the parent component that the analysis is completed
        onAnalysisComplete(features, duration);
      } else {
        // If the quality is not up to standard, notify the parent component of the display problem.
        onQualityError(qualityResult);
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to process the recording.';
      onError(message);
    } finally {
      setState('idle');
      setElapsed(0);
      // Release recording service resources
      await recorderRef.current?.dispose();
      recorderRef.current = null;
    }
  }, [cleanup, onAnalysisComplete, onQualityError, onError]);

  /**
   * Switch recording status (start / stop).
   * Click to stop while recording, click to start when idle.
   */
  const toggleRecording = useCallback(() => {
    if (state === 'recording') {
      void stopRecording();
    } else if (state === 'idle') {
      void startRecording();
    }
    // processing Ignore clicks in status
  }, [state, startRecording, stopRecording]);

  /**
   * Keyboard event handling: The space key triggers recording switching.
   * Only takes effect when the button has focus.
   */
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        toggleRecording();
      }
    },
    [toggleRecording],
  );

  // Release all resources when the component is unloaded
  useEffect(() => {
    return () => {
      cleanup();
      void recorderRef.current?.dispose();
    };
  }, [cleanup]);

  // Determine button according to status CSS modifier
  const buttonClass = [
    'audio-recorder__button',
    state === 'recording' && 'audio-recorder__button--recording',
    state === 'processing' && 'audio-recorder__button--processing',
  ]
    .filter(Boolean)
    .join(' ');

  // Status label text and style
  const statusText: Record<RecorderState, string> = {
    idle: 'Ready to Record',
    recording: 'Recording...',
    processing: 'Processing...',
  };

  const statusClass = [
    'audio-recorder__status',
    state === 'recording' && 'audio-recorder__status--recording',
    state === 'processing' && 'audio-recorder__status--processing',
  ]
    .filter(Boolean)
    .join(' ');

  // ARIA Tag: Provide instructions for screen readers
  const ariaLabel =
    state === 'recording'
      ? 'Stop recording'
      : state === 'idle'
        ? 'Start recording'
        : 'Processing audio';

  return (
    <div className="audio-recorder" role="region" aria-label="Audio Recorder">
      {/* status indicator */}
      <span className={statusClass} aria-live="polite">
        {statusText[state]}
      </span>

      {/* record button */}
      <button
        className={buttonClass}
        onClick={toggleRecording}
        onKeyDown={handleKeyDown}
        disabled={state === 'processing'}
        aria-label={ariaLabel}
        type="button"
      >
        {state === 'recording' ? (
          // Stop icon: white square
          <span className="audio-recorder__stop-icon" aria-hidden="true" />
        ) : state === 'processing' ? (
          // Processing icon:SVG Rotation animation
          <svg
            className="audio-recorder__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" opacity="0.25" />
            <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round">
              <animateTransform
                attributeName="transform"
                type="rotate"
                from="0 12 12"
                to="360 12 12"
                dur="1s"
                repeatCount="indefinite"
              />
            </path>
          </svg>
        ) : (
          // Microphone icon
          <svg
            className="audio-recorder__icon"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" />
            <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
          </svg>
        )}
      </button>

      {/* Recording timer (only show when recording) */}
      {state === 'recording' && (
        <div
          className="audio-recorder__timer audio-recorder__timer--active"
          aria-live="off"
          aria-atomic="true"
        >
          {formatTime(elapsed)}
        </div>
      )}

      {/* Operation tips */}
      <p className="audio-recorder__hint">
        {state === 'idle'
          ? 'Tap the button or press Space to start recording'
          : state === 'recording'
            ? 'Tap again or press Space to stop'
            : 'Analyzing your voice...'}
      </p>
    </div>
  );
}

export default AudioRecorder;
