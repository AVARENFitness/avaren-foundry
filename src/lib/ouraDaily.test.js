import { describe, expect, it } from 'vitest'
import { aggregateOuraDaily, validateOuraDailyResponse } from '../../supabase/functions/_shared/ouraDaily.js'
const sleep = [{ day:'2026-12-16',id:'sleep-16',score:82 }]
const ready = [{ day:'2026-12-16',id:'ready-16',score:77 }]
const activity = [{ day:'2026-12-16',id:'activity-16',score:86,steps:10322,active_calories:445 }]
describe('Oura daily read-only adapter',()=>{
 it('merges separate Oura sleep, readiness and activity records by provider day',()=>{
  expect(aggregateOuraDaily(sleep,ready,activity)).toEqual([{
   day:'2026-12-16',sleep_score:82,sleep_source_id:'sleep-16',
   readiness_score:77,readiness_source_id:'ready-16',
   activity_score:86,steps:10322,active_calories:445,activity_source_id:'activity-16',
  }])
 })
 it('does not invent observations or substitute AVAREN readiness',()=>{
  expect(aggregateOuraDaily([],ready,[])).toEqual([{day:'2026-12-16',readiness_score:77,readiness_source_id:'ready-16'}])
 })
 it('ignores malformed identifiers, impossible dates and unsafe numeric values',()=>{
  expect(aggregateOuraDaily(
   [{day:'2026-02-30',id:'x',score:40},{day:'2026-12-16',id:'x',score:101}],
   [], [{day:'2026-12-16',id:'a',steps:-12,active_calories:60000,score:55}],
  )).toEqual([{day:'2026-12-16',sleep_score:null,sleep_source_id:'x',
   activity_score:55,steps:null,active_calories:null,activity_source_id:'a'}])
 })
 it('rejects non-collection API payloads',()=>{
  expect(validateOuraDailyResponse({data:[]})).toBe(true)
  expect(validateOuraDailyResponse({data:[],next_token:'p2'})).toBe(true)
  expect(validateOuraDailyResponse({data:{}})).toBe(false)
  expect(()=>aggregateOuraDaily({},[],[])).toThrow()
 })
})