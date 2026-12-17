import { describe, expect, it } from 'vitest'
import {
  OURA_REDIRECT_URI,
  buildOuraAuthorizeUrl,
  parseOuraCallback,
  validateOuraTokenPayload,
} from '../../supabase/functions/_shared/ouraProtocol.js'

const validState = 'a'.repeat(43)
const callback = (query) => `https://example.com/callback?${query}`
describe('Oura OAuth protocol', () => {
  it('requests only daily scope with the exact registered redirect and S256 challenge', () => {
    const url = new URL(buildOuraAuthorizeUrl({
      clientId: 'public-oura-id',
      state: validState,
      challenge: 'b'.repeat(43),
    }))
    expect(url.origin).toBe('https://cloud.ouraring.com')
    expect(url.pathname).toBe('/oauth/authorize')
    expect(url.searchParams.get('redirect_uri')).toBe(OURA_REDIRECT_URI)
    expect(url.searchParams.get('scope')).toBe('daily')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('response_type')).toBe('code')
  })
  it('rejects malformed or empty authorization creation parameters', () => {
    expect(() => buildOuraAuthorizeUrl({ clientId: '', state: validState, challenge: 'x' })).toThrow()
  })
  it('accepts one matching state and code but does not confuse denial with success', () => {
    expect(parseOuraCallback(callback(`state=${validState}&code=good-code`))).toEqual({
      kind: 'code', state: validState, code: 'good-code',
    })
    expect(parseOuraCallback(callback(`state=${validState}&error=access_denied`))).toEqual({
      kind: 'denied', state: validState,
    })
  })
  it('rejects missing state, duplicate state and conflicting error/code parameters', () => {
    expect(parseOuraCallback(callback('code=abc')).kind).toBe('invalid')
    expect(parseOuraCallback(callback(`state=${validState}&state=${validState}&code=abc`)).kind).toBe('invalid')
    expect(parseOuraCallback(callback(`state=${validState}&error=access_denied&code=abc`)).kind).toBe('invalid')
  })
  it('rejects duplicated or oversized codes and missing authorization code', () => {
    expect(parseOuraCallback(callback(`state=${validState}&code=abc&code=def`)).kind).toBe('invalid')
    expect(parseOuraCallback(callback(`state=${validState}`)).kind).toBe('invalid')
    expect(parseOuraCallback(callback(`state=${validState}&code=${'x'.repeat(4097)}`)).kind).toBe('invalid')
  })
  it('accepts Oura access and refresh tokens but exposes no extra untrusted fields', () => {
    const parsed = validateOuraTokenPayload({
      access_token: 'access', refresh_token: 'refresh', expires_in: 3600, scope: 'daily',
      unrelated: 'should-not-appear',
    })
    expect(parsed).toEqual({ accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 })
  })
  it('rejects absent refresh tokens, expired grants and scopes lacking daily', () => {
    expect(validateOuraTokenPayload({ access_token: 'a', expires_in: 3600 })).toBeNull()
    expect(validateOuraTokenPayload({ access_token: 'a', refresh_token: 'r', expires_in: 0 })).toBeNull()
    expect(validateOuraTokenPayload({ access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: 'email personal' })).toBeNull()
  })
  it('accepts Oura provider-prefixed extapi:daily scopes but not unrelated scope suffixes', () => {
    const payload = { access_token: 'a', refresh_token: 'r', expires_in: 3600 }
    expect(validateOuraTokenPayload({ ...payload, scope: 'extapi:daily' })).not.toBeNull()
    expect(validateOuraTokenPayload({ ...payload, scope: 'extapi:personal extapi:daily' })).not.toBeNull()
    expect(validateOuraTokenPayload({ ...payload, scope: 'someother:daily' })).toBeNull()
    expect(validateOuraTokenPayload({ ...payload, scope: 'extapi:daily_fake' })).toBeNull()
  })
  it('accepts optional omitted scope and whitespace-separated daily scope', () => {
    const payload = { access_token: 'a', refresh_token: 'r', expires_in: 3600 }
    expect(validateOuraTokenPayload(payload)).not.toBeNull()
    expect(validateOuraTokenPayload({ ...payload, scope: 'email\ndaily' })).not.toBeNull()
  })
})
