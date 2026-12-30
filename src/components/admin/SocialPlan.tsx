'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'react-hot-toast'
import { CalendarClock, Check, ChevronDown, RefreshCw } from 'lucide-react'
import DashBand from '@/components/dashboard/DashBand'
import { askConfirm } from '@/components/ui/AskDialog'
import XcelLoader from '@/components/ui/XcelLoader'
import { cn } from '@/lib/utils'
import type { SocialToday } from '@/lib/social/day' // type only: the module itself uses the database
import type { BufferState } from '@/lib/social/schedule' // type only

type Channel = 'whatsapp' | 'instagram' | 'x' | 'linkedin'
type Post = Omit<SocialToday['posts'][number], 'deadline' | 'postedAt' | 'scheduledFor' | 'updatedAt' | 'createdAt'> & { deadline: string | null; postedAt: string | null; scheduledFor: string | null; updatedAt: string }
type Today = Omit<SocialToday, 'posts'> & { posts: Post[] }

const CHANNELS: { key: Channel; label: string }[] = [
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'instagram', label: 'Facebook / Instagram / TikTok' },
  { key: 'x', label: 'X' },
  { key: 'linkedin', label: 'LinkedIn' },
]
const TIMES = ['8:00 am', '10:00 am', '12:00 pm', '1:00 pm', '3:00 pm', '5:00 pm', '6:00 pm', '8:00 pm'] // by slot; same as HOURS in schedule.ts
const POLL_MS = 4000

const btn = 'inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-4 text-sm font-bold transition-colors disabled:opacity-60'
const solid = cn(btn, 'bg-brand-600 text-white hover:bg-brand-800')
const outline = cn(btn, 'border border-brand-300 bg-white text-brand-700 hover:bg-brand-50')

const longDate = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const clock = (d: string) => new Date(d).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })
const lagosClock = (d: string) => new Date(d).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' })
const NETWORK: Record<Post['buffer'][number]['service'], string> = { instagram: 'Instagram', facebook: 'Facebook', twitter: 'X', linkedin: 'LinkedIn', tiktok: 'TikTok', threads: 'Threads' }
const waiting = (p: Post) => p.buffer.some((s) => s.status === 'scheduled')
/** "Schedule all" leaves out posts whose deadline nobody has checked; staff send those one at a time. */
const canSchedule = (p: Post) => !p.postedAt && !p.scheduledFor && p.live

async function bufferCall(body: Record<string, unknown>) {
  const res = await fetch('/api/admin/social/buffer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  const d = await res?.json().catch(() => null)
  return { ok: !!res?.ok, error: (d?.error as string) ?? 'Could not reach Xcel360. Check your connection.', data: d }
}
const closes = (p: Post) => (p.deadline ? `Closes ${longDate(p.deadline)}` : 'Open now')
const PATHS: Record<string, string> = { JOB: 'jobs', INTERNSHIP: 'internships' }
const isJob = (p: Post) => p.kind !== 'SCHOLARSHIP'
const pictureUrl = (p: Post) => `/api/admin/social/${p.id}/picture?v=${p.opportunityId}`
/** X counts a link as 23 characters. */
const xLength = (t: string) => Array.from(t.replace(/https?:\/\/\S+/g, 'x'.repeat(23))).length

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    toast.error('Could not copy. Select the text and copy it.')
    return false
  }
}

function roundUp(posts: Post[]) {
  return `*${posts.length} ${posts.some(isJob) ? 'opportunities' : 'scholarships'} to plan for now*\n\n` +
    posts.map((p, i) => `*${i + 1}. ${p.headline}*\n${p.kicker}. ${closes(p)}\nhttps://thexcel360.com/${PATHS[p.kind] ?? 'opportunities'}/${p.opportunityId}`).join('\n\n') +
    '\n\nRead the full requirements on each official page before you apply.\nMore opportunities: https://thexcel360.com'
}

/** Social Manager: today's posts on a timeline, each written and ready to share. */
export default function SocialPlan() {
  const [data, setData] = useState<Today | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [buffer, setBuffer] = useState<BufferState | null>(null)
  const [scheduling, setScheduling] = useState(false)
  const started = useRef(false)

  const show = useCallback((d: Today) => {
    setData(d)
    setFailed(false)
    setOpen((cur) => (cur !== null ? cur : d.posts.find((p) => !p.postedAt)?.id ?? null))
  }, [])

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/social', { cache: 'no-store' })
      if (!res.ok) throw new Error()
      show(await res.json())
    } catch {
      setFailed(true)
    }
  }, [show])

  const start = useCallback(async () => {
    setData((d) => d && { ...d, status: 'WRITING' })
    await fetch('/api/admin/social', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start' }) }).catch(() => null)
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    fetch('/api/admin/social/buffer', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then(setBuffer).catch(() => {})
  }, [])

  const schedule = useCallback(async (ids: string[]) => {
    setScheduling(true)
    const r = await bufferCall({ action: 'schedule', ids })
    setScheduling(false)
    if (r.data?.today) show(r.data.today)
    if (!r.ok) toast.error(r.error)
    else if (r.data.failed) toast.error('Some channels did not take the post. Open it to see why.')
    else toast.success('Scheduled in Buffer')
  }, [show])

  // First visit of the day before the morning run: write the posts now
  useEffect(() => {
    if (data?.status !== 'NONE' || started.current) return
    started.current = true
    start()
  }, [data?.status, start])

  useEffect(() => {
    if (data?.status !== 'WRITING' && data?.status !== 'NONE') return
    const t = setInterval(load, POLL_MS)
    return () => clearInterval(t)
  }, [data?.status, load])

  const change = useCallback((id: string, patch: Partial<Post>) =>
    setData((d) => d && { ...d, posts: d.posts.map((p) => (p.id === id ? { ...p, ...patch } : p)) }), [])

  if (!data) {
    if (!failed) return <XcelLoader label="Opening today's posts" />
    return <Notice title="Today's posts could not be loaded" text="Check your connection, then try again." action="Try again" onAction={() => { setFailed(false); load() }} />
  }

  const { posts, status, toCheck } = data
  const done = posts.filter((p) => p.postedAt).length
  const chosen = buffer?.channels.filter((c) => c.chosen) ?? []
  const toSchedule = posts.filter((p) => canSchedule(p) && p.confirmed)
  const today = new Date(`${data.day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

  return (
    <div>
      <DashBand>
        <h1 className="font-display text-2xl font-bold text-ink-900 sm:text-3xl">Today’s posting plan</h1>
        <p className="mt-1.5 text-ink-700">
          {today}. {status === 'READY' ? `${posts.length} new ${posts.length === 1 ? 'post is' : 'posts are'} ready to share. New ones arrive tomorrow morning.` : 'New posts are chosen and written every morning.'}
        </p>
        {status === 'READY' && (
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
            <div className="flex items-center gap-3 font-bold text-ink-900" role="status">
              <span className="h-2 w-40 overflow-hidden rounded-full bg-brand-200 sm:w-60" aria-hidden="true">
                <span className="block h-full bg-brand-600 transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(done / posts.length) * 100}%` }} />
              </span>
              {done} of {posts.length} posted
            </div>
            {chosen.length > 0 && toSchedule.length > 0 && (
              <button type="button" className={solid} disabled={scheduling} onClick={async () => {
                const unchecked = posts.filter((p) => canSchedule(p) && !p.confirmed).length
                const ok = await askConfirm(`Schedule ${toSchedule.length} ${toSchedule.length === 1 ? 'post' : 'posts'} in Buffer?`, {
                  details: `They will be published on ${chosen.map((c) => `${c.label} (${c.name})`).join(', ')} at their planned times. Posts whose time has passed go out from 10 minutes from now, an hour apart.${unchecked ? `\n\n${unchecked} left out because we could not check the deadline. Open ${unchecked === 1 ? 'it' : 'them'} to schedule by hand.` : ''}`,
                  yes: 'Schedule',
                })
                if (ok) schedule(toSchedule.map((p) => p.id))
              }}>
                {scheduling ? 'Scheduling' : `Schedule ${toSchedule.length === posts.length ? 'all ' : ''}${toSchedule.length} in Buffer`}
              </button>
            )}
            {posts.length > 1 && (
              <button type="button" className={outline} onClick={async () => { if (await copyText(roundUp(posts))) toast.success('Round-up copied. Paste it in WhatsApp.') }}>
                Copy all {posts.length} as one message
              </button>
            )}
          </div>
        )}
      </DashBand>

      {buffer && <BufferPanel state={buffer} onChange={setBuffer} />}

      {(status === 'WRITING' || status === 'NONE') && (
        <div className="py-6 text-center">
          <XcelLoader label="Choosing and writing today's posts" />
          <p className="font-bold text-ink-900">Choosing and writing today’s posts</p>
          <p className="mx-auto mt-1 max-w-md text-ink-600">We are checking each official page first, so this can take 2 to 3 minutes. You can leave and come back.</p>
        </div>
      )}
      {status === 'FAILED' && (
        <Notice title="Today’s posts are not ready" text="Something stopped them from being written. Trying again usually fixes it." action="Write today’s posts" onAction={start} />
      )}

      {status === 'READY' && (
        <ol>
          {posts.map((p, i) => (
            <li key={p.id} className="relative pb-5 pl-8 md:pl-[132px]">
              {i < posts.length - 1 && <span aria-hidden="true" className="absolute -bottom-6 left-[7px] top-6 w-0.5 bg-brand-200 md:left-[107px]" />}
              <span aria-hidden="true" className={cn('absolute left-0 top-1 h-4 w-4 rounded-full border-[3px] md:left-[100px] md:top-6', p.postedAt ? 'border-emerald-700 bg-emerald-700' : 'border-brand-600 bg-white')} />
              <p className="mb-2 font-bold leading-6 text-ink-900 md:absolute md:left-0 md:top-5 md:mb-0 md:w-[86px] md:text-right">{p.scheduledFor ? lagosClock(p.scheduledFor) : TIMES[p.slot] ?? ''}</p>
              <PlanItem
                post={p}
                open={open === p.id}
                onToggle={() => setOpen(open === p.id ? '' : p.id)}
                onChange={(patch) => change(p.id, patch)}
                onPosted={() => setOpen(posts.find((x) => !x.postedAt && x.id !== p.id)?.id ?? '')}
                onSwapped={show}
                channels={chosen.length}
                scheduling={scheduling}
                onSchedule={() => schedule([p.id])}
              />
            </li>
          ))}
        </ol>
      )}

      {toCheck.length > 0 && (
        <section className="mt-8 rounded-2xl border border-surface-200 bg-surface-50 p-5">
          <h2 className="font-display text-lg font-bold text-ink-900">Listings that need a check</h2>
          <p className="mt-0.5 text-sm text-ink-600">We left these out of your posts because something did not match.</p>
          <ul className="mt-3 divide-y divide-surface-200">
            {toCheck.map((s) => (
              <li key={s.id} className="py-3">
                <Link href={`/opportunities/${s.id}`} target="_blank" className="font-bold text-brand-700 hover:underline">{s.title}</Link>
                <p className="text-sm text-ink-700">{s.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/** Where posts go. Staff choose, because one Buffer account can hold the channels of several brands. */
function BufferPanel({ state, onChange }: { state: BufferState; onChange: (s: BufferState) => void }) {
  const [editing, setEditing] = useState(false)
  const [ids, setIds] = useState<string[]>([])
  const [auto, setAuto] = useState(true)
  const [saving, setSaving] = useState(false)
  const chosen = state.channels.filter((c) => c.chosen)
  const box = 'mb-6 rounded-2xl border border-surface-200 bg-white p-4 text-ink-700 sm:p-5'

  if (!state.connected) return <p className={box}><b className="text-ink-900">Buffer is not connected.</b> Add the Buffer API key to the website settings to schedule posts from here.</p>
  if (state.error) return <p className={box} role="alert"><b className="text-ink-900">Buffer needs attention.</b> {state.error}</p>
  if (!state.channels.length) return <p className={box}><b className="text-ink-900">No channels in Buffer yet.</b> Connect Facebook, X, TikTok, Instagram, LinkedIn or Threads in Buffer, then reload this page.</p>

  if (chosen.length && !editing) return (
    <div className={cn(box, 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1')}>
      <p>
        <b className="text-ink-900">Automatic posting is {state.auto ? 'on' : 'off'}.</b> {state.auto ? 'New posts go every day to' : 'Posts you schedule go to'} {chosen.map((c) => `${c.label} (${c.name})${c.ready ? '' : ', needs reconnecting'}`).join(', ')}.
      </p>
      <button type="button" className="min-h-[40px] text-sm font-bold text-brand-700 hover:underline" onClick={() => { setIds(chosen.map((c) => c.id)); setAuto(state.auto); setEditing(true) }}>Change</button>
    </div>
  )

  const save = async () => {
    setSaving(true)
    const r = await bufferCall({ action: 'settings', ids, auto })
    setSaving(false)
    if (!r.ok) { toast.error(r.error); return }
    onChange(r.data)
    setEditing(false)
    if (auto && !state.auto) toast.success('Automatic posting starts with tomorrow’s posts. Schedule today’s with the button.')
  }
  return (
    <fieldset className={box}>
      <legend className="sr-only">Buffer channels</legend>
      <p className="font-bold text-ink-900">Choose the channels for Xcel360 posts</p>
      <p className="text-sm">Only the ones you tick will get posts.</p>
      <div className="my-2">
        {state.channels.map((c) => (
          <label key={c.id} className="flex min-h-[44px] cursor-pointer items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={ids.includes(c.id)} onChange={(e) => setIds(e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id))} />
            <span><b className="text-ink-900">{c.label}</b> {c.name}{!c.ready && <span className="text-red-700"> (reconnect it in Buffer)</span>}</span>
          </label>
        ))}
      </div>
      <label className="mb-4 flex cursor-pointer items-start gap-3 border-t border-surface-200 pt-4">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
        <span><b className="text-ink-900">Post automatically every day</b><span className="block text-sm">Scholarships go out at 8 am, 10 am, 1 pm, 3 pm, 6 pm and 8 pm Lagos time, and jobs at 12 pm and 5 pm, without anyone pressing a button. A post whose deadline we could not check waits for you.</span></span>
      </label>
      <button type="button" className={solid} onClick={save} disabled={saving || !ids.length}>{saving ? 'Saving' : 'Save'}</button>
      {editing && <button type="button" className={cn(outline, 'ml-2')} onClick={() => setEditing(false)}>Cancel</button>}
    </fieldset>
  )
}

function Notice({ title, text, action, onAction }: { title: string; text: string; action: string; onAction: () => void }) {
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <h2 className="font-display text-xl font-bold text-ink-900">{title}</h2>
      <p className="mb-5 mt-1 text-ink-600">{text}</p>
      <button type="button" className={solid} onClick={onAction}>{action}</button>
    </div>
  )
}

interface ItemProps {
  post: Post
  open: boolean
  onToggle: () => void
  onChange: (patch: Partial<Post>) => void
  onPosted: () => void
  onSwapped: (d: Today) => void
  channels: number
  scheduling: boolean
  onSchedule: () => Promise<void>
}

function PlanItem({ post, open, onToggle, onChange, onPosted, onSwapped, channels, scheduling, onSchedule }: ItemProps) {
  const [channel, setChannel] = useState<Channel>('whatsapp')
  const [saving, setSaving] = useState<'' | 'saving' | 'saved' | 'failed'>('')
  const [swapping, setSwapping] = useState(false)
  const [picture, setPicture] = useState<File | null>(null)
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; body: Record<string, string> } | null>(null)
  const text = post[channel]
  const src = pictureUrl(post)

  const patch = useCallback(async (body: Record<string, unknown>) => {
    const res = await fetch('/api/admin/social', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: post.id, ...body }), keepalive: true }).catch(() => null)
    return res?.ok ? res.json() : null
  }, [post.id])

  const saveNow = useCallback(async () => {
    const p = pending.current
    if (!p) return
    clearTimeout(p.timer)
    pending.current = null
    setSaving((await patch(p.body)) ? 'saved' : 'failed')
  }, [patch])

  // Leaving the page or closing the post must not lose the last edit
  useEffect(() => () => { void saveNow() }, [saveNow])

  const edit = (value: string) => {
    onChange({ [channel]: value })
    if (pending.current) clearTimeout(pending.current.timer)
    const body = { ...pending.current?.body, [channel]: value }
    if (!value.trim()) delete (body as Record<string, string>)[channel] // an emptied box is not saved
    setSaving(value.trim() ? 'saving' : '')
    pending.current = Object.keys(body).length ? { body, timer: setTimeout(saveNow, 900) } : null
  }

  // Phones can share the picture and text together. The picture is loaded first,
  // because the share sheet only opens straight after a tap.
  useEffect(() => {
    setPicture(null)
    if (!open || typeof navigator.canShare !== 'function' || !window.matchMedia('(pointer: coarse)').matches) return
    let on = true
    fetch(src).then((r) => (r.ok ? r.blob() : null)).then((b) => {
      if (!b || !on) return
      const f = new File([b], 'xcel360-post.png', { type: 'image/png' })
      if (navigator.canShare({ files: [f] })) setPicture(f)
    }).catch(() => {})
    return () => { on = false }
  }, [open, src])

  const shareWithPicture = async () => {
    if (!picture) return
    void navigator.clipboard?.writeText(text).catch(() => {}) // some apps keep the picture and drop the text
    try {
      await navigator.share({ files: [picture], text })
      toast('If the text is missing, paste it. It is already copied.')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error('Sharing did not open. Save the picture instead.')
    }
  }

  const share = async () => {
    const q = encodeURIComponent(text)
    if (channel === 'whatsapp') window.open(`https://wa.me/?text=${q}`, '_blank', 'noopener')
    else if (channel === 'x') window.open(`https://x.com/intent/post?text=${q}`, '_blank', 'noopener')
    else {
      const copied = await copyText(text)
      if (channel === 'linkedin') window.open(`https://www.linkedin.com/feed/?shareActive=true&text=${q}`, '_blank', 'noopener')
      if (copied) toast.success(channel === 'linkedin' ? 'Text copied. Paste it in LinkedIn if the box is empty.' : 'Text copied. Save the picture, then paste the text in the app.')
    }
  }

  const togglePosted = async () => {
    const posted = !post.postedAt
    await saveNow()
    const r = await patch({ posted })
    if (!r) { toast.error('Could not save. Try again.'); return }
    onChange(r)
    if (posted) onPosted()
  }

  const swap = async () => {
    setSwapping(true)
    if (pending.current) { clearTimeout(pending.current.timer); pending.current = null }
    try {
      const res = await fetch('/api/admin/social', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'swap', id: post.id }) })
      const d = await res.json().catch(() => null)
      if (!res.ok) throw new Error(d?.error)
      onSwapped(d)
      setSaving('')
      toast.success('New post ready')
    } catch (e) {
      toast.error((e as Error).message || 'Could not find another one. Try again.')
    } finally {
      setSwapping(false)
    }
  }

  const [cancelling, setCancelling] = useState(false)
  const cancel = async () => {
    if (!(await askConfirm('Cancel this scheduled post?', { details: 'It will be removed from Buffer. You can edit it and schedule it again.', yes: 'Cancel the post', no: 'Keep it' }))) return
    setCancelling(true)
    const r = await bufferCall({ action: 'cancel', id: post.id })
    setCancelling(false)
    if (r.data?.today) onSwapped(r.data.today)
    if (r.ok) toast.success('Removed from Buffer')
    else toast.error(r.error)
  }
  const locked = !!post.scheduledFor && channel !== 'whatsapp' // Buffer has its own copy of these texts
  const missed = post.buffer.some((s) => !s.postId)

  const count = channel === 'x' ? xLength(text) : 0
  const panel = `post-${post.id}`

  return (
    <article className="overflow-hidden rounded-2xl border border-surface-200 bg-white">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panel} className="flex w-full items-center gap-3.5 px-4 py-3 text-left hover:bg-surface-50">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" width={52} height={52} className="h-[52px] w-[52px] shrink-0 rounded-[10px] border border-surface-200" />
        <span className="min-w-0 flex-1">
          <span className="block font-bold leading-snug text-ink-900">{post.headline}</span>
          <span className="block text-sm text-ink-600">{post.kicker}. {closes(post)}</span>
          {!post.postedAt && waiting(post) && post.scheduledFor && <span className="mt-0.5 flex items-center gap-1 text-sm font-bold text-brand-700"><CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />Scheduled for {lagosClock(post.scheduledFor)}</span>}
          {post.postedAt && <span className="mt-0.5 flex items-center gap-1 text-sm font-bold text-emerald-700"><Check className="h-4 w-4 shrink-0" aria-hidden="true" />Posted by {post.postedBy} at {clock(post.postedAt)}</span>}
        </span>
        <ChevronDown aria-hidden="true" className={cn('h-5 w-5 shrink-0 text-ink-500 transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
      </button>

      {open && (
        <div id={panel} className="grid gap-5 border-t border-surface-200 bg-surface-50 p-4 sm:p-5 lg:grid-cols-[230px_minmax(0,1fr)]">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`Post picture: ${post.kicker}, ${post.headline}`} width={1080} height={1080} className="h-auto w-full max-w-[320px] rounded-[14px] border border-surface-200" />
            <p className={cn('mt-3 text-sm font-medium', post.confirmed ? 'text-emerald-700' : 'text-red-700')}>
              {post.confirmed ? (isJob(post) ? 'Open vacancy seen on the official page' : 'Deadline checked on the official page') : 'We could not check the deadline. Look at the official page before you post.'}
            </p>
            {!post.live && <p className="mt-1 text-sm font-bold text-red-700">This listing is no longer open. Swap it for another.</p>}
            <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-block py-1.5 text-sm font-bold text-brand-700 hover:underline">Open the official page</a>
          </div>

          <div className="min-w-0">
            <div role="group" aria-label="Choose where to post" className="mb-2 flex flex-wrap gap-1">
              {CHANNELS.map((c) => (
                <button key={c.key} type="button" aria-pressed={channel === c.key} onClick={() => setChannel(c.key)}
                  className={cn('min-h-[40px] rounded-lg px-3 text-sm', channel === c.key ? 'bg-brand-100 font-bold text-brand-800' : 'font-medium text-ink-700 hover:bg-white')}>
                  {c.label}
                </button>
              ))}
            </div>
            <textarea
              aria-label="Post text" value={text} maxLength={5000} disabled={swapping || scheduling} readOnly={locked}
              onChange={(e) => edit(e.target.value)} onBlur={saveNow}
              rows={channel === 'x' ? 9 : 15}
              className="block w-full resize-y rounded-xl border border-surface-300 bg-white px-4 py-3 text-[15px] leading-relaxed text-ink-900 read-only:bg-surface-50 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            />
            {locked && !post.postedAt && <p className="mt-1 text-sm text-ink-600">This text is already in Buffer. Cancel the scheduled post to change it.</p>}
            <div className="mt-1 flex min-h-[20px] justify-between gap-3 text-sm text-ink-600">
              <span role="status">{saving === 'saving' ? 'Saving' : saving === 'saved' ? 'Changes saved' : saving === 'failed' ? <span className="font-bold text-red-700">Your changes were not saved. Edit again to retry.</span> : ''}</span>
              {channel === 'x' && <span className={cn(count > 280 && 'font-bold text-red-700')}>{count} of 280 characters</span>}
            </div>

            {post.buffer.length > 0 && (
              <ul className="my-2 rounded-xl border border-surface-200 bg-white px-4 py-2 text-sm">
                {post.buffer.map((s) => (
                  <li key={s.channelId} className="py-1">
                    <b className="text-ink-900">{NETWORK[s.service]}</b> {s.name}: {s.status === 'sent' ? <span className="font-bold text-emerald-700">published</span> : s.error ? <span className="font-bold text-red-700">{s.error}</span> : 'scheduled'}
                  </li>
                ))}
              </ul>
            )}
            {channels > 0 && !post.postedAt && (
              <div className="mb-2 mt-2 flex flex-wrap gap-2">
                {post.live && (!post.scheduledFor || missed) && (
                  <button type="button" className={solid} disabled={swapping || scheduling || cancelling} onClick={async () => { await saveNow(); await onSchedule() }}>
                    {scheduling ? 'Scheduling' : missed ? 'Try Buffer again' : 'Schedule in Buffer'}
                  </button>
                )}
                {post.scheduledFor && <button type="button" className={outline} disabled={scheduling || cancelling} onClick={cancel}>{cancelling ? 'Cancelling' : 'Cancel scheduled post'}</button>}
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-2 [&>*]:flex-[1_1_44%] sm:[&>*]:flex-none">
              {picture && <button type="button" className={solid} onClick={shareWithPicture} disabled={swapping}>Share with picture</button>}
              <button type="button" className={picture || channels > 0 ? outline : solid} onClick={share} disabled={swapping}>
                {channel === 'instagram' ? 'Copy text' : `Share on ${CHANNELS.find((c) => c.key === channel)!.label}`}
              </button>
              {channel !== 'instagram' && <button type="button" className={outline} disabled={swapping} onClick={async () => { if (await copyText(text)) toast.success('Text copied') }}>Copy text</button>}
              <a className={outline} href={src} download={`xcel360-${post.day}-${post.slot + 1}.png`}>Save picture</a>
              {!waiting(post) && <button type="button" className={post.postedAt ? cn(btn, 'bg-emerald-50 text-emerald-800') : outline} onClick={togglePosted} disabled={swapping} aria-pressed={!!post.postedAt}>
                {post.postedAt ? 'Posted' : 'Mark as posted'}
              </button>}
            </div>
            {!post.postedAt && !post.scheduledFor && (
              <button type="button" onClick={swap} disabled={swapping || scheduling} className="mt-3 inline-flex min-h-[40px] items-center gap-2 text-sm font-bold text-brand-700 hover:underline disabled:no-underline disabled:opacity-70">
                <RefreshCw className={cn('h-4 w-4', swapping && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
                {swapping ? `Finding another ${isJob(post) ? 'job' : 'scholarship'}. This takes about a minute.` : `Swap for another ${isJob(post) ? 'job' : 'scholarship'}`}
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  )
}
