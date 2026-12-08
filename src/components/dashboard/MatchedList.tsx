'use client'

import { useState } from 'react'
import { Undo2 } from 'lucide-react'
import toast from 'react-hot-toast'
import OpportunityCard, { type CardOpportunity } from '@/components/opportunities/OpportunityCard'
import { track } from '@/lib/track'

type Match = CardOpportunity & { score: number; reasons: string[] }

/**
 * The dashboard's matched scholarships, each with a "Not for me" button.
 * Hiding one teaches the recommender: it won't come back, and similar ones rank lower.
 */
export default function MatchedList({ items, surface = 'dashboard' }: { items: Match[]; surface?: string }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set())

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
  if (!visible.length) {
    return <div className="dash-panel p-10 text-center text-ink-500">You&apos;ve hidden all of these. Refresh for new matches.</div>
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {items.map((opp, i) => hidden.has(opp.id) ? null : (
        <OpportunityCard key={opp.id} opp={opp} match={opp.score} from={surface} onDismiss={() => dismiss(opp, i)} />
      ))}
    </div>
  )
}
