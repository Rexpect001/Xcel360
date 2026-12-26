'use client'

import { askConfirm } from '@/components/ui/AskDialog'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'react-hot-toast'
import { formatDistanceToNow } from 'date-fns'
import { MessageCircle, EyeOff, Eye, Trash2, Loader2, ExternalLink, Flag, ChevronLeft, ChevronRight } from 'lucide-react'
import { categoryMeta } from '@/lib/opportunity-display'
import { cn } from '@/lib/utils'

type Row = {
  id: string
  body: string
  createdAt: string
  hidden: boolean
  hiddenReason: string | null
  reportCount: number
  parentId: string | null
  user: { id: string; name: string | null; email: string }
  opportunity: { id: string; title: string; category: string }
  reasons: [string, number][]
}
type Filter = 'reported' | 'hidden' | 'all'

const REASON_LABEL: Record<string, string> = { SCAM: 'Scam', SPAM: 'Spam', ABUSE: 'Abuse', WRONG_INFO: 'Wrong info', OTHER: 'Other' }

/** Moderate listing comments: reported first, then hidden, then everything. */
export default function AdminCommentsPage() {
  const [filter, setFilter] = useState<Filter>('reported')
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState<Row[]>([])
  const [pages, setPages] = useState(1)
  const [counts, setCounts] = useState({ reported: 0, hidden: 0, all: 0 })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/comments?filter=${filter}&page=${page}`, { cache: 'no-store' })
      if (!res.ok) throw new Error()
      const d = await res.json()
      setRows(d.comments)
      setPages(d.pages)
      setCounts(d.counts)
    } catch {
      toast.error('Could not load comments')
    } finally {
      setLoading(false)
    }
  }, [filter, page])

  useEffect(() => { load() }, [load])

  const setHidden = async (id: string, hidden: boolean) => {
    setBusy(id)
    const res = await fetch('/api/admin/comments', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, hidden }) })
    setBusy(null)
    if (!res.ok) return toast.error('Failed')
    toast.success(hidden ? 'Hidden from the page' : 'Restored and reports cleared')
    load()
  }

  const remove = async (id: string) => {
    if (!(await askConfirm('Delete this comment for good?', { details: 'Replies to it are deleted too.', yes: 'Delete', danger: true }))) return
    setBusy(id)
    const res = await fetch(`/api/admin/comments?id=${id}`, { method: 'DELETE' })
    setBusy(null)
    if (!res.ok) return toast.error('Failed')
    toast.success('Deleted')
    load()
  }

  const tabs: [Filter, string, number][] = [['reported', 'Reported', counts.reported], ['hidden', 'Hidden', counts.hidden], ['all', 'All comments', counts.all]]

  return (
    <div className="max-w-5xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><MessageCircle className="h-6 w-6 text-brand-600" /> Comments</h1>
        <p className="text-sm text-gray-500 mt-1">
          Comments on scholarship, job and internship pages appear at once. Links, emails and phone numbers are blocked automatically; three reports hide a comment until you review it here.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 mb-5">
        {tabs.map(([key, label, n]) => (
          <button
            key={key}
            type="button"
            onClick={() => { setFilter(key); setPage(1) }}
            className={cn('px-4 py-2 rounded-full text-sm font-semibold border', filter === key ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-700 border-gray-200 hover:border-brand-300')}
          >
            {label} <span className="opacity-75">({n})</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-300" /></div>
      ) : rows.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center text-sm text-gray-500">
          {filter === 'reported' ? 'No reported comments. All clear.' : filter === 'hidden' ? 'No hidden comments.' : 'No comments yet.'}
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((c) => (
            <li key={c.id} className={cn('bg-white rounded-2xl border p-4 sm:p-5', c.hidden ? 'border-amber-200 bg-amber-50/40' : 'border-gray-100')}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                <span className="font-semibold text-gray-900 text-sm">{c.user.name ?? 'No name'}</span>
                <span className="break-all">{c.user.email}</span>
                <span>{formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}</span>
                {c.parentId && <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 font-semibold">Reply</span>}
                {c.hidden && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">Hidden{c.hiddenReason === 'REPORTS' ? ' by reports' : ''}</span>}
                {c.reportCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 text-red-700 font-semibold">
                    <Flag className="h-3 w-3" /> {c.reportCount} report{c.reportCount === 1 ? '' : 's'}
                    {c.reasons.length > 0 && `: ${c.reasons.map(([r, n]) => `${REASON_LABEL[r] ?? r}${n > 1 ? ` x${n}` : ''}`).join(', ')}`}
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm text-gray-800 whitespace-pre-line break-words">{c.body}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link href={`${categoryMeta(c.opportunity.category).href(c.opportunity.id)}#comments`} target="_blank" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline mr-auto min-w-0">
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" /> <span className="truncate max-w-[260px] sm:max-w-md">{c.opportunity.title}</span>
                </Link>
                {c.hidden ? (
                  <button type="button" disabled={busy === c.id} onClick={() => setHidden(c.id, false)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 hover:bg-gray-50">
                    <Eye className="h-3.5 w-3.5" /> Restore
                  </button>
                ) : (
                  <button type="button" disabled={busy === c.id} onClick={() => setHidden(c.id, true)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 hover:bg-gray-50">
                    <EyeOff className="h-3.5 w-3.5" /> Hide
                  </button>
                )}
                {filter === 'reported' && !c.hidden && (
                  <button type="button" disabled={busy === c.id} onClick={() => setHidden(c.id, false)} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 hover:bg-gray-50">
                    Keep (clear reports)
                  </button>
                )}
                <button type="button" disabled={busy === c.id} onClick={() => remove(c.id)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-50">
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <div className="mt-5 flex items-center justify-center gap-3 text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-2 rounded-lg border border-gray-200 disabled:opacity-40" aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
          <span>Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="p-2 rounded-lg border border-gray-200 disabled:opacity-40" aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  )
}
