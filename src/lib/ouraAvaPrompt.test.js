import {describe,expect,it} from 'vitest'
import {buildOuraAvaPrompt} from './ouraAvaPrompt'
describe('Oura to AVA user-reviewed prompt',()=>{
 it('includes only source-labeled and bounded values',()=>{
  const message=buildOuraAvaPrompt({day:'2026-12-17',sleep_score:91,readiness_score:82,token:'secret'})
  expect(message).toContain('Oura readiness score: 82/100')
  expect(message).not.toContain('secret')
  expect(message).not.toContain('token')
 })
 it('returns empty when no measurements',()=>expect(buildOuraAvaPrompt({day:'2026-12-17'})).toBe(''))
 it('rejects invalid scores rather than misrepresenting them',()=>{
  const message=buildOuraAvaPrompt({day:'2026-12-17',sleep_score:201,readiness_score:70})
  expect(message).not.toContain('201')
  expect(message).toContain('70/100')
 })
})