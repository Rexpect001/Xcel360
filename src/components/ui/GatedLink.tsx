'use client'
import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { X, LogIn, UserPlus, FileText, BookOpen } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { authHref } from '@/lib/auth-links'

interface GatedLinkProps {
  href: string
  className?: string
  children: React.ReactNode
  type?: 'download' | 'article'
  isExternal?: boolean
}

export default function GatedLink({ href, className, children, type = 'download', isExternal = false }: GatedLinkProps) {
  const { data: session } = useSession()
  const [showModal, setShowModal] = useState(false)
  const pathname = usePathname()

  const handleClick = (e: React.MouseEvent) => {
    if (session) return
    e.preventDefault()
    setShowModal(true)
  }

  const message = type === 'download'
    ? 'Sign in to download this free template and access all resources.'
    : 'Sign in to read this guide and access all articles and templates.'

  return (
    <>
      {isExternal ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={className} onClick={handleClick}>
          {children}
        </a>
      ) : (
        <Link href={href} className={className} onClick={handleClick}>
          {children}
        </Link>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <div className="absolute inset-0 bg-ink-950/40 backdrop-blur-[2px] animate-fade-in" onClick={() => setShowModal(false)} />
          <div className="relative bg-white rounded-3xl shadow-2xl ring-1 ring-ink-900/5 max-w-md w-full p-8 z-10 animate-pop-in">
            <button onClick={() => setShowModal(false)} aria-label="Close" className="absolute top-4 right-4 h-9 w-9 inline-flex items-center justify-center rounded-full bg-surface-50 ring-1 ring-surface-200 text-ink-500 hover:bg-surface-100 hover:text-ink-900 transition-colors">
              <X className="h-4 w-4" />
            </button>

            <div className="text-center mb-6">
              <div className="w-14 h-14 bg-brand-50 rounded-2xl flex items-center justify-center mx-auto mb-4 text-brand-700">
                {type === 'download' ? <FileText className="h-7 w-7" /> : <BookOpen className="h-7 w-7" />}
              </div>
              <h2 className="text-xl font-bold text-ink-900 mb-2">
                {type === 'download' ? 'Sign in to download' : 'Sign in to read'}
              </h2>
              <p className="text-ink-500 text-sm">{message}</p>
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
            <p className="text-center text-xs text-ink-400 mt-4">Free forever. No credit card required.</p>
          </div>
        </div>
      )}
    </>
  )
}
