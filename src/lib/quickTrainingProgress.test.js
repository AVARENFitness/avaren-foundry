import { describe, expect, it } from 'vitest'
import {
  quickLiftSummary,
  quickRecentExercises,
  recentWorkoutComparisons,
} from './quickTrainingProgress'

const workout = (id, date, name, sets) => ({
  id, date, name, sets, finishedAt: `${date}T17:00:00Z`,
})

const history = [
  workout('w1', '2026-11-10', 'Push', [
    { exercise: 'Bench Press', weight: 135, reps: 8 },
    { exercise: 'Bench Press', weight: 155, reps: 5 },
  ]),
  workout('w2', '2026-11-14', 'Legs', [
    { exercise: 'Back Squat', weight: 185, reps: 5 },
  ]),
  workout('w3', '2026-11-18', 'Push', [
    { exercise: 'Bench Press', weight: 165, reps: 5 },
    { exercise: 'Bench Press', weight: 175, reps: 3 },
  ]),
]

describe('quick workout and lift comparisons', () => {
  it('shows last top set, best weight and actual change from the prior lift session', () => {
    const summary = quickLiftSummary(history, 'Bench Press')
    expect(summary.sessions).toBe(2)
    expect(summary.latest.id).toBe('w3')
    expect(summary.previous.id).toBe('w1')
    expect(summary.topSet).toBe('175 × 3')
    expect(summary.bestWeight).toBe(175)
    expect(summary.weightDelta).toBe(20)
    expect(summary.volumeDelta).toBe((165 * 5 + 175 * 3) - (135 * 8 + 155 * 5))
  })

  it('does not fabricate numbers for an exercise without logged weighted sets', () => {
    expect(quickLiftSummary(history, 'Overhead Press')).toMatchObject({
      sessions: 0, latest: null, weightDelta: null, volumeDelta: null,
    })
    expect(quickLiftSummary([], '')).toBeNull()
  })

  it('keeps recent exercise suggestions in latest-session order', () => {
    expect(quickRecentExercises(history)).toEqual(['Bench Press', 'Back Squat'])
  })

  it('compares recurring named workouts with the prior workout, not an unrelated day', () => {
    const comparisons = recentWorkoutComparisons(history)
    expect(comparisons[0]).toMatchObject({
      id: 'w3', name: 'Push', previousVolume: 135 * 8 + 155 * 5,
    })
    expect(comparisons[0].volumeDelta).toBe((165 * 5 + 175 * 3) - (135 * 8 + 155 * 5))
    expect(comparisons[1]).toMatchObject({ id: 'w2', previousVolume: null, volumeDelta: null })
    expect(history[0].sets[0].weight).toBe(135)
  })

  it('still compares two same-day workouts and uses most recently recorded session', () => {
    const sameDay = [
      workout('early', '2026-12-06', 'Arms', [{ exercise: 'Biceps Curl', weight: 25, reps: 10 }]),
      workout('late', '2026-12-06', 'Arms', [{ exercise: 'Biceps Curl', weight: 30, reps: 10 }]),
    ]
    const workouts = recentWorkoutComparisons(sameDay)
    expect(workouts[0].id).toBe('late')
    expect(workouts[0].previous.id).toBe('early')
    const summary = quickLiftSummary(sameDay, 'Biceps Curl')
    expect(summary.latest.id).toBe('late')
    expect(summary.weightDelta).toBe(5)
  })
})
