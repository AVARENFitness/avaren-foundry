import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { trustedOuraAuthorizationUrl } from '../lib/ouraAuthUi'
import './OuraConnectionCard.css'

const invoke = async (name, body) => {
  if (!supabase) throw new Error('Sign in to connect Oura.')
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error || data?.error) throw new Error('Oura connection is currently unavailable.')
  return data
}

/**
 * OAuth stays disabled until private-schema security, server credentials and
 * callback replay tests pass. No simulated connected state.
 */
export default function OuraConnectionCard() {
  const [status, setStatus] = useState('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [revokeWarning, setRevokeWarning] = useState(false)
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

  const connect = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await invoke('oura-oauth-start', {})
      const trustedUrl = trustedOuraAuthorizationUrl(result.authorizationUrl)
      if (!trustedUrl) throw new Error('Unexpected authorization URL.')
      window.location.assign(trustedUrl)
    } catch {
      setError('Could not begin the secure Oura connection. Try again later.')
      setBusy(false)
    }
  }
  const disconnect = async () => {
    if (!window.confirm('Disconnect Oura from AVAREN? This removes AVAREN’s saved connection. You can also revoke access from your Oura account.')) return
    setBusy(true)
    setError('')
    try {
      const result = await invoke('oura-connection', { action: 'disconnect' })
      setRevokeWarning(Boolean(result.manualOuraRevocationRecommended))
      setStatus('disconnected')
    } catch {
      setError('Could not disconnect Oura. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="oura-connection-card" aria-label="Oura integration">
      <header>
        <div>
          <span className="eyebrow">OPTIONAL WEARABLE</span>
          <h3>Oura Ring</h3>
          <p>Connect daily sleep, recovery, and activity summaries. Your training check-ins remain separate.</p>
        </div>
        <span className="oura-status">{status === 'connected' ? 'Connected' : status === 'reconnect_required' ? 'Reconnect required' : status === 'disconnected' ? 'Not connected' : status === 'loading' ? 'Checking…' : 'Unavailable'}</span>
      </header>
      {(status === 'disconnected' || status === 'reconnect_required') ? <button type="button" disabled={busy} onClick={connect}>Connect Oura securely</button> : null}
      {status === 'connected' ? <button type="button" disabled={busy} onClick={disconnect}>Disconnect Oura</button> : null}
      {status === 'unavailable' ? <button type="button" disabled={busy} onClick={refresh}>Retry</button> : null}
      <small>Oura authorization is optional. Account linking does not yet enable daily data syncing or coach sharing.</small>
      {status === 'reconnect_required' ? <p className="oura-error">Oura authorization needs to be renewed before new data can be imported.</p> : null}
      {revokeWarning ? <p role="status">AVAREN removed your connection. To ensure Oura also revokes access, review connected apps in your Oura account.</p> : null}
      {error ? <p role="alert" className="oura-error">{error}</p> : null}
    </section>
  )
}
