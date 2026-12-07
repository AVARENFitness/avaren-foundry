import { exerciseSessions, sessionVolume } from './metrics'
import { formatLegacyCompletedSetDisplay } from './exerciseLoad'

const timeOf = (session) => {
  const stamp = session?.finishedAt ?? session?.completedAt ?? session?.startedAt ??
    (session?.date ? `${session.date}T12:00:00` : null)
  const value = stamp ? new Date(stamp).getTime() : NaN
  return Number.isFinite(value) ? value : 0
}

const comparableName = (value) => String(value ?? '').trim().toLocaleLowerCase()

export const recentWorkoutComparisons = (history = [], limit = 4) => {
  const chronological = (history ?? [])
    .map((session, index) => ({ session, index }))
    .filter(({ session }) => session && (session.sets?.length ?? 0) > 0)
    .sort((a, b) => timeOf(b.session) - timeOf(a.session) || b.index - a.index)
    .map(({ session }) => session)
  const rows = []
  for (const session of chronological) {
    if (rows.length >= limit) break
    const key = comparableName(session.name)
    if (!key) continue
    const currentIndex = chronological.indexOf(session)
    const previous = chronological.slice(currentIndex + 1).find((other) =>
      comparableName(other.name) === key,
    )
    const volume = sessionVolume(session)
    const previousVolume = previous ? sessionVolume(previous) : null
    rows.push({
      id: session.id,
      name: session.name,
      date: session.date ?? String(session.finishedAt ?? '').slice(0, 10),
      sets: session.sets?.length ?? 0,
      volume,
      previousVolume,
      volumeDelta: previousVolume == null ? null : volume - previousVolume,
      session,
      previous,
    })
  }
  return rows
}

export const quickLiftSummary = (history = [], exercise = '') => {
  if (!exercise) return null
  const sessions = exerciseSessions(history, exercise)
    .map((session, index) => ({ session, index }))
    .sort((a, b) => timeOf(b.session) - timeOf(a.session) || b.index - a.index)
    .map(({ session }) => session)
  const latest = sessions[0] ?? null
  const previous = sessions[1] ?? null
  if (!latest) return {
    exercise,
    sessions: 0,
    latest: null,
    previous: null,
    bestWeight: null,
    weightDelta: null,
    volumeDelta: null,
    topSet: null,
  }
  const bestWeight = Math.max(0, ...sessions.map((session) => session.heaviest || 0))
  const topSet = [...latest.sets].sort((a, b) =>
    Number(b.weight || 0) - Number(a.weight || 0) ||
    Number(b.reps || 0) - Number(a.reps || 0),
  )[0]
  return {
    exercise,
    sessions: sessions.length,
    latest,
    previous,
    bestWeight: bestWeight > 0 ? bestWeight : null,
    weightDelta: previous ? latest.heaviest - previous.heaviest : null,
    volumeDelta: previous ? latest.volume - previous.volume : null,
    topSet: topSet ? formatLegacyCompletedSetDisplay(topSet) : null,
  }
}

export const quickRecentExercises = (history = [], limit = 6) => {
  const latest = new Map()
  const ordered = (history ?? [])
    .map((session, index) => ({ session, index }))
    .sort((a, b) => timeOf(b.session) - timeOf(a.session) || b.index - a.index)
  for (const { session } of ordered) {
    for (const set of session.sets ?? []) {
      const name = String(set.exercise ?? '').trim()
      const key = comparableName(name)
      if (key && !latest.has(key)) latest.set(key, name)
    }
  }
  return [...latest.values()].slice(0, limit)
}
