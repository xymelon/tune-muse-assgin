/**
 * VocalProfile Vocal portrait display component.
 *
 * The five vocal dimension analysis results are displayed in the form of a card grid:
 * 1. pitch(Pitch): Vocal range + Visual range bar
 * 2. Rhythm (Rhythm):BPM + regularity description
 * 3. mood(Mood): potency/energy/tension label + Emotion description
 * 4. timbre (Timbre): Warmth/brightness/breath measurement bar
 * 5. expressiveness (Expression):vibrato/dynamic range + Articulation style
 *
 * Responsive layout: mobile 1 List -> flat 2 List -> desktop 4 List
 *
 * @example
 * ```tsx
 * <VocalProfile profile={analyzeResponse.vocal_profile} />
 * ```
 */

import type { VocalProfile as VocalProfileType } from '../../types/index.ts';
import './VocalProfile.css';

/** VocalProfile component Props */
interface VocalProfileProps {
  /** Complete vocal portrait data returned by the backend */
  profile: VocalProfileType;
}

/* ---------------------------------------------------------------------------
 * Helper function: maps note names to approximate frequency positions (for range bar visualization)
 * The common range of the human voice is approximately C2(65Hz) ~ C6(1046Hz), mapped to 0~100%
 * ------------------------------------------------------------------------- */

/** note name to MIDI Numbered mapping table (supports common notes) */
const NOTE_TO_MIDI: Record<string, number> = {
  C2: 36, D2: 38, E2: 40, F2: 41, G2: 43, A2: 45, B2: 47,
  C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59,
  C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71,
  C5: 72, D5: 74, E5: 76, F5: 77, G5: 79, A5: 81, B5: 83,
  C6: 84, D6: 86, E6: 88, F6: 89, G6: 91, A6: 93, B6: 95,
};

/** MIDI Number range lower limit (C2) */
const MIDI_MIN = 36;
/** MIDI Number range upper limit (C6) */
const MIDI_MAX = 84;

/**
 * Convert note names to percent positions on the range bar.
 *
 * @param note - Note names, such as "A3","C#4"
 * @returns 0~100 percentage value of
 */
function noteToPercent(note: string): number {
  // Try to match after removing the sharps and flats
  const cleaned = note.replace('#', '').replace('b', '');
  const midi = NOTE_TO_MIDI[cleaned] ?? 60; // default C4
  // linearly mapped to 0~100%
  return Math.max(0, Math.min(100, ((midi - MIDI_MIN) / (MIDI_MAX - MIDI_MIN)) * 100));
}

/**
 * Will 0~1 Numeric values ​​are formatted as percent strings.
 *
 * @param value - 0.0 ~ 1.0 value
 * @returns Percent string, such as "78%"
 */
function toPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/**
 * VocalProfile Vocal portrait display component.
 */
function VocalProfile({ profile }: VocalProfileProps) {
  const { pitch, rhythm, mood, timbre, expression, confidence } = profile;

  // Calculate the starting and ending position percentage of the range bar
  const rangeLowPct = noteToPercent(pitch.range_low);
  const rangeHighPct = noteToPercent(pitch.range_high);

  return (
    <div className="vocal-profile" role="region" aria-label="Vocal Profile Analysis">
      {/* Overall confidence indicator */}
      <div className="vocal-profile__confidence" role="status">
        <span>Analysis Confidence</span>
        <div
          className="vocal-profile__confidence-bar"
          role="progressbar"
          aria-valuenow={Math.round(confidence * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Analysis confidence: ${toPercent(confidence)}`}
        >
          <div
            className="vocal-profile__confidence-fill"
            style={{ width: toPercent(confidence) }}
          />
        </div>
        <span className="vocal-profile__confidence-value">
          {toPercent(confidence)}
        </span>
      </div>

      {/* Five-dimensional card grid */}
      <div className="vocal-profile__grid">
        {/* ---------- 1. pitch cards ---------- */}
        <article className="vocal-profile__card" aria-label="Pitch Analysis">
          <div className="vocal-profile__card-header">
            <svg className="vocal-profile__card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M9 18V5l12-2v13" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </svg>
            <h3 className="vocal-profile__card-title">Pitch</h3>
          </div>
          <div className="vocal-profile__card-body">
            {/* vocal range */}
            <div className="vocal-profile__data-row">
              <span className="vocal-profile__data-label">Range</span>
              <span className="vocal-profile__data-value">
                {pitch.range_low} - {pitch.range_high}
              </span>
            </div>

            {/* Visual range bar */}
            <div>
              <div className="vocal-profile__range-bar" aria-hidden="true">
                <div
                  className="vocal-profile__range-fill"
                  style={{
                    left: `${rangeLowPct}%`,
                    width: `${Math.max(rangeHighPct - rangeLowPct, 2)}%`,
                  }}
                />
              </div>
              <div className="vocal-profile__range-labels">
                <span>C2</span>
                <span>C6</span>
              </div>
            </div>

            {/* Comfort zone and stability */}
            <div className="vocal-profile__data-row">
              <span className="vocal-profile__data-label">Comfort Zone</span>
              <span className="vocal-profile__data-value">
                {pitch.comfortable_zone}
              </span>
            </div>
            <div className="vocal-profile__data-row">
              <span className="vocal-profile__data-label">Stability</span>
              <span className="vocal-profile__data-value">
                {toPercent(pitch.stability)}
              </span>
            </div>

            <p className="vocal-profile__card-description">
              {pitch.description}
            </p>
          </div>
        </article>

        {/* ---------- 2. rhythm cards ---------- */}
        <article className="vocal-profile__card" aria-label="Rhythm Analysis">
          <div className="vocal-profile__card-header">
            <svg className="vocal-profile__card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <h3 className="vocal-profile__card-title">Rhythm</h3>
          </div>
          <div className="vocal-profile__card-body">
            <div className="vocal-profile__data-row">
              <span className="vocal-profile__data-label">Tempo</span>
              <span className="vocal-profile__data-value">
                {rhythm.tempo_bpm !== null ? `${rhythm.tempo_bpm} BPM` : 'N/A'}
              </span>
            </div>

            {/* rhythmic regularity scale */}
            <div className="vocal-profile__meter">
              <div className="vocal-profile__meter-header">
                <span className="vocal-profile__meter-label">Regularity</span>
                <span className="vocal-profile__meter-value">
                  {toPercent(rhythm.regularity)}
                </span>
              </div>
              <div
                className="vocal-profile__meter-track"
                role="progressbar"
                aria-valuenow={Math.round(rhythm.regularity * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Rhythm regularity: ${toPercent(rhythm.regularity)}`}
              >
                <div
                  className="vocal-profile__meter-fill"
                  style={{ width: toPercent(rhythm.regularity) }}
                />
              </div>
            </div>

            <p className="vocal-profile__card-description">
              {rhythm.description}
            </p>
          </div>
        </article>

        {/* ---------- 3. mood cards ---------- */}
        <article className="vocal-profile__card" aria-label="Mood Analysis">
          <div className="vocal-profile__card-header">
            <svg className="vocal-profile__card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M8 14s1.5 2 4 2 4-2 4-2" strokeLinecap="round" strokeLinejoin="round" />
              <line x1="9" y1="9" x2="9.01" y2="9" />
              <line x1="15" y1="9" x2="15.01" y2="9" />
            </svg>
            <h3 className="vocal-profile__card-title">Mood</h3>
          </div>
          <div className="vocal-profile__card-body">
            {/* Emotion tags */}
            <div>
              <span className="vocal-profile__mood-label">{mood.label}</span>
            </div>

            {/* potency scale */}
            <div className="vocal-profile__meter">
              <div className="vocal-profile__meter-header">
                <span className="vocal-profile__meter-label">Valence</span>
                <span className="vocal-profile__meter-value">
                  {mood.valence > 0 ? '+' : ''}{mood.valence.toFixed(2)}
                </span>
              </div>
              <div
                className="vocal-profile__meter-track"
                role="progressbar"
                aria-valuenow={Math.round(((mood.valence + 1) / 2) * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Mood valence: ${mood.valence.toFixed(2)}`}
              >
                <div
                  className="vocal-profile__meter-fill--secondary vocal-profile__meter-fill"
                  style={{ width: `${((mood.valence + 1) / 2) * 100}%` }}
                />
              </div>
            </div>

            {/* energy meter bar */}
            <div className="vocal-profile__meter">
              <div className="vocal-profile__meter-header">
                <span className="vocal-profile__meter-label">Energy</span>
                <span className="vocal-profile__meter-value">
                  {toPercent(mood.energy)}
                </span>
              </div>
              <div
                className="vocal-profile__meter-track"
                role="progressbar"
                aria-valuenow={Math.round(mood.energy * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Mood energy: ${toPercent(mood.energy)}`}
              >
                <div
                  className="vocal-profile__meter-fill"
                  style={{ width: toPercent(mood.energy) }}
                />
              </div>
            </div>

            {/* tension scale */}
            <div className="vocal-profile__meter">
              <div className="vocal-profile__meter-header">
                <span className="vocal-profile__meter-label">Tension</span>
                <span className="vocal-profile__meter-value">
                  {toPercent(mood.tension)}
                </span>
              </div>
              <div
                className="vocal-profile__meter-track"
                role="progressbar"
                aria-valuenow={Math.round(mood.tension * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Mood tension: ${toPercent(mood.tension)}`}
              >
                <div
                  className="vocal-profile__meter-fill--accent vocal-profile__meter-fill"
                  style={{ width: toPercent(mood.tension) }}
                />
              </div>
            </div>

            <p className="vocal-profile__card-description">
              {mood.description}
            </p>
          </div>
        </article>

        {/* ---------- 4. tone card ---------- */}
        <article className="vocal-profile__card" aria-label="Timbre Analysis">
          <div className="vocal-profile__card-header">
            <svg className="vocal-profile__card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M2 10s3-3 5-3 5 5 7 5 5-3 5-3" strokeLinecap="round" />
              <path d="M2 17s3-3 5-3 5 5 7 5 5-3 5-3" strokeLinecap="round" />
            </svg>
            <h3 className="vocal-profile__card-title">Timbre</h3>
          </div>
          <div className="vocal-profile__card-body">
            {/* Tone tag */}
            <div>
              <span className="vocal-profile__tag">{timbre.label}</span>
            </div>

            {/* Warmth scale bar */}
            <div className="vocal-profile__meter">
              <div className="vocal-profile__meter-header">
                <span className="vocal-profile__meter-label">Warmth</span>
                <span className="vocal-profile__meter-value">
                  {toPercent(timbre.warmth)}
                </span>
              </div>
              <div
                className="vocal-profile__meter-track"
                role="progressbar"
                aria-valuenow={Math.round(timbre.warmth * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Timbre warmth: ${toPercent(timbre.warmth)}`}
              >
                <div
                  className="vocal-profile__meter-fill"
                  style={{ width: toPercent(timbre.warmth) }}
                />
              </div>
            </div>

            {/* Brightness scale bar */}
            <div className="vocal-profile__meter">
              <div className="vocal-profile__meter-header">
                <span className="vocal-profile__meter-label">Brightness</span>
                <span className="vocal-profile__meter-value">
                  {toPercent(timbre.brightness)}
                </span>
              </div>
              <div
                className="vocal-profile__meter-track"
                role="progressbar"
                aria-valuenow={Math.round(timbre.brightness * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Timbre brightness: ${toPercent(timbre.brightness)}`}
              >
                <div
                  className="vocal-profile__meter-fill--secondary vocal-profile__meter-fill"
                  style={{ width: toPercent(timbre.brightness) }}
                />
              </div>
            </div>

            {/* breath measurement bar */}
            <div className="vocal-profile__meter">
              <div className="vocal-profile__meter-header">
                <span className="vocal-profile__meter-label">Breathiness</span>
                <span className="vocal-profile__meter-value">
                  {toPercent(timbre.breathiness)}
                </span>
              </div>
              <div
                className="vocal-profile__meter-track"
                role="progressbar"
                aria-valuenow={Math.round(timbre.breathiness * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Timbre breathiness: ${toPercent(timbre.breathiness)}`}
              >
                <div
                  className="vocal-profile__meter-fill--accent vocal-profile__meter-fill"
                  style={{ width: toPercent(timbre.breathiness) }}
                />
              </div>
            </div>

            <p className="vocal-profile__card-description">
              {timbre.description}
            </p>
          </div>
        </article>

        {/* ---------- 5. expressive cards ---------- */}
        <article className="vocal-profile__card" aria-label="Expression Analysis">
          <div className="vocal-profile__card-header">
            <svg className="vocal-profile__card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <h3 className="vocal-profile__card-title">Expression</h3>
          </div>
          <div className="vocal-profile__card-body">
            {/* Tremolo volume bar */}
            <div className="vocal-profile__meter">
              <div className="vocal-profile__meter-header">
                <span className="vocal-profile__meter-label">Vibrato</span>
                <span className="vocal-profile__meter-value">
                  {toPercent(expression.vibrato)}
                </span>
              </div>
              <div
                className="vocal-profile__meter-track"
                role="progressbar"
                aria-valuenow={Math.round(expression.vibrato * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Expression vibrato: ${toPercent(expression.vibrato)}`}
              >
                <div
                  className="vocal-profile__meter-fill"
                  style={{ width: toPercent(expression.vibrato) }}
                />
              </div>
            </div>

            {/* Dynamic range gauge */}
            <div className="vocal-profile__meter">
              <div className="vocal-profile__meter-header">
                <span className="vocal-profile__meter-label">Dynamic Range</span>
                <span className="vocal-profile__meter-value">
                  {toPercent(expression.dynamic_range)}
                </span>
              </div>
              <div
                className="vocal-profile__meter-track"
                role="progressbar"
                aria-valuenow={Math.round(expression.dynamic_range * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Expression dynamic range: ${toPercent(expression.dynamic_range)}`}
              >
                <div
                  className="vocal-profile__meter-fill--secondary vocal-profile__meter-fill"
                  style={{ width: toPercent(expression.dynamic_range) }}
                />
              </div>
            </div>

            {/* Articulation clarity label */}
            <div className="vocal-profile__data-row">
              <span className="vocal-profile__data-label">Articulation</span>
              <span className="vocal-profile__tag">{expression.articulation}</span>
            </div>

            <p className="vocal-profile__card-description">
              {expression.description}
            </p>
          </div>
        </article>
      </div>
    </div>
  );
}

export default VocalProfile;
