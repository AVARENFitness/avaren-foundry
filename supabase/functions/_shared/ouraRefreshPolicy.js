/** Pure, conservative Oura refresh state machine policy. */
export const OURA_REFRESH_WINDOW_MS = 24 * 60 * 60 * 1000
export const OURA_REFRESH_LEASE_MS = 45 * 1000
export const OURA_REFRESH_STATUSES = Object.freeze(['active', 'refreshing', 'reconnect_required'])
export function shouldRefreshOura(connection, now = Date.now()) {
  if (!connection) return 'not_connected'
  if (connection.refresh_status === 'reconnect_required') return 'reconnect_required'
  if (connection.refresh_status === 'refreshing') return 'in_progress'
  if (connection.refresh_status !== 'active') return 'reconnect_required'
  const expires = Date.parse(connection.token_expires_at)
  if (!Number.isFinite(expires)) return 'reconnect_required'
  return expires - now <= OURA_REFRESH_WINDOW_MS ? 'refresh' : 'not_due'
}
export function isOuraRefreshLeaseExpired(connection, now = Date.now()) {
  return connection?.refresh_status === 'refreshing' &&
    Number.isFinite(Date.parse(connection?.refresh_lease_until)) &&
    Date.parse(connection.refresh_lease_until) <= now
}
