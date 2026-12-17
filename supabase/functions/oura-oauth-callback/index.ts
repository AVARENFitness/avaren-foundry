/**
 * Pre-authorization Oura redirect registration endpoint.
 *
 * Deliberately non-operational: registration can point at this stable URL,
 * but no OAuth code is ever exchanged until authenticated initiation, a
 * one-time state store, PKCE verifier retrieval, private token storage and
 * automated replay tests have all been deployed.
 *
 * This function must never log or echo the authorization code or state.
 */
const headers = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
}
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Oura connection | AVAREN</title><style>body{background:#0c1013;color:#ece8de;font:16px/1.6 system-ui,sans-serif;min-height:100vh;display:grid;place-items:center;margin:0}main{max-width:520px;padding:32px}h1{letter-spacing:-.035em}p{color:#c9c6bb}a{color:#d5ba85}</style></head><body><main><h1>Oura connection is being prepared.</h1><p>AVAREN has not activated Oura account linking yet. No health data was imported and no account was connected.</p><p>Return to AVAREN when the integration is available. Contact <a href="mailto:hello@avarenfitness.com">hello@avarenfitness.com</a> if you need help.</p></main></body></html>`
Deno.serve((request) => {
  // Never exchange codes, validate a guessed state, create a session or log
  // URL/query strings in this registration-only phase.
  if (request.method !== 'GET') {
    return new Response('', { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } })
  }
  return new Response(page, { status: 503, headers })
})
