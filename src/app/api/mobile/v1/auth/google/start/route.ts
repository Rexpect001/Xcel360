export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { CHALLENGE_COOKIE, COOKIE_PATH, REDIRECT_COOKIE, allowedRedirect, validChallenge } from '@/lib/mobile/google'

const SITE = process.env.NEXTAUTH_URL ?? 'https://thexcel360.com'

/**
 * Step 1 of "Continue with Google" (see src/lib/mobile/google.ts). Remembers the app's
 * challenge, then starts the website's Google sign-in the same way the site's own
 * button does (POST with a CSRF token, then follow the returned Google URL).
 */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const challenge = url.searchParams.get('challenge')
  const redirect = allowedRedirect(url.searchParams.get('redirect'))
  if (!validChallenge(challenge) || !redirect) {
    return new NextResponse('Invalid sign-in request. Please go back to the app and try again.', { status: 400 })
  }

  const callbackUrl = `${SITE}/api/mobile/v1/auth/google/finish`
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Continue with Google - Xcel360</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#2266b1;color:#fff;text-align:center;padding:24px}p{opacity:.85}</style></head>
<body><div><h2>Opening Google...</h2><p id="msg">One moment.</p></div>
<script>
(async function () {
  try {
    var csrf = await fetch('/api/auth/csrf', { credentials: 'same-origin' }).then(function (r) { return r.json() });
    var body = new URLSearchParams({ csrfToken: csrf.csrfToken, callbackUrl: ${JSON.stringify(callbackUrl)}, json: 'true' });
    var res = await fetch('/api/auth/signin/google?prompt=select_account', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Auth-Return-Redirect': '1' }, body: body
    }).then(function (r) { return r.json() });
    if (!res || !res.url) throw new Error('no url');
    window.location.replace(res.url);
  } catch (e) {
    document.getElementById('msg').textContent = 'Could not reach Google. Close this window and try again.';
  }
})();
</script></body></html>`

  const res = new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
  const cookie = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: COOKIE_PATH, maxAge: 600 }
  res.cookies.set(CHALLENGE_COOKIE, challenge, cookie)
  res.cookies.set(REDIRECT_COOKIE, redirect, cookie)
  return res
}
