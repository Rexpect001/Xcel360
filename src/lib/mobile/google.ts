import { createHash } from 'crypto'
import { SignJWT, jwtVerify } from 'jose'

/**
 * "Continue with Google" in the mobile app reuses the website's Google sign-in
 * (NextAuth), so no extra Google Cloud client is needed:
 *
 *  1. The app opens /api/mobile/v1/auth/google/start in an in-app browser sheet,
 *     sending a PKCE challenge (SHA-256 of a secret only the app knows).
 *  2. The student picks a Google account; NextAuth signs them in (creating the
 *     account on first use) and lands on /finish.
 *  3. /finish sends a 2-minute one-time code back to the app (xcel360://auth?code=).
 *  4. The app swaps code + secret at /exchange for normal app tokens.
 *
 * Another app grabbing the redirect gets a useless code: it does not have the secret.
 */
export const CHALLENGE_COOKIE = 'xm_google_ch'
export const REDIRECT_COOKIE = 'xm_google_rd'
export const COOKIE_PATH = '/api/mobile/v1/auth/google'

/** Where the code may be sent: the app's own scheme, or Expo Go during development. */
export function allowedRedirect(value: string | null): string | null {
  if (!value || value.length > 300) return null
  if (/^(xcel360|exp\+xcel360):\/\/[\w\-./]*$/i.test(value)) return value
  // Expo Go (exp://host/--/...) only in development: in production any host could be
  // named here and would receive the sign-in code
  if (process.env.NODE_ENV !== 'production' && /^exps?:\/\/[\w\-.:]+\/--\/[\w\-./]*$/i.test(value)) return value
  return null
}

export const validChallenge = (v: string | null): v is string => !!v && /^[A-Za-z0-9_-]{43}$/.test(v)

const secret = () => {
  const s = process.env.NEXTAUTH_SECRET
  if (!s) throw new Error('NEXTAUTH_SECRET is not configured')
  return new TextEncoder().encode(s)
}

export function sha256url(value: string) {
  return createHash('sha256').update(value).digest('base64url')
}

export async function signGoogleCode(userId: string, challenge: string) {
  return new SignJWT({ kind: 'google_code', ch: challenge })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer('xcel360-mobile')
    .setIssuedAt()
    .setExpirationTime('120s')
    .sign(secret())
}

/** Returns the user id when the code is genuine, fresh and matches the app's secret. */
export async function verifyGoogleCode(code: string, verifier: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(code, secret(), { issuer: 'xcel360-mobile' })
    if (payload.kind !== 'google_code' || typeof payload.sub !== 'string' || typeof payload.ch !== 'string') return null
    return sha256url(verifier) === payload.ch ? payload.sub : null
  } catch {
    return null
  }
}
