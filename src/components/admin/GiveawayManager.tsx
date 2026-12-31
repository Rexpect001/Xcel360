'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'
import { ExternalLink, Plus, Trash2 } from 'lucide-react'
import DashBand from '@/components/dashboard/DashBand'
import { askConfirm } from '@/components/ui/AskDialog'
import LoadFailed from '@/components/ui/LoadFailed'
import XcelLoader from '@/components/ui/XcelLoader'
import { cn } from '@/lib/utils'
import { MAX_PRIZES, STARTER_QUESTIONS, type GiveawayInput } from '@/lib/giveaway/core'
import type { GiveawayAdmin } from '@/lib/giveaway/admin' // type only: the module itself uses the database

type Row = GiveawayAdmin['list'][number]
type Entry = GiveawayAdmin['entries'][number]
type Form = Omit<GiveawayInput, 'winChance' | 'prizes'> & { winChance: string; prizes: { id?: string; label: string; quantity: string }[] }

const btn = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-bold transition-colors disabled:opacity-60'
const solid = cn(btn, 'bg-brand-600 text-white hover:bg-brand-800')
const outline = cn(btn, 'border border-brand-300 bg-white text-brand-700 hover:bg-brand-50')
const quiet = 'inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-brand-700 hover:underline disabled:opacity-60'
const field = 'mt-1 block w-full rounded-[10px] border border-surface-300 bg-white px-3 py-2.5 text-[15px] font-normal text-ink-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'
const label = 'block text-sm font-bold text-ink-900'
const card = 'rounded-2xl border border-surface-200 bg-white p-4 sm:p-6'

const when = (d: string) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' })
/** Date boxes show Lagos time (UTC+1 all year), wherever the person is. */
const toBox = (d: Date | string) => new Date(new Date(d).getTime() + 36e5).toISOString().slice(0, 16)
const fromBox = (v: string) => (v ? `${v}:00+01:00` : '')
const stateLabel = (g: Row) => (!g.published ? 'Not on the site' : g.state === 'soon' ? 'Opens soon' : g.state === 'open' ? 'Open now' : 'Ended')
const total = (g: Row, k: 'quantity' | 'won') => g.prizes.reduce((n, p) => n + p[k], 0)

const blank = (): Form => ({
  title: 'Xcel360 Gift Card Giveaway', intro: 'Answer a few quick scholarship questions, spin the wheel and you could win a gift card.',
  startsAt: toBox(new Date(Math.ceil(Date.now() / 36e5) * 36e5)), endsAt: `${toBox(new Date(Date.now() + 5 * 864e5)).slice(0, 10)}T20:00`,
  winChance: '5', passMark: 3, questions: structuredClone(STARTER_QUESTIONS), prizes: [{ label: '', quantity: '' }],
})
const formOf = (g: Row): Form => ({
  title: g.title, intro: g.intro, startsAt: toBox(g.startsAt), endsAt: toBox(g.endsAt), winChance: String(g.winChance), passMark: g.passMark,
  questions: g.questions, prizes: g.prizes.map((p) => ({ id: p.id, label: p.label, quantity: String(p.quantity) })),
})

/** Giveaways: set one up, put it on the site, and look after the winners. */
export default function GiveawayManager() {
  const [data, setData] = useState<GiveawayAdmin | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<{ id?: string; form: Form } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (id?: string | null) => {
    setFailed(false)
    try {
      const res = await fetch(`/api/admin/giveaway${id ? `?id=${id}` : ''}`, { cache: 'no-store' })
      if (!res.ok) throw new Error()
      const d = await res.json() as GiveawayAdmin
      // Open the newest one straight away
      if (!id && d.list[0]) return void load(d.list[0].id)
      setData(d)
    } catch { setFailed(true) }
  }, [])
  useEffect(() => { load() }, [load])

  const act = async (body: object, done?: string) => {
    setBusy(true)
    const res = await fetch('/api/admin/giveaway', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const d = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok || !d) { toast.error(d?.error ?? 'Could not reach Xcel360. Check your connection.'); return false }
    setData(d)
    if (done) toast.success(done)
    return true
  }

  if (!data) return failed ? <LoadFailed what="Giveaways" onRetry={() => load()} /> : <XcelLoader label="Opening giveaways" />

  if (editing) {
    return (
      <Editor start={editing.form} isNew={!editing.id} busy={busy} onCancel={() => setEditing(null)} onSave={async (f) => {
        const form = { ...f, startsAt: fromBox(f.startsAt), endsAt: fromBox(f.endsAt), winChance: parseFloat(f.winChance), prizes: f.prizes.map((p) => ({ ...p, quantity: parseInt(p.quantity, 10) })) }
        // JSON turns a number that is not filled in into null, which the server explains in words
        if (await act({ action: 'save', id: editing.id, form }, 'Saved')) setEditing(null)
      }} />
    )
  }

  const open = data.list.find((g) => g.id === data.openId)
  return (
    <div>
      <DashBand>
        <h1 className="font-display text-2xl font-bold text-ink-900 sm:text-3xl">Giveaways</h1>
        <p className="mt-1.5 max-w-2xl text-ink-700">People join without an account, answer questions and spin once. You check each winner before you send a gift card.</p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button type="button" className={solid} onClick={() => setEditing({ form: blank() })}><Plus className="h-4 w-4" aria-hidden />New giveaway</button>
          <a href="/giveaway" target="_blank" className={outline}>See the page<ExternalLink className="h-4 w-4" aria-hidden /></a>
        </div>
      </DashBand>

      {!data.list.length && <p className="py-10 text-center text-ink-600">No giveaways yet. Press “New giveaway” to set up the first one.</p>}
      {data.list.length > 1 && (
        <label className={cn(label, 'mb-5 max-w-md')}>Giveaway
          <select className={field} value={data.openId ?? ''} onChange={(e) => load(e.target.value)}>
            {data.list.map((g) => <option key={g.id} value={g.id}>{g.title} ({stateLabel(g)})</option>)}
          </select>
        </label>
      )}

      {open && (
        <>
          <section className={card}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="break-words font-display text-xl font-bold text-ink-900">{open.title}</h2>
                <p className="mt-1 text-ink-700"><b className={open.published && open.state === 'open' ? 'text-emerald-700' : 'text-ink-900'}>{stateLabel(open)}.</b> {when(open.startsAt)} to {when(open.endsAt)}, Lagos time.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={outline} onClick={() => setEditing({ id: open.id, form: formOf(open) })}>Edit</button>
                {open.published
                  ? <button type="button" className={outline} disabled={busy} onClick={async () => { if (await askConfirm('Take this giveaway off the site?', { details: 'Nobody can join or spin until you put it back. The entries are kept.', yes: 'Take it off' })) act({ action: 'publish', id: open.id, on: false }, 'Taken off the site') }}>Take off the site</button>
                  : <button type="button" className={solid} disabled={busy} onClick={async () => { if (await askConfirm('Put this giveaway on the site?', { details: `It opens ${when(open.startsAt)}, Lagos time, with ${total(open, 'quantity')} prizes.`, yes: 'Put it on the site' })) act({ action: 'publish', id: open.id, on: true }, 'It is on the site') }}>Put on the site</button>}
                {open.entries === 0 && !open.published && <button type="button" className={quiet} disabled={busy} onClick={async () => { if (await askConfirm(`Delete “${open.title}”?`, { yes: 'Delete' }) && await act({ action: 'delete', id: open.id }, 'Deleted')) load() }}>Delete</button>}
              </div>
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-surface-200 bg-surface-200 sm:grid-cols-4">
              {([['Joined', open.entries], ['Spun', data.spun], ['Prizes won', `${total(open, 'won')} of ${total(open, 'quantity')}`], ['Chance per spin', `${open.winChance}%`]] as const).map(([k, v]) => (
                <div key={k} className="flex flex-col-reverse bg-white px-4 py-3"><dt className="text-sm text-ink-600">{k}</dt><dd className="text-2xl font-bold text-ink-900 tabular-nums">{v}</dd></div>
              ))}
            </dl>
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-ink-700">{open.prizes.map((p) => <li key={p.id}><b className="text-ink-900">{p.label}</b>: {p.quantity - p.won} of {p.quantity} left</li>)}</ul>
          </section>
          <Entries entries={data.entries} total={open.entries} busy={busy} act={act} />
        </>
      )}
    </div>
  )
}

function Entries({ entries, total, busy, act }: { entries: Entry[]; total: number; busy: boolean; act: (b: object, done?: string) => Promise<boolean> }) {
  const [tab, setTab] = useState<'winners' | 'all'>('winners')
  const [find, setFind] = useState('')
  const winners = entries.filter((e) => e.prize)
  const q = find.trim().toLowerCase()
  const shown = (tab === 'winners' ? winners : entries).filter((e) => !q || `${e.fullName} ${e.email} ${e.phone} ${e.code}`.toLowerCase().includes(q))
  return (
    <section className="mt-7">
      <div role="tablist" aria-label="Entries" className="mb-4 flex gap-1 border-b border-surface-200">
        {([['winners', `Winners (${winners.length})`], ['all', `Everyone (${total})`]] as const).map(([key, text]) => (
          <button key={key} role="tab" type="button" aria-selected={tab === key} onClick={() => setTab(key)} className={cn('min-h-[44px] border-b-[3px] px-3 text-[15px] font-bold', tab === key ? 'border-brand-600 text-ink-900' : 'border-transparent text-ink-500 hover:text-ink-900')}>{text}</button>
        ))}
      </div>
      {entries.length > 5 && <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a name, email, number or winner code" aria-label="Find an entry" className={cn(field, 'mb-4 max-w-md')} />}
      {tab === 'all' && total > entries.length && <p className="mb-3 text-sm text-ink-600">Showing the winners and the newest entries, {entries.length} in all.</p>}
      {!shown.length ? <p className="py-6 text-ink-600">{q ? 'Nobody matches that.' : tab === 'winners' ? 'No winners yet.' : 'Nobody has joined yet.'}</p> : (
        <ul className="divide-y divide-surface-200 border-b border-surface-200">
          {shown.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3.5">
              <div className="min-w-0 flex-1 basis-72">
                <p className="break-words font-bold text-ink-900">{e.fullName}{e.prize && <span className="font-normal text-ink-700"> won {e.prize}</span>}</p>
                <p className="break-words text-sm text-ink-600">{e.email} · {e.phone} · joined {when(e.createdAt)}</p>
                <p className="text-sm text-ink-600">
                  {e.status === 'REMOVED' ? <b className="text-red-700">Removed. Any prize went back.</b> : e.prize ? <>Winner code <b className="font-mono text-ink-900">{e.code}</b>{e.status === 'SENT' && <b className="text-emerald-700"> · Gift card sent</b>}</>
                    : e.spunAt ? 'Spun, no prize' : e.passed ? 'Has not spun yet' : e.score === null ? 'Has not answered yet' : `Got ${e.score} right, not enough to spin`}
                </p>
              </div>
              {e.status !== 'REMOVED' && (
                <div className="flex items-center gap-4">
                  {e.prize && (e.status === 'SENT'
                    ? <button type="button" className={quiet} disabled={busy} onClick={() => act({ action: 'sent', id: e.id, on: false })}>Not sent after all</button>
                    : <button type="button" className={outline} disabled={busy} onClick={() => act({ action: 'sent', id: e.id, on: true }, 'Marked as sent')}>Mark as sent</button>)}
                  {e.status === 'OPEN' && <button type="button" className={quiet} disabled={busy} aria-label={`Remove ${e.fullName}`} onClick={async () => {
                    if (await askConfirm(`Remove ${e.fullName}?`, { details: `Use this for unfair or false entries. ${e.prize ? 'Their prize goes back so someone else can win it, and their name leaves the winners list. ' : ''}They cannot join again with the same email or number. This cannot be undone.`, yes: 'Remove' })) act({ action: 'remove', id: e.id }, 'Removed')
                  }}>Remove</button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Editor({ start, isNew, busy, onSave, onCancel }: { start: Form; isNew: boolean; busy: boolean; onSave: (f: Form) => void; onCancel: () => void }) {
  const [f, setF] = useState(start)
  const set = (patch: Partial<Form>) => setF((x) => ({ ...x, ...patch }))
  const setQ = (i: number, patch: Partial<Form['questions'][number]>) => set({ questions: f.questions.map((q, k) => (k === i ? { ...q, ...patch } : q)) })
  const setP = (i: number, patch: Partial<Form['prizes'][number]>) => set({ prizes: f.prizes.map((p, k) => (k === i ? { ...p, ...patch } : p)) })
  const cards = f.prizes.reduce((n, p) => n + (parseInt(p.quantity, 10) || 0), 0)
  const chance = parseFloat(f.winChance)
  return (
    <form noValidate className="space-y-5" onSubmit={(e) => { e.preventDefault(); onSave(f) }}>
      <h1 className="font-display text-2xl font-bold text-ink-900 sm:text-3xl">{isNew ? 'New giveaway' : 'Edit giveaway'}</h1>
      <section className={cn(card, 'space-y-4')}>
        <label className={label}>Name<input className={field} value={f.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></label>
        <label className={label}>Introduction<textarea className={field} rows={2} value={f.intro} maxLength={400} onChange={(e) => set({ intro: e.target.value })} /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Starts (Lagos time)<input type="datetime-local" className={field} value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value })} /></label>
          <label className={label}>Ends (Lagos time)<input type="datetime-local" className={field} value={f.endsAt} onChange={(e) => set({ endsAt: e.target.value })} /></label>
        </div>
      </section>

      <section className={card}>
        <h2 className="font-display text-lg font-bold text-ink-900">Prizes</h2>
        <p className="mt-0.5 text-sm text-ink-600">Never put a gift card code here. You send it to the winner yourself.</p>
        <ul className="mt-4 space-y-3">
          {f.prizes.map((p, i) => (
            <li key={i} className="flex items-end gap-3">
              <label className={cn(label, 'min-w-0 flex-1')}>Prize<input className={field} value={p.label} maxLength={28} placeholder="₦10,000 gift card" onChange={(e) => setP(i, { label: e.target.value })} /></label>
              <label className={cn(label, 'w-24 shrink-0')}>How many<input className={field} type="number" inputMode="numeric" min={1} value={p.quantity} onChange={(e) => setP(i, { quantity: e.target.value })} /></label>
              {f.prizes.length > 1 && <button type="button" aria-label={`Remove prize ${i + 1}`} className="flex h-[46px] w-11 shrink-0 items-center justify-center rounded-[10px] text-ink-600 hover:bg-surface-100" onClick={() => set({ prizes: f.prizes.filter((_, k) => k !== i) })}><Trash2 className="h-5 w-5" aria-hidden /></button>}
            </li>
          ))}
        </ul>
        {f.prizes.length < MAX_PRIZES && <button type="button" className={cn(quiet, 'mt-2')} onClick={() => set({ prizes: [...f.prizes, { label: '', quantity: '' }] })}><Plus className="h-4 w-4" aria-hidden />Add a prize</button>}
        <label className={cn(label, 'mt-4 max-w-[220px]')}>Chance of winning per spin (%)<input className={field} type="number" inputMode="decimal" min={0.1} max={100} step={0.1} value={f.winChance} onChange={(e) => set({ winChance: e.target.value })} /></label>
        <p className="mt-1.5 text-sm text-ink-700" role="status">{cards > 0 && chance > 0 ? `With ${cards} ${cards === 1 ? 'prize' : 'prizes'}, they last for about ${Math.round((cards * 100) / chance).toLocaleString('en')} spins. Expecting more people? Lower the chance. This number is shown on the page.` : 'Add the prizes to see how many spins they last for.'}</p>
      </section>

      <section className={card}>
        <h2 className="font-display text-lg font-bold text-ink-900">Questions</h2>
        <p className="mt-0.5 text-sm text-ink-600">Mark the correct answer with the round button. People get 3 tries.</p>
        <label className={cn(label, 'mt-4 max-w-[220px]')}>Correct answers needed to spin
          <select className={field} value={f.passMark} onChange={(e) => set({ passMark: Number(e.target.value) })}>{f.questions.map((_, i) => <option key={i} value={i + 1}>{i + 1} of {f.questions.length}</option>)}</select>
        </label>
        <ol className="mt-5 space-y-6">
          {f.questions.map((q, i) => (
            <li key={i} className="border-t border-surface-200 pt-5">
              <div className="flex items-end gap-3">
                <label className={cn(label, 'min-w-0 flex-1')}>Question {i + 1}<input className={field} value={q.q} maxLength={200} onChange={(e) => setQ(i, { q: e.target.value })} /></label>
                {f.questions.length > 1 && <button type="button" aria-label={`Remove question ${i + 1}`} className="flex h-[46px] w-11 shrink-0 items-center justify-center rounded-[10px] text-ink-600 hover:bg-surface-100" onClick={() => set({ questions: f.questions.filter((_, k) => k !== i), passMark: Math.min(f.passMark, f.questions.length - 1) })}><Trash2 className="h-5 w-5" aria-hidden /></button>}
              </div>
              <ul className="mt-2 space-y-2">
                {q.options.map((o, k) => (
                  <li key={k} className="flex items-center gap-3">
                    <input type="radio" name={`right-${i}`} checked={q.answer === k} onChange={() => setQ(i, { answer: k })} aria-label={`Answer ${k + 1} is correct`} className="h-5 w-5 shrink-0 accent-brand-600" />
                    <input className={cn(field, '!mt-0')} value={o} maxLength={120} aria-label={`Question ${i + 1}, answer ${k + 1}`} onChange={(e) => setQ(i, { options: q.options.map((x, n) => (n === k ? e.target.value : x)) })} />
                  </li>
                ))}
              </ul>
              <div className="flex gap-5">
                {q.options.length < 5 && <button type="button" className={quiet} onClick={() => setQ(i, { options: [...q.options, ''] })}>Add an answer</button>}
                {q.options.length > 2 && <button type="button" className={quiet} onClick={() => setQ(i, { options: q.options.slice(0, -1), answer: Math.min(q.answer, q.options.length - 2) })}>Remove the last answer</button>}
              </div>
            </li>
          ))}
        </ol>
        {f.questions.length < 10 && <button type="button" className={cn(outline, 'mt-4')} onClick={() => set({ questions: [...f.questions, { q: '', options: ['', '', ''], answer: 0 }] })}><Plus className="h-4 w-4" aria-hidden />Add a question</button>}
      </section>

      <div className="flex flex-wrap gap-3">
        <button type="submit" className={solid} disabled={busy}>{busy ? 'Saving' : 'Save'}</button>
        <button type="button" className={outline} onClick={onCancel}>Cancel</button>
        {isNew && <p className="self-center text-sm text-ink-600">Saving does not put it on the site yet.</p>}
      </div>
    </form>
  )
}
