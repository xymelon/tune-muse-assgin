/**
 * Recommendations - Music recommendation result display component
 *
 * Render the list of recommendations returned by the backend as a responsive grid of cards.
 * Each card contains: genre title, rhythm range, singing difficulty (star rating),
 * Emotion matching instructions, matching explanations, confidence labels, reference tracks (collapsible).
 *
 * card button rank Sorting, supports responsive layout:
 * - Mobile: single column
 * - Desktop (>= 768px): two-column grid
 */

import { useState } from 'react';
import type { Recommendation } from '../../types/index.ts';
import './Recommendations.css';

/**
 * Recommendations The component's property interface.
 */
interface RecommendationsProps {
  /** according to rank Sorted recommendation list */
  recommendations: Recommendation[];
}

/**
 * Recommended list container component.
 * Display an empty status prompt when the list is empty, otherwise render a grid of recommended cards.
 *
 * @example
 * ```tsx
 * <Recommendations recommendations={analyzeResponse.recommendations} />
 * ```
 */
export default function Recommendations({ recommendations }: RecommendationsProps) {
  // Show placeholder prompt when list is empty
  if (recommendations.length === 0) {
    return (
      <div className="recommendations-empty" role="status">
        No recommendations available.
      </div>
    );
  }

  // according to rank Render card grid after sorting
  const sorted = [...recommendations].sort((a, b) => a.rank - b.rank);

  return (
    <div className="recommendations" role="list" aria-label="Music recommendations">
      {sorted.map((rec) => (
        <RecommendationCard key={rec.rank} recommendation={rec} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Confidence label mapping - Define copywriting and style class names corresponding to each matching level
// ---------------------------------------------------------------------------

/** Confidence level to display label and CSS Class name mapping */
const BADGE_MAP: Record<
  Recommendation['confidence'],
  { label: string; className: string }
> = {
  high: { label: 'High Match', className: 'badge-high' },
  medium: { label: 'Good Match', className: 'badge-medium' },
  exploratory: { label: 'Worth Exploring', className: 'badge-exploratory' },
};

// ---------------------------------------------------------------------------
// RecommendationCard - Single recommendation card
// ---------------------------------------------------------------------------

/**
 * A single recommendation card component.
 * Showcasing genre, tempo, difficulty, mood, matching instructions and reference tracks.
 */
function RecommendationCard({ recommendation }: { recommendation: Recommendation }) {
  const badge = BADGE_MAP[recommendation.confidence];

  // Singing difficulty star display: solid star + hollow star, total 5 grain
  const filledStars = Math.min(Math.max(recommendation.vocal_difficulty, 1), 5);
  const stars = '\u2605'.repeat(filledStars) + '\u2606'.repeat(5 - filledStars);

  // Reference track collapsed status
  const [songsOpen, setSongsOpen] = useState(false);

  return (
    <article className="recommendation-card" role="listitem" aria-label={`Recommendation #${recommendation.rank}`}>
      {/* Card header: genre title + Confidence label */}
      <div className="card-header">
        <h3 className="card-genre">
          {recommendation.genre}
          {recommendation.sub_style ? ` \u2013 ${recommendation.sub_style}` : ''}
        </h3>
        <span className={`confidence-badge ${badge.className}`} aria-label={`Confidence: ${badge.label}`}>
          {badge.label}
        </span>
      </div>

      {/* Card body: meta information + text description + Reference tracks */}
      <div className="card-body">
        {/* Rhythm range and difficulty */}
        <div className="card-meta">
          <span className="meta-item" aria-label={`Tempo: ${recommendation.tempo_range.low} to ${recommendation.tempo_range.high} BPM`}>
            <span className="meta-icon" aria-hidden="true">&#127925;</span>
            {recommendation.tempo_range.low}&ndash;{recommendation.tempo_range.high} BPM
          </span>
          <span className="meta-item" aria-label={`Vocal difficulty: ${recommendation.vocal_difficulty} out of 5`}>
            <span className="difficulty-stars">{stars}</span>
          </span>
        </div>

        {/* emotion matching */}
        <p className="mood-alignment">{recommendation.mood_alignment}</p>

        {/* Match reason */}
        <p className="match-explanation">{recommendation.match_explanation}</p>

        {/* Reference track list (collapsible) */}
        {recommendation.reference_songs.length > 0 && (
          <div className="reference-songs">
            <button
              type="button"
              className="reference-songs__toggle"
              aria-expanded={songsOpen}
              onClick={() => setSongsOpen((prev) => !prev)}
            >
              Reference Songs ({recommendation.reference_songs.length})
              <span className={`toggle-arrow ${songsOpen ? 'toggle-arrow--open' : ''}`} aria-hidden="true">
                &#9662;
              </span>
            </button>
            {songsOpen && (
              <ul className="reference-songs__list">
                {recommendation.reference_songs.map((song, i) => (
                  <li key={i} className="reference-songs__item">{song}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
