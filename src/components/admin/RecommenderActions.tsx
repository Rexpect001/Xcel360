'use client'

import { askConfirm } from '@/components/ui/AskDialog'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'

type Action = 'train' | 'eligibility' | 'tags' | 'similarity'

const LABELS: Record<Action, string> = {
  train: 'Train now',
  eligibility: 'Read eligibility (25 listings)',
  tags: 'Tag subjects and levels (40 listings)',
  similarity: 'Rebuild "also liked"',
}

async function call(body: Record<string, unknown>) {
  const res = await fetch('/api/admin/recommender', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Failed')
  return data as Record<string, unknown>
}

function summary(action: Action, r: Record<string, unknown>) {
  if (action === 'train') {
    if (r.trained === false) return String(r.reason)
    const vs = `AUC ${r.aucNew} vs ${r.aucCurrent}, better in ${Math.round(Number(r.winRate ?? 0) * 100)}% of resamples`
    return r.promoted ? `Version ${r.version} is now live (${vs}).` : `Version ${r.version} trained but kept off: not clearly better (${vs}).`
  }
  if (action === 'tags') return r.skipped ? String(r.skipped) : `Tagged ${r.tagged} listings (${r.nothingFound} had nothing to add, ${r.failed} failed). ${r.remaining} left.`
  if (action === 'eligibility') return r.skipped ? String(r.skipped) : `Read ${r.parsed} listings (${r.failed} failed). ${r.remaining} left.`
  return `Linked ${r.pairs} pairs across ${r.listings} listings.`
}

/** Buttons that run the daily recommender jobs on demand. */
export function RecommenderActions() {
  const router = useRouter()
  const [busy, setBusy] = useState<Action | null>(null)
  const run = async (action: Action) => {
    setBusy(action)
    try {
      toast.success(summary(action, await call({ action })), { duration: 8000 })
      router.refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      {(Object.keys(LABELS) as Action[]).map((a) => (
        <button key={a} type="button" disabled={!!busy} onClick={() => run(a)} className={a === 'train' ? 'btn-primary disabled:opacity-50' : 'rounded-xl border border-surface-200 bg-white px-4 py-2.5 text-sm font-semibold text-ink-800 hover:border-ink-300 disabled:opacity-50'}>
          {busy === a ? 'Working…' : LABELS[a]}
        </button>
      ))}
    </div>
  )
}

/** Switch the live model to a version (0 = the starting weights). */
export function ActivateVersion({ version, active }: { version: number; active: boolean }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  if (active) return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">Live</span>
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        if (!(await askConfirm(`Make version ${version} the live model?`, { yes: 'Make live' }))) return
        setBusy(true)
        try {
          await call({ action: 'activate', version })
          toast.success(`Version ${version} is live`)
          router.refresh()
        } catch (e) {
          toast.error(e instanceof Error ? e.message : 'Failed')
        } finally {
          setBusy(false)
        }
      }}
      className="text-xs font-semibold text-brand-700 hover:underline disabled:opacity-50"
    >
      Use this
    </button>
  )
}
