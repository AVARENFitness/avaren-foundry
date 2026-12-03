import '../styles/screens/calendar-shared-polish.css'
import { useCalendarSwipe } from '../hooks/useCalendarSwipe'
import { shiftCalendarSelectionMonth, shiftCalendarSelectionWeek } from '../lib/calendarSelectionNavigation'
import {
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { appointmentLinkageUserMessage } from '../lib/coachBusinessClientLinkage'
import {
  COACH_CALENDAR_VIEW,
  appointmentsForCoachDayAgenda,
  countActiveAppointmentsByDay,
  buildCoachMonthDays,
  formatCoachCalendarDayHeading,
  formatCoachCalendarMonthHeading,
  formatCoachCalendarWeekHeading,
  identifyNextCoachAppointment,
  isPastCoachAppointment,
} from '../lib/coachCalendarUi'
import { appUi } from '../lib/appUi'
import { buildCoachDayAvailability, coachLocalClockTime } from '../lib/coachCalendarAvailability'
import { calendarRepeatWindow } from '../lib/calendarRepeatWindow'
import { coachBackend } from '../lib/coachBackend'
import {
  addDaysKey,
  dateKey as scheduleDateKey,
  formatScheduleDateLong,
  formatTime12Hour,
  isScheduleTimeInPast,
} from '../lib/appointmentScheduling'
import { DEFAULT_COACH_SCHEDULE_TIMEZONE } from '../lib/sessionTimezone'
import {
  logAppointmentCreate,
  logCoachCreateCheckpoint,
} from '../lib/athleteAppointmentTrace'
import {
  normalizeScheduledSession,
  sortScheduledSessions,
} from '../lib/coachScheduledSessions'
import CoachPassSelectionModal from './coach/CoachPassSelectionModal'
import CoachMissedChargeSheet from './coach/CoachMissedChargeSheet'
import RecurrenceScopeDialog from './coach/RecurrenceScopeDialog'
import CoachSessionDetailSheet from './coach/CoachSessionDetailSheet'
import CoachAppointmentCard from './coach/CoachAppointmentCard'
import CoachScheduleSessionSheet from './CoachScheduleSessionSheet'
import CalendarDayTimeline from './CalendarDayTimeline'
import CoachCalendarEventSheet from './CoachCalendarEventSheet'
import CoachCalendarImportSheet from './CoachCalendarImportSheet'
import { getClientDisplayName } from '../lib/clientDisplayName'
import {
  resolveAthleteDataId,
  resolveRecordBusinessClientId,
} from '../lib/coachBusinessClient'
import { useCoachSessionDetail } from '../hooks/useCoachSessionDetail'
import { formatCoachCalendarEmptyHint } from '../lib/coachingAppointment'
import {
  emptyRecurrenceDraft,
  RECURRENCE_END,
  resolveRecurrenceWeekdays,
  validateRecurrenceDraft,
} from '../lib/recurringAppointments'
import {
  buildCoachRsvpAlert,
  isRsvpException,
} from '../lib/sessionRsvp'
import {
  COACH_CALENDAR_EVENT_CATEGORY,
  COACH_CALENDAR_EVENT_CATEGORY_LABEL,
  coachCalendarEventCategoryLabel,
  createCoachCalendarEventDraft,
  normalizeCoachCalendarEvent,
} from '../lib/coachCalendarEvents'
import {
  ATHLETE_CALENDAR_EVENT_CATEGORY,
  ATHLETE_CALENDAR_EVENT_CATEGORY_LABEL,
  athleteCalendarBackend,
  athleteCalendarEventCategoryLabel,
  normalizeAthleteCalendarEvent,
} from '../lib/athleteCalendarEvents'

const ICON = { size: 18, strokeWidth: 1.75 }
const DAY_MS = 86400000
const UPCOMING_HORIZON_DAYS = 84

const dateKey = (date) => scheduleDateKey(date, DEFAULT_COACH_SCHEDULE_TIMEZONE)
const mondayOf = (input) => {
  const date = new Date(input)
  date.setHours(12, 0, 0, 0)
  const day = date.getDay() || 7
  date.setDate(date.getDate() - day + 1)
  return date
}
const addDays = (date, days) =>
  new Date(new Date(date).getTime() + days * DAY_MS)

export default function CoachSessionCalendar({
  clients = [],
  assignments = [],
  coachEmail = 'Coach',
  onOpenClientProfile,
  initialClientId = '',
  initialOpenComposer = false,
  onComposerOpened,
  onScheduleComplete,
  initialFocusedSessionId = null,
  onFocusedSessionOpened,
}) {
  const [viewMode, setViewMode] = useState(COACH_CALENDAR_VIEW.DAY)
  const [anchor, setAnchor] = useState(new Date())
  const [selectedDayKey, setSelectedDayKey] = useState(() => dateKey(new Date()))
  const [sessions, setSessions] = useState([])
  const [calendarEvents, setCalendarEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [calendarLoadIssue, setCalendarLoadIssue] = useState('')
  const latestLoadId = useRef(0)
  const [showComposer, setShowComposer] = useState(initialOpenComposer)
  const [showEventComposer, setShowEventComposer] = useState(false)
  const [showAddMenu, setShowAddMenu] = useState(false)
  const [showScreenshotImport, setShowScreenshotImport] = useState(false)
  const [repeatSelection, setRepeatSelection] = useState([])
  const [repeatMode, setRepeatMode] = useState(false)
  const [repeatEndDate, setRepeatEndDate] = useState('')
  const [repeatSaving, setRepeatSaving] = useState(false)
  const [scheduling, setScheduling] = useState(false)
  const [eventSaving, setEventSaving] = useState(false)
  const [editingPrivateEvent, setEditingPrivateEvent] = useState(null)
  const [eventDraft, setEventDraft] = useState(() =>
    createCoachCalendarEventDraft(dateKey(new Date())),
  )
  const [draft, setDraft] = useState({
    athleteId: '',
    businessClientId: '',
    sessionDate: dateKey(new Date()),
    startTime: '09:00',
    durationMinutes: '60',
    coachNote: '',
    assignmentId: null,
    locationType: 'default',
    locationName: '',
    assignments: [],
    recurrence: emptyRecurrenceDraft(),
  })

  useEffect(() => {
    if (!initialClientId) return
    const client = clients.find((entry) => {
      const businessClientId = resolveRecordBusinessClientId(entry)
      const athleteId = resolveAthleteDataId(entry)
      return (
        String(businessClientId ?? '') === String(initialClientId) ||
        String(athleteId ?? '') === String(initialClientId)
      )
    })
    if (!client) return

    setDraft((current) => ({
      ...current,
      businessClientId: resolveRecordBusinessClientId(client) ?? '',
      athleteId: resolveAthleteDataId(client) ?? '',
    }))
  }, [initialClientId, clients])

  useEffect(() => {
    if (!initialOpenComposer) return
    setShowComposer(true)
    onComposerOpened?.()
  }, [initialOpenComposer, onComposerOpened])

  const openScheduleComposer = () => {
    setShowAddMenu(false)
    setDraft((current) => ({ ...current, sessionDate: selectedDayKey }))
    setShowComposer(true)
  }

  const openPrivateEventComposer = () => {
    setShowAddMenu(false)
    setEditingPrivateEvent(null)
    setEventDraft(createCoachCalendarEventDraft(selectedDayKey))
    setShowEventComposer(true)
  }

  const openPrivateEventEditor = (event) => {
    setEditingPrivateEvent(event)
    setEventDraft({
      title: event.title ?? '',
      eventDate: event.eventDate ?? event.sessionDate ?? selectedDayKey,
      startTime: String(event.startTime ?? '').slice(0, 5),
      durationMinutes: String(event.durationMinutes ?? 60),
      category:
        event.category ??
        (event.isAthletePrivateEvent
          ? ATHLETE_CALENDAR_EVENT_CATEGORY.PERSONAL
          : COACH_CALENDAR_EVENT_CATEGORY.PERSONAL),
      locationName: event.locationName ?? '',
      notes: event.notes ?? '',
    })
    setShowEventComposer(true)
  }

  const weekStart = useMemo(() => mondayOf(anchor), [anchor])
  const monthDays = useMemo(() => buildCoachMonthDays(anchor), [anchor])
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart],
  )
  const weekDayKeys = useMemo(
    () => weekDays.map((day) => dateKey(day)),
    [weekDays],
  )
  const todayKey = dateKey(new Date())
  const now = useMemo(() => new Date(), [sessions, selectedDayKey, todayKey])

  const loadSessions = useCallback(async () => {
    const loadId = ++latestLoadId.current
    setLoading(true)
    const startDate = dateKey(addDays(anchor, -42))
    const endDate = addDaysKey(startDate, 168)

    try {
      const [sessionResult, eventResult, personalResult] =
        await Promise.allSettled([
          coachBackend.listScheduledSessions({ startDate, endDate }),
          coachBackend.listCoachCalendarEvents({ startDate, endDate }),
          athleteCalendarBackend.list({ startDate, endDate }),
        ])

      if (loadId !== latestLoadId.current) return

      // Each calendar source owns its own rows. A failed refresh must never
      // replace a known schedule with an empty calendar or erase private blocks.
      if (sessionResult.status === 'fulfilled') {
        setSessions(sessionResult.value.map(normalizeScheduledSession).filter(Boolean))
      }
      if (eventResult.status === 'fulfilled' || personalResult.status === 'fulfilled') {
        setCalendarEvents((current) => [
          ...(eventResult.status === 'fulfilled'
            ? eventResult.value.map(normalizeCoachCalendarEvent).filter(Boolean)
            : current.filter((item) => item.isCoachPrivateEvent)),
          ...(personalResult.status === 'fulfilled'
            ? personalResult.value.map(normalizeAthleteCalendarEvent).filter(Boolean)
            : current.filter((item) => item.isAthletePrivateEvent)),
        ])
      }

      const failures = [sessionResult, eventResult, personalResult]
        .filter((result) => result.status === 'rejected')
        .map((result) => result.reason)
        .filter((error) =>
          !/coach_scheduled_sessions|coach_calendar_events|migration|does not exist/i.test(
            error?.message ?? '',
          ),
        )

      const issue = failures.length
        ? 'Some calendar sources could not refresh. Existing appointments are preserved, but availability is not confirmed. Retry before booking.'
        : ''
      setCalendarLoadIssue(issue)
      if (issue) appUi.toast(issue, 'error')
    } catch (error) {
      if (loadId !== latestLoadId.current) return
      setCalendarLoadIssue(
        'Calendar could not refresh. Your previous appointments remain visible; retry before booking.',
      )
      appUi.toast(error?.message ?? 'Could not load calendar.', 'error')
    } finally {
      if (loadId === latestLoadId.current) setLoading(false)
    }
  }, [anchor])

  useEffect(() => {
    if (viewMode !== COACH_CALENDAR_VIEW.WEEK) return
    setSelectedDayKey((current) =>
      weekDayKeys.includes(current) ? current : dateKey(anchor),
    )
  }, [anchor, viewMode, weekDayKeys])

  useEffect(() => {
    loadSessions()
  }, [loadSessions])

  useEffect(() => {
    const refreshFromAva = () => {
      void loadSessions()
    }

    window.addEventListener('avaren:coach-calendar-updated', refreshFromAva)
    return () => {
      window.removeEventListener('avaren:coach-calendar-updated', refreshFromAva)
    }
  }, [loadSessions])

  useEffect(() => {
    const refetchOnFocus = () => {
      if (document.visibilityState === 'visible') {
        loadSessions()
      }
    }

    document.addEventListener('visibilitychange', refetchOnFocus)
    window.addEventListener('focus', loadSessions)

    return () => {
      document.removeEventListener('visibilitychange', refetchOnFocus)
      window.removeEventListener('focus', loadSessions)
    }
  }, [loadSessions])

  const sessionDetail = useCoachSessionDetail({
    clients,
    assignments,
    onOpenClientProfile,
    sessions,
    setSessions,
    onLoadSessions: loadSessions,
    calendarItems: calendarEvents,
    onMutated: () => {
      window.dispatchEvent(new Event('avaren:coach-today-updated'))
    },
  })

  useEffect(() => {
    if (!initialFocusedSessionId || loading) return

    const session = sessions.find((entry) => entry.id === initialFocusedSessionId)
    if (!session) return

    sessionDetail.openSession(session)
    onFocusedSessionOpened?.()
  }, [
    initialFocusedSessionId,
    loading,
    onFocusedSessionOpened,
    sessionDetail,
    sessions,
  ])

  useEffect(() => {
    if (!draft.athleteId) {
      setDraft((current) => ({ ...current, assignments: [] }))
      return
    }

    setDraft((current) => ({
      ...current,
      assignments: assignments.filter(
        (item) =>
          item.athlete_id === draft.athleteId &&
          ['assigned', 'started'].includes(item.status),
      ),
    }))
  }, [draft.athleteId, assignments])

  const clientByAthleteId = useMemo(
    () =>
      Object.fromEntries(
        clients
          .map((client) => [resolveAthleteDataId(client), client])
          .filter(([athleteId]) => Boolean(athleteId)),
      ),
    [clients],
  )

  const clientByBusinessClientId = useMemo(
    () =>
      Object.fromEntries(
        clients
          .map((client) => [resolveRecordBusinessClientId(client), client])
          .filter(([businessClientId]) => Boolean(businessClientId)),
      ),
    [clients],
  )

  const resolveClientForSession = useCallback(
    (session) =>
      clientByBusinessClientId[session?.businessClientId] ??
      clientByAthleteId[session?.athleteId] ??
      null,
    [clientByBusinessClientId, clientByAthleteId],
  )

  const sortedSessions = useMemo(
    () => sortScheduledSessions(sessions),
    [sessions],
  )

  const scheduleItems = useMemo(
    () => sortScheduledSessions([...sessions, ...calendarEvents]),
    [sessions, calendarEvents],
  )

  const dayCounts = useMemo(
    () => countActiveAppointmentsByDay(scheduleItems, weekDayKeys),
    [scheduleItems, weekDayKeys],
  )

  const agendaDayKey = selectedDayKey

  const agendaSessions = useMemo(
    () => appointmentsForCoachDayAgenda(scheduleItems, agendaDayKey),
    [scheduleItems, agendaDayKey],
  )

  const nextAppointment = useMemo(
    () =>
      identifyNextCoachAppointment(sortedSessions, {
        now,
        dayKey: agendaDayKey,
      }),
    [sortedSessions, now, agendaDayKey],
  )

  const emptyHint = useMemo(
    () => formatCoachCalendarEmptyHint(sortedSessions),
    [sortedSessions],
  )

  const todayRsvpAlerts = useMemo(
    () =>
      agendaSessions
        .filter(isRsvpException)
        .map((session) => ({
          id: session.id,
          message: buildCoachRsvpAlert(
            session,
            getClientDisplayName(resolveClientForSession(session) ?? {}),
          ),
        }))
        .filter((entry) => entry.message),
    [agendaSessions, resolveClientForSession],
  )

  const jumpToToday = () => {
    const current = new Date()
    setAnchor(current)
    setSelectedDayKey(dateKey(current))
    setViewMode(COACH_CALENDAR_VIEW.DAY)
  }

  const shiftSelectedDay = (delta) => {
    const nextKey = addDaysKey(selectedDayKey, delta)
    setSelectedDayKey(nextKey)
    setAnchor(new Date(`${nextKey}T12:00:00`))
  }

  const toggleRepeatSelection = (sessionId) => {
    setRepeatSelection(current => current.includes(sessionId)
      ? current.filter(id => id !== sessionId)
      : [...current, sessionId])
  }

  const saveSelectedRepeats = async () => {
    const selected = scheduleItems.filter(item => repeatSelection.includes(item.id))
    if (!selected.length || !repeatEndDate || repeatSaving) return
    const plans = selected.map(session => {
      const startsOn = addDaysKey(session.sessionDate ?? session.eventDate, 7)
      const client = resolveClientForSession(session)
      return {
        session, startsOn,
        isEvent: Boolean(session.isCoachPrivateEvent),
        businessClientId: resolveRecordBusinessClientId(client),
      }
    })
    if (plans.some(plan => plan.isEvent) && plans.some(plan => !plan.isEvent)) {
      appUi.toast('Repeat training sessions and ordinary events separately to keep each batch safe.', 'error')
      return
    }
    if (plans.some(plan => (!plan.isEvent && !plan.businessClientId) || plan.startsOn > repeatEndDate)) {
      appUi.toast('Choose a later end date and check each client.', 'error')
      return
    }
    // Check ordinary-event dates against the current calendar before writing.
    // This prevents the most common partial-import scenario from predictable overlaps.
    const plannedEvents = []
    for (const plan of plans.filter(value => value.isEvent)) {
      for (let date = plan.startsOn; date <= repeatEndDate; date = addDaysKey(date, 7)) {
        plannedEvents.push({ ...plan.session, repeatSourceId: plan.session.id, sessionDate: date, eventDate: date, status: 'scheduled' })
        if (plannedEvents.length > 60) {
          appUi.toast('Choose a shorter timeframe (60 event occurrences maximum per batch).', 'error')
          return
        }
      }
    }
    // Fail closed on overlaps within the proposed batch and against loaded items.
    // Prevent conflicts involving different titles and overlapping durations.
    const toWindow = calendarRepeatWindow
    const overlaps = (a, b) => a.date === b.date && a.start < b.end && b.start < a.end
    const proposedWindows = plannedEvents.map(toWindow)
    const occupiedWindows = scheduleItems.filter(item => item.status !== 'cancelled').map(toWindow).filter(Boolean)
    if (proposedWindows.some(window => !window || occupiedWindows.some(existing => overlaps(window, existing))) ||
        proposedWindows.some((window, index) => proposedWindows.slice(index + 1).some(other => overlaps(window, other)))) {
      appUi.toast('Some repeated events overlap another appointment. Nothing was created; adjust dates or times first.', 'error')
      return
    }
    setRepeatSaving(true)
    try {
      // Preserve every original appointment. Each chosen weekday becomes its
      // own recurrence series, starting the following week.
      let created = 0
      for (const plan of plans) {
        if (plan.isEvent) continue
        await coachBackend.createRecurringAppointmentSeries({
          businessClientId: plan.businessClientId,
          startsOn: plan.startsOn,
          startTime: String(plan.session.startTime).slice(0, 5),
          durationMinutes: Number(plan.session.durationMinutes),
          weekdays: [new Date(plan.startsOn + 'T12:00:00Z').getUTCDay()],
          endsOn: repeatEndDate,
          scheduleTimezone: DEFAULT_COACH_SCHEDULE_TIMEZONE,
          coachNote: plan.session.coachNote ?? '',
          assignmentId: plan.session.assignmentId ?? null,
          locationType: plan.session.locationType ?? 'default',
          locationName: plan.session.locationName ?? '',
          existingItems: scheduleItems,
        })
        created += 1
      }
      if (plannedEvents.length) {
        await coachBackend.createCoachCalendarEventBatch({
          events: plannedEvents.map(event => ({
            repeatSourceId: event.repeatSourceId,
            title: event.title,
            eventDate: event.eventDate,
            startTime: String(event.startTime).slice(0, 5),
            durationMinutes: Number(event.durationMinutes),
            category: event.category ?? 'personal',
            notes: event.notes ?? '',
            locationName: event.locationName ?? '',
          })),
          existingItems: scheduleItems,
        })
        created += plans.filter(plan => plan.isEvent).length
      }
      setRepeatSelection([])
      setRepeatEndDate('')
      await loadSessions()
      appUi.toast(created + ' repeating schedules created. Original appointments unchanged.', 'success')
    } catch (error) {
      appUi.toast(error.message ?? 'Could not create all repeats. Review the calendar before retrying.', 'error')
      await loadSessions()
    } finally {
      setRepeatSaving(false)
    }
  }

  const renderAgendaList = (items, { dayKey = agendaDayKey } = {}) => {
    if (!items.length) {
      return (
        <div className="coach-session-calendar-empty">
          <p>Nothing scheduled {dayKey === todayKey ? 'today' : 'this day'}</p>
          <button
            type="button"
            className="gold-button machined coach-primary-action"
            onClick={openScheduleComposer}
          >
            Schedule appointment
          </button>
        </div>
      )
    }

    return (
      <div className="coach-session-calendar-list">
        {items.map((session) =>
          session.isCoachPrivateEvent || session.isAthletePrivateEvent ? (
            <div key={session.id} className="coach-calendar-repeat-item">
              {session.isCoachPrivateEvent ? (
                <label className="coach-calendar-repeat-select" hidden={!repeatMode}>
                  <input type="checkbox" aria-label={'Repeat event ' + session.title + ' on ' + session.eventDate}
                    checked={repeatSelection.includes(session.id)}
                    onChange={() => toggleRepeatSelection(session.id)} />
                  <span>Repeat</span>
                </label>
              ) : null}
            <button
              type="button"
              className="coach-calendar-private-event"
              data-testid="coach-private-calendar-event"
              onClick={() => openPrivateEventEditor(session)}
            >
              <div>
                <strong>
                  {formatTime12Hour(session.startTime)} · {session.title}
                </strong>
                <span>
                  {session.isAthletePrivateEvent
                    ? athleteCalendarEventCategoryLabel(session)
                    : coachCalendarEventCategoryLabel(session)}
                  {session.locationName ? ` · ${session.locationName}` : ''}
                </span>
              </div>
              <em>Private</em>
            </button>
            </div>
          ) : (
            <div key={session.id} className="coach-calendar-repeat-item">
              {!session.recurrenceSeriesId && !session.recurrence_series_id ? (
                <label className="coach-calendar-repeat-select" hidden={!repeatMode}>
                  <input type="checkbox" aria-label={'Repeat ' + (getClientDisplayName(resolveClientForSession(session) ?? {}) || 'session') + ' on ' + session.sessionDate}
                    checked={repeatSelection.includes(session.id)}
                    onChange={() => toggleRepeatSelection(session.id)} />
                  <span>Select to repeat</span>
                </label>
              ) : null}
            <CoachAppointmentCard
              key={session.id}
              session={session}
              client={resolveClientForSession(session)}
              onClick={sessionDetail.openSession}
              isPast={isPastCoachAppointment(session, now)}
              isNext={nextAppointment?.id === session.id}
            />
            </div>
          ),
        )}
      </div>
    )
  }

  const handleSchedule = async () => {
    if (!draft.businessClientId) {
      appUi.toast('Select a client.', 'error')
      return
    }

    const recurrenceError = validateRecurrenceDraft(
      draft.recurrence ?? emptyRecurrenceDraft(),
      draft.sessionDate,
    )
    if (recurrenceError) {
      appUi.toast(recurrenceError, 'error')
      return
    }

    if (
      isScheduleTimeInPast({
        sessionDate: draft.sessionDate,
        startTime: draft.startTime,
        scheduleTimezone: DEFAULT_COACH_SCHEDULE_TIMEZONE,
      })
    ) {
      appUi.toast('That time has already passed.', 'error')
      return
    }

    setScheduling(true)

    const scheduledDate = draft.sessionDate
    const scheduledTime = draft.startTime

    try {
      const selectedClient =
        clientByBusinessClientId[draft.businessClientId] ??
        clientByAthleteId[draft.athleteId] ??
        null

      if (draft.recurrence?.enabled) {
        const weekdays = resolveRecurrenceWeekdays({
          mode: draft.recurrence.mode,
          weekdays: draft.recurrence.weekdays,
          startsOn: draft.sessionDate,
        })

        await coachBackend.createRecurringAppointmentSeries({
          businessClientId:
            resolveRecordBusinessClientId(selectedClient) ??
            draft.businessClientId ??
            null,
          startsOn: draft.sessionDate,
          startTime: draft.startTime,
          durationMinutes: draft.durationMinutes
            ? Number(draft.durationMinutes)
            : 60,
          weekdays,
          endsOn:
            draft.recurrence.endType === RECURRENCE_END.ON_DATE
              ? draft.recurrence.endsOn
              : null,
          occurrenceLimit:
            draft.recurrence.endType === RECURRENCE_END.AFTER_COUNT
              ? Number(draft.recurrence.occurrenceLimit)
              : null,
          scheduleTimezone: DEFAULT_COACH_SCHEDULE_TIMEZONE,
          coachNote: draft.coachNote.trim(),
          assignmentId: draft.assignmentId ?? null,
          locationType: draft.locationType ?? 'default',
          locationName: draft.locationName ?? '',
          existingItems: scheduleItems,
        })
      } else {
        const created = await coachBackend.createScheduledSession({
          athleteId: resolveAthleteDataId(selectedClient) ?? null,
          businessClientId:
            resolveRecordBusinessClientId(selectedClient) ??
            draft.businessClientId ??
            null,
          sessionDate: scheduledDate,
          startTime: scheduledTime,
          durationMinutes: draft.durationMinutes
            ? Number(draft.durationMinutes)
            : null,
          coachNote: draft.coachNote.trim(),
          assignmentId: draft.assignmentId ?? null,
          locationType: draft.locationType ?? 'default',
          locationName: draft.locationName ?? '',
          existingSessions: scheduleItems,
        })
        logAppointmentCreate({
          success: true,
          selectedLocalDate: scheduledDate,
          selectedLocalTime: scheduledTime,
          timezone: DEFAULT_COACH_SCHEDULE_TIMEZONE,
          row: created,
        })
        if (draft.athleteId) {
          logCoachCreateCheckpoint(created, { expectedAthleteId: draft.athleteId })
        }
      }

      setShowComposer(false)
      setDraft((current) => ({
        ...current,
        coachNote: '',
        sessionDate: dateKey(new Date()),
        startTime: '09:00',
        durationMinutes: '60',
        assignmentId: null,
        recurrence: emptyRecurrenceDraft(),
      }))
      appUi.toast(
        draft.recurrence?.enabled
          ? 'Recurring appointments saved.'
          : `Session scheduled · ${formatScheduleDateLong(scheduledDate)} · ${formatTime12Hour(scheduledTime)}`,
        'success',
      )
      await loadSessions()
      window.dispatchEvent(new Event('avaren:coach-today-updated'))
      setSelectedDayKey(scheduledDate)
      setAnchor(new Date(`${scheduledDate}T12:00:00`))
      onScheduleComplete?.()
    } catch (error) {
      logAppointmentCreate({
        success: false,
        selectedLocalDate: scheduledDate,
        selectedLocalTime: scheduledTime,
        timezone: DEFAULT_COACH_SCHEDULE_TIMEZONE,
        error,
      })
      appUi.toast(
        error.message ??
          appointmentLinkageUserMessage(error.message) ??
          'Could not schedule session.',
        'error',
      )
    } finally {
      setScheduling(false)
    }
  }

  const handleSaveScreenshotEntries = async (rows) => {
    const failedIds = []
    const failures = []
    for (const row of rows) {
      try {
        if (row.suggestedType === 'training_candidate') {
          const client = clients.find(entry => String(resolveRecordBusinessClientId(entry)) === String(row.businessClientId))
          if (!client) throw new Error('Select an existing client.')
          await coachBackend.createScheduledSession({
            businessClientId: row.businessClientId,
            athleteId: resolveAthleteDataId(client) ?? null,
            sessionDate: row.date,
            startTime: row.startTime,
            durationMinutes: Number(row.durationMinutes),
            coachNote: 'Imported from calendar screenshot',
            assignmentId: null,
            locationType: 'default',
            locationName: '',
            existingSessions: scheduleItems,
          })
        } else {
          await coachBackend.createCoachCalendarEvent({
            title: row.title,
            eventDate: row.date,
            startTime: row.startTime,
            durationMinutes: Number(row.durationMinutes),
            category: COACH_CALENDAR_EVENT_CATEGORY.PERSONAL,
            notes: 'Imported from calendar screenshot',
            locationName: '',
            existingItems: scheduleItems,
          })
        }
      } catch (error) {
        failedIds.push(row.id)
        failures.push({
          id: row.id,
          title: row.title,
          reason: String(error?.message || error?.details || error?.code || 'Unknown save error').slice(0, 300),
        })
      }
    }
    await loadSessions()
    if (rows.length > failedIds.length) appUi.toast((rows.length - failedIds.length) + ' calendar events added.', 'success')
    return { failedIds, failures, savedCount: rows.length - failedIds.length }
  }

  const handleSavePrivateEvent = async () => {
    const title = eventDraft.title.trim()
    if (!title) {
      appUi.toast('Add a title for this event.', 'error')
      return
    }

    if (
      isScheduleTimeInPast({
        sessionDate: eventDraft.eventDate,
        startTime: eventDraft.startTime,
        scheduleTimezone: DEFAULT_COACH_SCHEDULE_TIMEZONE,
      })
    ) {
      appUi.toast('That time has already passed.', 'error')
      return
    }

    setEventSaving(true)
    try {
      const payload = {
        title,
        eventDate: eventDraft.eventDate,
        startTime: eventDraft.startTime,
        durationMinutes: Number(eventDraft.durationMinutes) || 60,
        category: eventDraft.category,
        notes: eventDraft.notes.trim(),
        locationName: eventDraft.locationName.trim(),
      }

      if (editingPrivateEvent?.isAthletePrivateEvent) {
        await athleteCalendarBackend.update(editingPrivateEvent.id, payload)
      } else if (editingPrivateEvent?.isCoachPrivateEvent) {
        await coachBackend.updateCoachCalendarEvent(
          editingPrivateEvent.id,
          {
            ...payload,
            existingItems: scheduleItems,
          },
        )
      } else {
        await coachBackend.createCoachCalendarEvent({
          ...payload,
          existingItems: scheduleItems,
        })
      }

      setShowEventComposer(false)
      setEditingPrivateEvent(null)
      setSelectedDayKey(eventDraft.eventDate)
      setAnchor(new Date(`${eventDraft.eventDate}T12:00:00`))
      setEventDraft(createCoachCalendarEventDraft(eventDraft.eventDate))
      appUi.toast(
        editingPrivateEvent ? 'Private event updated.' : 'Private calendar event added.',
        'success',
      )
      await loadSessions()
    } catch (error) {
      appUi.toast(
        error.message === 'calendar_overlap'
          ? 'That time overlaps something already on your calendar.'
          : error.message ?? 'Could not add calendar event.',
        'error',
      )
    } finally {
      setEventSaving(false)
    }
  }

  const handleDeletePrivateEvent = async () => {
    if (!editingPrivateEvent) return

    const confirmed = await appUi.confirm({
      message: `Delete “${editingPrivateEvent.title}” from your calendar?`,
      confirmLabel: 'Delete event',
      tone: 'danger',
    })
    if (!confirmed) return

    setEventSaving(true)
    try {
      if (editingPrivateEvent.isAthletePrivateEvent) {
        await athleteCalendarBackend.remove(editingPrivateEvent.id)
      } else {
        await coachBackend.deleteCoachCalendarEvent(editingPrivateEvent.id)
      }
      setShowEventComposer(false)
      setEditingPrivateEvent(null)
      appUi.toast('Private event deleted.', 'success')
      await loadSessions()
    } catch (error) {
      appUi.toast(error.message ?? 'Could not delete event.', 'error')
    } finally {
      setEventSaving(false)
    }
  }

  const dayHeading = formatCoachCalendarDayHeading(agendaDayKey)
  const weekHeading = formatCoachCalendarWeekHeading(dateKey(weekDays[0]))
  const monthHeading = formatCoachCalendarMonthHeading(anchor)

  const shiftMonth = (delta) => {
    const nextKey = shiftCalendarSelectionMonth(selectedDayKey, delta)
    setSelectedDayKey(nextKey)
    setAnchor(new Date(`${nextKey}T12:00:00`))
  }

  const shiftCalendarPeriod = (delta) => {
    if (viewMode === COACH_CALENDAR_VIEW.MONTH) {
      shiftMonth(delta)
      return
    }
    if (viewMode === COACH_CALENDAR_VIEW.WEEK) {
      const nextKey = shiftCalendarSelectionWeek(selectedDayKey, delta)
      setSelectedDayKey(nextKey)
      setAnchor(new Date(`${nextKey}T12:00:00`))
      return
    }
    shiftSelectedDay(delta)
  }

  const calendarSwipe = useCalendarSwipe(() => shiftCalendarPeriod(-1), () => shiftCalendarPeriod(1))

  const goToTodayInCurrentView = () => {
    const current = new Date()
    setAnchor(current)
    setSelectedDayKey(dateKey(current))
  }

  const periodHeading =
    viewMode === COACH_CALENDAR_VIEW.MONTH
      ? monthHeading
      : viewMode === COACH_CALENDAR_VIEW.WEEK
        ? weekHeading
        : dayHeading

  const previousPeriodLabel =
    viewMode === COACH_CALENDAR_VIEW.MONTH
      ? 'Previous month'
      : viewMode === COACH_CALENDAR_VIEW.WEEK
        ? 'Previous week'
        : 'Previous day'

  const nextPeriodLabel =
    viewMode === COACH_CALENDAR_VIEW.MONTH
      ? 'Next month'
      : viewMode === COACH_CALENDAR_VIEW.WEEK
        ? 'Next week'
        : 'Next day'

  const dayItemsByKey = useMemo(() => {
    const groups = {}
    scheduleItems.forEach((item) => {
      const key = String(item.sessionDate ?? '')
      if (!groups[key]) groups[key] = []
      groups[key].push(item)
    })
    return groups
  }, [scheduleItems])

  const selectedCalendarItems = dayItemsByKey[selectedDayKey] ?? []
  const selectedDayAvailability = useMemo(
    () => buildCoachDayAvailability(selectedCalendarItems, {
      // Do not offer expired time slots when a client asks about today.
      notBeforeTime: selectedDayKey < todayKey
        ? '21:00'
        : selectedDayKey === todayKey
          ? coachLocalClockTime()
          : null,
    }),
    [selectedCalendarItems, selectedDayKey, todayKey],
  )
  const selectedTrainingCount = selectedCalendarItems.filter(item => !item.isCoachPrivateEvent && !item.isAthletePrivateEvent).length
  const selectedEventCount = selectedCalendarItems.length - selectedTrainingCount
  const todayItems = dayItemsByKey[todayKey] ?? []
  const todayClientSessions = todayItems.filter(
    (item) => !item.isCoachPrivateEvent && !item.isAthletePrivateEvent,
  )
  const weekItems = weekDayKeys.flatMap((key) => dayItemsByKey[key] ?? [])
  const weekClientSessions = weekItems.filter(
    (item) => !item.isCoachPrivateEvent && !item.isAthletePrivateEvent,
  )
  const nextCalendarSession = identifyNextCoachAppointment(sortedSessions, { now })
  const nextCalendarClient = nextCalendarSession
    ? getClientDisplayName(resolveClientForSession(nextCalendarSession) ?? {})
    : ''
  const weekOpenDays = weekDayKeys.filter(
    (key) => (dayItemsByKey[key] ?? []).length === 0,
  ).length

  return (
    <section className="coach-session-calendar-screen" {...calendarSwipe}>
      <header className="coach-session-calendar-header">
        <div className="coach-session-calendar-title-row">
          <div>
            <span className="eyebrow">SCHEDULE</span>
            <h1>Calendar</h1>
          </div>

          <div className="coach-calendar-add-menu-wrap">
            <button
              type="button"
              className="gold-button machined coach-primary-action coach-calendar-add-trigger"
              data-testid="coach-calendar-quick-add"
              onClick={openScheduleComposer}
              aria-label="Schedule personal training"
            >
              <Plus {...ICON} />
              Add
            </button>
            <button
              type="button"
              className="coach-calendar-add-options"
              data-testid="coach-calendar-add-trigger"
              aria-label="More calendar actions"
              aria-expanded={showAddMenu}
              aria-haspopup="menu"
              onClick={() => setShowAddMenu((current) => !current)}
            >
              <ChevronDown size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>

            {showAddMenu ? (
              <div
                className="coach-calendar-add-menu"
                role="menu"
                data-testid="coach-calendar-add-menu"
              >
                <button type="button" role="menuitem" data-testid="coach-calendar-import-screenshot" onClick={() => { setShowAddMenu(false); setShowScreenshotImport(true) }}>
                  <span><strong>Import screenshot</strong><small>Google Calendar photo · review with AVA</small></span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="coach-calendar-repeat-appointments"
                  onClick={() => {
                    setShowAddMenu(false)
                    setRepeatMode(true)
                    setRepeatSelection([])
                  }}
                >
                  <span>
                    <strong>Repeat appointments</strong>
                    <small>Select existing appointments to repeat</small>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="coach-add-private-event-button"
                  onClick={openPrivateEventComposer}
                >
                  <span>
                    <strong>Private event</strong>
                    <small>Personal, admin, meeting, or unavailable time</small>
                  </span>
                </button>
              </div>
            ) : null}
          </div>
        </div>

        <div className="coach-calendar-command-bar">
          <div
            className="coach-session-calendar-view-toggle"
            role="tablist"
            aria-label="Calendar view"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === COACH_CALENDAR_VIEW.MONTH}
              className={viewMode === COACH_CALENDAR_VIEW.MONTH ? 'active' : ''}
              data-testid="coach-calendar-view-month"
              onClick={() => setViewMode(COACH_CALENDAR_VIEW.MONTH)}
            >
              Month
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === COACH_CALENDAR_VIEW.WEEK}
              className={viewMode === COACH_CALENDAR_VIEW.WEEK ? 'active' : ''}
              data-testid="coach-calendar-view-week"
              onClick={() => setViewMode(COACH_CALENDAR_VIEW.WEEK)}
            >
              Week
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === COACH_CALENDAR_VIEW.DAY}
              className={viewMode === COACH_CALENDAR_VIEW.DAY ? 'active' : ''}
              data-testid="coach-calendar-view-day"
              onClick={() => setViewMode(COACH_CALENDAR_VIEW.DAY)}
            >
              Day
            </button>
          </div>

          <div className="coach-calendar-period-control">
            <button
              type="button"
              aria-label={previousPeriodLabel}
              onClick={() => shiftCalendarPeriod(-1)}
            >
              <ChevronLeft {...ICON} />
            </button>
            <strong>{periodHeading}</strong>
            <button
              type="button"
              aria-label={nextPeriodLabel}
              onClick={() => shiftCalendarPeriod(1)}
            >
              <ChevronRight {...ICON} />
            </button>
          </div>

          <button
            type="button"
            className="coach-calendar-today-control"
            data-testid="coach-calendar-jump-today"
            onClick={goToTodayInCurrentView}
          >
            Today
          </button>
        </div>
      </header>

      {calendarLoadIssue ? (
        <div className="coach-calendar-data-warning" role="alert">
          <span>{calendarLoadIssue}</span>
          <button type="button" onClick={() => void loadSessions()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Retry calendar'}
          </button>
        </div>
      ) : null}

      {repeatMode ? (
        <section className="coach-calendar-bulk-tools is-active" aria-label="Repeat selection">
          <div className="coach-calendar-workflow-actions">
            <span>Select appointments to repeat</span>
            <button
              type="button"
              className="coach-calendar-today-control"
              onClick={() => { setRepeatMode(false); setRepeatSelection([]) }}
            >
              Done selecting
            </button>
          </div>
        </section>
      ) : null}

      {viewMode === COACH_CALENDAR_VIEW.MONTH ? (
        <section className="coach-calendar-month-view" data-testid="coach-calendar-month-grid">
          <div className="coach-calendar-month-weekdays" aria-hidden="true">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>
          <div className="coach-calendar-month-grid">
            {monthDays.map(({ date, key, inCurrentMonth }) => {
              const items = dayItemsByKey[key] ?? []
              const isToday = key === todayKey
              const clientCount = items.filter(
                (item) => !item.isCoachPrivateEvent && !item.isAthletePrivateEvent,
              ).length
              const privateCount = items.length - clientCount
              return (
                <button
                  key={key}
                  type="button"
                  className={`coach-calendar-month-day${inCurrentMonth ? '' : ' is-outside'}${isToday ? ' is-today' : ''}${key === selectedDayKey ? ' is-selected' : ''}${items.length ? ' has-items' : ''}`}
                  aria-pressed={key === selectedDayKey}
                  aria-current={key === todayKey ? 'date' : undefined}
                  onClick={() => {
                    setSelectedDayKey(key)
                    setAnchor(date)
                  }}
                  aria-label={`${formatCoachCalendarDayHeading(key)}, ${items.length} calendar item${items.length === 1 ? '' : 's'}`}
                >
                  <span className="coach-calendar-month-date">{date.getDate()}</span>
                  <div className="coach-calendar-month-events" aria-hidden="true">
                    {items.some((item) => !item.isCoachPrivateEvent && !item.isAthletePrivateEvent) ? (
                      <span className="is-client" />
                    ) : null}
                    {items.some((item) => item.isCoachPrivateEvent || item.isAthletePrivateEvent) ? (
                      <span className="is-private" />
                    ) : null}
                  </div>
                  {items.length > 0 ? (
                    <small>
                      {clientCount ? `${clientCount} client${clientCount === 1 ? '' : 's'}` : ''}
                      {clientCount && privateCount ? ' · ' : ''}
                      {privateCount ? `${privateCount} private` : ''}
                    </small>
                  ) : null}
                </button>
              )
            })}
          </div>
        </section>
      ) : null}

      {viewMode === COACH_CALENDAR_VIEW.WEEK ? (
        <section className="coach-calendar-week-board" data-testid="coach-calendar-week-grid">
          {weekDays.map((day) => {
            const key = dateKey(day)
            const items = dayItemsByKey[key] ?? []
            const isToday = key === todayKey
            return (
              <article key={key} className={`coach-calendar-week-column${isToday ? ' is-today' : ''}${key === selectedDayKey ? ' is-selected' : ''}`}>
                <button
                  type="button"
                  className="coach-calendar-week-heading"
                  onClick={() => {
                    setSelectedDayKey(key)
                    setAnchor(day)
                  }}
                >
                  <span>{day.toLocaleDateString([], { weekday: 'short' })}</span>
                  <strong>{day.getDate()}</strong>
                  <em>{items.length ? `${items.length} item${items.length === 1 ? '' : 's'}` : 'Open'}</em>
                </button>
                <div className="coach-calendar-week-items">
                  {items.length ? items.map((item) => (
                    <div key={item.id} className="coach-calendar-repeat-item">
                    {!item.isAthletePrivateEvent && !item.recurrenceSeriesId && !item.recurrence_series_id ? (
                      <label className="coach-calendar-repeat-select" hidden={!repeatMode}>
                        <input type="checkbox" aria-label={'Repeat session on ' + item.sessionDate}
                          checked={repeatSelection.includes(item.id)}
                          onChange={() => toggleRepeatSelection(item.id)} />
                        <span>Repeat</span>
                      </label>
                    ) : null}
                    <button
                      type="button"
                      className={`coach-calendar-week-item ${item.isCoachPrivateEvent || item.isAthletePrivateEvent ? 'is-private' : 'is-client'}`}
                      onClick={() => {
                        if (item.isCoachPrivateEvent || item.isAthletePrivateEvent) {
                          setSelectedDayKey(key)
                          setAnchor(day)
                          setViewMode(COACH_CALENDAR_VIEW.DAY)
                        } else {
                          sessionDetail.openSession(item)
                        }
                      }}
                    >
                      <span>{formatTime12Hour(item.startTime)}</span>
                      <strong>
                        {item.isCoachPrivateEvent
                          ? item.title
                          : getClientDisplayName(resolveClientForSession(item) ?? {})}
                      </strong>
                    </button>
                    </div>
                  )) : (
                    <span className="coach-calendar-week-open">No items</span>
                  )}
                </div>
              </article>
            )
          })}
        </section>
      ) : null}

      {viewMode !== COACH_CALENDAR_VIEW.DAY && !loading ? (
        <section className="avaren-calendar-inline-agenda" aria-label="Selected day appointments">
          <div className="avaren-calendar-inline-heading">
            <strong>{formatCoachCalendarDayHeading(selectedDayKey)}</strong>
            <div className="avaren-calendar-day-actions">
              <span>{selectedCalendarItems.length} item{selectedCalendarItems.length === 1 ? '' : 's'}</span>
              <button type="button" className="avaren-calendar-day-create" onClick={openScheduleComposer} aria-label="Schedule training on selected day">
                <Plus size={16} aria-hidden="true" /> Training
              </button>
              <button type="button" className="avaren-calendar-day-create avaren-calendar-day-create--subtle" onClick={openPrivateEventComposer} aria-label="Add private event on selected day">
                <Plus size={16} aria-hidden="true" /> Personal
              </button>
            </div>
          </div>
          {!calendarLoadIssue ? (
            <p className="coach-calendar-availability-inline">
              {selectedDayAvailability.gaps.length} unbooked time block{selectedDayAvailability.gaps.length === 1 ? '' : 's'} in AVAREN
            </p>
          ) : null}
          {renderAgendaList(appointmentsForCoachDayAgenda(scheduleItems, selectedDayKey), { dayKey: selectedDayKey })}
          {!selectedCalendarItems.length ? <p className="avaren-calendar-inline-empty">Nothing scheduled for this day.</p> : null}
        </section>
      ) : null}

      {loading ? (
        <p className="coach-session-calendar-loading">Loading sessions…</p>
      ) : viewMode === COACH_CALENDAR_VIEW.DAY ? (
        <section className="coach-session-calendar-day-block">
          <header className="coach-session-calendar-day-heading">
            <h2>{dayHeading}</h2>
            <button
              type="button"
              className="coach-calendar-today-control"
              onClick={openScheduleComposer}
            >
              <Plus size={16} aria-hidden="true" /> Training
            </button>
            <button
              type="button"
              className="avaren-calendar-day-create avaren-calendar-day-create--subtle"
              onClick={openPrivateEventComposer}
              aria-label="Add personal event to selected day"
            >
              <Plus size={16} aria-hidden="true" /> Personal
            </button>
          </header>

          <section className="coach-calendar-availability" aria-label="Time gaps in your AVAREN calendar">
            <div className="coach-calendar-availability-heading">
              <div>
                <strong>Day at a glance</strong>
                <small>{selectedDayAvailability.windowLabel} · {selectedTrainingCount} training · {selectedEventCount} personal / other</small>
              </div>
              <span>{selectedDayAvailability.occupiedMinutes} min booked</span>
            </div>
            {calendarLoadIssue ? (
              <p className="coach-calendar-availability-caution">
                Availability is unverified while calendar data is unavailable.
              </p>
            ) : selectedDayAvailability.gaps.length ? (
              <div className="coach-calendar-availability-gaps">
                {selectedDayAvailability.gaps.map((gap) => (
                  <button
                    type="button"
                    key={gap.startTime}
                    className="coach-calendar-availability-gap"
                    aria-label={`Schedule in unbooked gap starting ${formatTime12Hour(gap.startTime)}`}
                    onClick={() => {
                      setDraft((current) => ({
                        ...current,
                        sessionDate: selectedDayKey,
                        startTime: gap.startTime,
                        durationMinutes: String(
                          Math.min(Number(current.durationMinutes) || 60, gap.durationMinutes),
                        ),
                      }))
                      setShowComposer(true)
                    }}
                  >
                    <span>{formatTime12Hour(gap.startTime)} – {formatTime12Hour(gap.endTime)}</span>
                    <small>{Math.floor(gap.durationMinutes / 60)}h {gap.durationMinutes % 60 ? `${gap.durationMinutes % 60}m` : ''} unbooked</small>
                    <Plus size={16} aria-hidden="true" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="coach-calendar-availability-caution">{selectedDayKey < todayKey ? 'Past dates are not offered for booking.' : 'No 30-minute unbooked gaps remain in this calendar window.'}</p>
            )}
            <small className="coach-calendar-availability-note">
              Only future gaps can be booked. Unbooked means no overlapping AVAREN entry, not confirmed working hours or outside-calendar availability.
            </small>
          </section>

          {viewMode === COACH_CALENDAR_VIEW.DAY &&
          agendaDayKey === todayKey &&
          todayRsvpAlerts.length > 0 ? (
            <div className="coach-session-rsvp-alerts" role="status">
              {todayRsvpAlerts.map((alert) => (
                <p key={alert.id}>{alert.message}</p>
              ))}
            </div>
          ) : null}

          <CalendarDayTimeline
            items={selectedCalendarItems}
            selectedDayKey={selectedDayKey}
            availabilityVerified={!calendarLoadIssue}
            isLoading={loading}
            getTitle={(item) =>
              item.isCoachPrivateEvent || item.isAthletePrivateEvent
                ? item.title ?? 'Private event'
                : getClientDisplayName(resolveClientForSession(item) ?? {}) || 'Training session'
            }
            getSubtitle={(item) =>
              item.isCoachPrivateEvent || item.isAthletePrivateEvent
                ? (item.locationName || 'Personal time')
                : (item.status === 'scheduled' ? 'Training' : item.status ?? 'Training')
            }
            getKind={(item) =>
              item.isCoachPrivateEvent || item.isAthletePrivateEvent
                ? 'personal'
                : item.status === 'cancelled'
                  ? 'cancelled'
                  : 'training'
            }
            onOpenItem={(item) => {
              if (item.isCoachPrivateEvent || item.isAthletePrivateEvent) {
                openPrivateEventEditor(item)
              } else {
                sessionDetail.openSession(item)
              }
            }}
            onSelectOpenTime={selectedDayKey < todayKey ? undefined : (startTime) => {
              if (isScheduleTimeInPast({
                sessionDate: selectedDayKey,
                startTime,
                scheduleTimezone: DEFAULT_COACH_SCHEDULE_TIMEZONE,
              })) {
                appUi.toast('That time has already passed.', 'error')
                return
              }
              setDraft((current) => ({
                ...current,
                sessionDate: selectedDayKey,
                startTime,
              }))
              setShowComposer(true)
            }}
          />
        </section>
      ) : null}

      {repeatSelection.length ? (
        <section className="coach-calendar-repeat-panel" aria-label="Repeat selected appointments and events">
          <strong>{repeatSelection.length} selected calendar item{repeatSelection.length === 1 ? '' : 's'}</strong>
          <p>Repeat each selected training appointment or event weekly on its existing weekday and time, starting next week. Existing appointments remain unchanged.</p>
          <label>Repeat through
            <input type="date" aria-label="Repeat through date" value={repeatEndDate}
              onChange={event => setRepeatEndDate(event.target.value)} />
          </label>
          <button type="button" className="gold-button machined" disabled={!repeatEndDate || repeatSaving}
            onClick={saveSelectedRepeats}>{repeatSaving ? 'Creating…' : 'Create repeats'}</button>
          <button type="button" disabled={repeatSaving} onClick={() => setRepeatSelection([])}>Clear selection</button>
        </section>
      ) : null}

      <CoachCalendarImportSheet
        open={showScreenshotImport}
        clients={clients}
        existingItems={scheduleItems}
        onClose={() => setShowScreenshotImport(false)}
        onSave={handleSaveScreenshotEntries}
      />

      <CoachCalendarEventSheet
        open={showEventComposer}
        draft={eventDraft}
        submitting={eventSaving}
        onDraftChange={setEventDraft}
        onClose={() => {
          setShowEventComposer(false)
          setEditingPrivateEvent(null)
        }}
        onSubmit={handleSavePrivateEvent}
        title={editingPrivateEvent ? 'Edit private event' : 'Add to your schedule'}
        description={
          editingPrivateEvent?.isAthletePrivateEvent
            ? 'This is your private personal event. It stays private from your clients.'
            : 'Only you can see this event. It blocks the time from client scheduling.'
        }
        categoryOptions={
          editingPrivateEvent?.isAthletePrivateEvent
            ? Object.values(ATHLETE_CALENDAR_EVENT_CATEGORY)
            : Object.values(COACH_CALENDAR_EVENT_CATEGORY)
        }
        categoryLabels={
          editingPrivateEvent?.isAthletePrivateEvent
            ? ATHLETE_CALENDAR_EVENT_CATEGORY_LABEL
            : COACH_CALENDAR_EVENT_CATEGORY_LABEL
        }
        submitLabel={editingPrivateEvent ? 'Save changes' : 'Add to calendar'}
        onDelete={editingPrivateEvent ? handleDeletePrivateEvent : null}
      />

      <CoachScheduleSessionSheet
        open={showComposer}
        clients={clients}
        draft={draft}
        onDraftChange={setDraft}
        onClose={() => setShowComposer(false)}
        onSubmit={handleSchedule}
        submitting={scheduling}
        scheduleTimezone={DEFAULT_COACH_SCHEDULE_TIMEZONE}
      />

      <CoachSessionDetailSheet
        open={Boolean(sessionDetail.activeSession)}
        session={sessionDetail.activeSession}
        client={sessionDetail.activeClient}
        assignments={sessionDetail.assignments}
        passSummary={sessionDetail.activePassSummary}
        onClose={sessionDetail.closeDetail}
        rescheduleMode={sessionDetail.rescheduleMode}
        rescheduleDraft={sessionDetail.rescheduleDraft}
        onRescheduleDraftChange={sessionDetail.setRescheduleDraft}
        onBeginReschedule={sessionDetail.beginReschedule}
        onSaveReschedule={sessionDetail.saveReschedule}
        onViewClient={sessionDetail.handleViewClient}
        onComplete={sessionDetail.handleComplete}
        onApplyPassDebit={undefined}
        onCancel={sessionDetail.handleCancel}
        onMarkMissed={sessionDetail.handleMarkMissed}
        completingSessionId={sessionDetail.completingSessionId}
        passDebitState={sessionDetail.passDebitState}
        passActionBusy={sessionDetail.passActionBusy}
      />

      <CoachPassSelectionModal
        open={false}
        title={
          sessionDetail.passSelection?.mode === 'complete'
            ? 'Which pass should this session use?'
            : 'Choose a training pass'
        }
        description={
          sessionDetail.passSelection?.mode === 'complete'
            ? 'This session is complete. Select the pass that should receive the debit.'
            : 'This client has more than one eligible pass. Select which pass should receive this debit.'
        }
        candidates={sessionDetail.passSelection?.candidates ?? []}
        submitting={sessionDetail.passActionBusy}
        onClose={sessionDetail.closePassSelection}
        onSelect={sessionDetail.handlePassSelection}
      />

      <CoachMissedChargeSheet
        open={false}
        submitting={sessionDetail.passActionBusy}
        onClose={() => sessionDetail.setMissedChargeSession(null)}
        onNoCharge={sessionDetail.handleMissedNoCharge}
        onCharge={undefined}
      />

      <RecurrenceScopeDialog
        open={Boolean(sessionDetail.recurrenceScopePrompt)}
        title={
          sessionDetail.recurrenceScopePrompt?.action === 'cancel'
            ? 'Cancel recurring appointment'
            : 'Apply schedule changes to'
        }
        description={
          sessionDetail.recurrenceScopePrompt?.action === 'cancel'
            ? 'Choose whether to cancel only this session or the rest of the series.'
            : 'This and future updates time and duration only. Past appointments stay unchanged.'
        }
        onClose={() => sessionDetail.setRecurrenceScopePrompt(null)}
        onSelect={sessionDetail.applyRecurrenceScope}
      />
    </section>
  )
}
