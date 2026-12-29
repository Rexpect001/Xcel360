'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AGAIN, HELPED, MAX_NAME, MAX_TEXT, MAX_TOPIC, RATING_WORDS } from '@/lib/event-feedback'
import { cn } from '@/lib/utils'

const field = 'mt-3 w-full rounded-xl border border-brand-200 bg-white px-4 py-3 text-base text-ink-900 placeholder:text-ink-400'
const chip = (on: boolean) => cn('rounded-xl border px-4 py-2.5 text-[15px] font-medium transition-colors',
  on ? 'border-brand-600 bg-brand-600 text-white' : 'border-brand-200 bg-white text-ink-900 hover:bg-brand-50')
const bigChoice = (on: boolean) => cn('w-full rounded-xl border px-5 py-4 text-left font-semibold transition-colors',
  on ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-brand-200 bg-white text-ink-900 hover:bg-brand-50')

const Optional = ({ children = 'Optional' }: { children?: ReactNode }) => <span className="text-sm font-normal text-ink-500"> {children}</span>

/** steps = one question at a time (the default); ?view=page puts everything on one page. */
export default function FeedbackForm({ eventId, personKey, firstName, answered, startRating, steps }: {
  eventId: string; personKey: string | null; firstName: string | null; answered: boolean; startRating: number; steps: boolean
}) {
  const [rating, setRating] = useState(startRating)
  const [helped, setHelped] = useState<string[]>([])
  const [comment, setComment] = useState('')
  const [mayShare, setMayShare] = useState(false)
  const [improve, setImprove] = useState('')
  const [again, setAgain] = useState('')
  const [topic, setTopic] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [step, setStep] = useState(startRating ? 1 : 0)
  const top = useRef<HTMLDivElement>(null)
  const moved = useRef(false)

  // After a step or on the thank-you screen, move focus so screen readers and keyboards follow
  useEffect(() => {
    if (!moved.current) return
    top.current?.focus({ preventScroll: true })
    top.current?.scrollIntoView({ block: 'center' })
  }, [step, done])
  const go = (n: number) => { moved.current = true; setError(''); setStep(n) }

  const choose = (n: number) => { setRating(n); setError(''); if (steps) go(1) }

  const questions: { title: ReactNode; label?: string; body: ReactNode }[] = [
    {
      title: 'How would you rate it overall?',
      body: steps ? (
        <div className="mt-5 grid gap-2.5">
          {[5, 4, 3, 2, 1].map((n) => (
            <button key={n} type="button" aria-pressed={rating === n} onClick={() => choose(n)} className={bigChoice(rating === n)}>{RATING_WORDS[n]}</button>
          ))}
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`${n} out of 5, ${RATING_WORDS[n]}`} aria-pressed={rating === n} onClick={() => choose(n)} className="rounded-lg p-1.5">
              <svg viewBox="0 0 24 24" strokeWidth={1.5} strokeLinejoin="round" aria-hidden="true"
                className={cn('h-9 w-9 transition-colors', n <= rating ? 'fill-brand-600 stroke-brand-600' : 'fill-white stroke-brand-400')}>
                <path d="M12 2.8l2.8 5.8 6.4.9-4.6 4.4 1.1 6.3L12 17.2l-5.7 3 1.1-6.3L2.8 9.5l6.4-.9z" />
              </svg>
            </button>
          ))}
          <span aria-live="polite" className="ml-2 font-semibold text-brand-700">{RATING_WORDS[rating]}</span>
        </div>
      ),
    },
    {
      title: <>What helped you most?<Optional>Pick any</Optional></>,
      body: (
        <div className="mt-3.5 flex flex-wrap gap-2">
          {HELPED.map((h) => (
            <button key={h} type="button" aria-pressed={helped.includes(h)} className={chip(helped.includes(h))}
              onClick={() => setHelped((v) => (v.includes(h) ? v.filter((x) => x !== h) : [...v, h]))}>{h}</button>
          ))}
        </div>
      ),
    },
    {
      title: <>Your comment, in your own words<Optional /></>, label: 'fb-comment',
      body: (
        <>
          <textarea id="fb-comment" rows={4} maxLength={MAX_TEXT} value={comment} onChange={(e) => setComment(e.target.value)}
            placeholder="What did you think? What will you do next because of it?" className={field} />
          {comment.trim() && (
            <label className="mt-3 flex gap-3 text-[15px] text-ink-700">
              <input type="checkbox" checked={mayShare} onChange={(e) => setMayShare(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" />
              You may show this comment on Xcel360 with my first name.
            </label>
          )}
        </>
      ),
    },
    {
      title: <>What should we do better next time?<Optional /></>, label: 'fb-improve',
      body: <textarea id="fb-improve" rows={3} maxLength={MAX_TEXT} value={improve} onChange={(e) => setImprove(e.target.value)} placeholder="For example: more time for questions" className={field} />,
    },
    {
      title: 'Would you come to another event?',
      body: (
        <div className={steps ? 'mt-5 grid gap-2.5' : 'mt-3.5 flex flex-wrap gap-2'}>
          {AGAIN.map((a) => (
            <button key={a.value} type="button" aria-pressed={again === a.value} className={(steps ? bigChoice : chip)(again === a.value)}
              onClick={() => { setAgain(again === a.value && !steps ? '' : a.value); if (steps) go(step + 1) }}>{a.label}</button>
          ))}
        </div>
      ),
    },
    {
      title: <>What topic should we cover next?<Optional /></>, label: 'fb-topic',
      body: (
        <>
          <input id="fb-topic" type="text" maxLength={MAX_TOPIC} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="For example: writing a strong SOP" className={field} />
          {!personKey && (
            <div className="mt-6">
              <label htmlFor="fb-name" className="text-lg font-semibold text-ink-900">Your name<Optional>Optional, leave empty to stay anonymous</Optional></label>
              <input id="fb-name" type="text" autoComplete="name" maxLength={MAX_NAME} value={name} onChange={(e) => setName(e.target.value)} className={field} />
            </div>
          )}
        </>
      ),
    },
  ]
  const last = step === questions.length - 1

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    // Enter inside a step moves on; only the last one sends
    if (steps && !last) return go(step + 1)
    if (!rating) {
      if (steps) go(0)
      setError('Please choose a rating before you send.')
      if (!steps) top.current?.scrollIntoView({ block: 'center' })
      return
    }
    setBusy(true); setError('')
    try {
      const res = await fetch(`/api/events/${eventId}/feedback`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: personKey, rating, helped, comment, mayShare, improve, again, topic, name }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setError(data.error || 'Your feedback was not saved. Please try again.'); return }
      moved.current = true
      setDone(true)
    } catch {
      setError('We could not reach the site. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div ref={top} tabIndex={-1} className="py-10 text-center !outline-none !ring-0">
        <h2 className="text-2xl text-ink-900">Thank you{firstName && firstName !== 'A participant' ? `, ${firstName}` : ''}. Your feedback is in.</h2>
        <p className="mx-auto mt-2 max-w-md text-ink-600">We read every answer and use it to plan the next event.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/events" className="btn-primary">See our events</Link>
          <Link href="/certificate" className="btn-light">Get my certificate</Link>
        </div>
      </div>
    )
  }

  const block = (q: (typeof questions)[number], i: number) => (
    <div key={i} role="group" aria-labelledby={`fb-q${i}`} className={steps ? 'pt-3' : 'border-b border-surface-200 py-6'}>
      <h2 id={`fb-q${i}`} className={cn('leading-snug text-ink-900', steps ? 'text-2xl' : '!text-lg')}>
        {q.label ? <label htmlFor={q.label}>{q.title}</label> : q.title}
      </h2>
      {q.body}
      {!steps && i === 0 && error && !rating && <p role="alert" className="mt-2 font-medium text-danger-700">{error}</p>}
    </div>
  )

  return (
    <form onSubmit={send} noValidate>
      {answered && (
        <p className="mt-5 rounded-xl bg-brand-50 px-4 py-3 text-[15px] text-brand-900">You have already sent feedback for this event. Sending again replaces it.</p>
      )}
      <div ref={top} tabIndex={-1} className="!outline-none !ring-0">
        {steps ? (
          <>
            <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-brand-100" aria-hidden="true">
              <div className="h-full bg-brand-600 transition-[width] motion-reduce:transition-none" style={{ width: `${((step + 1) / questions.length) * 100}%` }} />
            </div>
            <p className="mt-4 text-[15px] text-ink-500">Question {step + 1} of {questions.length}</p>
            {block(questions[step], step)}
          </>
        ) : questions.map(block)}
      </div>
      {error && (steps || rating > 0) && <p role="alert" className="mt-5 font-medium text-danger-700">{error}</p>}
      <div className={cn('mt-6 flex gap-3', steps && step > 0 && 'justify-between')}>
        {steps && step > 0 && <button type="button" onClick={() => go(step - 1)} className="btn-light">Back</button>}
        {(!steps || (last ? true : step > 0 || rating > 0)) && (
          <button type="submit" disabled={busy} className={cn('btn-primary', !steps && 'w-full !py-4 !text-base')}>
            {steps && !last ? 'Next' : busy ? 'Sending...' : 'Send feedback'}
          </button>
        )}
      </div>
    </form>
  )
}
