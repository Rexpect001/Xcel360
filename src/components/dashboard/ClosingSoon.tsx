'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check } from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'

export interface DeadlineItem {
  opportunityId: string
  title: string
  href: string
  isScholarship: boolean
  /** Days left, worked out on the server (UTC). */
  days: number
  /** e.g. "3 Jan 2027" */
  date: string
  /** Set once the student is tracking it. */
  applicationId: string | null
  docsDone: number
  docsTotal: number
}

const card = 'rounded-2xl border border-brand-200 bg-white p-4 sm:p-5'
const link = 'inline-block py-1 text-sm font-bold text-brand-700 hover:underline'

const send = async (url: string, method: string, body: object) => {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}
const setStatus = (id: string, status: string) => send(`/api/applications/${id}`, 'PATCH', { status })

/** The closest deadlines the student has not applied for yet, each with its next step. */
export function ClosingSoon({ items }: { items: DeadlineItem[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState('')

  const markApplied = async (item: DeadlineItem) => {
    setBusy(item.opportunityId)
    try {
      const id: string = item.applicationId ?? (await send('/api/applications', 'POST', { opportunityId: item.opportunityId })).id
      await setStatus(id, 'SUBMITTED')
      router.refresh()
      toast((t) => (
        <span className="flex items-center gap-3 text-sm">
          Marked as applied. Well done!
          <button
            type="button"
            className="font-semibold text-brand-700"
            onClick={() => {
              toast.dismiss(t.id)
              setStatus(id, 'PREPARING').then(() => router.refresh()).catch(() => toast.error('Could not undo. Change it in My applications.'))
            }}
          >
            Undo
          </button>
        </span>
      ), { duration: 7000 })
    } catch {
      toast.error('Could not save. Please try again.')
    } finally {
      setBusy('')
    }
  }

  return (
    <section aria-labelledby="closing-soon" className={card}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="closing-soon" className="text-[17px] font-bold text-ink-900">Closing soon</h2>
        <Link href="/dashboard/deadlines" className={link}>All deadlines</Link>
      </div>
      <ul className="divide-y divide-surface-100">
        {items.map((item) => {
          const [day, month] = item.date.split(' ')
          const urgent = item.days <= 3
          const left = item.days === 0 ? 'Closes today' : `${item.days} day${item.days === 1 ? '' : 's'} left`
          const state = !item.applicationId ? 'not started' : item.docsTotal > 0 ? `${item.docsDone} of ${item.docsTotal} documents ready` : 'preparing'
          return (
            <li key={item.opportunityId} className="grid grid-cols-[52px_minmax(0,1fr)] sm:grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-3 py-3.5 last:pb-0">
              <span className={cn('rounded-lg py-1.5 text-center text-[13px] leading-tight text-white', urgent ? 'bg-red-700' : 'bg-brand-800')}>
                <span className="block text-xl font-bold leading-none">{day}</span>{month}
              </span>
              <span className="min-w-0">
                <Link href={item.href} className="block text-[15px] font-bold leading-snug text-ink-900 line-clamp-2 hover:underline">{item.title}</Link>
                <span className="block text-sm text-ink-400"><span className={cn(urgent && 'font-bold text-red-700')}>{left}</span>, {state}</span>
                <button type="button" disabled={busy !== ''} onClick={() => markApplied(item)} className="py-1 text-sm font-medium text-brand-700 underline underline-offset-4 disabled:opacity-60">
                  {busy === item.opportunityId ? 'Saving…' : 'I have applied'}
                </button>
              </span>
              <Link
                href={item.applicationId ? '/dashboard/applications' : item.href}
                aria-label={`${item.applicationId ? 'Continue' : 'Start'}: ${item.title}`}
                className={cn('col-span-2 sm:col-span-1 rounded-lg px-4 py-2.5 text-center text-sm font-bold', item.applicationId ? 'bg-brand-600 text-white hover:bg-brand-700' : 'border border-brand-300 text-brand-700 hover:bg-brand-50')}
              >
                {item.applicationId ? 'Continue' : 'Start'}
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Shown instead of deadlines to students who have not set things up yet. */
export function GetStarted({ steps }: { steps: { title: string; text: string; href: string; done: boolean }[] }) {
  const next = steps.findIndex((s) => !s.done)
  return (
    <section aria-labelledby="get-started" className={card}>
      <h2 id="get-started" className="text-[17px] font-bold text-ink-900">Get started</h2>
      <ol className="mt-1 divide-y divide-surface-100">
        {steps.map((s, i) => (
          <li key={s.title} className="flex items-center gap-3.5 py-3 last:pb-0">
            <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold', s.done ? 'bg-emerald-50 text-emerald-700' : 'bg-brand-100 text-brand-800')}>
              {s.done ? <Check className="h-4 w-4" aria-label="Done" /> : i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold text-ink-900">{s.title}</span>
              <span className="block text-sm text-ink-400">{s.done ? 'Done' : s.text}</span>
            </span>
            {!s.done && (
              <Link href={s.href} aria-label={`Start: ${s.title}`} className={cn('shrink-0 rounded-lg px-4 py-2.5 text-sm font-bold', i === next ? 'bg-brand-600 text-white hover:bg-brand-700' : 'border border-brand-300 text-brand-700 hover:bg-brand-50')}>Start</Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

export function NothingClosing() {
  return (
    <section className={card}>
      <h2 className="text-[17px] font-bold text-ink-900">Nothing closes in the next 30 days</h2>
      <p className="mt-1 text-[15px] text-ink-500">A good time to get your documents ready, or save your next scholarship.</p>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2"><Link href="/dashboard/applications" className={link}>My applications</Link><Link href="/dashboard/deadlines" className={link}>All deadlines</Link></p>
    </section>
  )
}
