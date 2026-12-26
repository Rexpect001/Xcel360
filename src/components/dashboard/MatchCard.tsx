'use client'

import Link from 'next/link'
import { Bookmark, BookmarkCheck, ThumbsDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { categoryMeta, deadlineInfo } from '@/lib/opportunity-display'
import { useSaveOpportunity } from '@/components/opportunities/useSaveOpportunity'
import type { CardOpportunity } from '@/components/opportunities/OpportunityCard'

const iconBtn = 'h-[42px] w-[42px] shrink-0 inline-flex items-center justify-center rounded-lg border border-surface-300 text-ink-600 hover:bg-surface-50 hover:text-ink-900 disabled:opacity-100'

/** One match on the dashboard: title, host, funding, deadline and why it fits. */
export default function MatchCard({ opp, reasons, from, onDismiss }: { opp: CardOpportunity; reasons: string[]; from: string; onDismiss: () => void }) {
  const { saved, saving, save } = useSaveOpportunity(opp.id)
  const cat = categoryMeta(opp.category)
  const href = `${cat.href(opp.id)}?from=${encodeURIComponent(from)}`
  const dl = deadlineInfo(opp.deadline)
  const rawOrg = (opp.company || opp.hostOrg || '').trim()
  const org = /^(unknown|not specified|n\/a|-)?$/i.test(rawOrg) ? '' : rawOrg

  return (
    <li className="flex min-w-0 flex-col rounded-2xl border border-surface-200 bg-white p-5 hover:border-brand-300">
      <h3 className="text-[17px] font-bold leading-snug"><Link href={href} className="text-ink-900 hover:text-brand-700 line-clamp-3">{opp.title}</Link></h3>
      <p className="mt-0.5 text-sm text-ink-400 line-clamp-2">{[org, opp.country].filter(Boolean).join(', ')}</p>
      <dl className="mt-3.5 mb-4 grid grid-cols-[68px_minmax(0,1fr)] gap-y-1.5 text-sm">
        <dt className="text-ink-400">{cat.key === 'SCHOLARSHIP' ? 'Funding' : 'Type'}</dt>
        <dd className={/fully/i.test(opp.fundingType ?? '') ? 'font-bold text-emerald-700' : 'font-medium text-ink-900'}>{opp.fundingType || 'See details'}</dd>
        <dt className="text-ink-400">Closes</dt>
        <dd suppressHydrationWarning className="font-medium text-ink-900">
          {dl.date}{dl.days !== null && dl.days <= 14 && <span className={cn('font-bold', dl.days <= 3 ? 'text-red-700' : 'text-brand-700')}> ({dl.label.toLowerCase()})</span>}
        </dd>
        {reasons.length > 0 && <><dt className="text-ink-400">Why you</dt><dd className="font-medium text-ink-900 line-clamp-2">{reasons.slice(0, 2).join(', ')}</dd></>}
      </dl>
      <div className="mt-auto flex gap-2">
        <Link href={href} aria-label={`View ${opp.title}`} className="flex-1 rounded-lg border border-brand-300 py-2.5 text-center text-sm font-bold text-brand-700 hover:bg-brand-50">View</Link>
        <button type="button" onClick={save} disabled={saving || saved} aria-label={saved ? 'Saved' : `Save ${opp.title}`} title={saved ? 'Saved' : 'Save'} className={iconBtn}>
          {saved ? <BookmarkCheck className="h-[18px] w-[18px] text-emerald-600" /> : <Bookmark className="h-[18px] w-[18px]" />}
        </button>
        <button type="button" onClick={onDismiss} aria-label={`Not for me: hide ${opp.title}`} title="Not for me" className={iconBtn}>
          <ThumbsDown className="h-[18px] w-[18px]" />
        </button>
      </div>
    </li>
  )
}
