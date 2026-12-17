import { createClient } from 'npm:@supabase/supabase-js@2.112.0'
const allowed = new Set(['https://avaren-foundry.vercel.app', 'https://avaren-foundry-avarenfitness-projects.vercel.app', 'https://avarenfitness.com'])
const cors = (origin: string | null) => ({
  ...(origin && allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store', 'Vary': 'Origin',
})
const respond = (body: object, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } })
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
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    let body: { action?: string }
    try { body = await request.json() } catch { return respond({ error: 'invalid_body' }, 400, origin) }
    if (body?.action === 'status') {
      const { data: connection, error: readError } = await admin.from('oura_connections')
        .select('connected_at,updated_at').eq('user_id', data.user.id).maybeSingle()
      if (readError) throw new Error('status_unavailable')
      return respond({ connected: Boolean(connection), connectedAt: connection?.connected_at ?? null, updatedAt: connection?.updated_at ?? null }, 200, origin)
    }
    if (body?.action === 'disconnect') {
      const { error: deleteError } = await admin.from('oura_connections').delete().eq('user_id', data.user.id)
      if (deleteError) throw new Error('disconnect_failed')
      // Delete pending authorizations so a callback cannot reconnect later.
      const { error: pendingError } = await admin.from('oura_oauth_states').delete().eq('user_id', data.user.id)
      if (pendingError) throw new Error('pending_cleanup_failed')
      return respond({ connected: false, providerRevocationRequired: true }, 200, origin)
    }
    return respond({ error: 'invalid_action' }, 400, origin)
  } catch (error) {
    console.error('Oura connection operation failed', error instanceof Error ? error.message : 'unknown')
    return respond({ error: 'connection_unavailable' }, 503, origin)
  }
})
