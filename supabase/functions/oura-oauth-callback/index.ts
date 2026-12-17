import { createClient } from 'npm:@supabase/supabase-js@2.112.0'
import { decryptSecret, encryptSecret, sha256Hex } from '../_shared/ouraCrypto.ts'
const redirect = 'https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/oura-oauth-callback'
const headers = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
}
const render = (title: string, detail: string, status: number) =>
  new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | AVAREN</title><style>body{background:#0c1013;color:#ece8de;font:16px/1.6 system-ui,sans-serif;min-height:100vh;display:grid;place-items:center;margin:0}main{max-width:520px;padding:32px}h1{letter-spacing:-.035em}p{color:#c9c6bb}a{color:#d5ba85}</style></head><body><main><h1>${title}</h1><p>${detail}</p><a href="https://avaren-foundry.vercel.app">Return to AVAREN</a></main></body></html>`, { status, headers })
Deno.serve(async (request) => {
  if (request.method !== 'GET') return new Response('', { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } })
  const params = new URL(request.url).searchParams
  if (params.has('error')) return render('Connection cancelled', 'Oura access was not granted. No new connection was saved.', 200)
  const state = params.get('state')
  const code = params.get('code')
  if (!state || !code || state.length > 256 || code.length > 4096) {
    return render('Connection not completed', 'The authorization request was incomplete. Start again from AVAREN.', 400)
  }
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
    const token = await response.json()
    if (typeof token.access_token !== 'string' || !token.access_token ||
        typeof token.refresh_token !== 'string' || !token.refresh_token ||
        !Number.isFinite(Number(token.expires_in)) || Number(token.expires_in) <= 0) {
      throw new Error('invalid_provider_response')
    }
    if (typeof token.scope === 'string' && !token.scope.split(/\s+/).includes('daily')) {
      throw new Error('required_daily_scope_not_granted')
    }
    const { error: saveError } = await admin.from('oura_connections').upsert({
      user_id: pending.user_id,
      access_cipher: await encryptSecret(token.access_token),
      refresh_cipher: await encryptSecret(token.refresh_token),
      token_expires_at: new Date(Date.now() + Number(token.expires_in) * 1000).toISOString(),
      scope: 'daily',
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
    if (saveError) throw new Error('save_connection_failed')
    return render('Oura connected', 'Your authorization has been saved securely. Data synchronization will become available after validation.', 200)
  } catch (error) {
    // Never log OAuth codes, state, access tokens, or user identifiers.
    console.error('Oura callback failed', error instanceof Error ? error.message : 'unknown')
    return render('Connection not completed', 'AVAREN could not finish the secure connection. Please try again later.', 503)
  }
})
