import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import * as Crypto from 'expo-crypto'
import * as Linking from 'expo-linking'
import * as WebBrowser from 'expo-web-browser'
import { API_URL, api, post } from '@/lib/api'
import { clearStoredSession, getStoredSession, onSessionCleared, storeSession } from '@/lib/storage'
import { unregisterPush } from '@/lib/push'
import type { Session, SessionUser } from '@/lib/types'

type Status = 'loading' | 'guest' | 'authenticated'

/** Data that is the same for everyone and can survive a sign-out. Everything else is dropped. */
const PUBLIC_QUERIES = ['topics', 'topic', 'tools', 'resources', 'open-count', 'legal']

interface AuthValue {
  status: Status
  user: SessionUser | null
  signIn: (email: string, password: string) => Promise<void>
  signUp: (name: string, email: string, password: string, ref?: string) => Promise<void>
  /** Resolves true when signed in, false when the student closed the Google window. */
  signInWithGoogle: (ref?: string) => Promise<boolean>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

/**
 * Signed-in state for the whole app. Browsing works as a guest; saving and the
 * personal tabs ask the student to sign in.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<Status>('loading')
  const [user, setUser] = useState<SessionUser | null>(null)

  useEffect(() => {
    getStoredSession().then((s) => {
      setUser(s?.user ?? null)
      setStatus(s ? 'authenticated' : 'guest')
      // Signed out but a push token is still registered (a sign-out that happened offline)
      if (!s) void unregisterPush()
    })
    // A refresh the server refused (expired, revoked) signs the student out everywhere.
    return onSessionCleared(() => {
      setUser(null)
      setStatus('guest')
      // Also covers a forced sign-out (refresh refused), which never ran signOut()
      void unregisterPush()
      // Forget everything personal so the next person on this phone never sees it. A keep-list,
      // not a remove-list: the old remove-list missed 'billing' (the Play account id, so the next
      // person's purchase was refused as someone else's) and 'tracker'.
      queryClient.removeQueries({ predicate: (q) => !PUBLIC_QUERIES.includes(String(q.queryKey[0])) })
    })
  }, [queryClient])

  const start = useCallback(async (session: Session) => {
    await storeSession(session)
    setUser(session.user)
    setStatus('authenticated')
    // Listing detail includes "saved", which depends on who is signed in
    queryClient.invalidateQueries()
  }, [queryClient])

  const signIn = useCallback(async (email: string, password: string) => {
    await start(await api<Session>('/auth/login', post({ email, password }), { auth: false }))
  }, [start])

  // ref: a friend's invite code; both get referral credits (the server ignores an unknown code)
  const signUp = useCallback(async (name: string, email: string, password: string, ref?: string) => {
    await start(await api<Session>('/auth/register', post({ name, email, password, ...(ref?.trim() ? { ref: ref.trim().toUpperCase() } : {}) }), { auth: false }))
  }, [start])

  // Google: website sign-in in a browser sheet, then a one-time code (PKCE) back to the app.
  // See src/lib/mobile/google.ts on the website.
  const signInWithGoogle = useCallback(async (ref?: string) => {
    const toUrl = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const verifier = toUrl(btoa(String.fromCharCode(...Crypto.getRandomBytes(32))))
    const challenge = toUrl(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }))
    const redirect = Linking.createURL('auth')
    const startUrl = `${API_URL}/api/mobile/v1/auth/google/start?${new URLSearchParams({ challenge, redirect })}`

    const result = await WebBrowser.openAuthSessionAsync(startUrl, redirect, { preferEphemeralSession: true })
    if (result.type !== 'success') return false
    const params = new URL(result.url.replace(/^[\w+.-]+:\/\//, 'https://app/')).searchParams
    const error = params.get('error')
    if (error) throw new Error(error)
    const code = params.get('code')
    if (!code) throw new Error('Google sign-in did not finish. Please try again.')
    await start(await api<Session>('/auth/google/exchange', post({ code, verifier, ...(ref?.trim() ? { ref: ref.trim() } : {}) }), { auth: false }))
    return true
  }, [start])

  const signOut = useCallback(async () => {
    const current = await getStoredSession()
    // Stop pushes to this phone first (needs the session), then revoke it.
    // A network error must never keep the student signed in.
    await unregisterPush().catch(() => {})
    if (current?.refreshToken) await api('/auth/logout', post({ refreshToken: current.refreshToken }), { auth: false }).catch(() => {})
    await clearStoredSession()
  }, [])

  const value = useMemo(() => ({ status, user, signIn, signUp, signInWithGoogle, signOut }), [status, user, signIn, signUp, signInWithGoogle, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
