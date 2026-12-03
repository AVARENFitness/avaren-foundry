/**
 * Supabase can emit SIGNED_IN again when a tab regains focus, and emits
 * TOKEN_REFRESHED when an access token rotates. Neither event means the
 * athlete intended to leave an ongoing workout.
 */
export const shouldResetNavigationForAuthEvent = ({
  event,
  previousUserId = null,
  nextUserId = null,
} = {}) =>
  event === 'SIGNED_IN' &&
  Boolean(nextUserId) &&
  String(previousUserId ?? '') !== String(nextUserId)
