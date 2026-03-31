/**
 * front page - Audio recording and upload analysis portal.
 *
 * Page flow:
 * 1. Display product introduction (Hero area)
 * 2. User passes Tab switch"Record"or"upload"model
 * 3. Recording mode: use AudioRecorder Real-time recording and feature extraction
 * 4. Upload mode: use AudioUploader drag/Select audio file
 * 5. Both modes will jump to the analysis results page after success.
 *
 * Status management:
 * - idle: Initial state, display Hero + input component
 * - submitting: Submitting features to backend (recording mode only)
 * - quality_error: Recording quality is not up to standard (recording mode only)
 * - error: An error occurred
 *
 * Schema persistence:
 * - Selected input mode (record / upload) stored in sessionStorage middle
 * - Automatically restore the last selection after refreshing the page
 */

import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import AudioRecorder from '../components/AudioRecorder/AudioRecorder.tsx';
import AudioUploader from '../components/AudioUploader/AudioUploader.tsx';
import { submitFeatures } from '../services/api.ts';
import type { AudioFeatures, QualityResult, AnalyzeResponse } from '../types/index.ts';

/** Page status enum */
type PageState = 'idle' | 'submitting' | 'quality_error' | 'error';

/** Input mode: recording or upload */
type InputMode = 'record' | 'upload';

/** sessionStorage Save input mode in key */
const INPUT_MODE_STORAGE_KEY = 'tunemuse_input_mode';

/**
 * from sessionStorage Read the last selected input mode.
 * Invalid value or default return on first access 'record'.
 */
function getInitialInputMode(): InputMode {
  const stored = sessionStorage.getItem(INPUT_MODE_STORAGE_KEY);
  if (stored === 'record' || stored === 'upload') {
    return stored;
  }
  return 'record';
}

function HomePage() {
  const navigate = useNavigate();
  const [pageState, setPageState] = useState<PageState>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [qualityIssues, setQualityIssues] = useState<string[]>([]);
  const [inputMode, setInputMode] = useState<InputMode>(getInitialInputMode);

  /**
   * Audio analysis completion callback.
   * Submit extracted audio features to backend, navigate to analysis results page on success.
   *
   * @param features - Audio features extracted by client
   * @param duration - Recording duration (seconds)
   */
  const handleAnalysisComplete = useCallback(
    async (features: AudioFeatures, duration: number) => {
      setPageState('submitting');
      setErrorMessage('');

      try {
        const response = await submitFeatures(features, 'recording', duration);
        // Jump to the analysis results page through route state Deliver complete analytics data
        navigate(`/analysis/${response.session_id}`, {
          state: { analyzeResponse: response },
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to submit analysis. Please try again.';
        setErrorMessage(message);
        setPageState('error');
      }
    },
    [navigate],
  );

  /**
   * Callback if the recording quality is not up to standard.
   * Displays a list of quality issues and advises the user to re-record.
   */
  const handleQualityError = useCallback((result: QualityResult) => {
    setQualityIssues(result.issues);
    setPageState('quality_error');
  }, []);

  /**
   * General error callback.
   */
  const handleError = useCallback((message: string) => {
    setErrorMessage(message);
    setPageState('error');
  }, []);

  /**
   * Reset the page status and allow the user to re-operate.
   */
  const handleRetry = useCallback(() => {
    setPageState('idle');
    setErrorMessage('');
    setQualityIssues([]);
  }, []);

  /**
   * Switch input mode (recording / upload).
   * Reset page state on switch and persist selection to sessionStorage.
   */
  const handleModeChange = useCallback((mode: InputMode) => {
    setInputMode(mode);
    setPageState('idle');
    setErrorMessage('');
    setQualityIssues([]);
    sessionStorage.setItem(INPUT_MODE_STORAGE_KEY, mode);
  }, []);

  /**
   * Audio upload complete callback.
   * The backend directly returns the analysis results and jumps to the analysis results page.
   */
  const handleUploadComplete = useCallback(
    (response: AnalyzeResponse) => {
      navigate(`/analysis/${response.session_id}`, {
        state: { analyzeResponse: response },
      });
    },
    [navigate],
  );

  return (
    <div className="home-page">
      {/* Hero Area: Product Introduction */}
      <header className="home-page__hero">
        <h1 className="home-page__title">TuneMuse</h1>
        <p className="home-page__subtitle">
          Discover your unique vocal identity. Sing a few notes and let AI
          analyze your voice to recommend music that perfectly matches your
          style.
        </p>
      </header>

      <main className="home-page__content">
        {/* Input mode switch Tab column */}
        <div className="home-page__mode-tabs" role="tablist" aria-label="Input mode">
          <button
            role="tab"
            type="button"
            className={`home-page__mode-tab ${inputMode === 'record' ? 'home-page__mode-tab--active' : ''}`}
            aria-selected={inputMode === 'record'}
            aria-controls="panel-record"
            id="tab-record"
            onClick={() => handleModeChange('record')}
          >
            {/* Microphone icon */}
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="23" />
              <line x1="8" y1="23" x2="16" y2="23" />
            </svg>
            Record
          </button>
          <button
            role="tab"
            type="button"
            className={`home-page__mode-tab ${inputMode === 'upload' ? 'home-page__mode-tab--active' : ''}`}
            aria-selected={inputMode === 'upload'}
            aria-controls="panel-upload"
            id="tab-upload"
            onClick={() => handleModeChange('upload')}
          >
            {/* upload icon */}
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            Upload
          </button>
        </div>

        {/* Submitting Status: Processing Indicator */}
        {pageState === 'submitting' && (
          <div
            className="home-page__processing"
            role="status"
            aria-live="polite"
          >
            <svg
              className="home-page__spinner"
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
            <p className="home-page__processing-text">
              Analyzing your voice...
            </p>
          </div>
        )}

        {/* Quality error status: Show list of issues + Re-recording suggestions */}
        {pageState === 'quality_error' && (
          <div
            className="home-page__quality-error"
            role="alert"
            aria-live="assertive"
          >
            <h2 className="home-page__error-title">
              Recording Quality Issue
            </h2>
            <ul className="home-page__issues-list">
              {qualityIssues.map((issue) => (
                <li key={issue} className="home-page__issue-item">
                  {issue}
                </li>
              ))}
            </ul>
            <button
              className="home-page__retry-button"
              onClick={handleRetry}
              type="button"
            >
              Try Again
            </button>
          </div>
        )}

        {/* General error status */}
        {pageState === 'error' && (
          <div className="home-page__error" role="alert" aria-live="assertive">
            <h2 className="home-page__error-title">Something went wrong</h2>
            <p className="home-page__error-message">{errorMessage}</p>
            <button
              className="home-page__retry-button"
              onClick={handleRetry}
              type="button"
            >
              Try Again
            </button>
          </div>
        )}

        {/* Idle state: Display recording or uploading components according to mode */}
        {(pageState === 'idle' || pageState === 'submitting') && inputMode === 'record' && (
          <div
            id="panel-record"
            role="tabpanel"
            aria-labelledby="tab-record"
          >
            <AudioRecorder
              onAnalysisComplete={handleAnalysisComplete}
              onQualityError={handleQualityError}
              onError={handleError}
            />
          </div>
        )}

        {(pageState === 'idle') && inputMode === 'upload' && (
          <div
            id="panel-upload"
            role="tabpanel"
            aria-labelledby="tab-upload"
          >
            <AudioUploader
              onUploadComplete={handleUploadComplete}
              onError={handleError}
            />
          </div>
        )}

        {/* Instructions for use */}
        {pageState === 'idle' && (
          <section className="home-page__instructions">
            <h2 className="home-page__instructions-title">How it works</h2>
            <ol className="home-page__steps">
              <li className="home-page__step">
                <span className="home-page__step-number">1</span>
                <span>Tap the record button and sing for 10-30 seconds</span>
              </li>
              <li className="home-page__step">
                <span className="home-page__step-number">2</span>
                <span>Our AI analyzes your vocal characteristics</span>
              </li>
              <li className="home-page__step">
                <span className="home-page__step-number">3</span>
                <span>Get personalized music recommendations</span>
              </li>
            </ol>
          </section>
        )}
      </main>

      <style>{homePageStyles}</style>
    </div>
  );
}

/**
 * Inline style string (using design tokens).
 * Use inline <style> way to inject, making sure to match design-tokens.css variables are consistent.
 */
const homePageStyles = `
  .home-page {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: var(--space-6);
    font-family: var(--font-family);
  }

  .home-page__hero {
    text-align: center;
    max-width: 600px;
    margin-bottom: var(--space-8);
    padding-top: var(--space-12);
  }

  .home-page__title {
    font-size: var(--font-size-3xl);
    font-weight: var(--font-weight-bold);
    color: var(--color-primary);
    margin: 0 0 var(--space-3) 0;
    line-height: var(--line-height-tight);
  }

  .home-page__subtitle {
    font-size: var(--font-size-lg);
    color: var(--color-text-secondary);
    line-height: var(--line-height-relaxed);
    margin: 0;
  }

  .home-page__content {
    width: 100%;
    max-width: 600px;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  /* Input mode switch Tab column */
  .home-page__mode-tabs {
    display: flex;
    width: 100%;
    max-width: 320px;
    background-color: var(--color-surface-alt);
    border-radius: var(--radius-md);
    padding: var(--space-1);
    margin-bottom: var(--space-6);
    gap: var(--space-1);
    margin-left: auto;
    margin-right: auto;
  }

  #panel-record,
  #panel-upload {
    width: 100%;
    display: flex;
    justify-content: center;
  }

  .home-page__mode-tab {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-4);
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--color-text-secondary);
    font-family: var(--font-family);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    cursor: pointer;
    transition:
      background-color var(--transition-fast),
      color var(--transition-fast),
      box-shadow var(--transition-fast);
  }

  .home-page__mode-tab:hover {
    color: var(--color-text-primary);
  }

  .home-page__mode-tab:focus-visible {
    outline: 3px solid var(--color-primary-light);
    outline-offset: 2px;
  }

  .home-page__mode-tab--active {
    background-color: var(--color-surface);
    color: var(--color-primary);
    box-shadow: var(--shadow-sm);
    font-weight: var(--font-weight-semibold);
  }

  /* Processing status */
  .home-page__processing {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-12) 0;
  }

  .home-page__spinner {
    width: 48px;
    height: 48px;
    color: var(--color-primary);
  }

  .home-page__processing-text {
    font-size: var(--font-size-lg);
    color: var(--color-text-secondary);
    margin: 0;
  }

  /* Errors and quality issues */
  .home-page__quality-error,
  .home-page__error {
    width: 100%;
    padding: var(--space-6);
    background-color: var(--color-surface);
    border: 1px solid var(--color-error-light);
    border-radius: var(--radius-lg);
    text-align: center;
    margin-bottom: var(--space-6);
  }

  .home-page__error-title {
    font-size: var(--font-size-xl);
    font-weight: var(--font-weight-semibold);
    color: var(--color-error);
    margin: 0 0 var(--space-4) 0;
  }

  .home-page__error-message {
    font-size: var(--font-size-md);
    color: var(--color-text-secondary);
    margin: 0 0 var(--space-6) 0;
  }

  .home-page__issues-list {
    list-style: none;
    padding: 0;
    margin: 0 0 var(--space-6) 0;
    text-align: left;
  }

  .home-page__issue-item {
    padding: var(--space-2) 0;
    color: var(--color-text-secondary);
    font-size: var(--font-size-sm);
    border-bottom: 1px solid var(--color-border);
  }

  .home-page__issue-item:last-child {
    border-bottom: none;
  }

  .home-page__retry-button {
    padding: var(--space-3) var(--space-8);
    background-color: var(--color-primary);
    color: var(--color-text-on-primary);
    border: none;
    border-radius: var(--radius-md);
    font-family: var(--font-family);
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-medium);
    cursor: pointer;
    transition: background-color var(--transition-fast);
  }

  .home-page__retry-button:hover {
    background-color: var(--color-primary-dark);
  }

  .home-page__retry-button:focus-visible {
    outline: 3px solid var(--color-primary-light);
    outline-offset: 2px;
  }

  /* Instructions for use */
  .home-page__instructions {
    width: 100%;
    margin-top: var(--space-8);
    padding-top: var(--space-6);
    border-top: 1px solid var(--color-border);
  }

  .home-page__instructions-title {
    font-size: var(--font-size-xl);
    font-weight: var(--font-weight-semibold);
    color: var(--color-text-primary);
    text-align: center;
    margin: 0 0 var(--space-6) 0;
  }

  .home-page__steps {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .home-page__step {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    font-size: var(--font-size-md);
    color: var(--color-text-secondary);
  }

  .home-page__step-number {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-full);
    background-color: var(--color-primary);
    color: var(--color-text-on-primary);
    font-weight: var(--font-weight-bold);
    font-size: var(--font-size-sm);
    flex-shrink: 0;
  }

  /* Responsive: Adaptation to small screen devices */
  @media (max-width: 360px) {
    .home-page {
      padding: var(--space-3);
    }

    .home-page__hero {
      padding-top: var(--space-6);
      margin-bottom: var(--space-4);
    }

    .home-page__title {
      font-size: var(--font-size-2xl);
    }

    .home-page__subtitle {
      font-size: var(--font-size-md);
    }

    .home-page__mode-tabs {
      max-width: 100%;
    }
  }

  /* Responsive: Desktop added Hero area spacing */
  @media (min-width: 768px) {
    .home-page__hero {
      padding-top: var(--space-12);
      margin-bottom: var(--space-12);
    }

    .home-page__title {
      font-size: 2.5rem;
    }

    .home-page__steps {
      flex-direction: row;
      justify-content: center;
    }

    .home-page__step {
      flex-direction: column;
      text-align: center;
      max-width: 160px;
    }
  }
`;

export default HomePage;
