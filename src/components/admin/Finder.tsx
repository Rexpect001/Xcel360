'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'react-hot-toast'
import { AlertTriangle, ChevronDown, ExternalLink } from 'lucide-react'
import DashBand from '@/components/dashboard/DashBand'
import { askConfirm, askText } from '@/components/ui/AskDialog'
import XcelLoader from '@/components/ui/XcelLoader'
import { cn } from '@/lib/utils'
import type { FinderState } from '@/lib/finder/review' // type only: the module itself uses the database
import type { FoundListing } from '@/lib/finder/checks' // type only

type Item = FinderState['items'][number]
type Tab = 'review' | 'skipped' | 'sources' | 'settings'
const POLL_MS = 5000

const btn = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-bold transition-colors disabled:opacity-60'
const solid = cn(btn, 'bg-brand-600 text-white hover:bg-brand-800')
const outline = cn(btn, 'border border-brand-300 bg-white text-brand-700 hover:bg-brand-50')
const quiet = 'min-h-[44px] text-sm font-bold text-brand-700 hover:underline disabled:opacity-60'
const field = 'mt-1 block w-full rounded-[10px] border border-surface-300 bg-white px-3 py-2.5 text-[15px] font-normal text-ink-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'
const card = 'rounded-2xl border border-surface-200 bg-white'

const KIND: Record<FoundListing['kind'], string> = { SCHOLARSHIP: 'Scholarship', FELLOWSHIP: 'Fellowship', INTERNSHIP: 'Internship', JOB: 'Job' }
const FUNDING = ['Fully funded', 'Partial', 'Stipend', 'Tuition waiver', 'Paid', 'Unpaid', 'Other']
const LEVELS = ['Undergrad', 'Masters', 'PhD', 'Postdoc', 'Any']
const SCHEDULE: [FinderState['settings']['schedule'], string, string][] = [
  ['monday', 'Every Monday', 'New opportunities are waiting when the week starts.'],
  ['daily', 'Every day', 'Best for catching opportunities that close quickly. Costs more.'],
  ['off', 'Off', 'It only looks when someone presses the button.'],
]
const NEXT_LOOK = { monday: 'The finder looks again on Monday morning. Press the button above to look now.', daily: 'The finder looks again tomorrow morning.', off: 'Automatic search is off. Press the button above to look now.' }
const longDate = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const when = (d: string | Date) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Opportunity Finder: what was found on official pages, waiting for someone to approve it. */
export default function Finder({ isAdmin }: { isAdmin: boolean }) {
  const [data, setData] = useState<FinderState | null>(null)
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<Tab>('review')
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/discover', { cache: 'no-store' })
      if (!res.ok) throw new Error()
      setData(await res.json())
      setFailed(false)
    } catch { setFailed(true) }
  }, [])

  const act = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true)
    const res = await fetch('/api/admin/discover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const d = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok || !d) { toast.error(d?.error ?? 'Could not reach Xcel360. Check your connection.'); return false }
    setData(d)
    return true
  }, [])

  useEffect(() => { load() }, [load])
  const running = !!data?.last?.running
  useEffect(() => {
    if (!running) return
    const t = setInterval(load, POLL_MS)
    return () => clearInterval(t)
  }, [running, load])

  if (!data) {
    if (!failed) return <XcelLoader label="Opening the Opportunity Finder" />
    return (
      <div className="mx-auto max-w-md py-12 text-center">
        <h1 className="font-display text-xl font-bold text-ink-900">The Opportunity Finder could not be loaded</h1>
        <p className="mb-5 mt-1 text-ink-600">Check your connection, then try again.</p>
        <button type="button" className={solid} onClick={load}>Try again</button>
      </div>
    )
  }

  const { items, skipped, sources, settings, last } = data
  const tabs: [Tab, string][] = [['review', `To review (${items.length})`], ['skipped', 'Left out'], ['sources', `Pages (${sources.length})`], ...(isAdmin ? [['settings', 'Settings'] as [Tab, string]] : [])]
  const next = (id: string) => items[items.findIndex((i) => i.id === id) + 1]?.id ?? null

  return (
    <div>
      <DashBand>
        <h1 className="font-display text-2xl font-bold text-ink-900 sm:text-3xl">Opportunity Finder</h1>
        <p className="mt-1.5 max-w-2xl text-ink-700">
          {items.length ? `${count(items.length, 'opportunity', 'opportunities')} waiting for you. ` : 'Nothing is waiting for you. '}
          Nothing goes on the site until someone approves it here.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <button type="button" className={solid} disabled={busy || running} onClick={() => act({ action: 'run' })}>{running ? 'Looking now' : 'Look for new ones now'}</button>
          <p className="text-sm text-ink-700" role="status">
            {running ? `Reading official pages. ${count(last!.queued, 'opportunity', 'opportunities')} found today so far. You can leave and come back.`
              : last ? `Last looked ${when(last.at)}. ${last.status === 'DONE' ? `Found ${last.queued} that day.` : 'It did not finish.'}` : 'It has not looked yet.'}
            {!running && last?.note ? ` ${last.note}` : ''}
          </p>
        </div>
      </DashBand>

      <div role="tablist" aria-label="Opportunity Finder" className="mb-5 flex gap-1 overflow-x-auto border-b border-surface-200">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" type="button" id={`tab-${key}`} aria-selected={tab === key} aria-controls="finder-panel" onClick={() => setTab(key)}
            className={cn('min-h-[44px] shrink-0 whitespace-nowrap border-b-[3px] px-3 text-[15px] font-bold', tab === key ? 'border-brand-600 text-ink-900' : 'border-transparent text-ink-500 hover:text-ink-900')}>
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="finder-panel" aria-labelledby={`tab-${tab}`}>
        {tab === 'review' && (items.length ? (
          <ul className="space-y-3">
            {items.map((i) => (
              <li key={i.id}>
                <ReviewItem item={i} open={open === i.id} busy={busy} onToggle={() => setOpen(open === i.id ? null : i.id)}
                  onApprove={async (d) => {
                    if (!d.deadline && !(await askConfirm('Publish without a deadline?', { details: 'Students will see “Rolling deadline”. Only do this when the official page says it is open all year.', yes: 'Publish' }))) return
                    const after = next(i.id)
                    if (await act({ action: 'approve', id: i.id, data: d })) { toast.success('Published on Xcel360'); setOpen(after) }
                  }}
                  onReject={async () => {
                    const reason = await askText('Reject this opportunity?', { details: 'This round will not come back. If the programme opens a new round later, you will see that one. You can say why, for the rest of the team.', placeholder: 'Reason (you can leave this empty)', yes: 'Reject' })
                    if (reason === null) return
                    const after = next(i.id)
                    if (await act({ action: 'reject', id: i.id, reason })) setOpen(after)
                  }} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty title={running ? 'Reading official pages' : 'You are up to date'} text={running ? 'New opportunities appear here as they are found.' : NEXT_LOOK[settings.schedule]} />
        ))}

        {tab === 'skipped' && (skipped.length ? (
          <>
            <p className="mb-3 text-ink-600">Pages the finder read but did not send to you, and ones your team rejected. Many are looked at again later on their own.</p>
            <ul className={cn(card, 'divide-y divide-surface-200 px-4 sm:px-5')}>
              {skipped.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-6 py-3">
                  <div className="min-w-0 flex-1 basis-64">
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="break-words font-bold text-ink-900 hover:underline">{s.label}</a>
                    <p className="break-words text-sm text-ink-600">{s.status === 'REJECTED' ? `Rejected: ${s.reason}` : s.reason}</p>
                  </div>
                  <button type="button" className={quiet} disabled={busy} aria-label={`${s.status === 'REJECTED' ? 'Bring back' : 'Read again'}: ${s.label}`} onClick={async () => {
                    if (await act({ action: 'again', id: s.id })) toast.success(s.status === 'REJECTED' ? 'Back in To review' : 'It will be read again next time the finder looks')
                  }}>{s.status === 'REJECTED' ? 'Bring back' : 'Read again'}</button>
                </li>
              ))}
            </ul>
          </>
        ) : <Empty title="Nothing left out" text="Pages that are closed, already on the site or not for Africans are listed here with the reason." />)}

        {tab === 'sources' && <Sources sources={sources} busy={busy} act={act} />}
        {tab === 'settings' && isAdmin && <Settings settings={settings} spent={data.spentToday} busy={busy} act={act} />}
      </div>
    </div>
  )
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <h2 className="font-display text-xl font-bold text-ink-900">{title}</h2>
      <p className="mt-1 text-ink-600">{text}</p>
    </div>
  )
}

const asList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)

function ReviewItem({ item, open, busy, onToggle, onApprove, onReject }: {
  item: Item; open: boolean; busy: boolean; onToggle: () => void; onApprove: (d: FoundListing) => void; onReject: () => void
}) {
  const [d, setD] = useState<FoundListing>(item.data)
  // Lists are typed as text and split when published, so a comma can be typed freely
  const [tags, setTags] = useState(item.data.fieldTags.join(', '))
  const [docs, setDocs] = useState(item.data.requiredDocs.join(', '))
  const box = useRef<HTMLElement>(null)
  const set = <K extends keyof FoundListing>(k: K, v: FoundListing[K]) => setD((x) => ({ ...x, [k]: v }))
  const work = d.kind === 'INTERNSHIP' || d.kind === 'JOB'
  const panel = `review-${item.id}`

  useEffect(() => { if (open) box.current?.scrollIntoView({ block: 'nearest' }) }, [open])

  return (
    <article ref={box} className={cn(card, 'scroll-mt-20', open && 'border-brand-300')}>
      <h2>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panel} className="flex w-full items-start gap-3 rounded-2xl p-4 text-left hover:bg-surface-50 sm:p-5">
          <span className="min-w-0 flex-1">
            <span className="block break-words text-[17px] font-bold leading-snug text-ink-900">{d.title}</span>
            <span className="mt-1 block text-[15px] text-ink-600">{KIND[d.kind]} in {d.country}. {d.deadline ? `Closes ${longDate(d.deadline)}.` : 'No deadline found.'} {d.fundingType !== 'Not stated' && `${d.fundingType}.`}</span>
          </span>
          <span className={cn('mt-0.5 shrink-0 text-sm font-bold', item.warnings.length ? 'text-red-700' : 'text-emerald-700')}>{item.warnings.length ? `${item.warnings.length} to check` : 'Checks passed'}</span>
          <ChevronDown aria-hidden className={cn('mt-0.5 h-5 w-5 shrink-0 text-ink-400 transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
        </button>
      </h2>

      {open && (
        <div id={panel} className="grid gap-x-8 gap-y-6 border-t border-surface-200 p-4 sm:p-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="min-w-0 space-y-5">
            <a href={item.url} target="_blank" rel="noopener noreferrer" className={cn(outline, 'w-full sm:w-auto')}>Open the official page <ExternalLink aria-hidden className="h-4 w-4" /></a>
            {item.warnings.length > 0 && (
              <section>
                <h3 className="font-bold text-ink-900">Check before you publish</h3>
                <ul className="mt-2 space-y-2">
                  {item.warnings.map((w) => (
                    <li key={w.text} className="flex gap-2.5 text-[15px] text-ink-800">
                      <AlertTriangle aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-red-700" />
                      <span className="min-w-0 break-words">{w.text} {w.href && <Link href={w.href} target="_blank" className="font-bold text-brand-700 underline">Open it</Link>}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h3 className="font-bold text-ink-900">What the page says</h3>
              {item.evidence.length ? (
                <dl className="mt-2 space-y-3">
                  {item.evidence.map((e) => (
                    <div key={e.label}>
                      <dt className="text-sm font-bold text-ink-600">{e.label}</dt>
                      <dd className="break-words text-[15px] text-ink-900">“{e.quote}”{!e.onPage && <span className="block text-sm font-bold text-red-700">Not found word for word on the page</span>}</dd>
                    </div>
                  ))}
                </dl>
              ) : <p className="mt-1 text-[15px] text-ink-600">No exact words were recorded. Read the official page.</p>}
            </section>
            {item.source && <p className="text-sm text-ink-600">Found through {item.source}, {when(item.foundAt)}</p>}
          </div>

          <form className="min-w-0 space-y-4 text-sm font-bold text-ink-800" onSubmit={(e) => { e.preventDefault(); onApprove({ ...d, fieldTags: asList(tags), requiredDocs: asList(docs), salary: work ? d.salary : null }) }}>
            <label className="block">Title<input className={field} required value={d.title} onChange={(e) => set('title', e.target.value)} /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label>Type<select className={field} value={d.kind} onChange={(e) => set('kind', e.target.value as FoundListing['kind'])}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Deadline<input type="date" className={field} value={d.deadline ?? ''} onChange={(e) => set('deadline', e.target.value || null)} /></label>
              <label>Offered by<input className={field} required value={d.hostOrg} onChange={(e) => set('hostOrg', e.target.value)} /></label>
              <label>Country<input className={field} required value={d.country} onChange={(e) => set('country', e.target.value)} /></label>
              <label>Funding
                <select className={field} required value={d.fundingType === 'Not stated' ? '' : d.fundingType} onChange={(e) => set('fundingType', e.target.value)}>
                  <option value="" disabled>Choose</option>
                  {FUNDING.map((f) => <option key={f}>{f}</option>)}
                </select>
              </label>
              <label>Field<select className={field} value={d.field} onChange={(e) => set('field', e.target.value)}>{['STEM', 'Non-STEM', 'General'].map((f) => <option key={f}>{f}</option>)}</select></label>
              {work && <label>Pay<input className={field} value={d.salary ?? ''} onChange={(e) => set('salary', e.target.value || null)} /></label>}
            </div>
            <fieldset>
              <legend>Level</legend>
              <div className="mt-1 flex flex-wrap gap-x-5">
                {LEVELS.map((l) => (
                  <label key={l} className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[15px] font-normal">
                    <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={d.programLevel.includes(l)} onChange={(e) => set('programLevel', e.target.checked ? [...d.programLevel, l] : d.programLevel.filter((x) => x !== l))} />{l}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block">Application link<input type="url" className={field} required value={d.applicationLink} onChange={(e) => set('applicationLink', e.target.value)} /></label>
            <label className="block">Who can apply<textarea className={field} rows={6} required value={d.eligibility} onChange={(e) => set('eligibility', e.target.value)} /></label>
            <label className="block">Description<textarea className={field} rows={12} value={d.description} onChange={(e) => set('description', e.target.value)} /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label>Subjects, with commas between<input className={field} value={tags} onChange={(e) => setTags(e.target.value)} /></label>
              <label>Documents, with commas between<input className={field} value={docs} onChange={(e) => setDocs(e.target.value)} /></label>
            </div>
            <div className="flex flex-wrap gap-3 pt-1">
              <button type="submit" className={solid} disabled={busy}>Approve and publish</button>
              <button type="button" className={outline} disabled={busy} onClick={onReject}>Reject</button>
            </div>
            <p className="font-normal text-ink-600">Publishing puts it on the site and alerts students it matches.</p>
          </form>
        </div>
      )}
    </article>
  )
}

type Act = (body: Record<string, unknown>) => Promise<boolean>

function Sources({ sources, busy, act }: { sources: FinderState['sources']; busy: boolean; act: Act }) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [type, setType] = useState('LIST')
  return (
    <div className="space-y-6">
      <form className={cn(card, 'p-4 text-sm font-bold text-ink-800 sm:p-5')} onSubmit={async (e) => {
        e.preventDefault()
        if (await act({ action: 'add-source', name, url, type })) { setName(''); setUrl(''); toast.success('Added. It is read next time the finder looks.') }
      }}>
        <h2 className="text-[17px] text-ink-900">Add an official page</h2>
        <p className="mb-3 mt-0.5 text-[15px] font-normal text-ink-600">Use the organisation’s own website, not a blog that copies from others.</p>
        <div className="grid items-end gap-4 md:grid-cols-[1fr_1.5fr_auto_auto]">
          <label>Name<input className={field} required value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Web address<input type="url" className={field} required placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} /></label>
          <label>This page<select className={field} value={type} onChange={(e) => setType(e.target.value)}><option value="LIST">lists several opportunities</option><option value="PAGE">is about one opportunity</option></select></label>
          <button type="submit" className={cn(solid, 'min-h-[46px]')} disabled={busy}>Add page</button>
        </div>
      </form>
      <ul className={cn(card, 'divide-y divide-surface-200 px-4 sm:px-5')}>
        {sources.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
            <div className="min-w-0 flex-1 basis-64">
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="break-words font-bold text-ink-900 hover:underline">{s.name}</a>
              <p className="text-sm text-ink-600">{!s.active ? 'Paused' : s.checkedAt ? `${s.result ?? 'Checked'}, ${when(s.checkedAt)}` : 'Not read yet'}</p>
            </div>
            <div className="flex gap-5">
              <button type="button" className={quiet} disabled={busy} aria-label={`${s.active ? 'Pause' : 'Start again'}: ${s.name}`} onClick={() => act({ action: 'set-source', id: s.id, active: !s.active })}>{s.active ? 'Pause' : 'Start again'}</button>
              <button type="button" className={cn(quiet, 'text-red-700')} disabled={busy} aria-label={`Remove: ${s.name}`} onClick={async () => {
                if (await askConfirm(`Remove ${s.name}?`, { details: 'The finder stops reading this page. Listings already published stay on the site.', yes: 'Remove', danger: true })) act({ action: 'remove-source', id: s.id })
              }}>Remove</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Settings({ settings, spent, busy, act }: { settings: FinderState['settings']; spent: number; busy: boolean; act: Act }) {
  const [schedule, setSchedule] = useState(settings.schedule)
  const [usd, setUsd] = useState(String(settings.dailyUsd))
  return (
    <form className={cn(card, 'max-w-xl space-y-5 p-4 sm:p-5')} onSubmit={async (e) => {
      e.preventDefault()
      if (await act({ action: 'settings', schedule, dailyUsd: Number(usd) })) toast.success('Settings saved')
    }}>
      <fieldset>
        <legend className="font-bold text-ink-900">When to look for new opportunities</legend>
        <p className="text-[15px] text-ink-600">It looks early in the morning. Nothing is published on its own.</p>
        <div className="mt-2">
          {SCHEDULE.map(([key, label, text]) => (
            <label key={key} className="flex min-h-[44px] cursor-pointer items-start gap-3 py-2">
              <input type="radio" name="schedule" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" checked={schedule === key} onChange={() => setSchedule(key)} />
              <span><b className="text-ink-900">{label}</b><span className="block text-[15px] text-ink-600">{text}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block font-bold text-ink-900">Most to spend on AI in one day, in US dollars
        <input type="number" min={0} max={20} step="0.1" required className={cn(field, 'max-w-[140px]')} value={usd} onChange={(e) => setUsd(e.target.value)} />
        <span className="mt-1.5 block text-[15px] font-normal text-ink-600">Used today: ${spent.toFixed(2)}. The finder stops before it goes over, and carries on the next time it looks.</span>
      </label>
      <button type="submit" className={solid} disabled={busy}>Save</button>
    </form>
  )
}
