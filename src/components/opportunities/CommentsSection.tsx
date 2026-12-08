'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import { formatDistanceToNow } from 'date-fns'
import toast from 'react-hot-toast'
import { MessageCircle, Reply, Trash2, Flag, ShieldCheck, Loader2, Send } from 'lucide-react'
import { COMMENT_MAX } from '@/lib/comments'
import type { PublicComment } from '@/lib/comments'
import { cn } from '@/lib/utils'

const REPORT_REASONS = [
  ['SCAM', 'Scam or asks for money'],
  ['SPAM', 'Spam or advertising'],
  ['ABUSE', 'Rude or abusive'],
  ['WRONG_INFO', 'Wrong information'],
] as const

/**
 * Discussion under a scholarship, job or internship. Anyone can read; signed-in
 * users can post, reply, delete their own comments and report others.
 * Loaded in the browser so the listing page itself stays cached.
 */
export default function CommentsSection({ opportunityId, kind = 'scholarship' }: { opportunityId: string; kind?: 'scholarship' | 'job' | 'internship' }) {
  const { status } = useSession()
  const signedIn = status === 'authenticated'
  const pathname = usePathname()
  const [comments, setComments] = useState<PublicComment[]>([])
  const [total, setTotal] = useState(0)
  const [nextBefore, setNextBefore] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async (before?: string) => {
    const qs = new URLSearchParams({ opportunityId, ...(before ? { before } : {}) })
    const res = await fetch(`/api/comments?${qs}`, { cache: 'no-store' })
    if (!res.ok) throw new Error('load failed')
    return res.json() as Promise<{ comments: PublicComment[]; total: number; nextBefore: string | null }>
  }, [opportunityId])

  useEffect(() => {
    if (status === 'loading') return
    let live = true
    load()
      .then((d) => { if (live) { setComments(d.comments); setTotal(d.total); setNextBefore(d.nextBefore) } })
      .catch(() => { if (live) setFailed(true) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [load, status])

  const loadMore = async () => {
    if (!nextBefore) return
    try {
      const d = await load(nextBefore)
      setComments((c) => [...c, ...d.comments])
      setNextBefore(d.nextBefore)
    } catch {
      toast.error('Could not load more comments')
    }
  }

  const post = async (body: string, parentId?: string): Promise<boolean> => {
    const res = await fetch('/api/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ opportunityId, body, parentId }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      toast.error(data.error ?? 'Could not post your comment')
      return false
    }
    const c = data.comment as PublicComment
    if (data.threadId) setComments((list) => list.map((t) => (t.id === data.threadId ? { ...t, replies: [...t.replies, c] } : t)))
    else setComments((list) => [c, ...list])
    setTotal((n) => n + 1)
    return true
  }

  const remove = async (id: string) => {
    if (!window.confirm('Delete this comment? Replies to it will be deleted too.')) return
    const res = await fetch(`/api/comments/${id}`, { method: 'DELETE' })
    if (!res.ok) {
      toast.error('Could not delete it')
      return
    }
    setComments((list) => {
      const top = list.find((t) => t.id === id)
      if (top) setTotal((n) => n - 1 - top.replies.length)
      else setTotal((n) => n - 1)
      return list.filter((t) => t.id !== id).map((t) => ({ ...t, replies: t.replies.filter((r) => r.id !== id) }))
    })
    toast.success('Comment deleted')
  }

  const report = async (id: string, reason: string) => {
    const res = await fetch(`/api/comments/${id}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) toast.error(data.error ?? 'Could not send the report')
    else toast.success('Thanks. Our team will review it.')
  }

  const noun = kind === 'scholarship' ? 'scholarship' : kind === 'job' ? 'job' : 'internship'

  return (
    <section id="comments" className="paper-card p-6 sm:p-8 scroll-mt-24">
      <h2 className="font-display text-2xl text-ink-900 mb-1 flex items-center gap-2">
        <MessageCircle className="h-5 w-5 text-accent-600" /> Discussion {total > 0 && <span className="text-ink-400 text-lg font-semibold">({total})</span>}
      </h2>
      <p className="text-sm text-ink-500 mb-5">
        Applying for this {noun}? Ask questions and share tips with others applying.
      </p>

      {signedIn ? (
        <Composer onSubmit={(b) => post(b)} placeholder={`Share a tip or ask about this ${noun}...`} />
      ) : status !== 'loading' ? (
        <div className="rounded-xl border border-surface-200 bg-surface-50 p-4 text-sm text-ink-700 flex flex-col sm:flex-row sm:items-center gap-3">
          <span className="flex-1">Sign in to join the discussion.</span>
          <Link href={`/signin?callbackUrl=${encodeURIComponent(`${pathname}#comments`)}`} className="btn-primary shrink-0 justify-center">
            Sign in to comment
          </Link>
        </div>
      ) : null}

      <p className="mt-3 text-[11px] text-ink-400 flex items-start gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-px" />
        Be kind and helpful. Links, phone numbers and emails are blocked. Xcel360 never charges to apply, and nobody here can guarantee you an award.
      </p>

      <div className="mt-6">
        {loading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-ink-300" /></div>
        ) : failed ? (
          <p className="text-sm text-ink-500">Comments could not load. Refresh to try again.</p>
        ) : comments.length === 0 ? (
          <p className="text-sm text-ink-500">No comments yet. Be the first to ask a question or share a tip.</p>
        ) : (
          <ul className="space-y-5">
            {comments.map((c) => (
              <li key={c.id}>
                <CommentItem
                  c={c}
                  signedIn={signedIn}
                  onReply={(b) => post(b, c.id)}
                  onDelete={remove}
                  onReport={report}
                />
                {c.replies.length > 0 && (
                  <ul className="mt-3 ml-5 sm:ml-12 pl-4 border-l-2 border-surface-100 space-y-4">
                    {c.replies.map((r) => (
                      <li key={r.id}>
                        <CommentItem c={r} signedIn={signedIn} onReply={(b) => post(b, c.id)} onDelete={remove} onReport={report} small />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
        {nextBefore && (
          <button type="button" onClick={loadMore} className="mt-6 text-sm font-semibold text-brand-700 hover:underline">
            Show older comments
          </button>
        )}
      </div>
    </section>
  )
}

function Composer({ onSubmit, placeholder, autoFocus, onCancel }: {
  onSubmit: (body: string) => Promise<boolean>
  placeholder: string
  autoFocus?: boolean
  onCancel?: () => void
}) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (body.trim().length < 2 || busy) return
    setBusy(true)
    const ok = await onSubmit(body.trim())
    setBusy(false)
    if (ok) { setBody(''); onCancel?.() }
  }
  return (
    <form onSubmit={submit}>
      <label className="sr-only" htmlFor={autoFocus ? 'reply-box' : 'comment-box'}>Your comment</label>
      <textarea
        id={autoFocus ? 'reply-box' : 'comment-box'}
        value={body}
        onChange={(e) => setBody(e.target.value.slice(0, COMMENT_MAX))}
        rows={autoFocus ? 2 : 3}
        autoFocus={autoFocus}
        placeholder={placeholder}
        className="w-full text-sm text-ink-900 border border-surface-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent resize-y bg-white placeholder:text-ink-400"
      />
      <div className="mt-2 flex items-center gap-2">
        <span className="text-[11px] text-ink-400 tabular-nums">{body.length}/{COMMENT_MAX}</span>
        <div className="ml-auto flex items-center gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-ink-600 hover:bg-surface-100">Cancel</button>
          )}
          <button type="submit" disabled={busy || body.trim().length < 2} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {onCancel ? 'Reply' : 'Post'}
          </button>
        </div>
      </div>
    </form>
  )
}

function CommentItem({ c, signedIn, onReply, onDelete, onReport, small }: {
  c: PublicComment
  signedIn: boolean
  onReply: (body: string) => Promise<boolean>
  onDelete: (id: string) => void
  onReport: (id: string, reason: string) => void
  small?: boolean
}) {
  const [replying, setReplying] = useState(false)
  const [reporting, setReporting] = useState(false)
  const initial = c.author.name.charAt(0).toUpperCase()

  return (
    <article className="flex gap-3">
      {c.author.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.author.image} alt="" className={cn('rounded-full object-cover shrink-0 bg-surface-100', small ? 'h-7 w-7' : 'h-9 w-9')} />
      ) : (
        <span aria-hidden className={cn('rounded-full bg-brand-100 text-brand-800 font-bold flex items-center justify-center shrink-0', small ? 'h-7 w-7 text-xs' : 'h-9 w-9 text-sm')}>
          {initial}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-sm font-semibold text-ink-900">{c.author.name}</span>
          {c.author.team && <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-brand-50 text-brand-700">Xcel360 team</span>}
          <time dateTime={c.createdAt} className="text-xs text-ink-400" suppressHydrationWarning>
            {formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}
          </time>
        </div>
        <p className="mt-1 text-sm text-ink-700 leading-relaxed whitespace-pre-line break-words">{c.body}</p>
        <div className="mt-1.5 flex items-center gap-3 text-xs">
          {signedIn && (
            <button type="button" onClick={() => setReplying((v) => !v)} className="inline-flex items-center gap-1 font-semibold text-ink-500 hover:text-brand-700">
              <Reply className="h-3.5 w-3.5" /> Reply
            </button>
          )}
          {c.canDelete && (
            <button type="button" onClick={() => onDelete(c.id)} className="inline-flex items-center gap-1 font-semibold text-ink-500 hover:text-red-600">
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          )}
          {signedIn && !c.mine && (
            <button type="button" onClick={() => setReporting((v) => !v)} className="inline-flex items-center gap-1 font-semibold text-ink-400 hover:text-red-600" aria-expanded={reporting}>
              <Flag className="h-3.5 w-3.5" /> Report
            </button>
          )}
        </div>
        {reporting && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {REPORT_REASONS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => { setReporting(false); onReport(c.id, value) }}
                className="rounded-full border border-surface-200 bg-white px-2.5 py-1 text-xs font-medium text-ink-700 hover:border-red-300 hover:text-red-700"
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {replying && (
          <div className="mt-3">
            <Composer onSubmit={onReply} placeholder={`Reply to ${c.author.name}...`} autoFocus onCancel={() => setReplying(false)} />
          </div>
        )}
      </div>
    </article>
  )
}
