/**
 * Analyze and compare pages.
 *
 * Shows a comparison of vocal portraits from two analysis sessions, highlighting changes and progressions.
 *
 * Function:
 * - from route state Get two sessions ID, request details separately
 * - Key metrics showing two vocal portraits side by side
 * - Change Indicator: Arrow Up/Down + Difference
 * - Color coding: green=boost, yellow=change, gray=same
 * - Show recommendation differences
 * - Responsive: mobile stacking, desktop side by side
 */

import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getSessionDetail } from '../services/api.ts';
import Skeleton from '../components/common/Skeleton.tsx';
import type { SessionDetail, VocalProfile } from '../types/index.ts';

/**
 * routing state The expected data structure.
 * HistoryPage pass navigate of state Pass two sessions ID.
 */
interface CompareLocationState {
  sessionIdA?: string;
  sessionIdB?: string;
}

/**
 * Count two 0~1 The difference between numeric values, returned formatted delta string.
 *
 * @param a - session A value
 * @param b - session B value
 * @returns A signed percent string, such as "+12%" or "-5%"
 */
function formatDelta(a: number, b: number): string {
  const diff = Math.round((b - a) * 100);
  if (diff > 0) return `+${diff}%`;
  if (diff < 0) return `${diff}%`;
  return '0%';
}

/**
 * Return according to the difference direction CSS Class name suffix used for color coding.
 *
 * @param a - session A value
 * @param b - session B value
 * @returns "positive"(green),"negative"(yellow) or "neutral"(grey)
 */
function deltaClass(a: number, b: number): string {
  const diff = b - a;
  if (Math.abs(diff) < 0.01) return 'neutral';
  return diff > 0 ? 'positive' : 'negative';
}

/**
 * Will 0~1 Numeric values ​​are formatted as percent strings.
 */
function toPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/**
 * format ISO The date is a short date.
 */
function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function ComparePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as CompareLocationState | null;

  const [sessionA, setSessionA] = useState<SessionDetail | null>(null);
  const [sessionB, setSessionB] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // No incoming session ID redirect back to the history page
  useEffect(() => {
    if (!state?.sessionIdA || !state?.sessionIdB) {
      navigate('/history', { replace: true });
    }
  }, [state, navigate]);

  // Load details of two sessions in parallel
  useEffect(() => {
    if (!state?.sessionIdA || !state?.sessionIdB) return;

    const fetchBoth = async () => {
      setLoading(true);
      setError('');

      try {
        const [a, b] = await Promise.all([
          getSessionDetail(state.sessionIdA!),
          getSessionDetail(state.sessionIdB!),
        ]);
        setSessionA(a);
        setSessionB(b);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to load session details.';
        setError(message);
      } finally {
        setLoading(false);
      }
    };

    void fetchBoth();
  }, [state?.sessionIdA, state?.sessionIdB]);

  // Loading status: skeleton screen
  if (loading) {
    return (
      <div className="compare-page">
        <header className="compare-page__header">
          <Skeleton width="200px" height="28px" borderRadius="var(--radius-md)" />
          <Skeleton width="120px" height="36px" borderRadius="var(--radius-md)" />
        </header>

        {/* Date row skeleton */}
        <div className="compare-page__date-row" aria-hidden="true">
          <div className="compare-page__date-col">
            <Skeleton width="70px" height="12px" borderRadius="4px" />
            <Skeleton width="100px" height="14px" borderRadius="4px" />
          </div>
          <div className="compare-page__date-col">
            <Skeleton width="70px" height="12px" borderRadius="4px" />
            <Skeleton width="100px" height="14px" borderRadius="4px" />
          </div>
        </div>

        {/* Compare area skeleton */}
        <div className="compare-page__sections" role="status" aria-live="polite" aria-label="Loading comparison">
          {[1, 2, 3].map((i) => (
            <div key={i} className="compare-page__section">
              <Skeleton width="100px" height="18px" borderRadius="4px" />
              <div style={{ marginTop: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                <Skeleton width="100%" height="14px" borderRadius="4px" />
                <Skeleton width="100%" height="14px" borderRadius="4px" />
                <Skeleton width="80%" height="14px" borderRadius="4px" />
              </div>
            </div>
          ))}
        </div>

        <style>{comparePageStyles}</style>
      </div>
    );
  }

  // error status
  if (error) {
    return (
      <div className="compare-page">
        <div className="compare-page__error" role="alert">
          {error}
        </div>
        <button
          className="compare-page__back-button"
          onClick={() => navigate('/history')}
          type="button"
        >
          Back to History
        </button>
        <style>{comparePageStyles}</style>
      </div>
    );
  }

  // Data is incomplete
  if (!sessionA || !sessionB) {
    return null;
  }

  const profileA: VocalProfile = sessionA.vocal_profile;
  const profileB: VocalProfile = sessionB.vocal_profile;

  return (
    <div className="compare-page">
      <header className="compare-page__header">
        <h1 className="compare-page__title">Compare Sessions</h1>
        <button
          className="compare-page__back-button"
          onClick={() => navigate('/history')}
          type="button"
        >
          Back to History
        </button>
      </header>

      {/* Session date header row */}
      <div className="compare-page__date-row">
        <div className="compare-page__date-col">
          <span className="compare-page__date-label">Session A</span>
          <span className="compare-page__date-value">
            {formatDate(sessionA.created_at)}
          </span>
        </div>
        <div className="compare-page__date-col">
          <span className="compare-page__date-label">Session B</span>
          <span className="compare-page__date-value">
            {formatDate(sessionB.created_at)}
          </span>
        </div>
      </div>

      {/* Compare card areas */}
      <div className="compare-page__sections">

        {/* ---- pitch contrast ---- */}
        <section className="compare-page__section" aria-label="Pitch comparison">
          <h2 className="compare-page__section-title">Pitch</h2>
          <div className="compare-page__grid">
            <CompareRow
              label="Range"
              valueA={`${profileA.pitch.range_low} - ${profileA.pitch.range_high}`}
              valueB={`${profileB.pitch.range_low} - ${profileB.pitch.range_high}`}
            />
            <CompareRow
              label="Comfort Zone"
              valueA={profileA.pitch.comfortable_zone}
              valueB={profileB.pitch.comfortable_zone}
            />
            <CompareMetricRow
              label="Stability"
              numA={profileA.pitch.stability}
              numB={profileB.pitch.stability}
            />
          </div>
        </section>

        {/* ---- rhythm contrast ---- */}
        <section className="compare-page__section" aria-label="Rhythm comparison">
          <h2 className="compare-page__section-title">Rhythm</h2>
          <div className="compare-page__grid">
            <CompareRow
              label="Tempo"
              valueA={profileA.rhythm.tempo_bpm !== null ? `${profileA.rhythm.tempo_bpm} BPM` : 'N/A'}
              valueB={profileB.rhythm.tempo_bpm !== null ? `${profileB.rhythm.tempo_bpm} BPM` : 'N/A'}
            />
            <CompareMetricRow
              label="Regularity"
              numA={profileA.rhythm.regularity}
              numB={profileB.rhythm.regularity}
            />
          </div>
        </section>

        {/* ---- emotional contrast ---- */}
        <section className="compare-page__section" aria-label="Mood comparison">
          <h2 className="compare-page__section-title">Mood</h2>
          <div className="compare-page__grid">
            <CompareRow
              label="Label"
              valueA={profileA.mood.label}
              valueB={profileB.mood.label}
            />
            <CompareMetricRow
              label="Energy"
              numA={profileA.mood.energy}
              numB={profileB.mood.energy}
            />
            <CompareMetricRow
              label="Tension"
              numA={profileA.mood.tension}
              numB={profileB.mood.tension}
            />
          </div>
        </section>

        {/* ---- timbre contrast ---- */}
        <section className="compare-page__section" aria-label="Timbre comparison">
          <h2 className="compare-page__section-title">Timbre</h2>
          <div className="compare-page__grid">
            <CompareRow
              label="Label"
              valueA={profileA.timbre.label}
              valueB={profileB.timbre.label}
            />
            <CompareMetricRow
              label="Warmth"
              numA={profileA.timbre.warmth}
              numB={profileB.timbre.warmth}
            />
            <CompareMetricRow
              label="Brightness"
              numA={profileA.timbre.brightness}
              numB={profileB.timbre.brightness}
            />
            <CompareMetricRow
              label="Breathiness"
              numA={profileA.timbre.breathiness}
              numB={profileB.timbre.breathiness}
            />
          </div>
        </section>

        {/* ---- Expressiveness comparison ---- */}
        <section className="compare-page__section" aria-label="Expression comparison">
          <h2 className="compare-page__section-title">Expression</h2>
          <div className="compare-page__grid">
            <CompareMetricRow
              label="Vibrato"
              numA={profileA.expression.vibrato}
              numB={profileB.expression.vibrato}
            />
            <CompareMetricRow
              label="Dynamic Range"
              numA={profileA.expression.dynamic_range}
              numB={profileB.expression.dynamic_range}
            />
            <CompareRow
              label="Articulation"
              valueA={profileA.expression.articulation}
              valueB={profileB.expression.articulation}
            />
          </div>
        </section>

        {/* ---- Confidence comparison ---- */}
        <section className="compare-page__section" aria-label="Confidence comparison">
          <h2 className="compare-page__section-title">Confidence</h2>
          <div className="compare-page__grid">
            <CompareMetricRow
              label="Overall"
              numA={profileA.confidence}
              numB={profileB.confidence}
            />
          </div>
        </section>

        {/* ---- Recommended comparison ---- */}
        <section className="compare-page__section" aria-label="Recommendations comparison">
          <h2 className="compare-page__section-title">Recommendations</h2>
          <div className="compare-page__rec-grid">
            <div className="compare-page__rec-col">
              {sessionA.recommendations.map((rec) => (
                <div className="compare-page__rec-item" key={rec.rank}>
                  <span className="compare-page__rec-rank">#{rec.rank}</span>
                  <span className="compare-page__rec-genre">{rec.genre}</span>
                  {rec.sub_style && (
                    <span className="compare-page__rec-substyle">
                      {rec.sub_style}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="compare-page__rec-col">
              {sessionB.recommendations.map((rec) => (
                <div className="compare-page__rec-item" key={rec.rank}>
                  <span className="compare-page__rec-rank">#{rec.rank}</span>
                  <span className="compare-page__rec-genre">{rec.genre}</span>
                  {rec.sub_style && (
                    <span className="compare-page__rec-substyle">
                      {rec.sub_style}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <style>{comparePageStyles}</style>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compare row subcomponent
// ---------------------------------------------------------------------------

/** text value comparison line Props */
interface CompareRowProps {
  /** Indicator label */
  label: string;
  /** session A value */
  valueA: string;
  /** session B value */
  valueB: string;
}

/**
 * Text value comparison line.
 * Display two string values ​​side by side, without simultaneous highlighting.
 */
function CompareRow({ label, valueA, valueB }: CompareRowProps) {
  const changed = valueA !== valueB;
  return (
    <div className="compare-page__row">
      <span className="compare-page__row-label">{label}</span>
      <span className="compare-page__row-value">{valueA}</span>
      <span
        className={`compare-page__row-value ${
          changed ? 'compare-page__row-value--changed' : ''
        }`}
      >
        {valueB}
      </span>
    </div>
  );
}

/** Numerical comparison row Props */
interface CompareMetricRowProps {
  /** Indicator label */
  label: string;
  /** session A value (0~1) */
  numA: number;
  /** session B value (0~1) */
  numB: number;
}

/**
 * Numeric comparison lines.
 * Display two percentage values + Difference indicator (arrow and delta).
 */
function CompareMetricRow({ label, numA, numB }: CompareMetricRowProps) {
  const cls = deltaClass(numA, numB);
  const delta = formatDelta(numA, numB);

  /** change direction arrow */
  const arrow = cls === 'positive' ? '\u2191' : cls === 'negative' ? '\u2193' : '\u2013';

  return (
    <div className="compare-page__row">
      <span className="compare-page__row-label">{label}</span>
      <span className="compare-page__row-value">{toPercent(numA)}</span>
      <span className="compare-page__row-value">{toPercent(numB)}</span>
      <span className={`compare-page__delta compare-page__delta--${cls}`}>
        {arrow} {delta}
      </span>
    </div>
  );
}

/**
 * ComparePage Inline styles (using design tokens).
 */
const comparePageStyles = `
  .compare-page {
    min-height: 80vh;
    padding: var(--space-6);
    font-family: var(--font-family);
    max-width: 900px;
    margin: 0 auto;
  }

  .compare-page__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-6);
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .compare-page__title {
    font-size: var(--font-size-2xl);
    font-weight: var(--font-weight-bold);
    color: var(--color-text-primary);
    margin: 0;
  }

  .compare-page__back-button {
    padding: var(--space-2) var(--space-5);
    background-color: var(--color-surface-alt);
    color: var(--color-text-secondary);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-family: var(--font-family);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    cursor: pointer;
    transition: background-color var(--transition-fast);
  }

  .compare-page__back-button:hover {
    background-color: var(--color-border);
  }

  .compare-page__back-button:focus-visible {
    outline: 3px solid var(--color-primary-light);
    outline-offset: 2px;
  }

  /* Date header row */
  .compare-page__date-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-4);
    margin-bottom: var(--space-6);
    padding: var(--space-4);
    background-color: var(--color-surface-alt);
    border-radius: var(--radius-md);
  }

  .compare-page__date-col {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    text-align: center;
  }

  .compare-page__date-label {
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-semibold);
    color: var(--color-text-light);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .compare-page__date-value {
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    color: var(--color-text-primary);
  }

  /* Contrast area */
  .compare-page__sections {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }

  .compare-page__section {
    padding: var(--space-4);
    background-color: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
  }

  .compare-page__section-title {
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-semibold);
    color: var(--color-primary);
    margin: 0 0 var(--space-4) 0;
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--color-border);
  }

  /* contrast grid */
  .compare-page__grid {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .compare-page__row {
    display: grid;
    grid-template-columns: 120px 1fr 1fr auto;
    gap: var(--space-3);
    align-items: center;
    font-size: var(--font-size-sm);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--color-surface-alt);
  }

  .compare-page__row:last-child {
    border-bottom: none;
  }

  .compare-page__row-label {
    color: var(--color-text-light);
    font-weight: var(--font-weight-medium);
  }

  .compare-page__row-value {
    color: var(--color-text-primary);
    font-weight: var(--font-weight-medium);
    text-align: center;
  }

  .compare-page__row-value--changed {
    color: var(--color-primary);
    font-weight: var(--font-weight-semibold);
  }

  /* Delta indicator */
  .compare-page__delta {
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-semibold);
    min-width: 60px;
    text-align: right;
  }

  .compare-page__delta--positive {
    color: var(--color-success);
  }

  .compare-page__delta--negative {
    color: var(--color-warning);
  }

  .compare-page__delta--neutral {
    color: var(--color-text-light);
  }

  /* Recommended comparison */
  .compare-page__rec-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-4);
  }

  .compare-page__rec-col {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .compare-page__rec-item {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    background-color: var(--color-surface-alt);
    border-radius: var(--radius-sm);
    font-size: var(--font-size-sm);
  }

  .compare-page__rec-rank {
    font-weight: var(--font-weight-bold);
    color: var(--color-primary);
    min-width: 24px;
  }

  .compare-page__rec-genre {
    font-weight: var(--font-weight-medium);
    color: var(--color-text-primary);
  }

  .compare-page__rec-substyle {
    font-size: var(--font-size-xs);
    color: var(--color-text-light);
  }

  /* Loading and error status */
  .compare-page__loading {
    text-align: center;
    padding: var(--space-12);
    font-size: var(--font-size-md);
    color: var(--color-text-secondary);
  }

  .compare-page__error {
    padding: var(--space-4);
    background-color: rgba(255, 107, 107, 0.1);
    border: 1px solid var(--color-error-light);
    border-radius: var(--radius-md);
    color: var(--color-error);
    font-size: var(--font-size-sm);
    text-align: center;
    margin-bottom: var(--space-4);
  }

  /* Responsive: mobile stack */
  @media (max-width: 640px) {
    .compare-page {
      padding: var(--space-3);
    }

    .compare-page__row {
      grid-template-columns: 1fr 1fr;
      gap: var(--space-2);
    }

    .compare-page__row-label {
      grid-column: 1 / -1;
      font-size: var(--font-size-xs);
    }

    .compare-page__delta {
      grid-column: 1 / -1;
      text-align: left;
    }

    .compare-page__date-row {
      grid-template-columns: 1fr;
    }

    .compare-page__rec-grid {
      grid-template-columns: 1fr;
    }
  }
`;

export default ComparePage;
