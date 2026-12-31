import { RefreshCw } from 'lucide-react'

/**
 * Shown in place of a form whose saved values could not be loaded. Never show the form
 * empty instead: saving it would replace the real values with blanks.
 */
export default function LoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="text-center py-10 px-4">
      <p className="font-semibold text-ink-900">We could not load {what}</p>
      <p className="mt-1 text-sm text-ink-700">Nothing has been changed. Check your connection and try again.</p>
      <button type="button" onClick={onRetry} className="btn-primary mt-4">
        <RefreshCw className="h-4 w-4" /> Try again
      </button>
    </div>
  )
}
