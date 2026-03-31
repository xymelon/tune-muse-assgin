/**
 * Audio recording service.
 *
 * Wraps the browser MediaRecorder API, providing a concise recording control interface.
 * Supports start/stop recording, get recording duration, check recording state,
 * and handles microphone permissions and browser compatibility.
 *
 * @example
 * ```ts
 * const recorder = new AudioRecorderService({ maxDuration: 30 });
 *
 * // Check browser support
 * if (!AudioRecorderService.isSupported()) {
 *   console.error('Browser does not support recording');
 *   return;
 * }
 *
 * // Start recording
 * await recorder.startRecording();
 *
 * // Stop recording and get AudioBuffer
 * const audioBuffer = await recorder.stopRecording();
 *
 * // Release resources when done
 * await recorder.dispose();
 * ```
 */

// ---------------------------------------------------------------------------
// Type Definitions
// ---------------------------------------------------------------------------

/** Recording state: idle / recording / processing */
export type RecordingState = 'idle' | 'recording' | 'processing';

/** AudioRecorderService constructor options */
export interface AudioRecorderOptions {
  /** Audio sample rate (default 44100) */
  sampleRate?: number;
  /** Maximum recording duration in seconds (default 60) */
  maxDuration?: number;
}

// ---------------------------------------------------------------------------
// Service Implementation
// ---------------------------------------------------------------------------

export class AudioRecorderService {
  /** Underlying MediaRecorder instance, exists during recording */
  private mediaRecorder: MediaRecorder | null = null;

  /** AudioContext used to decode recorded audio data */
  private audioContext: AudioContext | null = null;

  /** Buffer for audio data chunks produced by MediaRecorder */
  private chunks: Blob[] = [];

  /** Recording start timestamp (ms), used to calculate recording duration */
  private startTime: number = 0;

  /** Current recording state */
  private state: RecordingState = 'idle';

  /** Complete configuration after merging defaults */
  private options: Required<AudioRecorderOptions>;

  /** Max duration auto-stop timer */
  private maxDurationTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Create an audio recording service instance.
   *
   * @param options - Optional configuration
   * @param options.sampleRate - Sample rate, default 44100 Hz
   * @param options.maxDuration - Maximum recording duration in seconds, default 60
   */
  constructor(options: AudioRecorderOptions = {}) {
    this.options = {
      sampleRate: options.sampleRate ?? 44100,
      maxDuration: options.maxDuration ?? 60,
    };
  }

  // -------------------------------------------------------------------------
  // Static Methods
  // -------------------------------------------------------------------------

  /**
   * Check if the browser supports audio recording.
   *
   * Requires both:
   * 1. navigator.mediaDevices.getUserMedia is available (for obtaining microphone stream)
   * 2. MediaRecorder constructor exists (for recording audio)
   *
   * @returns true if the browser supports recording
   */
  static isSupported(): boolean {
    return !!(
      typeof navigator.mediaDevices?.getUserMedia === 'function' &&
      typeof MediaRecorder !== 'undefined'
    );
  }

  // -------------------------------------------------------------------------
  // State Queries
  // -------------------------------------------------------------------------

  /**
   * Get the current recording state.
   *
   * @returns 'idle' | 'recording' | 'processing'
   */
  getState(): RecordingState {
    return this.state;
  }

  /**
   * Check if currently recording.
   *
   * @returns true if in recording state
   */
  isRecording(): boolean {
    return this.state === 'recording';
  }

  /**
   * Get the current recording duration in seconds.
   * Returns 0 when not recording.
   *
   * @returns Elapsed recording time in seconds, precise to millisecond level
   */
  getRecordingDuration(): number {
    if (this.state !== 'recording' || this.startTime === 0) {
      return 0;
    }
    return (Date.now() - this.startTime) / 1000;
  }

  // -------------------------------------------------------------------------
  // Recording Controls
  // -------------------------------------------------------------------------

  /**
   * Start recording.
   *
   * Execution flow:
   * 1. Check browser compatibility
   * 2. Request microphone permission (getUserMedia)
   * 3. Create AudioContext and MediaRecorder instances
   * 4. Begin recording, collecting data every 100ms
   * 5. Set maxDuration auto-stop timer
   *
   * If already recording, the call is ignored (idempotent).
   *
   * @throws Error Browser does not support audio recording
   * @throws Error User denied microphone permission (NotAllowedError)
   * @throws Error Microphone connection issues or other errors
   */
  async startRecording(): Promise<void> {
    // Browser compatibility check
    if (!AudioRecorderService.isSupported()) {
      throw new Error(
        'Your browser does not support audio recording. Please try uploading an audio file instead.'
      );
    }

    // Idempotent: if already recording, return immediately
    if (this.state === 'recording') {
      return;
    }

    try {
      // Request microphone permission and get audio stream
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: this.options.sampleRate,
          channelCount: 1, // Mono, reducing data size
          echoCancellation: true, // Echo cancellation
          noiseSuppression: true, // Noise suppression
        },
      });

      // Create AudioContext (subsequently used for decodeAudioData)
      this.audioContext = new AudioContext({
        sampleRate: this.options.sampleRate,
      });

      // Reset data buffer
      this.chunks = [];

      // Create MediaRecorder, using the best audio format supported by your browser
      this.mediaRecorder = new MediaRecorder(stream, {
        mimeType: this.getSupportedMimeType(),
      });

      // Listen to the dataavailable event and push non-empty data chunks into the buffer
      this.mediaRecorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) {
          this.chunks.push(event.data);
        }
      };

      // Start recording, triggering ondataavailable every 100ms
      // Smaller timeslice facilitates real-time waveform visualization
      this.mediaRecorder.start(100);
      this.startTime = Date.now();
      this.state = 'recording';

      // Set max duration auto-stop timer to prevent unlimited recording
      this.maxDurationTimer = setTimeout(() => {
        if (this.state === 'recording') {
          this.stopRecording();
        }
      }, this.options.maxDuration * 1000);
    } catch (error) {
      // Distinguish between permission denial and other errors and give friendly prompts
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        throw new Error(
          'Microphone access was denied. Please allow microphone permission and try again.'
        );
      }
      throw new Error(
        'Failed to start recording. Please check your microphone connection and try again.'
      );
    }
  }

  /**
   * Stop recording and return AudioBuffer.
   *
   * Execution process:
   * 1. Clear the maximum duration timer
   * 2. Switch status to 'processing'
   * 3. Call MediaRecorder.stop() to trigger onstop callback
   * 4. In onstop, merge all data blocks into a Blob
   * 5. Use AudioContext.decodeAudioData to decode as AudioBuffer
   * 6. Release microphone stream (stop all tracks)
   * 7. Return the decoded AudioBuffer
   *
   * @returns Decoded AudioBuffer, which can be passed directly to audioAnalyzer for feature extraction
   * @throws Error Not currently recording
   * @throws Error Audio decoding failed
   */
  async stopRecording(): Promise<AudioBuffer> {
    // Status check: must be recording to stop
    if (this.state !== 'recording' || !this.mediaRecorder || !this.audioContext) {
      throw new Error('Not currently recording.');
    }

    // Clear auto-stop timer
    if (this.maxDurationTimer) {
      clearTimeout(this.maxDurationTimer);
      this.maxDurationTimer = null;
    }

    // Switch to processing status, can be used by UI to display a loading indicator
    this.state = 'processing';

    return new Promise<AudioBuffer>((resolve, reject) => {
      if (!this.mediaRecorder || !this.audioContext) {
        reject(new Error('Recorder not initialized'));
        return;
      }

      // MediaRecorder.stop() is asynchronous, we need to use onstop callback to get results
      this.mediaRecorder.onstop = async () => {
        try {
          // Merge all data chunks into a single Blob
          const blob = new Blob(this.chunks, {
            type: this.getSupportedMimeType(),
          });

          // Convert to ArrayBuffer for AudioContext decoding
          const arrayBuffer = await blob.arrayBuffer();

          // Decode as AudioBuffer (PCM data) for subsequent feature extraction
          const audioBuffer =
            await this.audioContext!.decodeAudioData(arrayBuffer);

          // Release microphone: stop all MediaStream tracks
          this.mediaRecorder?.stream
            .getTracks()
            .forEach((track) => track.stop());

          this.state = 'idle';
          resolve(audioBuffer);
        } catch (error) {
          this.state = 'idle';
          reject(
            new Error(
              'Failed to process the recorded audio. Please try again.'
            )
          );
        }
      };

      // Trigger stop, subsequent processing is completed in onstop callback
      this.mediaRecorder.stop();
    });
  }

  // -------------------------------------------------------------------------
  // Resource management
  // -------------------------------------------------------------------------

  /**
   * Release all resources.
   *
   * This should be done when the component is unmounted (e.g., React useEffect cleanup), making sure to:
   * - Clear the timer
   * - Stop MediaRecorder and release the microphone
   * - Close AudioContext
   * - Clear data buffer
   *
   * After calling this, the instance can be safely discarded or reused (startRecording again).
   */
  async dispose(): Promise<void> {
    // Clear the maximum duration timer
    if (this.maxDurationTimer) {
      clearTimeout(this.maxDurationTimer);
      this.maxDurationTimer = null;
    }

    // If recording, stop MediaRecorder and release the microphone
    if (this.mediaRecorder?.state === 'recording') {
      this.mediaRecorder.stop();
      this.mediaRecorder.stream
        .getTracks()
        .forEach((track) => track.stop());
    }

    // Close AudioContext to release system audio resources
    if (this.audioContext?.state !== 'closed') {
      await this.audioContext?.close();
    }

    // Reset state
    this.state = 'idle';
    this.chunks = [];
  }

  // -------------------------------------------------------------------------
  // Visual support
  // -------------------------------------------------------------------------

  /**
   * Get AnalyserNode used for waveform visualization.
   *
   * Connects the current recording MediaStream to AnalyserNode,
   * so the frontend can use getByteTimeDomainData / getByteFrequencyData
   * to get real-time audio data for plotting waveforms or spectrograms.
   *
   * Only available in recording state, returns null in non-recording state.
   *
   * @returns AnalyserNode instance, or null (not in recording)
   *
   * @example
   * ```ts
   * const analyser = recorder.getAnalyserNode();
   * if (analyser) {
   *   const dataArray = new Uint8Array(analyser.frequencyBinCount);
   *   function draw() {
   *     analyser.getByteTimeDomainData(dataArray);
   *     // Use dataArray to draw waveform...
   *     requestAnimationFrame(draw);
   *   }
   *   draw();
   * }
   * ```
   */
  getAnalyserNode(): AnalyserNode | null {
    if (!this.audioContext || !this.mediaRecorder) {
      return null;
    }

    // Create MediaStreamSource from MediaRecorder audio stream
    const source = this.audioContext.createMediaStreamSource(
      this.mediaRecorder.stream
    );

    // Create AnalyserNode for frequency/time domain analysis
    const analyser = this.audioContext.createAnalyser();
    // fftSize determines the frequency resolution, 2048 provides 1024 frequency bins
    analyser.fftSize = 2048;

    // Connect the audio source to the analyzer
    source.connect(analyser);

    return analyser;
  }

  // -------------------------------------------------------------------------
  // Private helper method
  // -------------------------------------------------------------------------

  /**
   * Get browser-supported audio MIME type.
   *
   * Detected in order of priority:
   * 1. audio/webm;codecs=opus — Best compression ratio and quality
   * 2. audio/webm — WebM common format
   * 3. audio/ogg — Firefox common format
   * 4. audio/mp4 — Safari common format
   *
   * If neither is supported, fall back to audio/webm.
   *
   * @returns Browser supported MIME type string
   */
  private getSupportedMimeType(): string {
    const types = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg',
      'audio/mp4',
    ];

    for (const type of types) {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }

    // final rollback
    return 'audio/webm';
  }
}
