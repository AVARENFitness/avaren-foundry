import { createClient } from 'npm:@supabase/supabase-js@2.112.0'
import { decryptSecret, encryptSecret, sha256Hex } from '../_shared/ouraCrypto.ts'
import { parseOuraCallback, validateOuraTokenPayload } from '../_shared/ouraProtocol.js'
const redirect = 'https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/oura-oauth-callback'
// During the preview beta, send the browser back to the known AVAREN
// preview with a non-sensitive result. The provider code/state stays server-side.
const AVAREN_PREVIEW_RETURN = 'https://avaren-foundry-git-feat-oura-oaut-6eb6ee-avarenfitness-projects.vercel.app'
const render = (title: string, _detail: string, _status: number) => {
  const result = title === 'Oura connected' ? 'connected'
    : title === 'Connection cancelled' ? 'cancelled'
    : 'failed'
  const destination = new URL(AVAREN_PREVIEW_RETURN)
  destination.searchParams.set('oura', result)
  return new Response(null, {
    status: 303,
    headers: {
      Location: destination.toString(),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
Deno.serve(async (request) => {
  if (request.method !== 'GET') return new Response('', { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } })
  const callback = parseOuraCallback(request.url)
  if (callback.kind === 'denied') {
    return render('Connection cancelled', 'Oura access was not granted. No new connection was saved.', 200)
  }
  if (callback.kind !== 'code') {
    return render('Connection not completed', 'The authorization request was incomplete. Start again from AVAREN.', 400)
  }
  const { state, code } = callback
  try {
    if (Deno.env.get('OURA_OAUTH_ENABLED') !== 'true') throw new Error('oauth_not_enabled')
    const url = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const clientId = Deno.env.get('OURA_CLIENT_ID')
    const clientSecret = Deno.env.get('OURA_CLIENT_SECRET')
    if (!url || !serviceKey || !clientId || !clientSecret) throw new Error('not_configured')
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    // Atomic conditional update prevents concurrent replay of the same state.
    const { data: pending, error: consumeError } = await admin.from('oura_oauth_states')
      .update({ consumed_at: new Date().toISOString() })
      .eq('state_digest', await sha256Hex(state))
      .is('consumed_at', null)
      .gt('expires_at', new Date().toISOString())
      .select('user_id, verifier_cipher')
      .maybeSingle()
    if (consumeError || !pending) return render('Connection expired', 'This request has expired or was already used. Try connecting from AVAREN again.', 400)
    const verifier = await decryptSecret(pending.verifier_cipher)
    const response = await fetch('https://api.ouraring.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json', 'User-Agent': 'AVAREN-Fitness/1.0' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code, client_id: clientId,
        client_secret: clientSecret, redirect_uri: redirect, code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error('provider_exchange_failed')
    const rawToken = await response.json()
    const token = validateOuraTokenPayload(rawToken)
    if (!token) {
      // Log only shape/boolean diagnostics. Never record token content or scope values.
      const scope = typeof rawToken?.scope === 'string' ? rawToken.scope.split(/\s+/) : []
      console.error('Oura token response shape rejected', {
        hasAccessToken: typeof rawToken?.access_token === 'string' && rawToken.access_token.length > 0,
        hasRefreshToken: typeof rawToken?.refresh_token === 'string' && rawToken.refresh_token.length > 0,
        expiresValid: Number.isInteger(Number(rawToken?.expires_in)) && Number(rawToken?.expires_in) > 0,
        dailyScope: scope.includes('daily') || scope.includes('extapi:daily'),
      })
      throw new Error('invalid_provider_response')
    }
    const { data: stored, error: saveError } = await admin.rpc('oura_complete_authorization', {
      p_state_digest: await sha256Hex(state),
      p_access_cipher: await encryptSecret(token.accessToken),
      p_refresh_cipher: await encryptSecret(token.refreshToken),
      p_token_expires_at: new Date(Date.now() + token.expiresIn * 1000).toISOString(),
    })
    // A disconnect that wins the row lock deletes the pending state.
    // In that case never re-create a disconnected athlete's record.
    if (saveError || stored !== true) throw new Error('authorization_no_longer_valid')
    return render('Oura connected', 'Your authorization has been saved securely. Data synchronization will become available after validation.', 200)
  } catch (error) {
    // Never log OAuth codes, state, access tokens, or user identifiers.
    console.error('Oura callback failed', error instanceof Error ? error.message : 'unknown')
    return render('Connection not completed', 'AVAREN could not finish the secure connection. Please try again later.', 503)
  }
})
