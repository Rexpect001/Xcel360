'use client'

import { useState } from 'react'
import { Undo2 } from 'lucide-react'
import toast from 'react-hot-toast'
import type { CardOpportunity } from '@/components/opportunities/OpportunityCard'
import MatchCard from '@/components/dashboard/MatchCard'
import { track } from '@/lib/track'

type Match = CardOpportunity & { score: number; reasons: string[] }

/**
 * The dashboard's matches as cards, each with a "Not for me" button.
 * Hiding one teaches the recommender: it won't come back, and similar ones rank lower.
 */
export default function MatchedList({ items, surface = 'dashboard', initial = 6 }: { items: Match[]; surface?: string; initial?: number }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [all, setAll] = useState(false)

  const dismiss = (opp: Match, position: number) => {
    setHidden((h) => new Set(h).add(opp.id))
    track({ type: 'DISMISS', opportunityId: opp.id, surface, position })
    toast((t) => (
      <span className="flex items-center gap-3 text-sm">
        Hidden. We&apos;ll show fewer like it.
        <button
          type="button"
          className="inline-flex items-center gap-1 font-semibold text-brand-700"
          onClick={() => {
            toast.dismiss(t.id)
            setHidden((h) => { const n = new Set(h); n.delete(opp.id); return n })
            // Undo: a view cancels the dismissal's weight for the recommender
            track({ type: 'VIEW', opportunityId: opp.id, surface: `${surface}-undo`, position })
          }}
        >
          <Undo2 className="h-3.5 w-3.5" /> Undo
        </button>
      </span>
    ), { duration: 5000 })
  }

  const visible = items.filter((o) => !hidden.has(o.id))
  // Hiding a match brings the next one in, so the grid stays full
  const shown = new Set((all ? visible : visible.slice(0, initial)).map((o) => o.id))
  if (!visible.length) {
    return <div className="dash-panel p-10 text-center text-ink-500">You&apos;ve hidden all of these. Refresh for new matches.</div>
  }

  return (
    <>
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((opp, i) => !shown.has(opp.id) ? null : (
        <MatchCard key={opp.id} opp={opp} reasons={opp.reasons} from={surface} onDismiss={() => dismiss(opp, i)} />
      ))}
    </ul>
    {!all && visible.length > initial && (
      <button type="button" onClick={() => setAll(true)} className="mt-4 w-full rounded-xl border border-surface-300 py-3 text-sm font-bold text-brand-700 hover:bg-brand-50">
        Show {visible.length - initial} more
      </button>
    )}
    </>
  )
}
