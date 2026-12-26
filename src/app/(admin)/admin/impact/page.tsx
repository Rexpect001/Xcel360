'use client'

import { askConfirm } from '@/components/ui/AskDialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Save, ExternalLink, Plus, Trash2, ChevronDown, ChevronLeft, ChevronRight, Eye, EyeOff, RotateCcw, Upload, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { TRACK_KINDS, type ImpactContent, type TrackEntry, type TrackKind } from '@/data/track-record'

const KIND_LABEL: Record<TrackKind, string> = {
  cohort: 'Mentorship cohort',
  competition: 'Competition',
  webinar: 'Webinar / event',
  award: 'Award',
  platform: 'Platform',
  support: 'Student support',
}

const input = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500'
const label = 'block text-xs font-semibold text-gray-600 mb-1'

// Figures and winners are edited as plain lines, so no one needs to touch JSON.
const figuresToText = (e: TrackEntry) => (e.figures ?? []).map((f) => `${f.label}: ${f.value}`).join('\n')
const textToFigures = (t: string) =>
  t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.indexOf(':')
    return i > 0 ? { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : { label: l, value: '' }
  }).filter((f) => f.label && f.value)
const winnersToText = (e: TrackEntry) =>
  (e.winners ?? []).map((w) => [w.place, w.name, w.project, w.institution, w.prize].join(' | ')).join('\n')
const textToWinners = (t: string) =>
  t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [place = '', name = '', project = '', institution = '', prize = ''] = l.split('|').map((s) => s.trim())
    return { place, name, project, institution, prize }
  }).filter((w) => w.place && w.name)

const optional = (s: string) => (s.trim() ? s.trim() : undefined)
const optionalNumber = (s: string) => (s.trim() === '' ? undefined : Math.max(0, Math.round(Number(s.replace(/[^\d.]/g, '')) || 0)))

const MAX_FLYERS = 6

function FlyerField({ flyers, onChange }: { flyers: string[]; onChange: (f: string[]) => void }) {
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  async function upload(files: FileList) {
    const room = MAX_FLYERS - flyers.length
    const picked = Array.from(files).slice(0, room)
    if (files.length > room) toast.error(`Up to ${MAX_FLYERS} flyers per activity`)
    if (!picked.length) return
    setUploading(true)
    const added: string[] = []
    for (const file of picked) {
      try {
        const fd = new FormData()
        fd.append('file', file)
        const res = await fetch('/api/admin/events/upload', { method: 'POST', body: fd })
        const d = await res.json()
        if (!res.ok) { toast.error(`${file.name}: ${d.error ?? 'upload failed'}`); continue }
        added.push(d.url)
      } catch {
        toast.error(`${file.name}: upload failed`)
      }
    }
    setUploading(false)
    if (added.length) {
      onChange([...flyers, ...added])
      toast.success(`${added.length} flyer${added.length > 1 ? 's' : ''} added. Save to publish.`)
    }
  }

  const move = (i: number, d: -1 | 1) => {
    const next = [...flyers]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    onChange(next)
  }

  return (
    <div className="sm:col-span-2">
      <label className={label}>Flyers / posters (JPG, PNG or WebP, max 5 MB each, up to {MAX_FLYERS}; the first is the cover)</label>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = '' }}
      />
      <div className="flex flex-wrap gap-3">
        {flyers.map((url, i) => (
          <div key={url} className="relative w-28 rounded-lg border border-gray-200 bg-gray-50 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={`Flyer ${i + 1}`} className="h-36 w-full object-cover" />
            <div className="flex items-center justify-between bg-white px-1 py-0.5 text-gray-500">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="p-1 disabled:opacity-30" title="Move left"><ChevronLeft className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => onChange(flyers.filter((_, j) => j !== i))} className="p-1 text-red-600" title="Remove flyer"><X className="h-3.5 w-3.5" /></button>
              <button type="button" disabled={i === flyers.length - 1} onClick={() => move(i, 1)} className="p-1 disabled:opacity-30" title="Move right"><ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        ))}
        {flyers.length < MAX_FLYERS && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex h-[10.5rem] w-28 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-gray-300 text-xs text-gray-500 hover:border-brand-400 hover:text-brand-700 disabled:opacity-60"
          >
            {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
            {uploading ? 'Uploading...' : 'Add flyer'}
          </button>
        )}
      </div>
    </div>
  )
}

function EntryEditor({ entry, onChange, onDelete }: { entry: TrackEntry; onChange: (e: TrackEntry) => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  // Keep the raw text while typing; parse it into the entry on every change.
  const [figures, setFigures] = useState(figuresToText(entry))
  const [winners, setWinners] = useState(winnersToText(entry))
  const set = <K extends keyof TrackEntry>(k: K, v: TrackEntry[K]) => onChange({ ...entry, [k]: v })

  return (
    <div className={`rounded-xl border ${entry.verified ? 'border-gray-200 bg-white' : 'border-dashed border-gray-300 bg-gray-50'}`}>
      <div className="flex items-center gap-3 px-4 py-3">
        <button type="button" onClick={() => setOpen(!open)} className="flex flex-1 items-center gap-3 text-left min-w-0">
          <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? '' : '-rotate-90'}`} />
          <span className="text-xs text-gray-500 w-20 shrink-0">{entry.dateText || entry.date}</span>
          <span className="truncate font-medium text-gray-900">{entry.title || 'Untitled activity'}</span>
          <span className="hidden sm:inline text-xs text-gray-400 shrink-0">{KIND_LABEL[entry.kind]}</span>
        </button>
        <button
          type="button"
          onClick={() => set('verified', !entry.verified)}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${entry.verified ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-200 text-gray-600'}`}
          title={entry.verified ? 'Shown on the public page' : 'Hidden from the public page'}
        >
          {entry.verified ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          {entry.verified ? 'Shown' : 'Hidden'}
        </button>
      </div>

      {open && (
        <div className="border-t border-gray-100 p-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={label}>Title</label>
            <input className={input} value={entry.title} onChange={(e) => set('title', e.target.value)} />
          </div>
          <div>
            <label className={label}>Type</label>
            <select className={input} value={entry.kind} onChange={(e) => set('kind', e.target.value as TrackKind)}>
              {TRACK_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={label}>Date</label>
              <input type="date" className={input} value={entry.date} onChange={(e) => set('date', e.target.value)} />
            </div>
            <div>
              <label className={label}>End date (optional)</label>
              <input type="date" className={input} value={entry.endDate ?? ''} onChange={(e) => set('endDate', optional(e.target.value))} />
            </div>
          </div>
          <div>
            <label className={label}>Date shown instead (optional, e.g. &quot;2025&quot; or &quot;Ongoing&quot;)</label>
            <input className={input} value={entry.dateText ?? ''} onChange={(e) => set('dateText', optional(e.target.value))} />
          </div>
          <div>
            <label className={label}>Link (optional, e.g. /ClarityZone)</label>
            <input className={input} value={entry.link ?? ''} onChange={(e) => set('link', optional(e.target.value))} />
          </div>
          <FlyerField flyers={entry.flyers ?? []} onChange={(f) => set('flyers', f.length ? f : undefined)} />
          <div className="sm:col-span-2">
            <label className={label}>Summary</label>
            <textarea rows={3} className={input} value={entry.summary} onChange={(e) => set('summary', e.target.value)} />
          </div>
          <div>
            <label className={label}>Figures, one per line as &quot;Label: value&quot;</label>
            <textarea
              rows={4}
              className={`${input} font-mono text-xs`}
              placeholder={'Registered: 473\nJudges: 13'}
              value={figures}
              onChange={(e) => { setFigures(e.target.value); set('figures', textToFigures(e.target.value)) }}
            />
          </div>
          <div>
            <label className={label}>Winners, one per line: Place | Name | Project | Institution | Prize</label>
            <textarea
              rows={4}
              className={`${input} font-mono text-xs`}
              placeholder="First | Ada Obi | Project title | University of Lagos | N100,000"
              value={winners}
              onChange={(e) => { setWinners(e.target.value); set('winners', textToWinners(e.target.value)) }}
            />
          </div>
          <div>
            <label className={label}>Total cost in naira (lowest figure, no commas needed)</label>
            <input inputMode="numeric" className={input} value={entry.costNaira ?? ''} onChange={(e) => set('costNaira', optionalNumber(e.target.value))} />
          </div>
          <div>
            <label className={label}>Of which prizes / awards paid to students (naira)</label>
            <input inputMode="numeric" className={input} value={entry.prizesNaira ?? ''} onChange={(e) => set('prizesNaira', optionalNumber(e.target.value))} />
          </div>
          <div>
            <label className={label}>Source of the figures (internal)</label>
            <input className={input} value={entry.source ?? ''} onChange={(e) => set('source', optional(e.target.value))} />
          </div>
          <div>
            <label className={label}>Still missing / notes (internal, never shown)</label>
            <input className={input} value={entry.todo ?? ''} onChange={(e) => set('todo', optional(e.target.value))} />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={async () => { if ((await askConfirm(`Delete "${entry.title}"?`, { details: 'This takes effect when you save.', yes: 'Delete', danger: true }))) onDelete() }}
              className="inline-flex items-center gap-1.5 text-sm text-red-600 hover:text-red-700"
            >
              <Trash2 className="h-4 w-4" /> Delete activity
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function AdminImpactPage() {
  const [content, setContent] = useState<ImpactContent | null>(null)
  const [defaults, setDefaults] = useState<ImpactContent | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  // Remount entry editors after a reset so their text boxes pick up the new values.
  const [version, setVersion] = useState(0)

  useEffect(() => {
    fetch('/api/admin/impact')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => { setContent(d.content); setDefaults(d.defaults); setSavedAt(d.savedAt) })
      .catch(() => toast.error('Could not load the impact page content'))
  }, [])

  const sorted = useMemo(
    () => (content ? content.entries.map((e, i) => ({ e, i })).sort((a, b) => b.e.date.localeCompare(a.e.date)) : []),
    [content],
  )

  if (!content) {
    return <div className="flex items-center gap-2 text-gray-500 p-8"><Loader2 className="h-4 w-4 animate-spin" /> Loading...</div>
  }

  const update = (next: ImpactContent) => { setContent(next); setDirty(true) }
  const setHeadline = <K extends keyof ImpactContent['headline']>(k: K, v: ImpactContent['headline'][K]) =>
    update({ ...content, headline: { ...content.headline, [k]: v } })
  const numOrNull = (s: string) => (s.trim() === '' ? null : Math.max(0, Math.round(Number(s.replace(/[^\d]/g, '')) || 0)))

  async function save() {
    setSaving(true)
    try {
      const res = await fetch('/api/admin/impact', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(content) })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error ?? 'Save failed')
      setContent(d.content); setSavedAt(d.savedAt); setDirty(false)
      toast.success('Saved. The public page updates within a minute.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  function addEntry() {
    const today = new Date().toISOString().slice(0, 10)
    const entry: TrackEntry = { id: `entry-${Date.now()}`, kind: 'webinar', title: 'New activity', date: today, summary: '', verified: false }
    update({ ...content!, entries: [...content!.entries, entry] })
    toast('Added a hidden activity at the top. Fill it in, switch it to Shown, then save.')
  }

  const h = content.headline

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-24">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Impact page</h1>
          <p className="text-sm text-gray-500 mt-1">
            Edit the figures and track record on the public Our Impact page.
            {savedAt ? ` Last saved ${new Date(savedAt).toLocaleString('en-GB')}.` : ' Showing the built-in defaults until you save.'}
          </p>
        </div>
        <a href="/impact" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800">
          View public page <ExternalLink className="h-4 w-4" />
        </a>
      </div>

      <section className="rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="font-semibold text-gray-900">Headline figures</h2>
        <p className="text-sm text-gray-500 mt-1 mb-5">
          Members, opportunities and certificates are counted live and need no editing. Prize and cost totals add up from the activities below.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className={label}>Event registrations shown (blank = work it out)</label>
            <input inputMode="numeric" className={input} value={h.eventRegistrations ?? ''} onChange={(e) => setHeadline('eventRegistrations', numOrNull(e.target.value))} />
          </div>
          <div>
            <label className={label}>Registrations before 2026 (used when the box above is blank)</label>
            <input inputMode="numeric" className={input} value={h.pastEventRegistrations} onChange={(e) => setHeadline('pastEventRegistrations', numOrNull(e.target.value) ?? 0)} />
          </div>
          <div>
            <label className={label}>Mentorship cohorts shown (blank = count the cohorts below)</label>
            <input inputMode="numeric" className={input} value={h.cohorts ?? ''} onChange={(e) => setHeadline('cohorts', numOrNull(e.target.value))} />
          </div>
          <div>
            <label className={label}>Alumni who won scholarships</label>
            <input inputMode="numeric" className={input} value={h.alumniStudents} onChange={(e) => setHeadline('alumniStudents', numOrNull(e.target.value) ?? 0)} />
          </div>
          <div>
            <label className={label}>Total value of their scholarships (US$, 0 hides it)</label>
            <input inputMode="numeric" className={input} value={h.alumniValueUsd} onChange={(e) => setHeadline('alumniValueUsd', numOrNull(e.target.value) ?? 0)} />
          </div>
          <div>
            <label className={label}>Period (e.g. 2024 to 2025)</label>
            <input className={input} value={h.alumniPeriod} onChange={(e) => setHeadline('alumniPeriod', e.target.value)} />
          </div>
        </div>
        <label className="mt-5 flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={h.showCosts} onChange={(e) => setHeadline('showCosts', e.target.checked)} className="h-4 w-4 rounded border-gray-300" />
          Show what each activity cost, and the total programme cost (prizes are always shown)
        </label>
      </section>

      <section>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="font-semibold text-gray-900">Track record</h2>
            <p className="text-sm text-gray-500">Newest first. Only activities marked Shown appear on the page.</p>
          </div>
          <button type="button" onClick={addEntry} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            <Plus className="h-4 w-4" /> Add activity
          </button>
        </div>
        <div className="space-y-2" key={version}>
          {sorted.map(({ e, i }) => (
            <EntryEditor
              key={e.id}
              entry={e}
              onChange={(next) => update({ ...content, entries: content.entries.map((x, j) => (j === i ? next : x)) })}
              onDelete={() => update({ ...content, entries: content.entries.filter((_, j) => j !== i) })}
            />
          ))}
        </div>
      </section>

      <div className="fixed bottom-0 inset-x-0 z-30 border-t border-gray-200 bg-white/95 backdrop-blur">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={async () => {
              if (defaults && (await askConfirm('Replace everything here with the built-in defaults?', { details: 'Nothing changes on the site until you save.', yes: 'Replace', danger: true }))) {
                update(defaults); setVersion((v) => v + 1)
              }
            }}
            className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"
          >
            <RotateCcw className="h-4 w-4" /> Reset to defaults
          </button>
          <div className="flex items-center gap-3">
            {dirty && <span className="text-xs text-brand-600">Unsaved changes</span>}
            <button
              type="button"
              onClick={save}
              disabled={saving || !dirty}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
