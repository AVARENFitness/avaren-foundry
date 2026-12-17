import { describe,expect,it } from 'vitest'
import { nightlyOuraSleep } from '../../supabase/functions/_shared/ouraSleep.js'
describe('Oura nightly sleep import',()=>{
 it('converts seconds to minutes only for Oura main overnight sleep',()=>{
  expect(nightlyOuraSleep([
   {id:'nap',day:'2026-12-16',type:'sleep',total_sleep_duration:1200},
   {id:'night',day:'2026-12-16',type:'long_sleep',total_sleep_duration:27000,average_hrv:55.5,lowest_heart_rate:48},
  ])).toEqual([{day:'2026-12-16',sleep_detail_source_id:'night',sleep_duration_minutes:450,average_hrv_ms:55.5,lowest_sleep_hr_bpm:48}])
 })
 it('does not synthesize missing heart metrics',()=>{
  expect(nightlyOuraSleep([{id:'night',day:'2026-12-16',type:'long_sleep',total_sleep_duration:14400}])[0])
   .toMatchObject({sleep_duration_minutes:240,average_hrv_ms:null,lowest_sleep_hr_bpm:null})
 })
 it('rejects implausible duration, HRV, heart rate values',()=>{
  expect(nightlyOuraSleep([{id:'n',day:'2026-12-16',type:'long_sleep',total_sleep_duration:-1,lowest_heart_rate:0,average_hrv:1000}])[0])
   .toMatchObject({sleep_duration_minutes:null,average_hrv_ms:null,lowest_sleep_hr_bpm:null})
 })
 it('prefers the longest main sleep on the same reporting day and skips naps',()=>{
  const records=nightlyOuraSleep([
   {id:'short',day:'2026-12-16',type:'long_sleep',total_sleep_duration:14000},
   {id:'long',day:'2026-12-16',type:'long_sleep',total_sleep_duration:28000},
  ])
  expect(records).toHaveLength(1)
  expect(records[0].sleep_detail_source_id).toBe('long')
 })
 it('rejects malformed records and collections',()=>{
  expect(nightlyOuraSleep([{id:'x',day:'not-a-day',type:'long_sleep'}])).toEqual([])
  expect(()=>nightlyOuraSleep({})).toThrow()
 })
})