/**
 * Analysis results page - Showcasing vocal portraits and music recommendations.
 *
 * Data source priority:
 * 1. routing state(from HomePage carried when jumping AnalyzeResponse)
 * 2. sessionStorage Cache (restored on page refresh)
 * 3. Redirect back to homepage when data is missing
 *
 * Page structure:
 * - VocalProfile Component displays five-dimensional vocal portrait
 * - Recommendations Component display recommendation card grid
 * - "re-record"button
 */

import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import VocalProfile from '../components/VocalProfile/VocalProfile.tsx';
import Recommendations from '../components/Recommendations/Recommendations.tsx';
import Skeleton from '../components/common/Skeleton.tsx';
import type { AnalyzeResponse } from '../types/index.ts';

/** sessionStorage Cache key name */
const SESSION_STORAGE_KEY = 'tunemuse_last_analysis';

/**
 * routing state The expected data structure.
 * HomePage pass navigate of state Parameters are passed to analyze the results.
 */
interface LocationState {
  analyzeResponse?: AnalyzeResponse;
}

function AnalysisPage() {
  const location = useLocation();
  const navigate = useNavigate();

  // Try to route from state Get analysis data
  const routeState = location.state as LocationState | null;
  let analyzeResponse = routeState?.analyzeResponse ?? null;

  // Fallback: from sessionStorage recover
  if (!analyzeResponse) {
    try {
      const cached = sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (cached) {
        analyzeResponse = JSON.parse(cached) as AnalyzeResponse;
      }
    } catch {
      // sessionStorage Ignore when parsing fails
    }
  }

  // Cache analysis data to sessionStorage(Recoverable when the page is refreshed)
  useEffect(() => {
    if (analyzeResponse) {
      sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify(analyzeResponse),
      );
    }
  }, [analyzeResponse]);

  // Missing data: redirect back to homepage
  useEffect(() => {
    if (!analyzeResponse) {
      navigate('/', { replace: true });
    }
  }, [analyzeResponse, navigate]);

  // Show skeleton screen when data is not ready (redirect will be done after useEffect execution)
  if (!analyzeResponse) {
    return (
      <div className="analysis-page">
        <header className="analysis-page__header">
          <Skeleton width="260px" height="32px" borderRadius="var(--radius-md)" />
          <Skeleton width="300px" height="18px" borderRadius="4px" />
        </header>
        <main className="analysis-page__content" aria-label="Loading analysis results">
          {/* vocal portrait skeleton */}
          <section className="analysis-page__profile-section" aria-hidden="true">
            <Skeleton width="100%" height="40px" borderRadius="var(--radius-md)" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 'var(--space-4)', marginTop: 'var(--space-4)' }}>
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} width="100%" height="180px" borderRadius="var(--radius-lg)" />
              ))}
            </div>
          </section>
          {/* Recommended area skeleton */}
          <section className="analysis-page__recommendations" aria-hidden="true">
            <Skeleton width="200px" height="24px" borderRadius="4px" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 'var(--space-6)', marginTop: 'var(--space-5)' }}>
              {[1, 2].map((i) => (
                <Skeleton key={i} width="100%" height="200px" borderRadius="var(--radius-lg)" />
              ))}
            </div>
          </section>
        </main>
        <style>{analysisPageStyles}</style>
      </div>
    );
  }

  /**
   * deal with"re-record"Button click.
   */
  const handleRecordAgain = () => {
    navigate('/');
  };

  return (
    <div className="analysis-page">
      <header className="analysis-page__header">
        <h1 className="analysis-page__title">Your Vocal Profile</h1>
        <p className="analysis-page__subtitle">
          Here is a detailed breakdown of your vocal characteristics
        </p>
      </header>

      <main className="analysis-page__content">
        {/* vocal portrait */}
        <section className="analysis-page__profile-section">
          <VocalProfile profile={analyzeResponse.vocal_profile} />
        </section>

        {/* Recommended results area */}
        <section
          id="recommendations"
          className="analysis-page__recommendations"
          aria-label="Music Recommendations"
        >
          <h2 className="analysis-page__section-title">
            Song Directions For You
            {analyzeResponse.recommendations.length > 0 && (
              <span className="analysis-page__count-badge">
                {analyzeResponse.recommendations.length}
              </span>
            )}
          </h2>
          <Recommendations recommendations={analyzeResponse.recommendations} />
        </section>

        {/* Action button */}
        <div className="analysis-page__actions">
          <button
            className="analysis-page__record-again"
            onClick={handleRecordAgain}
            type="button"
          >
            Record Again
          </button>
        </div>
      </main>

      <style>{analysisPageStyles}</style>
    </div>
  );
}

/**
 * Inline style string (using design tokens).
 */
const analysisPageStyles = `
  .analysis-page {
    min-height: 100vh;
    padding: var(--space-6);
    font-family: var(--font-family);
    scroll-behavior: smooth;
  }

  .analysis-page__header {
    text-align: center;
    max-width: 600px;
    margin: 0 auto var(--space-8) auto;
    padding-top: var(--space-8);
  }

  .analysis-page__title {
    font-size: var(--font-size-3xl);
    font-weight: var(--font-weight-bold);
    color: var(--color-text-primary);
    margin: 0 0 var(--space-2) 0;
    line-height: var(--line-height-tight);
  }

  .analysis-page__subtitle {
    font-size: var(--font-size-lg);
    color: var(--color-text-secondary);
    margin: 0;
  }

  .analysis-page__content {
    max-width: 960px;
    margin: 0 auto;
  }

  .analysis-page__profile-section {
    margin-bottom: var(--space-8);
  }

  /* Recommended area */
  .analysis-page__recommendations {
    padding: var(--space-6) 0;
    margin-bottom: var(--space-8);
    scroll-margin-top: var(--space-6);
  }

  .analysis-page__section-title {
    font-size: var(--font-size-xl);
    font-weight: var(--font-weight-semibold);
    color: var(--color-text-primary);
    margin: 0 0 var(--space-5) 0;
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .analysis-page__count-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 24px;
    padding: 0 var(--space-2);
    border-radius: var(--radius-full);
    background-color: var(--color-primary);
    color: var(--color-text-on-primary);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-bold);
  }

  /* Operation button area */
  .analysis-page__actions {
    display: flex;
    justify-content: center;
    padding-bottom: var(--space-12);
  }

  .analysis-page__record-again {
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
    box-shadow: var(--shadow-sm);
  }

  .analysis-page__record-again:hover {
    background-color: var(--color-primary-dark);
    box-shadow: var(--shadow-md);
  }

  .analysis-page__record-again:focus-visible {
    outline: 3px solid var(--color-primary-light);
    outline-offset: 2px;
  }

  /* Responsive */
  @media (max-width: 480px) {
    .analysis-page {
      padding: var(--space-3);
    }

    .analysis-page__header {
      padding-top: var(--space-4);
      margin-bottom: var(--space-4);
    }

    .analysis-page__title {
      font-size: var(--font-size-2xl);
    }

    .analysis-page__subtitle {
      font-size: var(--font-size-md);
    }
  }

  @media (min-width: 768px) {
    .analysis-page {
      padding: var(--space-8);
    }

    .analysis-page__header {
      padding-top: var(--space-12);
    }

    .analysis-page__title {
      font-size: 2.5rem;
    }
  }
`;

export default AnalysisPage;
