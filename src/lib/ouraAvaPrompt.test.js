import {describe,expect,it} from 'vitest'
import {buildOuraAvaPrompt} from './ouraAvaPrompt'
describe('Oura to AVA user-reviewed prompt',()=>{
 it('includes only source-labeled and bounded values',()=>{
  const message=buildOuraAvaPrompt({day:'2026-12-17',sleep_score:91,readiness_score:82,token:'secret'})
  expect(message).toContain('Oura readiness score: 82/100')
  expect(message).not.toContain('secret')
  expect(message).not.toContain('token')
 })
 it('adds recent Oura trend and independent AVAREN evidence only for review',()=>{
  const message=buildOuraAvaPrompt({day:'2026-12-18',readiness_score:69},{
    trend:{state:'trend',baselineScore:81,direction:'lower'},
    selfReport:{score:92},trainingWeek:3,
  })
  expect(message).toContain('recent three-day Oura readiness average: 81/100')
  expect(message).toContain('separate AVAREN subjective readiness check-in: 92/100')
  expect(message).toContain('AVAREN logged workouts over last seven days: 3')
  expect(message).toContain('Do not make a medical diagnosis')
 })
 it('explicitly labels missing evidence without inventing readings',()=>{
  const message=buildOuraAvaPrompt({day:'2026-12-18',sleep_score:89},{
    trend:{state:'baseline_building'},selfReport:null,
  })
  expect(message).toContain('not enough Oura readings')
  expect(message).toContain('no completed AVAREN self-reported readiness')
  expect(message).not.toContain('recent three-day Oura readiness average:')
 })
 it('returns empty when no measurements',()=>expect(buildOuraAvaPrompt({day:'2026-12-17'})).toBe(''))
 it('rejects invalid scores rather than misrepresenting them',()=>{
  const message=buildOuraAvaPrompt({day:'2026-12-17',sleep_score:201,readiness_score:70})
  expect(message).not.toContain('201')
  expect(message).toContain('70/100')
 })
})