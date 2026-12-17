/**
 * Client-side navigation guard. All actual authorization checks happen on
 * Supabase: browser-provided URLs must never be trusted as credentials.
 */
export function trustedOuraAuthorizationUrl(raw) {
  if (typeof raw !== 'string') return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.hostname !== 'cloud.ouraring.com' ||
        url.pathname !== '/oauth/authorize' || url.username || url.password ||
        url.port || url.hash) return null
    const params = url.searchParams
    if (params.get('response_type') !== 'code' ||
        params.get('scope') !== 'daily' ||
        params.get('code_challenge_method') !== 'S256' ||
        !params.get('state') || !params.get('code_challenge') ||
        !params.get('client_id') ||
        params.get('redirect_uri') !==
        'https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/oura-oauth-callback') return null
    return url.toString()
  } catch {
    return null
  }
}
