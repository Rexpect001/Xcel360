'use client'
import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { ExternalLink, X, LogIn, UserPlus } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { trackNow } from '@/lib/track'
import { authHref } from '@/lib/auth-links'

function sanitizeUrl(href: string | null): string | null {
  if (!href) return null
  const url = href.trim()
  if (!url) return null
  // Reject dangerous schemes
  if (/^(javascript|data|vbscript):/i.test(url)) return null
  // Ensure https://  -  upgrade http:// to https://
  if (url.startsWith('https://')) return url
  if (url.startsWith('http://')) return url.replace('http://', 'https://')
  return `https://${url}`
}

export default function ApplyButton({ href, title, opportunityId }: { href: string | null; title: string; opportunityId?: string }) {
  const { data: session } = useSession()
  const [showModal, setShowModal] = useState(false)
  const pathname = usePathname()

  const safeHref = sanitizeUrl(href)

  if (!safeHref) return null

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!session) {
      e.preventDefault()
      setShowModal(true)
      return
    }
    // The strongest sign of interest: teaches the recommender what this student wants
    if (opportunityId) trackNow({ type: 'APPLY_CLICK', opportunityId })
    // For signed-in users: let the browser open the link normally in a new tab
  }

  return (
    <>
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleClick}
        className="inline-flex items-center gap-2 bg-brand-600 text-white px-6 py-3 rounded-xl font-semibold hover:bg-brand-700 transition-colors"
      >
        Apply Now <ExternalLink className="h-4 w-4" />
      </a>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-ink-950/40 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setShowModal(false)}
          />
          {/* Modal */}
          <div className="relative bg-white rounded-3xl shadow-2xl ring-1 ring-ink-900/5 max-w-md w-full p-8 z-10 animate-pop-in">
            <button
              onClick={() => setShowModal(false)}
              aria-label="Close" className="absolute top-4 right-4 h-9 w-9 inline-flex items-center justify-center rounded-full bg-surface-50 ring-1 ring-surface-200 text-ink-500 hover:bg-surface-100 hover:text-ink-900 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="text-center mb-6">
              <div className="w-14 h-14 bg-brand-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <ExternalLink className="h-7 w-7 text-brand-600" />
              </div>
              <h2 className="text-xl font-bold text-ink-900 mb-2">
                Sign in to apply
              </h2>
              <p className="text-ink-500 text-sm">
                Create a free account or sign in to access the application link for <span className="font-medium text-ink-700">{title}</span> and track your progress.
              </p>
            </div>

            <div className="space-y-3">
              <Link
                href={authHref('signup', pathname)}
                className="flex items-center justify-center gap-2 w-full bg-brand-600 text-white py-3 rounded-xl font-semibold hover:bg-brand-700 transition-colors"
              >
                <UserPlus className="h-4 w-4" />
                Create Free Account
              </Link>
              <Link
                href={authHref('signin', pathname)}
                className="flex items-center justify-center gap-2 w-full border-2 border-brand-600 text-brand-700 py-3 rounded-xl font-semibold hover:bg-brand-50 transition-colors"
              >
                <LogIn className="h-4 w-4" />
                Sign In
              </Link>
            </div>

            <p className="text-center text-xs text-ink-400 mt-4">
              Free forever. No credit card required.
            </p>
          </div>
        </div>
      )}
    </>
  )
}
