import { describe, expect, it } from 'vitest'
import { buildOuraRecoveryView, summarizeOuraReadinessTrend } from './ouraRecoveryIntelligence'

const history = [
 {day:'2026-12-18',readiness_score:69,sleep_score:80},
 {day:'2026-12-17',readiness_score:81},
 {day:'2026-12-16',readiness_score:83},
 {day:'2026-12-15',readiness_score:79},
]
const now=new Date('2026-12-18T15:00:00')
describe('Oura Recovery Intelligence safeguards',()=>{
 it('uses an explicit three-day baseline with provider dates',()=>{
  const result=summarizeOuraReadinessTrend(history,now)
  expect(result.state).toBe('trend')
  expect(result.direction).toBe('lower')
  expect(result.latestScore).toBe(69)
  expect(result.baselineScore).toBe(81)
  expect(result.detail).toContain('2026-12-18')
 })
 it('never treats sparse or stale Oura data as a reliable trend',()=>{
  expect(summarizeOuraReadinessTrend(history.slice(0,2),now).state).toBe('baseline_building')
  expect(summarizeOuraReadinessTrend(history,new Date('2026-12-30T12:00:00')).state).toBe('stale')
  expect(summarizeOuraReadinessTrend([],now).state).toBe('no_data')
 })
 it('keeps an AVAREN check-in independent from the Oura score',()=>{
  const view=buildOuraRecoveryView(history,{
   readiness:{completed:true,score:92,status:'Ready'},
   training:{recentSessionCount:3},
  },now)
  expect(view.selfReport.score).toBe(92)
  expect(view.trend.latestScore).toBe(69)
  expect(view.trainingWeek).toBe(3)
  expect(view.evidence.join(' ')).toContain('self-reported')
  expect(view.guidance).not.toMatch(/reduce to|skip workout/i)
 })
 it('does not compare against sparse readings from prior months',()=>{
  const distant=[
   {day:'2026-12-18',readiness_score:69},
   {day:'2026-12-01',readiness_score:80},
   {day:'2026-11-25',readiness_score:75},
   {day:'2026-11-20',readiness_score:82},
  ]
  expect(summarizeOuraReadinessTrend(distant,now).state).toBe('baseline_building')
 })
 it('never invents unreported check-ins or training history',()=>{
  const view=buildOuraRecoveryView(history,null,now)
  expect(view.selfReport).toBeNull()
  expect(view.trainingWeek).toBeNull()
  expect(view.evidence).toHaveLength(1)
 })
 it('rejects malformed dates, score overflows and duplicate days',()=>{
  const rows=[
   {day:'2026-02-30',readiness_score:100},
   {day:'2026-12-18',readiness_score:140},
   ...history,
   {day:'2026-12-16',readiness_score:3},
  ]
  expect(summarizeOuraReadinessTrend(rows,now).baselineScore).toBe(81)
 })
 it('does not infer illness or override coach ownership',()=>{
  const view=buildOuraRecoveryView(history,{
   training:{recentSessionCount:22},
   readiness:{completed:false,score:100},
  },now)
  expect(view.selfReport).toBeNull()
  expect(view.guidance).toContain('coach-assigned plan')
 })
})
