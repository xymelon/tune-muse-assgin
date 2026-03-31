/**
 * Analyze history pages.
 *
 * Displays the user's historical analysis session list, supporting paged loading and selection comparison.
 * Requires user login.
 *
 * Function:
 * - from GET /api/v1/sessions Get session list
 * - Display each session as a card: date, source icon, vocal portrait summary, number of recommendations
 * - Paging loading (Load More button)
 * - choose 2 sessions to compare (check box + Compare button)
 * - Prompt to log in when not logged in/register
 * - Mobile responsive layout
 */

import { useState, useEffect, useCallback, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { getSessionHistory } from '../services/api.ts';
import { AuthContext } from '../App.tsx';
import Skeleton from '../components/common/Skeleton.tsx';
import type { SessionSummary } from '../types/index.ts';

/** Number of sessions loaded per page */
const PAGE_SIZE = 10;

/**
 * format ISO Date strings are displayed in a user-friendly format.
 *
 * @param isoDate - ISO 8601 Format date string
 * @returns A localized datetime string, such as "Mar 15, 2026, 3:20 PM"
 */
function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Format the audio duration as a readable string.
 *
 * @param seconds - Duration (seconds)
 * @returns The duration after formatting, such as "0:30" or "1:05"
 */
function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function HistoryPage() {
  const navigate = useNavigate();
  const { isLoggedIn } = useContext(AuthContext);

  /** Loaded session list */
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  /** Total number of sessions (from backend pagination information) */
  const [total, setTotal] = useState(0);
  /** Current loading offset */
  const [offset, setOffset] = useState(0);
  /** Is loading */
  const [loading, setLoading] = useState(false);
  /** error message */
  const [error, setError] = useState('');
  /** Conversations selected for comparison ID collection (up to 2 indivual) */
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  /**
   * Load session list.
   * Clear the list when loading for the first time; append to the existing list when loading more.
   *
   * @param currentOffset - offset of current request
   * @param isLoadMore - Is it"load more"operate
   */
  const fetchSessions = useCallback(
    async (currentOffset: number, isLoadMore: boolean) => {
      setLoading(true);
      setError('');

      try {
        const response = await getSessionHistory(PAGE_SIZE, currentOffset);
        if (isLoadMore) {
          setSessions((prev) => [...prev, ...response.sessions]);
        } else {
          setSessions(response.sessions);
        }
        setTotal(response.total);
        setOffset(currentOffset + response.sessions.length);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to load session history.';
        setError(message);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // First load (only if logged in)
  useEffect(() => {
    if (isLoggedIn) {
      void fetchSessions(0, false);
    }
  }, [isLoggedIn, fetchSessions]);

  /** Load more button click */
  const handleLoadMore = useCallback(() => {
    void fetchSessions(offset, true);
  }, [offset, fetchSessions]);

  /**
   * Toggles the selected state of a single session.
   * Maximum allowed selections 2 sessions (for comparison functionality).
   */
  const handleToggleSelect = useCallback((sessionId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(sessionId)) {
        next.delete(sessionId);
      } else if (next.size < 2) {
        next.add(sessionId);
      }
      return next;
    });
  }, []);

  /** Jump to the comparison page and pass the two selected sessions ID */
  const handleCompare = useCallback(() => {
    const ids = Array.from(selectedIds);
    if (ids.length === 2) {
      navigate('/compare', {
        state: { sessionIdA: ids[0], sessionIdB: ids[1] },
      });
    }
  }, [selectedIds, navigate]);

  /** Are there more sessions to load? */
  const hasMore = sessions.length < total;

  // -----------------------------------------------------------------------
  // Not logged in status: Prompt user to log in
  // -----------------------------------------------------------------------
  if (!isLoggedIn) {
    return (
      <div className="history-page">
        <div className="history-page__empty" role="status">
          <svg
            className="history-page__empty-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <h2 className="history-page__empty-title">Sign in to view history</h2>
          <p className="history-page__empty-description">
            Log in or create an account to save and review your vocal analysis
            sessions.
          </p>
        </div>
        <style>{historyPageStyles}</style>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Logged in status: display session list
  // -----------------------------------------------------------------------
  return (
    <div className="history-page">
      <header className="history-page__header">
        <h1 className="history-page__title">Analysis History</h1>
        <p className="history-page__subtitle">
          Review your past vocal analyses and compare results
        </p>
      </header>

      {/* Compare action bar: checked 2 Activate in one hour Compare button */}
      <div className="history-page__toolbar">
        <span className="history-page__select-hint">
          {selectedIds.size === 0
            ? 'Select 2 sessions to compare'
            : `${selectedIds.size} of 2 selected`}
        </span>
        <button
          className="history-page__compare-button"
          disabled={selectedIds.size !== 2}
          onClick={handleCompare}
          type="button"
        >
          Compare
        </button>
      </div>

      {/* error message */}
      {error && (
        <div className="history-page__error" role="alert">
          {error}
        </div>
      )}

      {/* conversation card list */}
      {sessions.length > 0 ? (
        <div className="history-page__list" role="list">
          {sessions.map((session) => (
            <div
              key={session.id}
              className={`history-page__card ${
                selectedIds.has(session.id) ? 'history-page__card--selected' : ''
              }`}
              role="listitem"
            >
              {/* Check the checkbox */}
              <label className="history-page__checkbox-label">
                <input
                  type="checkbox"
                  className="history-page__checkbox"
                  checked={selectedIds.has(session.id)}
                  onChange={() => handleToggleSelect(session.id)}
                  disabled={
                    !selectedIds.has(session.id) && selectedIds.size >= 2
                  }
                  aria-label={`Select session from ${formatDate(session.created_at)}`}
                />
              </label>

              {/* Card body content */}
              <div className="history-page__card-body">
                {/* Top row: Source icon + date + duration */}
                <div className="history-page__card-header">
                  {/* Source type icon */}
                  {session.source_type === 'recording' ? (
                    <svg
                      className="history-page__source-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-label="Recorded"
                    >
                      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                      <line x1="12" y1="19" x2="12" y2="23" />
                      <line x1="8" y1="23" x2="16" y2="23" />
                    </svg>
                  ) : (
                    <svg
                      className="history-page__source-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-label="Uploaded"
                    >
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>
                  )}

                  <div className="history-page__meta">
                    <span className="history-page__date">
                      {formatDate(session.created_at)}
                    </span>
                    <span className="history-page__duration">
                      {formatDuration(session.audio_duration_sec)}
                    </span>
                  </div>
                </div>

                {/* Vocal portrait summary: range, mood, timbre */}
                <div className="history-page__summary">
                  <div className="history-page__tag-row">
                    <span className="history-page__tag history-page__tag--pitch">
                      {session.vocal_profile_summary.pitch_range}
                    </span>
                    <span className="history-page__tag history-page__tag--mood">
                      {session.vocal_profile_summary.mood_label}
                    </span>
                    <span className="history-page__tag history-page__tag--timbre">
                      {session.vocal_profile_summary.timbre_label}
                    </span>
                  </div>
                </div>

                {/* Recommended quantity */}
                <div className="history-page__card-footer">
                  <span className="history-page__rec-count">
                    {session.recommendation_count} recommendation
                    {session.recommendation_count !== 1 ? 's' : ''}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        !loading && (
          <div className="history-page__empty" role="status">
            <p className="history-page__empty-title">No sessions yet</p>
            <p className="history-page__empty-description">
              Record or upload audio on the home page to start your first
              analysis.
            </p>
          </div>
        )
      )}

      {/* load more button */}
      {hasMore && (
        <div className="history-page__load-more">
          <button
            className="history-page__load-more-button"
            onClick={handleLoadMore}
            disabled={loading}
            type="button"
          >
            {loading ? 'Loading...' : 'Load More'}
          </button>
        </div>
      )}

      {/* Loading the skeleton screen for the first time */}
      {loading && sessions.length === 0 && (
        <div className="history-page__list" role="status" aria-live="polite" aria-label="Loading sessions">
          {[1, 2, 3].map((i) => (
            <div key={i} className="history-page__card">
              <div className="history-page__checkbox-label">
                <Skeleton width="18px" height="18px" borderRadius="4px" />
              </div>
              <div className="history-page__card-body">
                <div className="history-page__card-header">
                  <Skeleton width="20px" height="20px" borderRadius="4px" />
                  <div className="history-page__meta">
                    <Skeleton width="140px" height="14px" borderRadius="4px" />
                    <Skeleton width="40px" height="12px" borderRadius="4px" />
                  </div>
                </div>
                <div className="history-page__tag-row">
                  <Skeleton width="60px" height="22px" borderRadius="4px" />
                  <Skeleton width="70px" height="22px" borderRadius="4px" />
                  <Skeleton width="55px" height="22px" borderRadius="4px" />
                </div>
                <Skeleton width="120px" height="12px" borderRadius="4px" />
              </div>
            </div>
          ))}
        </div>
      )}

      <style>{historyPageStyles}</style>
    </div>
  );
}

/**
 * HistoryPage Inline styles (using design tokens).
 */
const historyPageStyles = `
  .history-page {
    min-height: 80vh;
    padding: var(--space-6);
    font-family: var(--font-family);
    max-width: 800px;
    margin: 0 auto;
  }

  .history-page__header {
    text-align: center;
    margin-bottom: var(--space-6);
  }

  .history-page__title {
    font-size: var(--font-size-2xl);
    font-weight: var(--font-weight-bold);
    color: var(--color-text-primary);
    margin: 0 0 var(--space-2) 0;
  }

  .history-page__subtitle {
    font-size: var(--font-size-md);
    color: var(--color-text-secondary);
    margin: 0;
  }

  /* Compare action bar */
  .history-page__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-3) var(--space-4);
    background-color: var(--color-surface-alt);
    border-radius: var(--radius-md);
    margin-bottom: var(--space-4);
  }

  .history-page__select-hint {
    font-size: var(--font-size-sm);
    color: var(--color-text-secondary);
  }

  .history-page__compare-button {
    padding: var(--space-2) var(--space-5);
    background-color: var(--color-primary);
    color: var(--color-text-on-primary);
    border: none;
    border-radius: var(--radius-md);
    font-family: var(--font-family);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-semibold);
    cursor: pointer;
    transition: background-color var(--transition-fast), opacity var(--transition-fast);
  }

  .history-page__compare-button:hover:not(:disabled) {
    background-color: var(--color-primary-dark);
  }

  .history-page__compare-button:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .history-page__compare-button:focus-visible {
    outline: 3px solid var(--color-primary-light);
    outline-offset: 2px;
  }

  /* conversation card list */
  .history-page__list {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .history-page__card {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    padding: var(--space-4);
    background-color: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
  }

  .history-page__card:hover {
    box-shadow: var(--shadow-sm);
  }

  .history-page__card--selected {
    border-color: var(--color-primary);
    box-shadow: 0 0 0 2px rgba(108, 92, 231, 0.15);
  }

  /* tick box */
  .history-page__checkbox-label {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    padding-top: var(--space-1);
  }

  .history-page__checkbox {
    width: 18px;
    height: 18px;
    cursor: pointer;
    accent-color: var(--color-primary);
  }

  .history-page__checkbox:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }

  /* card body */
  .history-page__card-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .history-page__card-header {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .history-page__source-icon {
    width: 20px;
    height: 20px;
    color: var(--color-primary);
    flex-shrink: 0;
  }

  .history-page__meta {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex-wrap: wrap;
  }

  .history-page__date {
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    color: var(--color-text-primary);
  }

  .history-page__duration {
    font-size: var(--font-size-xs);
    color: var(--color-text-light);
  }

  /* Vocal Portrait Summary Tags */
  .history-page__summary {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .history-page__tag-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .history-page__tag {
    display: inline-block;
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-sm);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-medium);
  }

  .history-page__tag--pitch {
    background-color: rgba(108, 92, 231, 0.1);
    color: var(--color-primary-dark);
  }

  .history-page__tag--mood {
    background-color: rgba(0, 206, 201, 0.1);
    color: #00918e;
  }

  .history-page__tag--timbre {
    background-color: rgba(162, 155, 254, 0.15);
    color: var(--color-primary);
  }

  .history-page__card-footer {
    font-size: var(--font-size-xs);
    color: var(--color-text-light);
  }

  .history-page__rec-count {
    font-weight: var(--font-weight-medium);
  }

  /* load more */
  .history-page__load-more {
    display: flex;
    justify-content: center;
    margin-top: var(--space-6);
  }

  .history-page__load-more-button {
    padding: var(--space-3) var(--space-8);
    background-color: var(--color-surface);
    color: var(--color-text-secondary);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-family: var(--font-family);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    cursor: pointer;
    transition: background-color var(--transition-fast), border-color var(--transition-fast);
  }

  .history-page__load-more-button:hover:not(:disabled) {
    background-color: var(--color-surface-alt);
    border-color: var(--color-primary-light);
  }

  .history-page__load-more-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .history-page__load-more-button:focus-visible {
    outline: 3px solid var(--color-primary-light);
    outline-offset: 2px;
  }

  /* Empty state & loading */
  .history-page__empty {
    text-align: center;
    padding: var(--space-12) var(--space-4);
  }

  .history-page__empty-icon {
    width: 48px;
    height: 48px;
    color: var(--color-text-light);
    margin-bottom: var(--space-4);
  }

  .history-page__empty-title {
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-semibold);
    color: var(--color-text-primary);
    margin: 0 0 var(--space-2) 0;
  }

  .history-page__empty-description {
    font-size: var(--font-size-sm);
    color: var(--color-text-secondary);
    margin: 0;
  }

  .history-page__loading {
    text-align: center;
    padding: var(--space-8);
    font-size: var(--font-size-md);
    color: var(--color-text-secondary);
  }

  .history-page__error {
    padding: var(--space-4);
    background-color: rgba(255, 107, 107, 0.1);
    border: 1px solid var(--color-error-light);
    border-radius: var(--radius-md);
    color: var(--color-error);
    font-size: var(--font-size-sm);
    text-align: center;
    margin-bottom: var(--space-4);
  }

  /* Responsive */
  @media (max-width: 480px) {
    .history-page {
      padding: var(--space-3);
    }

    .history-page__toolbar {
      flex-direction: column;
      gap: var(--space-2);
      align-items: stretch;
      text-align: center;
    }

    .history-page__card {
      padding: var(--space-3);
    }
  }
`;

export default HistoryPage;
