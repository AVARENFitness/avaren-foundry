/** Oura OAuth protocol contract; pure functions shared by Edge Functions and tests. */
export const OURA_REDIRECT_URI =
  'https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/oura-oauth-callback'
export const OURA_AUTHORIZE_URL = 'https://cloud.ouraring.com/oauth/authorize'
export const OURA_TOKEN_URL = 'https://api.ouraring.com/oauth/token'

export const buildOuraAuthorizeUrl = ({ clientId, state, challenge }) => {
  if (![clientId, state, challenge].every((part) => typeof part === 'string' && part.length > 0)) {
    throw new Error('missing_oauth_parameters')
  }
  const url = new URL(OURA_AUTHORIZE_URL)
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: OURA_REDIRECT_URI,
    scope: 'daily',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString()
  return url.toString()
}

export const parseOuraCallback = (rawUrl) => {
  let url
  try { url = new URL(rawUrl) } catch { return { kind: 'invalid' } }
  const params = url.searchParams
  const state = params.get('state')
  if (!state || !/^[a-zA-Z0-9_-]{40,256}$/.test(state) || params.getAll('state').length !== 1) {
    return { kind: 'invalid' }
  }
  if (params.has('error')) {
    if (params.getAll('error').length !== 1 || params.has('code')) return { kind: 'invalid' }
    return { kind: 'denied', state }
  }
  const code = params.get('code')
  if (!code || code.length > 4096 || params.getAll('code').length !== 1) {
    return { kind: 'invalid' }
  }
  return { kind: 'code', state, code }
}

export const validateOuraTokenPayload = (token) => {
  if (!token || typeof token !== 'object' ||
      typeof token.access_token !== 'string' || !token.access_token ||
      typeof token.refresh_token !== 'string' || !token.refresh_token ||
      !Number.isInteger(Number(token.expires_in)) ||
      Number(token.expires_in) <= 0 || Number(token.expires_in) > 60 * 60 * 24 * 90) {
    return null
  }
  // Oura may omit a scope field in some server-side token replies.
  // When present, it must include the permission our app actually requires.
  if (typeof token.scope === 'string' && !token.scope.split(/\s+/).some((scope) => scope === 'daily' || scope === 'extapi:daily')) {
    return null
  }
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresIn: Number(token.expires_in),
  }
}
