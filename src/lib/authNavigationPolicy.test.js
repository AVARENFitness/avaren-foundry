import { describe, expect, it } from 'vitest'
import { shouldResetNavigationForAuthEvent } from './authNavigationPolicy'

describe('workout navigation during authentication changes', () => {
  it.each(['TOKEN_REFRESHED', 'INITIAL_SESSION', 'USER_UPDATED', 'PASSWORD_RECOVERY'])(
    'never resets the workout screen for %s',
    (event) => {
      expect(shouldResetNavigationForAuthEvent({
        event,
        previousUserId: 'athlete-1',
        nextUserId: 'athlete-1',
      })).toBe(false)
    },
  )

  it('does not reset navigation for a repeated SIGNED_IN after iOS app focus', () => {
    expect(shouldResetNavigationForAuthEvent({
      event: 'SIGNED_IN',
      previousUserId: 'athlete-1',
      nextUserId: 'athlete-1',
    })).toBe(false)
  })

  it('resets navigation for a genuine sign-in or account switch', () => {
    expect(shouldResetNavigationForAuthEvent({
      event: 'SIGNED_IN',
      previousUserId: null,
      nextUserId: 'athlete-1',
    })).toBe(true)
    expect(shouldResetNavigationForAuthEvent({
      event: 'SIGNED_IN',
      previousUserId: 'athlete-1',
      nextUserId: 'athlete-2',
    })).toBe(true)
  })

  it('does not treat a sign-out or missing user as a sign-in', () => {
    expect(shouldResetNavigationForAuthEvent({
      event: 'SIGNED_OUT',
      previousUserId: 'athlete-1',
      nextUserId: null,
    })).toBe(false)
    expect(shouldResetNavigationForAuthEvent({
      event: 'SIGNED_IN',
      previousUserId: null,
      nextUserId: null,
    })).toBe(false)
  })
})
