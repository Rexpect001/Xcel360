'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { RefreshCw } from 'lucide-react'
import { reloadOnceForStaleCode, reportWebError } from '@/lib/web-error'

/** Shown instead of a blank page when a page crashes. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (!reloadOnceForStaleCode(error)) reportWebError(error)
  }, [error])

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-24 bg-surface-50">
      <div className="max-w-md w-full text-center bg-white rounded-2xl border border-surface-200 shadow-soft p-8">
        <h1 className="font-display text-2xl text-ink-900">This page didn&apos;t load properly</h1>
        <p className="mt-2 text-sm text-ink-600">
          This can happen right after we update the site. Reloading usually fixes it. We&apos;ve been notified.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row gap-2 justify-center">
          <button type="button" onClick={() => location.reload()} className="btn-primary justify-center">
            <RefreshCw className="h-4 w-4" /> Reload page
          </button>
          <button type="button" onClick={reset} className="px-4 py-2.5 rounded-xl border border-surface-200 text-sm font-semibold text-ink-700 hover:bg-surface-50">
            Try again
          </button>
          <Link href="/" className="px-4 py-2.5 rounded-xl text-sm font-semibold text-brand-700 hover:underline">Home</Link>
        </div>
        {error?.digest && <p className="mt-4 text-[11px] text-ink-400">Error code: {error.digest}</p>}
      </div>
    </div>
  )
}
