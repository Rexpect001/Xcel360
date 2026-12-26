'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, HelpCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import type { QuickQuestionDef } from '@/lib/recommender/questions'

/**
 * One profile question at a time ("Quick question: which country are you a citizen of?").
 * Answering or skipping saves straight away and refreshes the matches.
 */
export default function QuickQuestion({ question, skipped = [] }: { question: QuickQuestionDef; skipped?: string[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<string>('')

  const save = async (body: Record<string, unknown>, message: string) => {
    setBusy(true)
    try {
      const res = await fetch('/api/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) throw new Error()
      toast.success(message)
      setSelected('')
      router.refresh()
    } catch {
      toast.error('Could not save. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const answer = (value: string | number) => save({ [question.key]: value }, 'Saved. Your matches are updated.')
  const skip = () => save({ skippedQuestions: [...skipped, question.key] }, 'Okay, we won’t ask that again.')

  return (
    <section className="rounded-2xl border border-surface-200 bg-white p-4" aria-labelledby="quick-q">
      <div className="flex items-start gap-3">
        <span className="h-9 w-9 shrink-0 rounded-full bg-accent-100 text-accent-700 flex items-center justify-center">
          <HelpCircle className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-accent-700">Quick question</p>
          <h2 id="quick-q" className="font-semibold text-ink-900">{question.title}</h2>
          <p className="text-xs text-ink-600 mt-0.5">{question.why}</p>

          {question.kind === 'choice' ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {question.options.map((o) => (
                <button
                  key={String(o.value)}
                  type="button"
                  disabled={busy}
                  onClick={() => answer(o.value)}
                  className="rounded-full border border-surface-200 bg-white px-3.5 py-2 text-sm font-medium text-ink-800 hover:border-brand-400 hover:text-brand-700 disabled:opacity-50"
                >
                  {o.label}
                </button>
              ))}
            </div>
          ) : (
            <>
            {question.quickPicks?.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {question.quickPicks.map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={busy}
                    onClick={() => answer(v)}
                    className="rounded-full border border-surface-200 bg-white px-3.5 py-2 text-sm font-medium text-ink-800 hover:border-brand-400 hover:text-brand-700 disabled:opacity-50"
                  >
                    {v}
                  </button>
                ))}
              </div>
            ) : null}
            <form
              className="mt-3 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                const opt = question.options.find((o) => String(o.value) === selected)
                if (opt) answer(opt.value)
              }}
            >
              <label htmlFor="quick-q-select" className="sr-only">{question.title}</label>
              <select
                id="quick-q-select"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
                className="min-w-0 w-full rounded-xl border border-surface-200 bg-white px-3 py-2 text-sm text-ink-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="">{question.quickPicks?.length ? 'Another country…' : 'Choose…'}</option>
                {question.options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
              </select>
              <button type="submit" disabled={busy || !selected} className="btn-primary !py-2 disabled:opacity-50">
                <Check className="h-4 w-4" /> Save
              </button>
            </form>
            </>
          )}
        </div>
        <button type="button" onClick={skip} disabled={busy} className="shrink-0 min-h-[36px] px-1 text-sm font-semibold text-ink-500 hover:text-ink-900 disabled:opacity-50">
          Skip
        </button>
      </div>
    </section>
  )
}
