import { createClient } from 'npm:@supabase/supabase-js@2.112.0'
import { decryptSecret, encryptSecret } from '../_shared/ouraCrypto.ts'
import { validateOuraTokenPayload } from '../_shared/ouraProtocol.js'
import { OURA_REFRESH_LEASE_MS, shouldRefreshOura, isOuraRefreshLeaseExpired } from '../_shared/ouraRefreshPolicy.js'

const allowed = new Set(['https://avaren-foundry.vercel.app', 'https://avaren-foundry-avarenfitness-projects.vercel.app', 'https://avarenfitness.com', 'https://avaren-foundry-a4wvg8krr-avarenfitness-projects.vercel.app', 'https://avaren-foundry-git-feat-oura-oaut-6eb6ee-avarenfitness-projects.vercel.app'])
const cors = (origin: string | null) => ({
  ...(origin && allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store', 'Vary': 'Origin',
})
const respond = (body: object, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } })
const OURA_REVOKE_BASE = 'https://api.ouraring.com/oauth/revoke'

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  if (request.method === 'OPTIONS') return new Response(null, { status: allowed.has(origin ?? '') ? 204 : 403, headers: cors(origin) })
  if (request.method !== 'POST') return respond({ error: 'method_not_allowed' }, 405, origin)
  if (!origin || !allowed.has(origin)) return respond({ error: 'origin_not_allowed' }, 403, origin)
  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return respond({ error: 'unauthorized' }, 401, origin)
  try {
    const url = Deno.env.get('SUPABASE_URL') ?? ''
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    if (!url || !anonKey || !serviceKey) throw new Error('not_configured')
    const userClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await userClient.auth.getUser(authorization.slice(7))
    if (error || !data.user?.id) return respond({ error: 'unauthorized' }, 401, origin)
    const userId = data.user.id
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    let body: { action?: string; enabled?: boolean }
    try { body = await request.json() } catch { return respond({ error: 'invalid_body' }, 400, origin) }

    if (body?.action === 'status') {
      const { data: connection, error: readError } = await admin.from('oura_connections')
        .select('connected_at,updated_at,token_expires_at,refresh_status,refresh_lease_until,last_daily_sync_at,auto_sync_enabled,last_daily_sync_error')
        .eq('user_id', userId).maybeSingle()
      if (readError) throw new Error('status_unavailable')
      const reconnectRequired = connection && (connection.refresh_status === 'reconnect_required' ||
        isOuraRefreshLeaseExpired(connection))
      return respond({
        connected: Boolean(connection) && !reconnectRequired,
        reconnectRequired: Boolean(reconnectRequired),
        connectedAt: connection?.connected_at ?? null,
        updatedAt: connection?.updated_at ?? null,
        lastSyncedAt:connection?.last_daily_sync_at ?? null,
        automaticSync:Boolean(connection?.auto_sync_enabled),
        lastSyncError:connection?.last_daily_sync_error ?? null,
      }, 200, origin)
    }

    if (body?.action === 'set_auto_sync') {
      if (typeof (body as {enabled?:unknown}).enabled !== 'boolean')
        return respond({error:'invalid_setting'},400,origin)
      const enabled=(body as {enabled:boolean}).enabled
      const {data:updated,error:updateError}=await admin.from('oura_connections')
        .update({auto_sync_enabled:enabled})
        .eq('user_id',userId).select('auto_sync_enabled').maybeSingle()
      if(updateError || !updated)return respond({error:'not_connected'},409,origin)
      return respond({automaticSync:updated.auto_sync_enabled},200,origin)
    }

    if (body?.action === 'refresh') {
      // Explicitly disabled until the provider callback and access controls pass QA.
      if (Deno.env.get('OURA_OAUTH_ENABLED') !== 'true') return respond({ error: 'not_enabled' }, 503, origin)
      const { data: current, error: readError } = await admin.from('oura_connections')
        .select('refresh_cipher,token_expires_at,refresh_status,refresh_lease_until,token_version')
        .eq('user_id', userId).maybeSingle()
      if (readError) throw new Error('refresh_status_unavailable')
      if (!current) return respond({ error: 'not_connected' }, 404, origin)
      if (isOuraRefreshLeaseExpired(current)) {
        // The provider might have consumed the token before a worker crashed.
        // Never retry the same token after an uncertain outcome.
        await admin.from('oura_connections')
          .update({ refresh_status: 'reconnect_required', refresh_lease_id: null, refresh_lease_until: null })
          .eq('user_id', userId).eq('refresh_status', 'refreshing')
          .lte('refresh_lease_until', new Date().toISOString())
        return respond({ error: 'reconnect_required' }, 409, origin)
      }
      const decision = shouldRefreshOura(current)
      if (decision !== 'refresh') {
        if (decision === 'not_due') return respond({ refreshed: false, reason: 'not_due' }, 200, origin)
        return respond({ error: decision }, 409, origin)
      }
      const leaseId = crypto.randomUUID()
      const now = Date.now()
      // Compare-and-swap: only one refresh request may transition this version
      // from active -> refreshing. No token ever leaves this server endpoint.
      const { data: claimed, error: claimError } = await admin.from('oura_connections')
        .update({
          refresh_status: 'refreshing',
          refresh_lease_id: leaseId,
          refresh_lease_until: new Date(now + OURA_REFRESH_LEASE_MS).toISOString(),
        })
        .eq('user_id', userId).eq('refresh_status', 'active')
        .eq('token_version', current.token_version)
        .select('refresh_cipher,token_version').maybeSingle()
      if (claimError) throw new Error('refresh_claim_failed')
      if (!claimed) return respond({ error: 'in_progress' }, 409, origin)
      try {
        const clientId = Deno.env.get('OURA_CLIENT_ID')
        const clientSecret = Deno.env.get('OURA_CLIENT_SECRET')
        if (!clientId || !clientSecret) throw new Error('not_configured')
        const refreshToken = await decryptSecret(claimed.refresh_cipher)
        const response = await fetch('https://api.ouraring.com/oauth/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': 'AVAREN-Fitness/1.0' },
          body: new URLSearchParams({
            grant_type: 'refresh_token', refresh_token: refreshToken,
            client_id: clientId, client_secret: clientSecret,
          }),
          signal: AbortSignal.timeout(10000),
        })
        if (!response.ok) throw new Error('provider_refresh_failed')
        const tokens = validateOuraTokenPayload(await response.json())
        if (!tokens) throw new Error('invalid_provider_response')
        // Atomic compare-and-swap prevents overwriting a disconnected or
        // reauthorized account with a stale refresh response.
        const { data: stored, error: saveError } = await admin.from('oura_connections')
          .update({
            access_cipher: await encryptSecret(tokens.accessToken),
            refresh_cipher: await encryptSecret(tokens.refreshToken),
            token_expires_at: new Date(Date.now() + tokens.expiresIn * 1000).toISOString(),
            token_version: Number(claimed.token_version) + 1,
            refresh_status: 'active',
            refresh_lease_id: null,
            refresh_lease_until: null,
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', userId).eq('refresh_status', 'refreshing')
          .eq('refresh_lease_id', leaseId).eq('token_version', claimed.token_version)
          .select('user_id').maybeSingle()
        if (saveError || !stored) throw new Error('rotation_commit_failed')
        return respond({ refreshed: true }, 200, origin)
      } catch {
        // Unknown network or provider outcome: the token may already be spent.
        // Mark connection as needing fresh consent; never retry blindly.
        await admin.from('oura_connections')
          .update({ refresh_status: 'reconnect_required', refresh_lease_id: null, refresh_lease_until: null })
          .eq('user_id', userId).eq('refresh_lease_id', leaseId)
          .eq('refresh_status', 'refreshing').eq('token_version', claimed.token_version)
        return respond({ error: 'reconnect_required' }, 409, origin)
      }
    }

    if (body?.action === 'disconnect') {
      // One DB transaction removes pending callback states and credentials.
      // This cannot race with a callback and accidentally re-link this user.
      const { data: accessCipher, error: deleteError } = await admin.rpc(
        'oura_disconnect_authorization', { p_user_id: userId },
      )
      if (deleteError) throw new Error('disconnect_failed')
      let revokedByOura = !accessCipher
      if (accessCipher) {
        try {
          const token = await decryptSecret(accessCipher)
          // Oura currently documents this URL form. Never log the URL,
          // request parameters, or token under any circumstances.
          const revokeUrl = new URL(OURA_REVOKE_BASE)
          revokeUrl.searchParams.set('access_token', token)
          const response = await fetch(revokeUrl, {
            method: 'GET',
            headers: { 'User-Agent': 'AVAREN-Fitness/1.0' },
            signal: AbortSignal.timeout(8000),
            redirect: 'error',
          })
          revokedByOura = response.ok
        } catch {
          revokedByOura = false
        }
      }
      return respond({ connected: false, revokedByOura, manualOuraRevocationRecommended: !revokedByOura }, 200, origin)
    }
    return respond({ error: 'invalid_action' }, 400, origin)
  } catch (error) {
    // No secrets, authorization codes, or provider request URLs in logs.
    console.error('Oura connection operation failed', error instanceof Error ? error.message : 'unknown')
    return respond({ error: 'connection_unavailable' }, 503, origin)
  }
})
