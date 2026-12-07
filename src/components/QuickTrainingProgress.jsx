import { useMemo, useState } from 'react'
import { ArrowRight, Search, TrendingUp } from 'lucide-react'
import {
  quickLiftSummary,
  quickRecentExercises,
  recentWorkoutComparisons,
} from '../lib/quickTrainingProgress'

const displayDelta = (value, suffix = ' lb') => {
  if (value == null) return 'First logged session'
  if (Math.abs(value) < 0.01) return 'Matched last session'
  const rounded = Math.round(Math.abs(value) * 10) / 10
  return `${value > 0 ? '+' : '−'}${rounded.toLocaleString()}${suffix} vs previous`
}

export default function QuickTrainingProgress({
  history = [],
  exercises = [],
  selectedExercise = '',
  onSelectExercise,
  onOpenWorkout,
  onShowLiftDetails,
}) {
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState('lifts')
  const recent = useMemo(() => quickRecentExercises(history), [history])
  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    const ordered = [...new Set([...recent, ...exercises])]
    return (needle
      ? ordered.filter((name) => name.toLocaleLowerCase().includes(needle))
      : ordered).slice(0, 8)
  }, [query, recent, exercises])
  const summary = useMemo(
    () => quickLiftSummary(history, selectedExercise),
    [history, selectedExercise],
  )
  const workouts = useMemo(() => recentWorkoutComparisons(history), [history])

  return (
    <section className="quick-training-progress" aria-label="Quick training progress">
      <header className="quick-training-progress-header">
        <div>
          <span className="eyebrow">QUICK LOOK</span>
          <h2>Find your numbers.</h2>
          <p>Last session, personal best, and what's changed — without digging through history.</p>
        </div>
        <TrendingUp size={22} aria-hidden="true" />
      </header>
      <div className="quick-training-scope" role="group" aria-label="Compare progress">
        <button type="button" aria-pressed={scope === 'lifts'} className={scope === 'lifts' ? 'active' : ''} onClick={() => setScope('lifts')}>Exercises</button>
        <button type="button" aria-pressed={scope === 'workouts'} className={scope === 'workouts' ? 'active' : ''} onClick={() => setScope('workouts')}>Workouts</button>
      </div>
      {scope === 'lifts' ? (
        <>
          <label className="quick-training-search">
            <Search size={17} aria-hidden="true" />
            <span className="sr-only">Find exercise</span>
            <input
              type="search"
              aria-label="Find exercise"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search a lift..."
              autoComplete="off"
            />
          </label>
          <div className="quick-training-exercise-list" role="group" aria-label="Choose exercise">
            {matches.map((name) => (
              <button
                type="button"
                key={name}
                className={selectedExercise === name ? 'active' : ''}
                aria-pressed={selectedExercise === name}
                onClick={() => onSelectExercise?.(name)}
              >{name}</button>
            ))}
            {!matches.length ? <p>No matching exercises yet.</p> : null}
          </div>
          {summary ? (
            <div className="quick-training-result" aria-live="polite">
              <div className="quick-training-result-top">
                <strong>{summary.exercise}</strong>
                <span>{summary.sessions} logged session{summary.sessions === 1 ? '' : 's'}</span>
              </div>
              {summary.latest ? (
                <>
                  <div className="quick-training-number-grid">
                    <div><small>Last top set</small><strong>{summary.topSet || '—'}</strong></div>
                    <div><small>Best load</small><strong>{summary.bestWeight == null ? '—' : `${summary.bestWeight} lb`}</strong></div>
                  </div>
                  <div className="quick-training-change">
                    <span>Heaviest-set change</span><strong>{displayDelta(summary.weightDelta)}</strong>
                    <span>Volume change</span><strong>{displayDelta(summary.volumeDelta)}</strong>
                  </div>
                  <button className="quick-training-open" type="button" onClick={onShowLiftDetails}>
                    Full lift history & trend <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </>
              ) : <p className="quick-training-empty">No logged weighted sets for this exercise yet. Your first completed workout will establish a comparison.</p>}
            </div>
          ) : (
            <p className="quick-training-empty">Choose an exercise to see your last top set and compare it with the previous session.</p>
          )}
        </>
      ) : (
        <div className="quick-training-workouts">
          {!workouts.length && <p className="quick-training-empty">Finish a workout to start comparing sessions here.</p>}
          {workouts.map((entry) => (
            <button type="button" className="quick-training-workout-row" key={entry.id} onClick={() => onOpenWorkout?.(entry.session)}>
              <span><strong>{entry.name}</strong><small>{entry.date || 'Workout'} · {entry.sets} sets</small></span>
              <span className="quick-training-workout-values">
                <strong>{Math.round(entry.volume).toLocaleString()} lb</strong>
                <small>{displayDelta(entry.volumeDelta)}</small>
              </span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      <p className="quick-training-footnote">Comparisons use completed workouts saved in AVAREN. Volume changes reflect logged sets and may also reflect a different number of sets.</p>
    </section>
  )
}
