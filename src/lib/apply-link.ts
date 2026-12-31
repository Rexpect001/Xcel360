/** Where "Apply" goes. Staff paste web addresses, email addresses and sentences with either in them. */

const ONE_EMAIL = /^[^\s@/:<>()]+@[^\s@/:<>()]+\.[a-z]{2,}$/i
const EMAILS = /[^\s@/:<>(),;]+@[^\s@/:<>(),;]+\.[a-z]{2,}/gi

/** The address when people apply by email, otherwise null. */
export function applyEmail(link: string | null | undefined): string | null {
  const s = (link ?? '').trim().replace(/^<(.*)>$/, '$1').replace(/^mailto:/i, '').replace(/\?.*$/, '')
  if (ONE_EMAIL.test(s)) return s
  // "Send your CV to jobs@company.org": only when there is no web address too
  if (!/\s/.test(s) || /https?:|www\./i.test(s)) return null
  return s.match(EMAILS)?.[0].replace(/\.$/, '') ?? null
}

/** A link that is safe to open: http, https or mailto. null when there is nothing usable. */
export function applyHref(link: string | null | undefined): string | null {
  const email = applyEmail(link)
  if (email) return `mailto:${email}`
  let s = (link ?? '').trim()
  s = s.match(/^<([^>]+)>/)?.[1].trim() ?? s
  // An http page may not exist on https, so the address is never changed. "site.org:8080" is not a scheme.
  if (!/^https?:\/\//i.test(s)) {
    if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) || !/^[^\s/]+\.[^\s/]+/.test(s)) return null
    s = `https://${s}`
  }
  try { return /\s/.test(s) || !new URL(s).hostname.includes('.') ? null : s } catch { return null }
}
