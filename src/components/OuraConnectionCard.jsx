import { useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { trustedOuraAuthorizationUrl } from '../lib/ouraAuthUi'
import { buildOuraAvaPrompt } from '../lib/ouraAvaPrompt'
import { buildOuraRecoveryView } from '../lib/ouraRecoveryIntelligence'
import { AvaUiContext } from '../ava/avaUiReactContext'
import './OuraConnectionCard.css'

const invoke = async (name, body) => {
  if (!supabase) throw new Error('Sign in to connect Oura.')
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error || data?.error) throw new Error(data?.error || 'oura_unavailable')
  return data
}

export default function OuraConnectionCard() {
  const avaUi = useContext(AvaUiContext)
  const [status, setStatus] = useState('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [days, setDays] = useState([])
  const [syncMessage, setSyncMessage] = useState('')
  const [revokeWarning, setRevokeWarning] = useState(false)
  const [autoSync, setAutoSync] = useState(false)
  const [lastSync, setLastSync] = useState(null)

  const loadHistory = useCallback(async () => {
    try {
      const result = await invoke('oura-daily', { action: 'history' })
      setDays(Array.isArray(result.days) ? result.days : [])
      if (result.lastSyncedAt) setLastSync(result.lastSyncedAt)
      if (typeof result.automaticSync === 'boolean') setAutoSync(result.automaticSync)
    } catch {
      setSyncMessage('Daily history is temporarily unavailable.')
    }
  }, [])

  const refresh = useCallback(async () => {
    try {
      const result = await invoke('oura-connection', { action: 'status' })
      setStatus(result.reconnectRequired ? 'reconnect_required' : result.connected ? 'connected' : 'disconnected')
      if (typeof result.automaticSync === 'boolean') setAutoSync(result.automaticSync)
      if (result.lastSyncedAt) setLastSync(result.lastSyncedAt)
    } catch {
      setStatus('unavailable')
    }
  }, [])

  useEffect(() => {
    refresh()
    const url = new URL(window.location.href)
    const outcome = url.searchParams.get('oura')
    if (outcome === 'failed') setError('Oura authorization did not complete. Please try connecting again.')
    if (outcome === 'cancelled') setError('Oura authorization was cancelled. No connection was saved.')
    if (outcome === 'connected') setError('')
    if (['failed', 'cancelled', 'connected'].includes(outcome)) {
      url.searchParams.delete('oura')
      window.history.replaceState(window.history.state, '', url.toString())
    }
  }, [refresh])

  useEffect(() => { if (status === 'connected' || status === 'disconnected' || status === 'reconnect_required') loadHistory() }, [status, loadHistory])

  const connect = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await invoke('oura-oauth-start', {})
      const trustedUrl = trustedOuraAuthorizationUrl(result.authorizationUrl)
      if (!trustedUrl) throw new Error('invalid_authorization_url')
      window.location.assign(trustedUrl)
    } catch {
      setError('Could not start the Oura connection.')
      setBusy(false)
    }
  }

  const syncDaily = async () => {
    setBusy(true)
    setSyncMessage('')
    try {
      // Daily sync now handles safe token renewal on the server.
      const result = await invoke('oura-daily', { action: 'sync' })
      setDays(Array.isArray(result.days) ? result.days : [])
      if (result.lastSyncedAt) setLastSync(result.lastSyncedAt)
      setSyncMessage(result.count
        ? 'Oura daily measurements updated.'
        : 'Oura has no new daily records available yet.')
    } catch (issue) {
      if (issue?.message === 'reconnect_required') {
        setStatus('reconnect_required')
        setSyncMessage('Oura authorization expired. Reconnect to continue.')
      } else {
        setSyncMessage('Oura data could not be updated. Your saved measurements were not changed.')
      }
    } finally {
      setBusy(false)
    }
  }

  const toggleAutoSync = async (enabled) => {
    setBusy(true)
    setError('')
    try {
      const result = await invoke('oura-connection', { action: 'set_auto_sync', enabled })
      setAutoSync(Boolean(result.automaticSync))
    } catch {
      setError('Could not update automatic Oura sync. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  const deleteHistory = async () => {
    if (!window.confirm('Permanently delete your imported Oura daily measurements from AVAREN? This does not delete your data from Oura.')) return
    setBusy(true)
    setSyncMessage('')
    try {
      await invoke('oura-daily', { action: 'delete_data' })
      setDays([])
      setAutoSync(false)
      setLastSync(null)
      setSyncMessage('Your imported Oura data was deleted and automatic syncing was turned off.')
    } catch {
      setSyncMessage('Could not delete imported Oura data. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    if (!window.confirm('Disconnect Oura from AVAREN? Stored Oura measurements will remain until deleted separately.')) return
    setBusy(true)
    setError('')
    try {
      const result = await invoke('oura-connection', { action: 'disconnect' })
      setRevokeWarning(Boolean(result.manualOuraRevocationRecommended))
      setStatus('disconnected')
      await loadHistory()
    } catch {
      setError('Could not disconnect Oura. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  const latest = days[0]
  const latestActivity = days.find(day => day.activity_score != null || day.steps != null || day.active_calories != null)
  const activity = latestActivity || latest
  const recoveryView = buildOuraRecoveryView(days, avaUi?.packet)
  const avaPrompt = recoveryView.trend.state !== 'stale' ? buildOuraAvaPrompt(latest, recoveryView) : ''

  return (
    <section className="oura-connection-card" aria-label="Oura integration">
      <header>
        <div>
          <span className="eyebrow">OPTIONAL WEARABLE</span>
          <h3>Oura Ring</h3>
          <p>See your Oura daily sleep, activity, and readiness measurements alongside training—not in place of your AVAREN check-in.</p>
        </div>
        <span className="oura-status">
          {status === 'connected' ? 'Connected' : status === 'reconnect_required' ? 'Reconnect required' : status === 'disconnected' ? 'Not connected' : status === 'loading' ? 'Checking…' : 'Unavailable'}
        </span>
      </header>
      {(status === 'disconnected' || status === 'reconnect_required') && (
        <button type="button" disabled={busy} onClick={connect}>Connect Oura securely</button>
      )}
      {status === 'connected' && (
        <div className="oura-auto-sync">
          <label className="oura-auto-toggle">
            <input type="checkbox" checked={autoSync} disabled={busy}
              onChange={event => toggleAutoSync(event.target.checked)} />
            <span>Automatically sync Oura</span>
          </label>
          <p className="oura-date">When enabled, AVAREN checks for new Oura measurements about every hour. Updates depend on when Oura publishes them.</p>
        </div>
      )}
      {status === 'connected' && (
        <div className="oura-actions">
          <button type="button" disabled={busy} onClick={syncDaily}>{busy ? 'Working…' : 'Sync Oura data'}</button>
          <button type="button" disabled={busy} onClick={disconnect}>Disconnect</button>
          <button type="button" disabled={busy} onClick={deleteHistory}>Delete Oura data</button>
        </div>
      )}
      {(status !== 'connected' && days.length > 0) ? (
        <button type="button" disabled={busy} onClick={deleteHistory}>Delete saved Oura data</button>
      ) : null}
      {avaPrompt && avaUi?.canReviewWearables && avaUi?.openAvaWithPrompt ? (
        <button type="button" disabled={busy}
          onClick={() => avaUi.openAvaWithPrompt(avaPrompt)}>
          Review Oura recovery with AVA
        </button>
      ) : null}
      {avaPrompt ? <p className="oura-date">AVA opens with a reviewable draft. No wearable measurements are sent until you press Send.</p> : null}
      {status === 'unavailable' && <button type="button" disabled={busy} onClick={refresh}>Retry</button>}
      {latest ? (
        <div className="oura-measurements" aria-label="Oura daily measurements">
          <p className="oura-date">Latest available Oura day: {latest.day}</p>
          <div className="oura-metric-grid">
            <div><small>Sleep score</small><strong>{latest.sleep_score == null ? '—' : latest.sleep_score + '/100'}</strong></div>
            <div><small>Readiness score</small><strong>{latest.readiness_score == null ? '—' : latest.readiness_score + '/100'}</strong></div>
            <div><small>Activity score{activity?.day !== latest.day ? ' · ' + activity?.day : ''}</small><strong>{activity?.activity_score == null ? '—' : activity.activity_score + '/100'}</strong></div>
            <div><small>Steps{activity?.day !== latest.day ? ' · ' + activity?.day : ''}</small><strong>{typeof activity?.steps === 'number' ? activity.steps.toLocaleString() : '—'}</strong></div>
            <div><small>Active calories{activity?.day !== latest.day ? ' · ' + activity?.day : ''}</small><strong>{typeof activity?.active_calories === 'number' ? activity.active_calories + ' kcal' : '—'}</strong></div>
            <div><small>Sleep duration</small><strong>{typeof latest.sleep_duration_minutes === 'number' ? `${Math.floor(latest.sleep_duration_minutes / 60)}h ${latest.sleep_duration_minutes % 60}m` : '—'}</strong></div>
            <div><small>Nighttime HRV</small><strong>{latest.average_hrv_ms == null ? '—' : `${latest.average_hrv_ms} ms`}</strong></div>
            <div><small>Lowest sleep heart rate</small><strong>{latest.lowest_sleep_hr_bpm == null ? '—' : `${latest.lowest_sleep_hr_bpm} bpm`}</strong></div>
          </div>
        </div>
      ) : null}
      {status === 'connected' && latest ? (
        <div className="oura-intelligence" aria-label="AVA recovery evidence">
          <div className="oura-intelligence-header">
            <span className="eyebrow">RECOVERY EVIDENCE</span>
            <span className="oura-date">Read only</span>
          </div>
          <p className="oura-intelligence-headline">{recoveryView.trend.headline}</p>
          <p className="oura-date">{recoveryView.trend.detail}</p>
          {recoveryView.selfReport ? (
            <p className="oura-date">AVAREN check-in: {recoveryView.selfReport.score}/100, self-reported.
              This is separate from Oura's readiness score.</p>
          ) : (
            <p className="oura-date">No completed AVAREN readiness check-in available for this comparison.</p>
          )}
          {recoveryView.trainingWeek != null ? (
            <p className="oura-date">AVAREN workouts logged in the past seven days: {recoveryView.trainingWeek}.</p>
          ) : null}
          <p className="oura-date">{recoveryView.sourceNote}</p>
          <p className="oura-date">Informational only. AVA will not change your training plan from these values.</p>
        </div>
      ) : null}
      {days.length > 1 ? (
        <div className="oura-trend" aria-label="Recent Oura readiness trend">
          <p className="oura-date">Oura readiness trend · most recent 7 days</p>
          <div className="oura-trend-bars">
            {[...days].slice(0, 7).reverse().map(day => (
              <div className="oura-trend-day" key={day.day} title={day.day}>
                <div className="oura-trend-bar-track">
                  {typeof day.readiness_score === 'number' ?
                    <div className="oura-trend-bar-fill" style={{ height: `${day.readiness_score}%` }} /> :
                    <span className="oura-trend-missing">—</span>}
                </div>
                <small>{day.day.slice(5)}</small>
              </div>
            ))}
          </div>
          <p className="oura-date">A trend in Oura's score—not an AVAREN training recommendation.</p>
        </div>
      ) : null}
      {status === 'connected' && !latest ? <p className="oura-date">No daily measurements imported yet. Select Sync Oura data.</p> : null}
      {lastSync ? <p className="oura-date">Last successful sync: {new Date(lastSync).toLocaleString()}</p> : null}
      {latest && latest.activity_score == null ? <p className="oura-date">Activity for {latest.day} is not yet available from Oura. Earlier measurements are labeled with their date.</p> : null}
      <small>Source: Oura. Automatic syncing requires opt-in. AVA review is optional and never changes training automatically. Coach sharing is disabled. Disconnecting retains imported data until you select Delete Oura data.</small>
      {status === 'reconnect_required' && <p className="oura-error">Reconnect Oura to continue importing data.</p>}
      {syncMessage && <p role="status" className="oura-date">{syncMessage}</p>}
      {revokeWarning && <p role="status">AVAREN disconnected Oura. Review connected apps in Oura to verify provider-side revocation.</p>}
      {error && <p role="alert" className="oura-error">{error}</p>}
    </section>
  )
}
