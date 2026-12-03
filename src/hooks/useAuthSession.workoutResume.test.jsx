import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthSession } from './useAuthSession'

const mocks = vi.hoisted(() => ({
  listener: null,
  getSession: vi.fn(),
  saveState: vi.fn(),
  saveCloudState: vi.fn().mockResolvedValue(null),
}))

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: (listener) => {
        mocks.listener = listener
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      },
    },
  },
}))

vi.mock('../lib/cloudSync', () => ({
  chooseNewestState: (local) => ({ state: local, uploadLocal: false }),
  loadCloudState: vi.fn().mockResolvedValue(null),
  saveCloudState: mocks.saveCloudState,
}))
vi.mock('../lib/storage', () => ({
  loadState: (fallback) => fallback,
  normalizeAppState: (value) => value,
  saveState: mocks.saveState,
}))
vi.mock('../lib/athleteWorkoutSessionsBackend', () => ({
  flushDurableWorkoutQueue: vi.fn().mockResolvedValue(null),
  loadMergedAthleteWorkoutHistory: vi.fn().mockResolvedValue([]),
}))
vi.mock('../lib/coachBackend', () => ({
  coachBackend: {
    markAssignmentCompleted: vi.fn(),
    updateScheduledSession: vi.fn(),
  },
}))
vi.mock('../lib/workoutCompletionSideEffects', () => ({
  flushWorkoutCompletionSideEffects: vi.fn().mockResolvedValue(null),
}))

const userSession = { user: { id: 'athlete-1' }, access_token: 'token-1' }
const createInitialState = (userId) => ({
  ownerUserId: userId ?? null,
  activeWorkout: { id: 'ongoing-workout', startedAt: '2026-12-03T12:00:00Z' },
  history: [],
  achievements: [],
  mobility: { completed: [] },
  onboarding: { completed: true },
})

describe('authentication updates while workout is active', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listener = null
    mocks.getSession.mockResolvedValue({ data: { session: userSession }, error: null })
    mocks.saveCloudState.mockResolvedValue(null)
  })

  it('keeps navigation untouched on token rotation and repeated iOS focus sign-in', async () => {
    const onAuthenticated = vi.fn()
    const onSignedOut = vi.fn()
    const { result } = renderHook(() => useAuthSession({
      state: createInitialState('athlete-1'),
      setState: vi.fn(),
      createInitialState,
      onAuthenticated,
      onSignedOut,
    }))

    await waitFor(() => expect(result.current.authLoading).toBe(false))
    await waitFor(() => expect(mocks.listener).toBeTypeOf('function'))
    act(() => mocks.listener('TOKEN_REFRESHED', { ...userSession, access_token: 'token-2' }))
    act(() => mocks.listener('SIGNED_IN', { ...userSession, access_token: 'token-3' }))
    act(() => mocks.listener('USER_UPDATED', userSession))

    expect(onAuthenticated).not.toHaveBeenCalled()
    expect(onSignedOut).not.toHaveBeenCalled()

    act(() => mocks.listener('SIGNED_OUT', null))
    expect(onSignedOut).toHaveBeenCalledTimes(1)
    act(() => mocks.listener('SIGNED_IN', userSession))
    expect(onAuthenticated).toHaveBeenCalledTimes(1)
  })

  it('checkpoints workout state locally when an authenticated tab is suspended', async () => {
    const state = createInitialState('athlete-1')
    const { result } = renderHook(() => useAuthSession({
      state,
      setState: vi.fn(),
      createInitialState,
    }))

    await waitFor(() => expect(result.current.cloudReady).toBe(true))
    act(() => window.dispatchEvent(new Event('pagehide')))
    expect(mocks.saveState).toHaveBeenCalledWith(
      expect.objectContaining({ activeWorkout: state.activeWorkout }),
      'athlete-1',
    )
  })
})
