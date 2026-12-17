import { createClient } from 'npm:@supabase/supabase-js@2.112.0'
import { encryptSecret, pkceChallenge, randomUrlToken, sha256Hex } from '../_shared/ouraCrypto.ts'
import { buildOuraAuthorizeUrl } from '../_shared/ouraProtocol.js'
const redirect = 'https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/oura-oauth-callback'
const origins = new Set(['https://avaren-foundry.vercel.app', 'https://avaren-foundry-avarenfitness-projects.vercel.app', 'https://avarenfitness.com', 'https://avaren-foundry-a4wvg8krr-avarenfitness-projects.vercel.app', 'https://avaren-foundry-git-feat-oura-oaut-6eb6ee-avarenfitness-projects.vercel.app'])
const cors = (origin: string | null) => ({
  ...(origin && origins.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
  'Cache-Control': 'no-store',
})
const reply = (body: object, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } })
Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  if (request.method === 'OPTIONS') return new Response(null, { status: origins.has(origin ?? '') ? 204 : 403, headers: cors(origin) })
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405, origin)
  if (!origin || !origins.has(origin)) return reply({ error: 'origin_not_allowed' }, 403, origin)
  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return reply({ error: 'unauthorized' }, 401, origin)
  try {
    if (Deno.env.get('OURA_OAUTH_ENABLED') !== 'true') throw new Error('oauth_not_enabled')
    const url = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const clientId = Deno.env.get('OURA_CLIENT_ID')
    if (!url || !anonKey || !serviceKey || !clientId || !Deno.env.get('OURA_CLIENT_SECRET')) throw new Error('not_configured')
    const userClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await userClient.auth.getUser(authorization.slice(7))
    if (error || !data.user?.id) return reply({ error: 'unauthorized' }, 401, origin)
    // Initially restrict OAuth to explicitly configured test athlete(s).
    const allowedTestUsers = (Deno.env.get('OURA_BETA_USER_IDS') ?? '').split(',').map((id) => id.trim()).filter(Boolean)
    if (!allowedTestUsers.includes(data.user.id)) return reply({ error: 'beta_access_required' }, 403, origin)
    const state = randomUrlToken()
    const verifier = randomUrlToken(48)
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { error: insertError } = await admin.from('oura_oauth_states').insert({
      state_digest: await sha256Hex(state),
      user_id: data.user.id,
      verifier_cipher: await encryptSecret(verifier),
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    })
    if (insertError) throw new Error('state_store_failed')
    const authorizationUrl = buildOuraAuthorizeUrl({
      clientId, state, challenge: await pkceChallenge(verifier),
    })
    return reply({ authorizationUrl }, 200, origin)
  } catch (error) {
    console.error('Oura connection initialization unavailable', error instanceof Error ? error.message : 'unknown')
    return reply({ error: 'connection_unavailable' }, 503, origin)
  }
})
