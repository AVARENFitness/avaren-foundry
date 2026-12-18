import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { buildAvaContextPacket } from '../lib/avaContext'
import { createAvaSession } from '../lib/avaConversation'
import {
  preserveCoachSessionContext,
  restoreCoachSessionContext,
} from './avaRuntimeContext'
import { createNutritionState } from '../lib/nutrition'
import { coachBackend } from '../lib/coachBackend'
import { athleteGoalBackend } from '../lib/athleteGoals'
import { useAthleteAppointmentsContext } from '../context/athleteAppointmentsContext'
import AvaEntryButton from './AvaEntryButton'
import AvaSheet from './AvaSheet'
import { AvaUiContext } from './avaUiReactContext'

export function AvaUiProvider({
  children,
  enabled = true,
  showFloatingEntry = true,
  appState = null,
  userName = '',
  onAvaAction,
  actionRuntime = null,
  nutrition = createNutritionState(),
  onNutritionChange,
  coachContext = null,
  role = 'athlete',
  weeklyCheckInRequired = false,
  weeklyCheckInState = null,
  athleteId = null,
}) {
  const [open, setOpen] = useState(false)
  const [draftPrompt, setDraftPrompt] = useState('')
  const [assignments, setAssignments] = useState([])
  const [structuredGoal, setStructuredGoal] = useState(null)
  const sessionRef = useRef(createAvaSession())
  const appointmentContext = useAthleteAppointmentsContext()
  const refreshAppointmentsRef = useRef(appointmentContext?.refreshAppointments)
  const avaOpenRefreshTicketRef = useRef(0)

  refreshAppointmentsRef.current = appointmentContext?.refreshAppointments

  useEffect(() => {
    coachBackend
      .listAthleteAssignments()
      .then(setAssignments)
      .catch(() => {})
  }, [])

  useEffect(() => {
    let active = true

    if (role === 'coach' || !athleteId) {
      setStructuredGoal(null)
      return undefined
    }

    athleteGoalBackend
      .getAthleteGoal(athleteId)
      .then((goal) => {
        if (active) setStructuredGoal(goal)
      })
      .catch(() => {
        if (active) setStructuredGoal(null)
      })

    return () => {
      active = false
    }
  }, [athleteId, role])

  useEffect(() => {
    if (!open || role === 'coach') return

    const ticket = avaOpenRefreshTicketRef.current + 1
    avaOpenRefreshTicketRef.current = ticket
    refreshAppointmentsRef.current?.()

    return () => {
      if (avaOpenRefreshTicketRef.current === ticket) {
        avaOpenRefreshTicketRef.current += 1
      }
    }
  }, [open, role])

  useEffect(() => {
    if (!open || !appState?.sessionExecutionPlan) return
    sessionRef.current.sessionExecutionPlan = appState.sessionExecutionPlan
  }, [open, appState?.sessionExecutionPlan])

  const packet = useMemo(() => {
    if (!appState) return null

    try {
      return {
        ...buildAvaContextPacket(
          {
            ...appState,
            nutrition: nutrition ?? appState.nutrition,
          },
          {
            userName,
            assignments,
            now: new Date(),
            weeklyCheckInRequired,
            weeklyCheckInState,
            structuredGoal,
          },
        ),
        athleteAppointments: appointmentContext?.appointments ?? [],
        athleteAppointmentsReady: appointmentContext?.ready ?? false,
        athleteAppointmentsLoading: appointmentContext?.loading ?? false,
      }
    } catch (error) {
      console.error('[ava-context] Failed to build athlete AVA packet:', error)
      return null
    }
  }, [
    appState,
    nutrition,
    userName,
    assignments,
    appointmentContext?.appointments,
    appointmentContext?.ready,
    appointmentContext?.loading,
    appointmentContext?.userId,
    weeklyCheckInRequired,
    weeklyCheckInState,
    structuredGoal,
  ])

  const openAva = useCallback(() => {
    if (!enabled) return
    setDraftPrompt('')
    setOpen(true)
  }, [enabled])

  const openAvaWithPrompt = useCallback((prompt) => {
    if (!enabled || role === 'coach' || typeof prompt !== 'string') return
    setDraftPrompt(prompt.slice(0, 800))
    setOpen(true)
  }, [enabled, role])

  const closeAva = useCallback(() => {
    setDraftPrompt('')
    setOpen(false)
    const preservedCoachContext = preserveCoachSessionContext(sessionRef.current)
    const nextSession = createAvaSession()
    restoreCoachSessionContext(nextSession, preservedCoachContext)
    sessionRef.current = nextSession
  }, [])

  const dismissAvaSheet = useCallback(() => {
    setDraftPrompt('')
    setOpen(false)
  }, [])

  useEffect(() => {
    if (!enabled) {
      setOpen(false)
    }
  }, [enabled])

  const handleNutritionChange = useCallback(
    (nextNutrition) => {
      onNutritionChange?.(nextNutrition)
    },
    [onNutritionChange],
  )

  const value = useMemo(
    () => ({
      openAva,
      openAvaWithPrompt,
      canReviewWearables: enabled && role !== 'coach',
      closeAva,
      dismissAvaSheet,
      isOpen: open && enabled,
      packet,
    }),
    [closeAva, dismissAvaSheet, enabled, open, openAva, openAvaWithPrompt, packet, role],
  )

  return (
    <AvaUiContext.Provider value={value}>
      {children}
      {enabled && showFloatingEntry && (
        <AvaEntryButton onOpen={openAva} />
      )}
      <AvaSheet
        open={open && enabled}
        initialPrompt={draftPrompt}
        onClose={closeAva}
        onDismissAfterNavigation={dismissAvaSheet}
        nutrition={nutrition}
        onNutritionChange={handleNutritionChange}
        packet={packet}
        session={sessionRef.current}
        appHistory={appState?.history ?? []}
        onAvaAction={onAvaAction}
        actionRuntime={actionRuntime}
        coachContext={coachContext}
        role={role}
      />
    </AvaUiContext.Provider>
  )
}
