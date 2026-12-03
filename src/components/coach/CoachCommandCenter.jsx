import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarRange,
  ChevronRight,
  Hammer,
  Search,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react'
import { coachBackend } from '../../lib/coachBackend'
import {
  buildUpcomingSessionsByBusinessClientId,
  filterRosterEntriesByHubScope,
  ROSTER_HUB_FILTER,
  ROSTER_PREVIEW_LIMIT,
  resolveRosterPassSummary,
  sortRosterEntriesForOperations,
} from '../../lib/coachClientRosterUi'
import { resolveRecordBusinessClientId } from '../../lib/coachBusinessClient'
import {
  buildLastCompletedByBusinessClientId,
  buildPassSummaryByBusinessClientId,
  buildRecentMissedByBusinessClientId,
  getCoachAttentionItems,
} from '../../lib/coachAttention'
import { countActiveBusinessClients } from '../../lib/coachBusinessClient'
import { filterPendingCoachHubAppointments } from '../../lib/coachHubAppointments'
import { dateKey } from '../../lib/appointmentScheduling'
import { isLeadFollowUpDue } from '../../lib/coachLead'
import {
  countActiveClientsWithLowPasses,
  LOW_PASS_ATTENTION_THRESHOLD,
} from '../../lib/coachPassAttention'
import {
  normalizeScheduledSession,
  sortScheduledSessions,
} from '../../lib/coachScheduledSessions'
import CoachAvaDailyBrief from './CoachAvaDailyBrief'
import { buildCoachDailyBriefPacket } from '../../lib/coachDailyBrief'
import CoachClientCard from './CoachClientCard'
import CoachTodaySchedule from './CoachTodaySchedule'
import CoachSessionDetailHost from './CoachSessionDetailHost'
import EmptyState from '../ui/EmptyState'

const SEARCH_ICON = { size: 16, strokeWidth: 1.75 }

const ROSTER_FILTER_OPTIONS = [
  { id: ROSTER_HUB_FILTER.ALL, label: 'All' },
  { id: ROSTER_HUB_FILTER.ACTIVE, label: 'Active' },
  { id: ROSTER_HUB_FILTER.ATTENTION, label: 'Attention' },
  { id: ROSTER_HUB_FILTER.PAST, label: 'Past' },
]

const upcomingRangeEnd = () => {
  const end = new Date()
  end.setDate(end.getDate() + 90)
  return dateKey(end)
}

export default function CoachCommandCenter({
  clients = [],
  invitations = [],
  portfolio,
  portfolioLoading = false,
  portfolioError = '',
  rosterLoadError = '',
  onRefreshClients,
  passAvaContextByBusinessClientId = {},
  loading = false,
  query = '',
  onQueryChange,
  onSelectClient,
  onOpenBuild,
  onInvite,
  onAddClient,
  inviteEmail = '',
  onInviteEmailChange,
  onReviewNext,
  onNavigateCoachScreen,
  onSchedule,
  notice = '',
  assignments = [],
  rosterOnly = false,
  leads = [],
  coachFollowUpsByAthleteId = {},
  onOpenLead,
}) {
  const [hubScheduleRefresh, setHubScheduleRefresh] = useState(0)
  const [rosterFilter, setRosterFilter] = useState(
    ROSTER_HUB_FILTER.ACTIVE,
  )
  const [loadedUpcomingSessions, setLoadedUpcomingSessions] = useState([])
  const [now, setNow] = useState(() => Date.now())
  const [recentMissedByBusinessClientId, setRecentMissedByBusinessClientId] =
    useState({})
  const [lastCompletedByBusinessClientId, setLastCompletedByBusinessClientId] =
    useState({})
  const [loadedTodaySessions, setLoadedTodaySessions] = useState([])
  const [scheduleLoadIssue, setScheduleLoadIssue] = useState('')
  const scheduleRequestVersionRef = useRef(0)
  const upcomingByBusinessClientId = useMemo(
    () => buildUpcomingSessionsByBusinessClientId(filterPendingCoachHubAppointments(loadedUpcomingSessions, new Date(now)), new Date(now)),
    [loadedUpcomingSessions, now],
  )
  // Day totals should include sessions already completed or missed today.
  // Pending-only counts are for upcoming actions, never the day's total.
  const todaySessions = useMemo(
    () => filterPendingCoachHubAppointments(loadedTodaySessions, new Date(now)),
    [loadedTodaySessions, now],
  )
  const todaySessionCount = loadedTodaySessions.filter(
    (item) => item.status !== 'cancelled',
  ).length

  const hero = portfolio?.hero
  const passSummaryByBusinessClientId = useMemo(
    () => buildPassSummaryByBusinessClientId(passAvaContextByBusinessClientId),
    [passAvaContextByBusinessClientId],
  )
  const attentionResult = useMemo(
    () =>
      getCoachAttentionItems(
        {
          portfolio,
          rosterEntries: portfolio?.rosterEntries ?? [],
          athleteStatesById: portfolio?.athleteStatesById ?? {},
          weeklyReviewsByAthleteId: portfolio?.weeklyReviewsByAthleteId ?? {},
          weeklyCheckInsByAthleteId: portfolio?.weeklyCheckInsByAthleteId ?? {},
          coachFollowUpsByAthleteId,
          upcomingByBusinessClientId,
          passSummaryByBusinessClientId,
          recentMissedByBusinessClientId,
          lastCompletedByBusinessClientId,
          portfolioStatus: portfolio ? 'ready' : 'unloaded',
        },
        new Date(),
        { limit: 5 },
      ),
    [
      portfolio,
      coachFollowUpsByAthleteId,
      upcomingByBusinessClientId,
      passSummaryByBusinessClientId,
      recentMissedByBusinessClientId,
      lastCompletedByBusinessClientId,
    ],
  )
  const attentionItems = attentionResult.hubItems
  const attentionCount = attentionItems.length
  const coachDailyBriefPacket = useMemo(
    () =>
      buildCoachDailyBriefPacket({
        attentionItems: attentionResult.items,
        wins: portfolio?.wins ?? [],
        todaySessions,
        clients,
        rosterEntries: portfolio?.rosterEntries ?? [],
      }),
    [
      attentionResult.items,
      portfolio?.wins,
      portfolio?.rosterEntries,
      todaySessions,
      clients,
    ],
  )
  const leadFollowUpCount = useMemo(
    () => leads.filter((lead) => isLeadFollowUpDue(lead)).length,
    [leads],
  )
  const lowPassCount = useMemo(
    () =>
      countActiveClientsWithLowPasses({
        clients,
        passSummaryByBusinessClientId,
        threshold: LOW_PASS_ATTENTION_THRESHOLD,
      }),
    [clients, passSummaryByBusinessClientId],
  )

  const loadUpcomingSessions = useCallback(async () => {
    const requestVersion = ++scheduleRequestVersionRef.current
    const isCurrent = () => scheduleRequestVersionRef.current === requestVersion

    const current = new Date()
    const today = dateKey(current)
    const past = new Date(current)
    past.setDate(past.getDate() - 14)
    const cadenceLookback = new Date(current)
    cadenceLookback.setDate(cadenceLookback.getDate() - 90)
    const requests = [
      { startDate: today, endDate: upcomingRangeEnd() },
      { startDate: dateKey(past), endDate: today },
      { startDate: dateKey(cadenceLookback), endDate: today },
      { startDate: today, endDate: today },
    ]

    // Each source is independently useful. Never erase known appointments
    // because an ancillary lookback or cadence query failed.
    const results = await Promise.allSettled(
      requests.map((range) => Promise.resolve().then(() => coachBackend.listScheduledSessions(range))),
    )
    if (!isCurrent()) return

    const normalized = results.map((result) => (
      result.status === 'fulfilled'
        ? sortScheduledSessions(
            (result.value ?? []).map(normalizeScheduledSession).filter(Boolean),
          )
        : null
    ))

    if (normalized[0]) setLoadedUpcomingSessions(normalized[0])
    if (normalized[1]) {
      setRecentMissedByBusinessClientId(
        buildRecentMissedByBusinessClientId(normalized[1]),
      )
    }
    if (normalized[2]) {
      setLastCompletedByBusinessClientId(
        buildLastCompletedByBusinessClientId(normalized[2]),
      )
    }
    if (normalized[3]) setLoadedTodaySessions(normalized[3])
    setNow(Date.now())
    setScheduleLoadIssue(
      results.some((result) => result.status === 'rejected')
        ? 'Some schedule details could not refresh. Previous appointments are retained; retry to verify today’s schedule.'
        : '',
    )
  }, [])

  useEffect(() => {
    loadUpcomingSessions()
  }, [loadUpcomingSessions, hubScheduleRefresh])

  useEffect(() => {
    const timerId = window.setInterval(() => setNow(Date.now()), 30_000)
    const refreshOnFocus = () => {
      if (document.visibilityState === 'visible') {
        setNow(Date.now())
        loadUpcomingSessions()
      }
    }
    document.addEventListener('visibilitychange', refreshOnFocus)
    window.addEventListener('focus', refreshOnFocus)
    return () => {
      window.clearInterval(timerId)
      document.removeEventListener('visibilitychange', refreshOnFocus)
      window.removeEventListener('focus', refreshOnFocus)
    }
  }, [loadUpcomingSessions])

  const sortedRoster = useMemo(
    () =>
      sortRosterEntriesForOperations(portfolio?.rosterEntries ?? [], {
        upcomingByBusinessClientId,
      }),
    [portfolio?.rosterEntries, upcomingByBusinessClientId],
  )

  const scopedRoster = useMemo(
    () => filterRosterEntriesByHubScope(sortedRoster, rosterFilter),
    [sortedRoster, rosterFilter],
  )

  const filteredRoster = useMemo(
    () =>
      scopedRoster.filter((entry) =>
        String(entry.clientName ?? '')
          .toLowerCase()
          .includes((rosterOnly ? query : '').trim().toLowerCase()),
      ),
    [scopedRoster, query, rosterOnly],
  )

  const rosterPreview = filteredRoster.slice(0, ROSTER_PREVIEW_LIMIT)
  // Home always shows a compact preview. The Clients directory always shows
  // every matching record; it must never inherit Home's preview state.
  const visibleRoster = rosterOnly ? filteredRoster : rosterPreview

  if (!clients.length && !loading && !rosterLoadError) {
    return (
      <section className={`coach-hub-screen coach-command-center coach-command-center--calm${rosterOnly ? ' coach-clients-roster' : ''}`}>
        <header className="coach-hub-page-header">
          <div>
            <span className="eyebrow">{rosterOnly ? 'CLIENTS' : 'COACH HUB'}</span>
            <h1>{rosterOnly ? 'Clients' : 'Command Center'}</h1>
            <p>Add your first client to begin.</p>
          </div>
        </header>
        <EmptyState
          icon={Users}
          title="No active clients yet"
          description="Create a client with or without an AVAREN account."
        />
        <section className="coach-invite-card coach-invite-card--quiet">
          <button
            type="button"
            className="gold-button machined coach-invite-submit"
            onClick={onAddClient}
          >
            Add client
          </button>
          {notice ? <p className="coach-hub-notice">{notice}</p> : null}
        </section>
      </section>
    )
  }

  return (
    <CoachSessionDetailHost
      clients={clients}
      assignments={assignments}
      onOpenClientProfile={onSelectClient}
      onMutated={() => setHubScheduleRefresh((current) => current + 1)}
    >
      {(openSession) => (
        <section
          className={`coach-hub-screen coach-command-center coach-command-center--calm${rosterOnly ? ' coach-clients-roster' : ''}`}
          data-testid={rosterOnly ? 'coach-clients-roster' : 'coach-command-center'}
        >
          <header className="coach-command-hero coach-command-hero--compact">
            <div>
              <span className="eyebrow">{rosterOnly ? 'CLIENTS' : 'COACH HUB'}</span>
              <h1>{rosterOnly ? 'Clients' : 'Today'}</h1>
              {!loading && !portfolioLoading && hero ? (
                <p className="coach-command-summary">
                  {hero.activeClients} active
                  {!rosterOnly && attentionCount > 0
                    ? ` · ${attentionCount} need attention`
                    : ''}
                </p>
              ) : null}
            </div>
          </header>

          {rosterLoadError ? (
            <p className="coach-hub-notice" role="alert">
              Client roster could not refresh. Existing client records are preserved. {rosterLoadError}
              <button type="button" onClick={onRefreshClients} disabled={loading}>Retry</button>
            </p>
          ) : null}
          {!rosterOnly && portfolioError ? (
            <p className="coach-hub-notice">{portfolioError}</p>
          ) : null}
          {!rosterOnly && scheduleLoadIssue ? (
            <div className="coach-hub-notice coach-hub-notice--schedule" role="alert">
              <span>{scheduleLoadIssue}</span>
              <button type="button" onClick={() => void loadUpcomingSessions()}>
                Retry schedule
              </button>
            </div>
          ) : null}

          {!rosterOnly ? (
            <>
              <CoachTodaySchedule
                clients={clients}
                passSummaryByBusinessClientId={passSummaryByBusinessClientId}
                onSchedule={onSchedule ?? (() => onNavigateCoachScreen?.('calendar'))}
                onOpenCalendar={() => onNavigateCoachScreen?.('calendar')}
                onOpenClient={onSelectClient}
                onOpenSession={openSession}
                onOpenClientSection={(client, section) => {
                  onSelectClient?.(client, section)
                }}
                refreshSignal={hubScheduleRefresh}
              />

              <CoachAvaDailyBrief
                packet={coachDailyBriefPacket}
                clients={clients}
                onOpenClient={onSelectClient}
              />

              <section
                className="coach-command-tools coach-command-tools--quiet"
                aria-label="Coach quick actions"
              >
                <div className="coach-command-tools-grid">
                  <button
                    type="button"
                    className="coach-secondary-button"
                    onClick={onAddClient}
                  >
                    <UserPlus size={16} />
                    Add client
                  </button>
                  <button
                    type="button"
                    className="coach-secondary-button"
                    onClick={onOpenBuild}
                  >
                    <Hammer size={16} />
                    Build
                  </button>
                </div>
              </section>

              <details className="coach-operations-snapshot">
                <summary>
                  <span>
                    <strong>Business snapshot</strong>
                    <small>{hero?.activeClients ?? countActiveBusinessClients(clients)} active clients · {lowPassCount} low passes · {leadFollowUpCount} lead follow-ups</small>
                  </span>
                  <ChevronRight size={16} />
                </summary>
                <section className="coach-business-snapshot" aria-label="Business snapshot">
                  <article>
                    <span>Sessions today</span>
                    <strong>{todaySessionCount}</strong>
                  </article>
                  <article>
                    <span>Active clients</span>
                    <strong>
                      {hero?.activeClients ?? countActiveBusinessClients(clients)}
                    </strong>
                  </article>
                  <article>
                    <span>Low passes</span>
                    <strong>{lowPassCount}</strong>
                  </article>
                  <article>
                    <span>Lead follow-ups</span>
                    <strong>{leadFollowUpCount}</strong>
                  </article>
                </section>
              </details>

            </>
          ) : null}

          <section className="coach-command-panel coach-command-roster">
            <header className="coach-command-panel-header coach-command-panel-header--compact">
              <div>
                {!rosterOnly ? <span className="eyebrow">CLIENTS</span> : null}
                <h2>
                  {rosterOnly ? 'Client directory' : 'Your clients'}
                </h2>
              </div>
              {!rosterOnly && filteredRoster.length > 0 ? (
                <button
                  type="button"
                  className="coach-secondary-button coach-command-inline-action"
                  onClick={() => {
                    onQueryChange?.('')
                    onNavigateCoachScreen?.('clients')
                  }}
                  aria-label={`Open all ${filteredRoster.length} active clients`}
                >
                  All active ({filteredRoster.length})
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              ) : null}
              {rosterOnly ? (
                <button
                  type="button"
                  className="coach-secondary-button coach-command-inline-action"
                  onClick={onRefreshClients}
                  disabled={loading}
                  aria-label="Refresh complete client roster"
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  {loading ? 'Refreshing' : 'Refresh'}
                </button>
              ) : null}
            </header>

            {rosterOnly ? (
              <>
                <label className="coach-roster-search-shell coach-roster-search-shell--compact">
                  <Search {...SEARCH_ICON} aria-hidden="true" />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => onQueryChange?.(event.target.value)}
                    placeholder="Search clients"
                    aria-label="Search clients"
                  />
                </label>

                <div className="coach-command-sort-row coach-command-sort-row--compact coach-roster-filter-row">
                  {ROSTER_FILTER_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={rosterFilter === option.id ? 'active' : ''}
                      onClick={() => setRosterFilter(option.id)}
                      aria-pressed={rosterFilter === option.id}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {!loading ? (
                  <p className="coach-command-summary" aria-live="polite">
                    {filteredRoster.length} {rosterFilter === ROSTER_HUB_FILTER.ALL ? 'total' : rosterFilter} clients
                  </p>
                ) : null}
              </>
            ) : !loading ? (
              <p className="coach-command-summary">
                {visibleRoster.length} of {filteredRoster.length} active clients
              </p>
            ) : null}

            {loading && clients.length === 0 ? (
              <div className="coach-roster-list">
                {[1, 2, 3, 4].map((item) => (
                  <article key={item} className="coach-roster-row skeleton" />
                ))}
              </div>
            ) : filteredRoster.length ? (
              <div className="coach-roster-list">
                {visibleRoster.map((entry) => {
                  const businessClientId = resolveRecordBusinessClientId(entry.client)
                  return (
                    <CoachClientCard
                      key={businessClientId ?? entry.client.id ?? entry.clientName}
                      entry={entry}
                      onSelect={onSelectClient}
                      nextSession={upcomingByBusinessClientId[businessClientId] ?? null}
                      passSummary={resolveRosterPassSummary(
                        entry,
                        passAvaContextByBusinessClientId,
                      )}
                      invitations={invitations}
                    />
                  )
                })}
              </div>
            ) : (
              <EmptyState
                icon={Users}
                title={
                  rosterFilter === ROSTER_HUB_FILTER.ATTENTION
                    ? 'All caught up'
                    : rosterFilter === ROSTER_HUB_FILTER.PAST
                      ? 'No past clients'
                      : 'No matching clients'
                }
                description={
                  rosterFilter === ROSTER_HUB_FILTER.ATTENTION
                    ? 'Nothing needs your attention in this filter.'
                    : 'Try another search or filter.'
                }
              />
            )}


          </section>

          {notice ? <p className="coach-hub-notice">{notice}</p> : null}

          {!rosterOnly && invitations.length > 0 ? (
            <section className="coach-pending-section coach-pending-section--compact">
              <header>
                <div>
                  <span className="eyebrow">INVITATIONS</span>
                  <h2>
                    {invitations.filter((item) => item.status === 'pending').length} pending
                  </h2>
                </div>
              </header>
            </section>
          ) : null}
        </section>
      )}
    </CoachSessionDetailHost>
  )
}
