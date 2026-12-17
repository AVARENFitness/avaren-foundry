import { describe, expect, it } from 'vitest'
import { shouldRefreshOura, isOuraRefreshLeaseExpired } from '../../supabase/functions/_shared/ouraRefreshPolicy.js'

const at = Date.parse('2026-12-17T12:00:00Z')
const con = (changes={}) => ({ refresh_status:'active', token_expires_at:'2026-12-20T12:00:00Z', ...changes })
describe('conservative Oura single-use token refresh policy', () => {
  it('does not rotate healthy tokens', () => expect(shouldRefreshOura(con(), at)).toBe('not_due'))
  it('rotates only near expiry', () => expect(shouldRefreshOura(con({token_expires_at:'2026-12-17T12:01:00Z'}), at)).toBe('refresh'))
  it('never refreshes while another request owns the lease', () => expect(shouldRefreshOura(con({refresh_status:'refreshing'}), at)).toBe('in_progress'))
  it('does not retry an uncertain or previously consumed refresh token', () => expect(shouldRefreshOura(con({refresh_status:'reconnect_required'}), at)).toBe('reconnect_required'))
  it('requires reconnection after an abandoned lease', () => {
    expect(isOuraRefreshLeaseExpired(con({refresh_status:'refreshing',refresh_lease_until:'2026-12-17T11:59:00Z'}),at)).toBe(true)
    expect(isOuraRefreshLeaseExpired(con({refresh_status:'refreshing',refresh_lease_until:'2026-12-17T12:01:00Z'}),at)).toBe(false)
  })
  it('does not invent a connection when none exists', () => expect(shouldRefreshOura(null,at)).toBe('not_connected'))
  it('treats malformed stored expiration conservatively', () => expect(shouldRefreshOura(con({token_expires_at:'bad'}),at)).toBe('reconnect_required'))
})
