'use client'
import { useCallback, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import QRCode from 'qrcode'
import toast from 'react-hot-toast'
import { ArrowLeft, Copy, Download, ExternalLink, Mail, Trash2 } from 'lucide-react'
import { askConfirm } from '@/components/ui/AskDialog'
import XcelLoader from '@/components/ui/XcelLoader'
import { AGAIN, HELPED, RATING_WORDS, eventDay, feedbackPath, withoutFeedbackKeys } from '@/lib/event-feedback'

interface Feedback {
  id: string; name: string | null; rating: number; helped: string[]; comment: string | null; improve: string | null
  again: string | null; topic: string | null; mayShare: boolean; featured: boolean; createdAt: string
  registration: { email: string } | null
}
interface Data {
  event: { id: string; title: string; date: string; published: boolean; _count: { registrations: number } }
  feedback: Feedback[]; site: string; email: { subject: string; html: string }
}

const panel = 'rounded-2xl border border-surface-200 bg-white p-5 sm:p-6'

function Bars({ rows, total }: { rows: [string, number][]; total: number }) {
  const max = Math.max(1, ...rows.map(([, n]) => n))
  return (
    <dl className="mt-3">
      {rows.map(([label, n]) => (
        <div key={label} title={`${label}: ${n} of ${total}`} className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-3 py-1.5 text-[15px] sm:grid-cols-[10rem_1fr_2.5rem]">
          <dt className="leading-tight text-ink-700">{label}</dt>
          <dd className="contents">
            <span className="h-3.5"><span className="block h-full rounded-r bg-brand-600" style={{ width: `${(n / max) * 100}%` }} /></span>
            <span className="text-right font-semibold tabular-nums text-ink-900">{n}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}

export default function EventFeedbackPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [steps, setSteps] = useState(true)
  const [qr, setQr] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/events/${id}/feedback`)
      const d = await res.json()
      if (!res.ok) throw new Error(d.error)
      setData(d); setError('')
    } catch (e) {
      setError((e as Error).message || 'The feedback could not be loaded.')
    }
  }, [id])
  useEffect(() => { load() }, [load])

  const link = data ? `${data.site}${feedbackPath(id)}${steps ? '' : '?view=page'}` : ''
  useEffect(() => {
    if (link) QRCode.toDataURL(link, { width: 640, margin: 2, color: { dark: '#0e2643' } }).then(setQr).catch(() => setQr(''))
  }, [link])

  const change = async (method: 'PATCH' | 'DELETE', body: object, ok: string) => {
    const res = await fetch(`/api/admin/events/${id}/feedback`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    if (res?.ok) toast.success(ok)
    else toast.error((await res?.json().catch(() => null))?.error ?? 'That did not work. Please try again.')
    load()
  }

  const prepareEmail = async () => {
    setSaving(true)
    const res = await fetch(`/api/admin/events/${id}/feedback`, { method: 'POST' }).catch(() => null)
    const d = await res?.json().catch(() => null)
    setSaving(false)
    if (!res?.ok) return toast.error(d?.error ?? 'The draft was not saved. Please try again.')
    toast.success(d.existing ? 'This draft is already in your Drafts' : 'Saved to Drafts. Nothing has been sent')
    router.push('/admin/email?tab=drafts')
  }

  const back = (
    <Link href="/admin/events" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800">
      <ArrowLeft className="h-4 w-4" /> Events
    </Link>
  )
  if (error) {
    return <div>{back}<div className={`${panel} mt-4`}><p className="text-ink-700">{error}</p><button onClick={load} className="btn-light mt-4">Try again</button></div></div>
  }
  if (!data) return <XcelLoader />

  const { event, feedback, email } = data
  const total = feedback.length
  const average = total ? (feedback.reduce((s, f) => s + f.rating, 0) / total).toFixed(1) : null
  const asked = feedback.filter((f) => f.again)
  const written = feedback.filter((f) => f.comment || f.improve || f.topic)

  return (
    <div className="space-y-5">
      <div>
        {back}
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-3xl text-ink-900">Feedback</h1>
            <p className="mt-1 break-words text-ink-600">{event.title}, {eventDay(event.date)}</p>
          </div>
          {total > 0 && <a href={`/api/admin/events/${id}/feedback?format=csv`} className="btn-light !px-4 !py-2.5"><Download className="h-4 w-4" /> Download for Excel</a>}
        </div>
      </div>

      {!event.published && <p className="rounded-xl bg-brand-50 px-4 py-3 text-brand-900">This event is a draft, so its feedback page will not open for anyone until you publish it.</p>}

      {total === 0 ? (
        <div className={panel}>
          <h2 className="text-lg text-ink-900">No feedback yet</h2>
          <p className="mt-1 text-ink-600">Share the link below, or send the email to the people who registered.</p>
        </div>
      ) : (
        <>
          <dl className="flex flex-wrap gap-x-12 gap-y-5 rounded-2xl bg-brand-50 px-6 py-5">
            {[
              [`${average} out of 5`, 'average rating'],
              [String(total), event._count.registrations ? `${total === 1 ? 'answer' : 'answers'}, ${event._count.registrations} registered` : 'answers'],
              ...(asked.length ? [[`${Math.round((asked.filter((f) => f.again === 'yes').length / asked.length) * 100)}%`, 'would come again']] : []),
            ].map(([n, label]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-[15px] text-ink-600">{label}</dt>
                <dd className="text-3xl font-bold tabular-nums text-ink-900">{n}</dd>
              </div>
            ))}
          </dl>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className={panel}>
              <h2 className="text-lg text-ink-900">Ratings</h2>
              <Bars total={total} rows={[5, 4, 3, 2, 1].map((n) => [`${n} ${RATING_WORDS[n]}`, feedback.filter((f) => f.rating === n).length])} />
            </section>
            <section className={panel}>
              <h2 className="text-lg text-ink-900">What helped most</h2>
              <Bars total={total} rows={HELPED.map((h): [string, number] => [h, feedback.filter((f) => f.helped.includes(h)).length]).sort((a, b) => b[1] - a[1])} />
            </section>
          </div>
          <section className={panel}>
            <h2 className="text-lg text-ink-900">In their own words</h2>
            <p className="mt-1 text-[15px] text-ink-600">Only comments people agreed to share can go on the event page. Their first name is shown with it.</p>
            {written.length === 0 && <p className="mt-4 text-ink-600">Nobody has written a comment yet.</p>}
            <ul className="mt-3 divide-y divide-surface-200">
              {written.map((f) => (
                <li key={f.id} className="flex flex-col gap-3 py-5 last:pb-0 sm:flex-row sm:justify-between sm:gap-6">
                  <div className="min-w-0 space-y-2 break-words">
                    {f.comment && <p className="max-w-prose whitespace-pre-line text-ink-900">{f.comment}</p>}
                    {f.improve && <p className="max-w-prose whitespace-pre-line text-ink-700"><b className="font-semibold text-ink-900">Do better:</b> {f.improve}</p>}
                    {f.topic && <p className="text-ink-700"><b className="font-semibold text-ink-900">Next topic:</b> {f.topic}</p>}
                    <p className="text-sm text-ink-500">
                      {f.name ?? 'No name given'}{f.registration ? ` (${f.registration.email})` : ''}, rated {f.rating}
                      {f.again ? `, would come again: ${AGAIN.find((a) => a.value === f.again)?.label.toLowerCase()}` : ''}, {eventDay(f.createdAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-start gap-2">
                    {f.comment && (f.mayShare ? (
                      <button onClick={() => change('PATCH', { feedbackId: f.id, featured: !f.featured }, f.featured ? 'Taken off the event page' : 'Now on the event page')}
                        className="btn-light !px-4 !py-2">{f.featured ? 'Take off event page' : 'Show on event page'}</button>
                    ) : <span className="py-2 text-sm text-ink-500">Private</span>)}
                    <button aria-label={`Delete feedback from ${f.name ?? 'someone without a name'}`} title="Delete"
                      onClick={async () => { if (await askConfirm('Delete this feedback?', { details: 'It will be removed from the results too.', yes: 'Delete', danger: true })) change('DELETE', { feedbackId: f.id }, 'Feedback deleted') }}
                      className="rounded-lg p-2.5 text-ink-400 hover:bg-danger-50 hover:text-danger-700"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className={panel}>
          <h2 className="text-lg text-ink-900">Share the page</h2>
          <p className="mt-1 text-[15px] text-ink-600">Post the link on WhatsApp, or show the code on screen at the end of the event.</p>
          <fieldset className="mt-4">
            <legend className="text-sm font-semibold text-ink-900">How the questions appear</legend>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
              {[[true, 'One at a time'], [false, 'All on one page']].map(([v, label]) => (
                <label key={String(label)} className="flex items-center gap-2 text-[15px] text-ink-700">
                  <input type="radio" name="look" checked={steps === v} onChange={() => setSteps(v as boolean)} className="h-4 w-4 accent-brand-600" /> {label}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="mt-4 break-all rounded-xl bg-surface-50 px-4 py-3 text-[15px] text-ink-900">{link}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => navigator.clipboard.writeText(link).then(() => toast.success('Link copied'), () => toast.error('Could not copy. Select the link and copy it.'))} className="btn-primary !px-4 !py-2.5"><Copy className="h-4 w-4" /> Copy link</button>
            <a href={link} target="_blank" rel="noreferrer" className="btn-light !px-4 !py-2.5"><ExternalLink className="h-4 w-4" /> Open</a>
            {qr && <a href={qr} download="feedback-qr-code.png" className="btn-light !px-4 !py-2.5"><Download className="h-4 w-4" /> QR code</a>}
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr && <img src={qr} alt="QR code that opens the feedback page" width={160} height={160} className="mt-4 rounded-xl border border-surface-200" />}
        </section>

        <section className={panel}>
          <h2 className="text-lg text-ink-900">Ask by email</h2>
          <p className="mt-1 text-[15px] text-ink-600">Goes to everyone who registered. Each person gets their own link, so they do not type their details.</p>
          <p className="mt-4 text-[15px] text-ink-700"><b className="font-semibold text-ink-900">Subject:</b> {email.subject}</p>
          <iframe title="Email preview" sandbox="" className="mt-3 h-[440px] w-full rounded-xl border border-surface-200 bg-white"
            srcDoc={withoutFeedbackKeys(email.html).replace(/\[First Name\]/g, 'Ada')} />
          <button onClick={prepareEmail} disabled={saving} className="btn-primary mt-4 !px-4 !py-2.5"><Mail className="h-4 w-4" /> {saving ? 'Saving...' : 'Save as a draft email'}</button>
          <p className="mt-2 text-sm text-ink-500">This does not send anything. You review and send it from Email, Drafts.</p>
        </section>
      </div>
    </div>
  )
}
