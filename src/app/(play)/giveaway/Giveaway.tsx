'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Check } from 'lucide-react'
import LoadFailed from '@/components/ui/LoadFailed'
import XcelLoader from '@/components/ui/XcelLoader'
import { cn } from '@/lib/utils'
import type { GiveawayView } from '@/lib/giveaway/store' // type only: the module itself uses the database
import SpinWheel from './SpinWheel'

type View = GiveawayView
type Reply = { giveaway?: View; error?: string; field?: string }

const when = (d: string) => new Date(d).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' })
const big = 'btn-primary w-full !py-4 !text-base'
const card = 'rounded-2xl border border-surface-200 bg-white p-5 sm:p-8'
const h2 = 'text-2xl font-bold text-ink-900'

async function send(body: object): Promise<Reply> {
  const res = await fetch('/api/giveaway', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  const d = await res?.json().catch(() => null) as Reply | null
  return d?.giveaway || d?.error ? d : { error: 'Could not reach Xcel360. Check your connection and try again.' }
}

/** Register, answer the questions, spin once. */
export default function Giveaway() {
  const [g, setG] = useState<View | null | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  // While the wheel turns, the new state (which already holds the result) waits here
  const [spun, setSpun] = useState<View | null>(null)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const res = await fetch('/api/giveaway', { cache: 'no-store' })
      if (!res.ok) throw new Error()
      setG((await res.json()).giveaway)
    } catch { setFailed(true) }
  }, [])
  useEffect(() => { load() }, [load])

  if (g === undefined) {
    return <div className="mx-auto min-h-[70vh] max-w-2xl px-5 pt-36">{failed ? <LoadFailed what="The giveaway" onRetry={load} /> : <XcelLoader label="Opening the giveaway" />}</div>
  }
  if (g === null) {
    return (
      <div className="mx-auto min-h-[70vh] max-w-xl px-5 pt-40 text-center">
        <h1 className="text-3xl font-bold text-ink-900">No giveaway right now</h1>
        <p className="mt-3 text-ink-600">Join our WhatsApp channel to hear about the next one first.</p>
        <a href="https://whatsapp.com/channel/0029Vb6QBzT2v1IyBT8SYn30" className="btn-primary mt-6">Join the WhatsApp channel</a>
      </div>
    )
  }

  const { me } = g
  const step = !me ? 0 : !me.passed ? 1 : 2
  const playing = g.state === 'open' && !me?.spun && !me?.removed && !(me && !me.passed && me.triesLeft === 0)
  // Once someone has started, the question or the wheel should fit on a phone screen
  const short = playing && step > 0
  return (
    <div className="min-h-screen bg-surface-50 pb-16">
      <header className={cn('bg-brand-950 px-5 text-white', short ? 'pb-20 pt-20' : 'pb-28 pt-28')}>
        <div className="mx-auto max-w-2xl text-center">
          <h1 className={cn('text-balance break-words font-bold', short ? 'text-xl sm:text-2xl' : 'text-3xl sm:text-5xl')}>{g.title}</h1>
          {!short && <p className="mx-auto mt-3 max-w-xl text-lg text-accent-200">{g.intro}</p>}
          {!short && <p className="mt-4 text-sm text-white">{g.state === 'soon' ? `Opens ${when(g.startsAt)}` : g.state === 'open' ? `Open until ${when(g.endsAt)}` : 'This giveaway has ended'} <span className="whitespace-nowrap text-accent-200">{g.state !== 'closed' && '(Lagos time)'}</span></p>}
        </div>
      </header>

      <div className="mx-auto -mt-16 max-w-2xl space-y-5 px-3 sm:px-5">
        {playing && (
          <ol className="flex justify-center gap-2 text-sm font-semibold sm:gap-3" aria-label="Steps">
            {['Join', 'Answer', 'Spin'].map((s, i) => (
              <li key={s} aria-current={i === step ? 'step' : undefined} className={cn('flex items-center gap-1.5 rounded-full px-4 py-1.5', i === step ? 'bg-white text-brand-800' : 'bg-white/15 text-white')}>
                {i < step ? <Check className="h-4 w-4" aria-label="Done" /> : `${i + 1}.`} {s}
              </li>
            ))}
          </ol>
        )}

        {me?.removed ? <Message title="This entry is not in the giveaway" text="It did not follow the rules. If you think this is a mistake, contact us." link={['Contact us', '/contact']} />
          : me?.spun ? <Result me={me} />
          : g.state === 'soon' ? <Message title="Not open yet" text={`Come back ${when(g.startsAt)}, Lagos time.`} />
          : g.state === 'closed' ? <Message title="This giveaway has ended" text="Thank you to everyone who played. Look below to see who won." />
          : !me ? <Join g={g} onDone={setG} />
          : !me.passed ? (me.triesLeft ? <Questions key={me.triesLeft} g={g} onDone={setG} /> : <Message title={`Thank you for playing, ${me.firstName}`} text={`You needed ${g.passMark} correct answers to spin. Follow us for the next giveaway.`} link={['Find scholarships', '/opportunities']} />)
          : <Spin g={g} spun={spun} onSpun={setSpun} onStopped={() => { setG(spun); setSpun(null) }} />}

        {!playing || step === 0 ? (
          <>
            <section className={card}>
              <h2 className="text-xl font-bold text-ink-900">Prizes</h2>
              <ul className="mt-3 flex flex-wrap gap-2">{g.prizes.map((p) => <li key={p.id} className="rounded-lg bg-brand-50 px-3.5 py-2 font-bold text-brand-800">{p.label}</li>)}</ul>
              <p className="mt-3 text-sm text-ink-600">
                {g.allWon ? 'All the prizes have been won.' : `Each spin has a ${g.winChance}% chance of winning while prizes last.`} One entry per person. It is free, and we never ask you to pay to receive a prize.
              </p>
            </section>
            <Winners g={g} />
          </>
        ) : null}
      </div>
    </div>
  )
}

function Message({ title, text, link }: { title: string; text: string; link?: [string, string] }) {
  return (
    <section className={cn(card, 'text-center')}>
      <h2 className={h2}>{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-ink-600">{text}</p>
      {link && <Link href={link[1]} className="btn-primary mt-5">{link[0]}</Link>}
    </section>
  )
}

function Join({ g, onDone }: { g: View; onDone: (v: View) => void }) {
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', agree: false })
  const [error, setError] = useState<{ text: string; field?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const FIELDS = [
    { key: 'fullName', label: 'Your full name', hint: 'First name and surname. No nicknames: the gift card goes to this name.', type: 'text', auto: 'name', mode: undefined },
    { key: 'email', label: 'Email', hint: 'We contact winners here.', type: 'email', auto: 'email', mode: 'email' },
    { key: 'phone', label: 'WhatsApp or phone number', hint: 'Outside Nigeria, start with your country code.', type: 'tel', auto: 'tel', mode: 'tel' },
  ] as const
  return (
    <form noValidate className={card} onSubmit={async (e) => {
      e.preventDefault()
      setBusy(true); setError(null)
      const r = await send({ action: 'enter', id: g.id, form })
      setBusy(false)
      if (r.giveaway) return onDone(r.giveaway)
      setError({ text: r.error!, field: r.field })
      if (r.field) document.getElementById(`g-${r.field}`)?.focus()
    }}>
      <h2 className={h2}>Join the giveaway</h2>
      <p className="mt-1 text-ink-600">Answer {g.questions.length} quick {g.questions.length === 1 ? 'question' : 'questions'}, then spin the wheel. No account needed.</p>
      <div className="mt-5 space-y-4">
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label htmlFor={`g-${f.key}`} className="label">{f.label}</label>
            <input id={`g-${f.key}`} type={f.type} autoComplete={f.auto} inputMode={f.mode} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              className="input-field !text-base" aria-describedby={`h-${f.key}`} aria-invalid={error?.field === f.key} />
            <p id={`h-${f.key}`} className={cn('mt-1 text-sm', error?.field === f.key ? 'font-semibold text-red-700' : 'text-ink-500')}>{error?.field === f.key ? error.text : f.hint}</p>
          </div>
        ))}
        <label className="flex cursor-pointer items-start gap-3 text-[15px] text-ink-700">
          <input id="g-agree" type="checkbox" checked={form.agree} onChange={(e) => setForm({ ...form, agree: e.target.checked })} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" aria-invalid={error?.field === 'agree'} />
          <span>If I win, Xcel360 may show my name and prize on this page. My email and number stay private and are used only for this giveaway. <Link href="/privacy" className="font-semibold text-brand-700 underline">Privacy policy</Link></span>
        </label>
      </div>
      {error && (!error.field || error.field === 'agree') && <p role="alert" className="mt-4 font-semibold text-red-700">{error.text}</p>}
      <button type="submit" className={cn(big, 'mt-5')} disabled={busy}>{busy ? 'Joining' : 'Start'}</button>
    </form>
  )
}

function Questions({ g, onDone }: { g: View; onDone: (v: View) => void }) {
  const [answers, setAnswers] = useState<(number | null)[]>(g.questions.map(() => null))
  const [n, setN] = useState(0)
  const [again, setAgain] = useState(g.me!.score !== null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus({ preventScroll: true }) }, [n, again])
  const last = n === g.questions.length - 1
  const q = g.questions[n]
  const tries = g.me!.triesLeft

  if (again) {
    return (
      <section className={cn(card, 'text-center')}>
        <h2 ref={title} tabIndex={-1} className={cn(h2, 'outline-none')}>You got {g.me!.score} of {g.questions.length}</h2>
        <p className="mx-auto mt-2 max-w-md text-ink-600">You need {g.passMark} to spin. You can try {tries === 1 ? 'one more time' : `${tries} more times`}.</p>
        <button type="button" className={cn(big, 'mt-5 sm:!w-auto')} onClick={() => setAgain(false)}>Try again</button>
      </section>
    )
  }
  return (
    <section className={card}>
      <p className="text-sm font-semibold text-ink-500">Question {n + 1} of {g.questions.length}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-brand-100" aria-hidden="true"><div className="h-full rounded-full bg-brand-600 motion-safe:transition-[width] motion-safe:duration-300" style={{ width: `${((n + 1) / g.questions.length) * 100}%` }} /></div>
      <h2 ref={title} tabIndex={-1} id="g-q" className="mt-5 text-balance text-xl font-bold text-ink-900 outline-none sm:text-2xl">{q.q}</h2>
      <div role="radiogroup" aria-labelledby="g-q" className="mt-4 space-y-2.5">
        {q.options.map((o, i) => (
          <label key={i} className={cn('flex min-h-[52px] cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-ink-900 focus-within:ring-2 focus-within:ring-brand-300', answers[n] === i ? 'border-brand-600 bg-brand-50 font-semibold' : 'border-surface-200 hover:border-brand-300')}>
            <input type="radio" name={`q${n}`} checked={answers[n] === i} onChange={() => setAnswers(answers.map((a, k) => (k === n ? i : a)))} className="h-5 w-5 shrink-0 accent-brand-600" />
            {o}
          </label>
        ))}
      </div>
      {error && <p role="alert" className="mt-4 font-semibold text-red-700">{error}</p>}
      <div className="mt-6 flex gap-3">
        {n > 0 && <button type="button" className="btn-light !py-4 !text-base" onClick={() => setN(n - 1)}>Back</button>}
        <button type="button" className={big} disabled={answers[n] === null || busy} onClick={async () => {
          if (!last) return setN(n + 1)
          setBusy(true); setError(null)
          const r = await send({ action: 'answer', id: g.id, answers })
          setBusy(false)
          if (r.giveaway) onDone(r.giveaway); else setError(r.error!)
        }}>{busy ? 'Checking' : last ? 'Check my answers' : 'Next'}</button>
      </div>
    </section>
  )
}

function Spin({ g, spun, onSpun, onStopped }: { g: View; spun: View | null; onSpun: (v: View) => void; onStopped: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wheel = useRef<HTMLDivElement>(null)
  return (
    <section className={cn(card, 'overflow-hidden text-center')}>
      <h2 className={h2}>Well done, {g.me!.firstName}. Spin the wheel!</h2>
      <p className="mb-7 mt-1 text-ink-600">You have one spin, with {g.allWon ? 'no prizes left to win' : `a ${g.winChance}% chance of winning`}.</p>
      <div ref={wheel} className="scroll-mt-24">
      <SpinWheel prizes={g.prizes} result={spun ? spun.me?.prize?.id ?? null : undefined} onStopped={onStopped} />
      </div>
      {error && <p role="alert" className="mt-5 font-semibold text-red-700">{error}</p>}
      <button type="button" className={cn(big, 'mt-7')} disabled={busy} onClick={async () => {
        setBusy(true); setError(null)
        const r = await send({ action: 'spin', id: g.id })
        // Scrolled so the pointer is not behind the menu bar
        if (r.giveaway) { wheel.current?.scrollIntoView({ block: 'nearest' }); onSpun(r.giveaway) } else { setBusy(false); setError(r.error!) }
      }}>{busy ? 'Spinning' : 'Spin'}</button>
    </section>
  )
}

function Result({ me }: { me: NonNullable<View['me']> }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus() }, [])
  if (!me.prize) {
    return (
      <section className={cn(card, 'text-center')} aria-live="polite">
        <h2 ref={title} tabIndex={-1} className={cn(h2, 'scroll-mt-28 outline-none')}>No prize this time, {me.firstName}</h2>
        <p className="mx-auto mt-2 max-w-md text-ink-600">Thank you for playing. There are scholarships waiting for you, and those are worth much more.</p>
        <Link href="/opportunities" className="btn-primary mt-5">Find scholarships</Link>
      </section>
    )
  }
  return (
    <section className="rounded-2xl border-2 border-emerald-600 bg-white p-6 text-center sm:p-9" aria-live="polite">
      <h2 ref={title} tabIndex={-1} className="text-lg font-bold text-emerald-800 scroll-mt-28 outline-none">Congratulations, {me.firstName}! You won</h2>
      <p className="mt-1 text-balance text-4xl font-bold text-ink-900 sm:text-5xl">{me.prize.label}</p>
      <p className="mx-auto mt-5 max-w-md text-ink-700">We check every winner first, then contact you by email or phone. Take a screenshot of this page and keep your winner code.</p>
      <p className="mx-auto mt-4 inline-block rounded-xl bg-brand-50 px-6 py-3 font-mono text-2xl font-bold tracking-[0.2em] text-brand-900">{me.code}</p>
      <p className="mx-auto mt-4 max-w-md text-sm text-ink-600">We will never ask you to pay, or for your bank PIN or password.</p>
    </section>
  )
}

function Winners({ g }: { g: View }) {
  if (g.state === 'soon') return null
  return (
    <section className={card}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-bold text-ink-900">Winners</h2>
        <p className="text-sm text-ink-600">{g.players.toLocaleString('en')} {g.players === 1 ? 'person has' : 'people have'} played</p>
      </div>
      {g.winners.length ? (
        <ul className="mt-2 divide-y divide-surface-200">
          {g.winners.map((w) => <li key={w.id} className="flex justify-between gap-4 py-3"><span className="min-w-0 break-words font-semibold text-ink-900">{w.name}</span><span className="shrink-0 text-ink-700">{w.prize}</span></li>)}
        </ul>
      ) : <p className="mt-2 text-ink-600">{g.state === 'open' ? 'No winner yet. It could be you.' : 'Nobody won this time.'}</p>}
    </section>
  )
}
