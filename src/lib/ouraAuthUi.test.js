import { describe, expect, it } from 'vitest'
import { trustedOuraAuthorizationUrl } from './ouraAuthUi'
const valid = 'https://cloud.ouraring.com/oauth/authorize?' +
  new URLSearchParams({
    response_type: 'code', client_id: 'app-public-id', scope: 'daily',
    code_challenge: 'a'.repeat(43), code_challenge_method: 'S256',
    state: 'random-state',
    redirect_uri: 'https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/oura-oauth-callback',
  })
describe('Oura OAuth navigation guard', () => {
  it('accepts an exact Oura PKCE consent link', () => {
    expect(trustedOuraAuthorizationUrl(valid)).toBe(valid)
  })
  it('rejects unrelated hosts and HTTP redirects', () => {
    expect(trustedOuraAuthorizationUrl(valid.replace('cloud.ouraring.com', 'oura.example.com'))).toBeNull()
    expect(trustedOuraAuthorizationUrl(valid.replace('https:', 'http:'))).toBeNull()
  })
  it('rejects missing PKCE, excessive scopes and an incorrect callback', () => {
    expect(trustedOuraAuthorizationUrl(valid.replace('code_challenge_method=S256', 'code_challenge_method=plain'))).toBeNull()
    expect(trustedOuraAuthorizationUrl(valid.replace('scope=daily', 'scope=daily+email'))).toBeNull()
    expect(trustedOuraAuthorizationUrl(valid.replace('oura-oauth-callback', 'untrusted-callback'))).toBeNull()
  })
  it('rejects malformed and empty links', () => {
    expect(trustedOuraAuthorizationUrl('javascript:alert(1)')).toBeNull()
    expect(trustedOuraAuthorizationUrl(null)).toBeNull()
  })
})
