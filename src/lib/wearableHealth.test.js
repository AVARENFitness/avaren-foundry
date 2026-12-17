import { describe, expect, it } from 'vitest'
import {
  dailyWearableSummary,
  deduplicateWearableObservations,
  normalizeWearableObservation,
} from './wearableHealth'

const observation = (changes = {}) => ({
  provider: 'oura',
  metric: 'sleep_duration',
  unit: 'minutes',
  value: 458,
  sourceRecordId: 'oura-sleep-1',
  observedAt: '2026-12-17T12:00:00Z',
  localDate: '2026-12-17',
  ...changes,
})

describe('wearable health foundation', () => {
  it('keeps the original provider and measured-at timestamp', () => {
    expect(normalizeWearableObservation(observation())).toEqual({\n      ...observation(),\n      observedAt: '2026-12-17T12:00:00.000Z',\n    })
  })

  it('rejects missing provenance and unrecognized metrics or units', () => {
    expect(normalizeWearableObservation(observation({ sourceRecordId: '' }))).toBeNull()
    expect(normalizeWearableObservation(observation({ metric: 'unknown' }))).toBeNull()
    expect(normalizeWearableObservation(observation({ unit: 'hours' }))).toBeNull()
  })

  it('rejects invalid values and dates instead of estimating', () => {
    expect(normalizeWearableObservation(observation({ value: NaN }))).toBeNull()
    expect(normalizeWearableObservation(observation({ value: -5 }))).toBeNull()
    expect(normalizeWearableObservation(observation({ localDate: '2026-02-30' }))).toBeNull()
    expect(normalizeWearableObservation(observation({ observedAt: 'yesterday' }))).toBeNull()
  })

  it('rejects Oura scores falsely labeled as Apple Health', () => {
    expect(normalizeWearableObservation(observation({
      provider: 'apple_health', metric: 'readiness_score_oura', unit: 'score', value: 82,
    }))).toBeNull()
  })

  it('reimports corrected readings only once using their stable provider identifiers', () => {
    const rows = deduplicateWearableObservations([
      observation(), observation({ value: 460 }),
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0].value).toBe(460)
  })

  it('does not merge records with different source identifiers', () => {
    expect(deduplicateWearableObservations([
      observation(), observation({ sourceRecordId: 'oura-sleep-2' }),
    ])).toHaveLength(2)
  })

  it('does not double-count Oura data also present in Apple Health', () => {
    const summary = dailyWearableSummary([
      observation(),
      observation({ provider: 'apple_health', sourceRecordId: 'health-sleep-1', value: 450 }),
    ], '2026-12-17')
    expect(summary.sleep_duration.value).toBe(458)
    expect(summary.sleep_duration.provider).toBe('oura')
  })

  it('prefers Apple Health for steps and respects reporting date', () => {
    const summary = dailyWearableSummary([
      observation({ metric: 'steps', unit: 'count', value: 6000 }),
      observation({ provider: 'apple_health', metric: 'steps', unit: 'count', value: 5500, sourceRecordId: 'hk-steps' }),
      observation({ metric: 'steps', unit: 'count', value: 9999, sourceRecordId: 'tomorrow', localDate: '2026-12-18' }),
    ], '2026-12-17')
    expect(summary.steps.value).toBe(5500)
    expect(summary.steps.provider).toBe('apple_health')
  })

  it('does not fabricate sleep or recovery when the day has no data', () => {
    expect(dailyWearableSummary([], '2026-12-17')).toEqual({})
  })
})
