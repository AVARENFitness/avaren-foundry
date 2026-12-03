import { useEffect, useRef, useState } from 'react'
import {
  chooseNewestState,
  loadCloudState,
  saveCloudState,
} from '../lib/cloudSync'
import {
  flushDurableWorkoutQueue,
  loadMergedAthleteWorkoutHistory,
} from '../lib/athleteWorkoutSessionsBackend'
import { coachBackend } from '../lib/coachBackend'
import { flushWorkoutCompletionSideEffects } from '../lib/workoutCompletionSideEffects'
import { loadState, normalizeAppState, saveState } from '../lib/storage'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { shouldResetNavigationForAuthEvent } from '../lib/authNavigationPolicy'

const flushCompletionSideEffects = (athleteId) =>
  flushWorkoutCompletionSideEffects(athleteId, {
    markAssignmentCompleted: (assignmentId, workoutSessionId, summary) =>
      coachBackend.markAssignmentCompleted(
        assignmentId,
        workoutSessionId,
        summary,
      ),
    linkAppointmentWorkout: (scheduledSessionId, workoutSessionId) =>
      coachBackend.updateScheduledSession(scheduledSessionId, {
        workoutSessionId,
      }),
  })

export function useAuthSession({
  state,
  setState,
  createInitialState,
  onAuthenticated,
  onSignedOut,
  onAccountHydrated,
}) {
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [cloudReady, setCloudReady] = useState(false)
  const [cloudStatus, setCloudStatus] = useState(
    navigator.onLine ? 'ready' : 'offline',
  )

  const hydratedUserId = useRef(null)
  const authenticatedUserIdRef = useRef(null)
  const cloudSaveTimer = useRef(null)
  const latestStateRef = useRef(state)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false)
      return
    }

    let authEventReceived = false
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) console.error('Unable to restore session:', error)
      // Initial restoration should never reset the visible workout screen.
      const restoredSession = data?.session ?? null
      if (!authEventReceived) {
        authenticatedUserIdRef.current = restoredSession?.user?.id ?? null
        setSession(restoredSession)
      }
      setAuthLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        authEventReceived = true
        const previousUserId = authenticatedUserIdRef.current
        const nextUserId = nextSession?.user?.id ?? null
        authenticatedUserIdRef.current = nextUserId
        setSession(nextSession)
        setAuthLoading(false)

        if (shouldResetNavigationForAuthEvent({
          event,
          previousUserId,
          nextUserId,
        })) {
          onAuthenticated?.()
        }

        if (!nextSession && (event === 'SIGNED_OUT' || previousUserId)) {
          hydratedUserId.current = null
          setCloudReady(false)
          onSignedOut?.()
          setCloudStatus(navigator.onLine ? 'ready' : 'offline')
        }
      },
    )

    return () => listener.subscription.unsubscribe()
  }, [onAuthenticated, onSignedOut])

  useEffect(() => {
    latestStateRef.current = state
  }, [state])

  useEffect(() => {
    const userId = session?.user?.id
    if (!userId || !cloudReady) return
    saveState(state, userId)
  }, [state, session?.user?.id, cloudReady])

  useEffect(() => {
    const userId = session?.user?.id
    if (!userId || !cloudReady) return

    // Mobile browsers may suspend a tab immediately when the phone locks.
    // Persist the current workout locally before iOS freezes pending work.
    const persistOnSuspend = () => {
      if (document.visibilityState !== 'hidden') return
      try {
        saveState(latestStateRef.current, userId)
      } catch (error) {
        console.error('Could not checkpoint active workout on suspend:', error)
      }
    }
    const persistOnPageHide = () => {
      try {
        saveState(latestStateRef.current, userId)
      } catch (error) {
        console.error('Could not checkpoint active workout on page hide:', error)
      }
    }
    document.addEventListener('visibilitychange', persistOnSuspend)
    window.addEventListener('pagehide', persistOnPageHide)
    return () => {
      document.removeEventListener('visibilitychange', persistOnSuspend)
      window.removeEventListener('pagehide', persistOnPageHide)
    }
  }, [session?.user?.id, cloudReady])

  useEffect(() => {
    const userId = session?.user?.id
    if (!userId || hydratedUserId.current === userId) return

    let cancelled = false
    setCloudReady(false)
    setCloudStatus(navigator.onLine ? 'syncing' : 'offline')

    const hydrateAccount = async () => {
      try {
        const localAccountState = loadState(createInitialState(userId), userId)
        const cloudRecord = await loadCloudState(userId)
        if (cancelled) return

        const decision = chooseNewestState(localAccountState, cloudRecord)
        const baseState = createInitialState(userId)
        const normalizedState = normalizeAppState(
          decision.state,
          baseState,
          userId,
        )

        if (navigator.onLine) {
          await flushDurableWorkoutQueue(userId).catch((error) => {
            console.error('Durable workout queue flush failed:', error)
          })
          await flushCompletionSideEffects(userId).catch((error) => {
            console.error(
              'Workout completion side-effect queue flush failed:',
              error,
            )
          })
        }

        const durableHistory = await loadMergedAthleteWorkoutHistory(
          userId,
          normalizedState.history ?? [],
        ).catch(() => normalizedState.history ?? [])

        if (cancelled) return

        const historyMergedState = {
          ...normalizedState,
          history: durableHistory,
        }

        const hasExistingUsage =
          (historyMergedState?.history?.length ?? 0) > 0 ||
          (historyMergedState?.achievements?.length ?? 0) > 0 ||
          (historyMergedState?.mobility?.completed?.length ?? 0) > 0 ||
          Boolean(historyMergedState?.activeWorkout)

        const hydratedState = {
          ...baseState,
          ...historyMergedState,
          ownerUserId: userId,
          activeWorkout:
            historyMergedState?.activeWorkout ?? null,
          onboarding:
            historyMergedState?.onboarding ?? {
              completed: hasExistingUsage,
              completedAt:
                hasExistingUsage
                  ? new Date().toISOString()
                  : null,
            },
        }

        setState(hydratedState)
        onAccountHydrated?.(hydratedState, decision)

        if (decision.uploadLocal && navigator.onLine) {
          await saveCloudState(userId, historyMergedState)
        }

        hydratedUserId.current = userId
        setCloudReady(true)
        setCloudStatus(navigator.onLine ? 'synced' : 'offline')
      } catch (error) {
        console.error('Foundry cloud hydration failed:', error)
        if (cancelled) return

        // Local fallback so the athlete can keep training.
        // Cloud writes remain merge-safe (empty shell cannot wipe history).
        const localOnly = normalizeAppState(
          loadState(createInitialState(userId), userId),
          createInitialState(userId),
          userId,
        )
        setState({
          ...localOnly,
          ownerUserId: userId,
        })
        hydratedUserId.current = userId
        setCloudReady(true)
        setCloudStatus(navigator.onLine ? 'error' : 'offline')
      }
    }

    hydrateAccount()

    return () => {
      cancelled = true
    }
  }, [session?.user?.id, createInitialState, setState, onAccountHydrated])

  useEffect(() => {
    const userId = session?.user?.id
    if (!userId || !cloudReady) return

    window.clearTimeout(cloudSaveTimer.current)

    cloudSaveTimer.current = window.setTimeout(async () => {
      if (!navigator.onLine) {
        setCloudStatus('offline')
        return
      }

      try {
        setCloudStatus('syncing')
        await saveCloudState(userId, latestStateRef.current)
        setCloudStatus('synced')
      } catch (error) {
        console.error('Foundry cloud save failed:', error)
        setCloudStatus(navigator.onLine ? 'error' : 'offline')
      }
    }, 1200)

    return () => window.clearTimeout(cloudSaveTimer.current)
  }, [state, session?.user?.id, cloudReady])

  useEffect(() => {
    const handleOffline = () => setCloudStatus('offline')

    const handleOnline = async () => {
      const userId = session?.user?.id

      if (!userId || !cloudReady) {
        setCloudStatus('ready')
        return
      }

      try {
        setCloudStatus('syncing')
        await flushDurableWorkoutQueue(userId)
        await flushCompletionSideEffects(userId)
        const mergedHistory = await loadMergedAthleteWorkoutHistory(
          userId,
          latestStateRef.current?.history ?? [],
        )
        if (
          mergedHistory.length !==
          (latestStateRef.current?.history?.length ?? 0)
        ) {
          setState((current) => ({
            ...current,
            history: mergedHistory,
          }))
        }
        await saveCloudState(userId, {
          ...latestStateRef.current,
          history: mergedHistory,
        })
        setCloudStatus('synced')
      } catch (error) {
        console.error('Foundry reconnect sync failed:', error)
        setCloudStatus('error')
      }
    }

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)

    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [session?.user?.id, cloudReady, setState])

  return {
    session,
    authLoading,
    cloudReady,
    cloudStatus,
    isSupabaseConfigured,
  }
}
