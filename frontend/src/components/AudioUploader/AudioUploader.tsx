/**
 * AudioUploader - Audio file upload component.
 *
 * Feature overview:
 * - Drag and drop the upload area (Drag & Drop)+ File selection button
 * - support MP3, WAV, M4A, OGG format, max. 10MB
 * - Display file information card (name, size) after file selection
 * - Show progress bar during upload
 * - File type and size verification, error information instant feedback
 * - Fully keyboard accessible (tabIndex,Enter/Space trigger,aria property)
 *
 * @example
 * ```tsx
 * <AudioUploader
 *   onUploadComplete={(response) => navigate(`/analysis/${response.session_id}`)}
 *   onError={(msg) => console.error(msg)}
 * />
 * ```
 */

import { useState, useRef, useCallback } from 'react';
import { uploadAudio } from '../../services/api';
import type { AnalyzeResponse } from '../../types';
import './AudioUploader.css';

// ---------------------------------------------------------------------------
// Props interface
// ---------------------------------------------------------------------------

interface AudioUploaderProps {
  /** Callback after successful upload and analysis, carrying the analysis results returned by the backend */
  onUploadComplete: (response: AnalyzeResponse) => void;
  /** Callback when an error occurs (verification failure, network error, etc.) */
  onError: (message: string) => void;
}

// ---------------------------------------------------------------------------
// Constants: Supported audio types and file size limits
// ---------------------------------------------------------------------------

/** Browser recognized MIME Type whitelist */
const ACCEPTED_TYPES = [
  'audio/mpeg',     // MP3
  'audio/wav',      // WAV
  'audio/x-wav',    // WAV(some browsers)
  'audio/mp4',      // M4A
  'audio/x-m4a',    // M4A(some browsers)
  'audio/ogg',      // OGG
];

/** Maximum file size:10 MB */
const MAX_FILE_SIZE = 10 * 1024 * 1024;

/** Extensions accepted by the file picker */
const ACCEPTED_EXTENSIONS = '.mp3,.wav,.m4a,.ogg';

// ---------------------------------------------------------------------------
// Component implementation
// ---------------------------------------------------------------------------

export default function AudioUploader({ onUploadComplete, onError }: AudioUploaderProps) {
  // Drag highlight state
  const [isDragging, setIsDragging] = useState(false);
  // Uploading status
  const [isUploading, setIsUploading] = useState(false);
  // Selected file
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  // Upload progress percentage (0-100)
  const [uploadProgress, setUploadProgress] = useState(0);
  // Verification error message
  const [validationError, setValidationError] = useState<string | null>(null);
  // hidden <input type="file"> Quote
  const fileInputRef = useRef<HTMLInputElement>(null);

  // -------------------------------------------------------------------------
  // File check: type + size
  // -------------------------------------------------------------------------

  /**
   * Verify whether the file meets the upload requirements.
   *
   * Verification logic:
   * 1. Check first MIME Whether the type is in the whitelist
   * 2. MIME When the type is unreliable (some browsers return empty strings), then judge based on the extension name.
   * 3. Check if file size exceeds 10 MB limit
   *
   * @param file - File object to be verified
   * @returns Error description string; returned when verification passes null
   */
  const validateFile = useCallback((file: File): string | null => {
    // Type verification: check first MIME, then press the extension to find out
    const hasValidMime = ACCEPTED_TYPES.includes(file.type);
    const hasValidExtension = /\.(mp3|wav|m4a|ogg)$/i.test(file.name);

    if (!hasValidMime && !hasValidExtension) {
      return 'Unsupported file format. Please upload MP3, WAV, M4A, or OGG files.';
    }

    // Size check
    if (file.size > MAX_FILE_SIZE) {
      return `File too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum size is 10 MB.`;
    }

    return null;
  }, []);

  // -------------------------------------------------------------------------
  // File handling: checked / Clear
  // -------------------------------------------------------------------------

  /**
   * Process the file selected by the user: update the status after verification.
   * Set when verification fails validationError And clear the selected files.
   */
  const handleFileSelected = useCallback(
    (file: File) => {
      setValidationError(null);

      const error = validateFile(file);
      if (error) {
        setValidationError(error);
        setSelectedFile(null);
        return;
      }

      setSelectedFile(file);
    },
    [validateFile],
  );

  /** Clear selected files and associated status */
  const handleRemoveFile = useCallback(() => {
    setSelectedFile(null);
    setValidationError(null);
    setUploadProgress(0);
    // reset file input of value, allowing the same file to be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  // -------------------------------------------------------------------------
  // Drag event handling
  // -------------------------------------------------------------------------

  /** Prevent default behavior and set drag highlighting */
  const handleDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  /** Cancel highlighting when dragging away */
  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  /** Drag and release: extract the first file and verify it */
  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);

      const files = e.dataTransfer.files;
      if (files.length > 0) {
        handleFileSelected(files[0]);
      }
    },
    [handleFileSelected],
  );

  // -------------------------------------------------------------------------
  // Native file input and click/keyboard trigger
  // -------------------------------------------------------------------------

  /** <input type="file"> onChange callback */
  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        handleFileSelected(files[0]);
      }
    },
    [handleFileSelected],
  );

  /** Trigger file selection dialog when clicking on drag area */
  const handleDropzoneClick = useCallback(() => {
    if (!isUploading) {
      fileInputRef.current?.click();
    }
  }, [isUploading]);

  /** Keyboard access:Enter or Space Trigger file selection */
  const handleDropzoneKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if ((e.key === 'Enter' || e.key === ' ') && !isUploading) {
        e.preventDefault();
        fileInputRef.current?.click();
      }
    },
    [isUploading],
  );

  // -------------------------------------------------------------------------
  // Upload logic
  // -------------------------------------------------------------------------

  /**
   * Perform file upload.
   *
   * process:
   * 1. Set upload status and simulate progress bar advancement (fetch Native progress events are not supported)
   * 2. call api.uploadAudio send FormData
   * 3. callback on success onUploadComplete
   * 4. callback on failure onError and reset the state
   */
  const handleUpload = useCallback(async () => {
    if (!selectedFile || isUploading) return;

    setIsUploading(true);
    setUploadProgress(0);
    setValidationError(null);

    // Simulate upload progress:fetch It does not provide upload progress events itself.
    // Use timers to simulate smooth progress advancement to improve user experience
    const progressInterval = setInterval(() => {
      setUploadProgress((prev) => {
        // Progressive deceleration: the closer 90% Pushing slower leaves room for true response
        if (prev >= 90) return prev;
        return prev + Math.random() * 10;
      });
    }, 300);

    try {
      const response = await uploadAudio(selectedFile);

      // The upload is completed and the progress is set directly to 100%
      clearInterval(progressInterval);
      setUploadProgress(100);

      // Callback after a short delay to let the user see 100% completion status
      setTimeout(() => {
        setIsUploading(false);
        onUploadComplete(response);
      }, 400);
    } catch (err) {
      clearInterval(progressInterval);
      setIsUploading(false);
      setUploadProgress(0);

      const message =
        err instanceof Error
          ? err.message
          : 'Upload failed. Please try again.';
      onError(message);
    }
  }, [selectedFile, isUploading, onUploadComplete, onError]);

  // -------------------------------------------------------------------------
  // Helper function
  // -------------------------------------------------------------------------

  /**
   * Format the number of bytes into a human-readable file size string.
   * @example formatFileSize(1536000) => "1.5 MB"
   */
  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // -------------------------------------------------------------------------
  // rendering
  // -------------------------------------------------------------------------

  return (
    <div className="audio-uploader">
      {/* Hidden native file input, triggered indirectly by drag areas and buttons */}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS}
        onChange={handleInputChange}
        className="audio-uploader__input"
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* Drag and drop upload area */}
      <div
        className={[
          'audio-uploader__dropzone',
          isDragging ? 'audio-uploader__dropzone--dragging' : '',
          isUploading ? 'audio-uploader__dropzone--disabled' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleDropzoneClick}
        onKeyDown={handleDropzoneKeyDown}
        role="button"
        tabIndex={isUploading ? -1 : 0}
        aria-label="Drop audio file here or click to browse"
        aria-disabled={isUploading}
      >
        {/* upload icon */}
        <svg
          className="audio-uploader__icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>

        <p className="audio-uploader__prompt">
          {isDragging ? 'Drop your audio file here' : 'Drag & drop an audio file here'}
        </p>

        <p className="audio-uploader__hint">
          Supported formats: MP3, WAV, M4A, OGG (max 10 MB)
        </p>

        {/* Browse button: Nested in the drag area to prevent event bubbling and avoid repeated triggering */}
        <button
          type="button"
          className="audio-uploader__browse-button"
          onClick={(e) => {
            e.stopPropagation();
            fileInputRef.current?.click();
          }}
          disabled={isUploading}
          aria-label="Browse files"
        >
          Browse Files
        </button>
      </div>

      {/* Selected file information card */}
      {selectedFile && !isUploading && (
        <div className="audio-uploader__file-info">
          {/* audio file icon */}
          <svg
            className="audio-uploader__file-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 18V5l12-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
          </svg>

          <div className="audio-uploader__file-details">
            <p className="audio-uploader__file-name">{selectedFile.name}</p>
            <p className="audio-uploader__file-size">
              {formatFileSize(selectedFile.size)}
            </p>
          </div>

          <button
            type="button"
            className="audio-uploader__remove-button"
            onClick={handleRemoveFile}
            aria-label={`Remove file ${selectedFile.name}`}
          >
            {/* X icon */}
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}

      {/* Upload progress bar */}
      {isUploading && (
        <div
          className="audio-uploader__progress"
          role="progressbar"
          aria-valuenow={Math.round(uploadProgress)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Upload progress"
        >
          <div className="audio-uploader__progress-bar-track">
            <div
              className="audio-uploader__progress-bar-fill"
              style={{ width: `${Math.round(uploadProgress)}%` }}
            />
          </div>
          <p className="audio-uploader__progress-text">
            {uploadProgress >= 100
              ? 'Analyzing your voice...'
              : `Uploading... ${Math.round(uploadProgress)}%`}
          </p>
        </div>
      )}

      {/* Upload button: only displayed when the file is selected and not uploaded */}
      {selectedFile && !isUploading && (
        <button
          type="button"
          className="audio-uploader__upload-button"
          onClick={handleUpload}
          aria-label="Upload and analyze the selected audio file"
        >
          Upload & Analyze
        </button>
      )}

      {/* Verification error message */}
      {validationError && (
        <div className="audio-uploader__error" role="alert" aria-live="assertive">
          {/* warning icon */}
          <svg
            className="audio-uploader__error-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <p className="audio-uploader__error-text">{validationError}</p>
        </div>
      )}
    </div>
  );
}
