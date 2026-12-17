/** Oura server-only cryptography. Never serialize tokens into app responses. */
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const decode = (encoded: string) => Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))
const base64url = (bytes: Uint8Array) => encode(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
export const randomUrlToken = (bytes = 32) => base64url(crypto.getRandomValues(new Uint8Array(bytes)))
export const sha256Hex = async (value: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))]
    .map((byte) => byte.toString(16).padStart(2, '0')).join('')
export const pkceChallenge = async (verifier: string) =>
  base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
const encryptionKey = async () => {
  const secret = Deno.env.get('OURA_TOKEN_ENCRYPTION_KEY')
  if (!secret) throw new Error('encryption_not_configured')
  const raw = decode(secret)
  if (raw.length !== 32) throw new Error('encryption_key_invalid')
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
export const encryptSecret = async (plaintext: string) => {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await encryptionKey(),
    new TextEncoder().encode(plaintext),
  )
  return `v1.${base64url(iv)}.${base64url(new Uint8Array(ciphertext))}`
}
export const decryptSecret = async (encrypted: string) => {
  const [version, ivPart, dataPart] = encrypted.split('.')
  if (version !== 'v1' || !ivPart || !dataPart) throw new Error('invalid_secret_format')
  const decodeUrl = (value: string) => decode(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4))
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decodeUrl(ivPart) },
    await encryptionKey(),
    decodeUrl(dataPart),
  )
  return new TextDecoder().decode(plaintext)
}
