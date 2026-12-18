/**
 * iOS HealthKit access boundary.
 *
 * This module is intentionally not mounted in the live React app. The native
 * HealthFitness plugin is injected only after a signed iOS build has been
 * installed and the athlete explicitly chooses Connect Apple Health.
 *
 * Do not infer permission success from lack of samples: HealthKit intentionally
 * does not reveal whether read access was denied.
 */
export const NATIVE_HEALTH_READ_TYPES = Object.freeze([
  'STEPS',
  'HEART_RATE',
  'SLEEP',
  'CALORIES_BURNED',
])

export function nativeHealthAvailability({ platform, isNative } = {}) {
  if (!isNative || platform !== 'ios') {
    return { supported:false, reason:'ios_app_required' }
  }
  return { supported:true, reason:null }
}

export function healthKitReadPermissionRequest(selectedTypes = NATIVE_HEALTH_READ_TYPES) {
  const selected = [...new Set(selectedTypes)]
  if (!selected.length || selected.some(type => !NATIVE_HEALTH_READ_TYPES.includes(type))) {
    throw new Error('unsupported_healthkit_read_type')
  }
  return {
    customPermissions:JSON.stringify(selected.map(Variable => ({
      Variable,
      AccessType:'READ',
    }))),
    // Group grants are disabled: no broad access or write requests.
    allVariables:JSON.stringify({IsActive:false,AccessType:'READ'}),
    fitnessVariables:JSON.stringify({IsActive:false,AccessType:'READ'}),
    healthVariables:JSON.stringify({IsActive:false,AccessType:'READ'}),
    profileVariables:JSON.stringify({IsActive:false,AccessType:'READ'}),
    workoutVariables:JSON.stringify({IsActive:false,AccessType:'READ'}),
  }
}

export async function requestNativeHealthReadAccess({ platform, isNative, healthFitness, selectedTypes }) {
  if (!nativeHealthAvailability({ platform, isNative }).supported) {
    return { supported:false, requested:false, reason:'ios_app_required' }
  }
  if (typeof healthFitness?.requestHealthPermissions !== 'function') {
    return { supported:false, requested:false, reason:'native_plugin_unavailable' }
  }
  // No Supabase writes, no HealthKit samples returned, no coach access.
  await healthFitness.requestHealthPermissions(
    healthKitReadPermissionRequest(selectedTypes),
  )
  return { supported:true, requested:true, reason:null }
}

/**
 * Returns a safe, immutable outline for phase-one app behavior. No implicit
 * workout import, coach-session creation, or background cloud synchronization.
 */
export function nativeHealthDataPolicy() {
  return Object.freeze({
    healthKitReadOnly:true,
    userInitiatedPermissions:true,
    uploadsEnabled:false,
    automaticCoachSharing:false,
    createsWorkouts:false,
    createsPaidSessions:false,
    replacesReadiness:false,
  })
}
