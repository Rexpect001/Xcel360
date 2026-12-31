/** Sign-in and sign-up links that bring people back to the page they were on. */
export function authHref(page: 'signin' | 'signup', back?: string | null): string {
  return back && back !== '/' && back !== '/dashboard' ? `/${page}?callbackUrl=${encodeURIComponent(back)}` : `/${page}`
}

/**
 * Only our own pages after sign-in. callbackUrl comes from the address bar, so an
 * outside link could otherwise send someone to a lookalike site straight after login.
 * NextAuth passes full URLs on our domain, so same-origin absolute URLs are kept.
 */
export function safeCallback(raw: string | null): string {
  if (!raw) return '/dashboard'
  // Server render has no window; the value is only used after the form is submitted
  const origin = typeof window === 'undefined' ? 'https://thexcel360.com' : window.location.origin
  try {
    const url = new URL(raw, origin)
    // Back to a sign-in page would look like nothing happened
    if (url.origin !== origin || /^\/(signin|signup)\/?$/.test(url.pathname)) return '/dashboard'
    return url.pathname + url.search + url.hash
  } catch {
    return '/dashboard'
  }
}
