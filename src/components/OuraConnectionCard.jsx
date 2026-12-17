import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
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
  const refresh = useCallback(async () => {
    try {
      const result = await invoke('oura-connection', { action: 'status' })
      setStatus(result.connected ? 'connected' : 'disconnected')
    } catch {
      setStatus('unavailable')
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const connect = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await invoke('oura-oauth-start', {})
      const parsed = new URL(result.authorizationUrl)
      if (parsed.protocol !== 'https:' || parsed.hostname !== 'cloud.ouraring.com' || parsed.pathname !== '/oauth/authorize') {
        throw new Error('Unexpected authorization URL.')
      }
      window.location.assign(parsed.toString())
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
      await invoke('oura-connection', { action: 'disconnect' })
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
        <span className="oura-status">{status === 'connected' ? 'Connected' : status === 'disconnected' ? 'Not connected' : status === 'loading' ? 'Checking…' : 'Unavailable'}</span>
      </header>
      {status === 'disconnected' ? <button type="button" disabled={busy} onClick={connect}>Connect Oura securely</button> : null}
      {status === 'connected' ? <button type="button" disabled={busy} onClick={disconnect}>Disconnect Oura</button> : null}
      {status === 'unavailable' ? <button type="button" disabled={busy} onClick={refresh}>Retry</button> : null}
      <small>Oura authorization is optional. Detailed data is not automatically shared with your coach.</small>
      {error ? <p role="alert" className="oura-error">{error}</p> : null}
    </section>
  )
}
