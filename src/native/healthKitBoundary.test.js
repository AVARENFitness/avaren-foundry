import { describe, expect, it, vi } from 'vitest'
import {
  nativeHealthAvailability,
  healthKitReadPermissionRequest,
  requestNativeHealthReadAccess,
  nativeHealthDataPolicy,
} from './healthKitBoundary'

describe('AVAREN iOS HealthKit boundary', () => {
  it('never offers HealthKit on the website or Android', () => {
    expect(nativeHealthAvailability({platform:'web',isNative:false}).supported).toBe(false)
    expect(nativeHealthAvailability({platform:'android',isNative:true}).supported).toBe(false)
  })
  it('only requests granular READ permission without broad or write grants', () => {
    const options=healthKitReadPermissionRequest(['STEPS','SLEEP','STEPS'])
    expect(JSON.parse(options.customPermissions)).toEqual([
      {Variable:'STEPS',AccessType:'READ'},
      {Variable:'SLEEP',AccessType:'READ'},
    ])
    for (const group of ['allVariables','fitnessVariables','healthVariables','profileVariables','workoutVariables']) {
      expect(JSON.parse(options[group]).IsActive).toBe(false)
    }
    expect(() => healthKitReadPermissionRequest(['BLOOD_GLUCOSE'])).toThrow()
    expect(() => healthKitReadPermissionRequest([])).toThrow()
  })
  it('requires an actual native iOS runtime and plugin', async () => {
    const permission=vi.fn().mockResolvedValue(undefined)
    expect(await requestNativeHealthReadAccess({
      platform:'web',isNative:false,healthFitness:{requestHealthPermissions:permission}
    })).toMatchObject({requested:false})
    expect(permission).not.toHaveBeenCalled()
    expect(await requestNativeHealthReadAccess({platform:'ios',isNative:true}))
      .toMatchObject({requested:false,reason:'native_plugin_unavailable'})
    expect(await requestNativeHealthReadAccess({
      platform:'ios',isNative:true,healthFitness:{requestHealthPermissions:permission},
      selectedTypes:['STEPS'],
    })).toMatchObject({requested:true})
    expect(permission).toHaveBeenCalledTimes(1)
  })
  it('cannot modify athlete workouts, client sessions, or coach access', () => {
    expect(nativeHealthDataPolicy()).toEqual({
      healthKitReadOnly:true,
      userInitiatedPermissions:true,
      uploadsEnabled:false,
      automaticCoachSharing:false,
      createsWorkouts:false,
      createsPaidSessions:false,
      replacesReadiness:false,
    })
  })
})
