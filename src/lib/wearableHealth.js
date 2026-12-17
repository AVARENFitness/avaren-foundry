/**
 * Canonical, read-only wearable observations for AVAREN.
 *
 * Inputs to this module have already passed authenticated provider ingestion.
 * No third-party data is written into workout history or the athlete's
 * self-reported readiness check-in by this module.
 */
export const WEARABLE_PROVIDERS = Object.freeze(['oura', 'apple_health'])

export const WEARABLE_METRICS = Object.freeze({
  sleep_duration: 'minutes',
  resting_heart_rate: 'bpm',
  heart_rate_variability: 'ms',
  steps: 'count',
  active_energy: 'kcal',
  readiness_score_oura: 'score',
})

const providerOrder = Object.freeze({
  sleep_duration: ['oura', 'apple_health'],
  resting_heart_rate: ['oura', 'apple_health'],
  heart_rate_variability: ['oura', 'apple_health'],
  steps: ['apple_health', 'oura'],
  active_energy: ['apple_health', 'oura'],
  readiness_score_oura: ['oura'],
})

const validDate = (stamp) =>
  typeof stamp === 'string' &&
  stamp.trim() !== '' &&
  Number.isFinite(Date.parse(stamp)) &&
  /(?:Z|[+-]\d{2}:\d{2})$/i.test(stamp)

const validLocalDate = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(new Date(value + 'T12:00:00Z').getTime()) &&
  new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value

/**
 * Reject rather than guess units, dates, provenance, or metric semantics.
 * `localDate` represents the device/provider's intended reporting day,
 * which is not necessarily the UTC date of a sleep sample.
 */
export function normalizeWearableObservation(input) {
  if (!input || typeof input !== 'object') return null
  const { provider, metric, unit, sourceRecordId, observedAt, localDate } = input
  if (!WEARABLE_PROVIDERS.includes(provider)) return null
  if (!Object.hasOwn(WEARABLE_METRICS, metric)) return null
  if (WEARABLE_METRICS[metric] !== unit) return null
  if (metric === 'readiness_score_oura' && provider !== 'oura') return null
  if (typeof sourceRecordId !== 'string' || !sourceRecordId.trim()) return null
  if (!validDate(observedAt) || !validLocalDate(localDate)) return null
  if (typeof input.value !== 'number' || !Number.isFinite(input.value) || input.value < 0) return null
  if (['steps', 'sleep_duration'].includes(metric) && !Number.isInteger(input.value)) return null
  if (metric === 'readiness_score_oura' && (input.value > 100 || !Number.isInteger(input.value))) return null
  if (metric === 'resting_heart_rate' && input.value === 0) return null

  return {
    provider,
    metric,
    unit,
    sourceRecordId: sourceRecordId.trim(),
    observedAt: new Date(observedAt).toISOString(),
    localDate,
    value: input.value,
  }
}

export const wearableObservationKey = (observation) =>
  [observation.provider, observation.metric, observation.sourceRecordId].join(':')

/**
 * Idempotent imports: a provider correction replaces its prior version.
 * Never combine readings from two providers by summing them.
 */
export function deduplicateWearableObservations(inputs = []) {
  const bySource = new Map()
  for (const raw of inputs) {
    const observation = normalizeWearableObservation(raw)
    if (observation) bySource.set(wearableObservationKey(observation), observation)
  }
  return [...bySource.values()]
}

/**
 * Choose a single eligible source for each display metric/day, never a sum.
 * If readings within one source coexist, the latest measured one wins.
 * Oura's readiness score remains explicitly Oura-branded.
 */
export function dailyWearableSummary(inputs = [], localDate) {
  if (!validLocalDate(localDate)) return {}
  const eligible = deduplicateWearableObservations(inputs)
    .filter((item) => item.localDate === localDate)
  return Object.fromEntries(Object.keys(WEARABLE_METRICS).flatMap((metric) => {
    const candidates = eligible.filter((item) => item.metric === metric)
    if (!candidates.length) return []
    const priority = providerOrder[metric]
    candidates.sort((a, b) =>
      priority.indexOf(a.provider) - priority.indexOf(b.provider) ||
      Date.parse(b.observedAt) - Date.parse(a.observedAt) ||
      a.sourceRecordId.localeCompare(b.sourceRecordId)
    )
    return [[metric, candidates[0]]]
  }))
}
