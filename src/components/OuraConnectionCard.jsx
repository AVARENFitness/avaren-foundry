import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { trustedOuraAuthorizationUrl } from '../lib/ouraAuthUi'
import './OuraConnectionCard.css'

const invoke = async (name, body) => {
  if (!supabase) throw new Error('Sign in to connect Oura.')
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error || data?.error) throw new Error(data?.error || 'oura_unavailable')
  return data
}

export default function OuraConnectionCard() {
  const [status, setStatus] = useState('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [days, setDays] = useState([])
  const [syncMessage, setSyncMessage] = useState('')
  const [revokeWarning, setRevokeWarning] = useState(false)

  const loadHistory = useCallback(async () => {
    try {
      const result = await invoke('oura-daily', { action: 'history' })
      setDays(Array.isArray(result.days) ? result.days : [])
    } catch {
      setSyncMessage('Daily history is temporarily unavailable.')
    }
  }, [])

  const refresh = useCallback(async () => {
    try {
      const result = await invoke('oura-connection', { action: 'status' })
      setStatus(result.reconnectRequired ? 'reconnect_required' : result.connected ? 'connected' : 'disconnected')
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
      // The separate refresh endpoint enforces server-side single-use rotation.
      await invoke('oura-connection', { action: 'refresh' })
      const result = await invoke('oura-daily', { action: 'sync' })
      setDays(Array.isArray(result.days) ? result.days : [])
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

  const deleteHistory = async () => {
    if (!window.confirm('Permanently delete your imported Oura daily measurements from AVAREN? This does not delete your data from Oura.')) return
    setBusy(true)
    setSyncMessage('')
    try {
      await invoke('oura-daily', { action: 'delete_data' })
      setDays([])
      setSyncMessage('Your imported Oura daily measurements were deleted from AVAREN.')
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
        <div className="oura-actions">
          <button type="button" disabled={busy} onClick={syncDaily}>{busy ? 'Working…' : 'Sync Oura data'}</button>
          <button type="button" disabled={busy} onClick={disconnect}>Disconnect</button>
          <button type="button" disabled={busy} onClick={deleteHistory}>Delete Oura data</button>
        </div>
      )}
      {(status !== 'connected' && days.length > 0) ? (
        <button type="button" disabled={busy} onClick={deleteHistory}>Delete saved Oura data</button>
      ) : null}
      {status === 'unavailable' && <button type="button" disabled={busy} onClick={refresh}>Retry</button>}
      {latest ? (
        <div className="oura-measurements" aria-label="Oura daily measurements">
          <p className="oura-date">Latest available Oura day: {latest.day}</p>
          <div className="oura-metric-grid">
            <div><small>Sleep score</small><strong>{latest.sleep_score == null ? '—' : latest.sleep_score + '/100'}</strong></div>
            <div><small>Readiness score</small><strong>{latest.readiness_score == null ? '—' : latest.readiness_score + '/100'}</strong></div>
            <div><small>Activity score</small><strong>{latest.activity_score == null ? '—' : latest.activity_score + '/100'}</strong></div>
            <div><small>Steps</small><strong>{typeof latest.steps === 'number' ? latest.steps.toLocaleString() : '—'}</strong></div>
            <div><small>Active calories</small><strong>{typeof latest.active_calories === 'number' ? latest.active_calories + ' kcal' : '—'}</strong></div>
          </div>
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
      <small>Source: Oura. Measurements are imported only when requested and are not automatically shared with coaches. Disconnecting retains previously imported measurements until you choose Delete Oura data.</small>
      {status === 'reconnect_required' && <p className="oura-error">Reconnect Oura to continue importing data.</p>}
      {syncMessage && <p role="status" className="oura-date">{syncMessage}</p>}
      {revokeWarning && <p role="status">AVAREN disconnected Oura. Review connected apps in Oura to verify provider-side revocation.</p>}
      {error && <p role="alert" className="oura-error">{error}</p>}
    </section>
  )
}
