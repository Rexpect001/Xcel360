// ISR: rendered on first visit, then served from cache for up to 5 minutes (see src/lib/isr.ts)
export const revalidate = 300
// Nothing is prerendered at build (no database there); each page is rendered
// on its first visit and then cached like the listing pages.
export function generateStaticParams() {
  return []
}
import { DEFAULT_OG_IMAGE } from '@/lib/og'
import prisma from '@/lib/prisma'
import { notFound } from 'next/navigation'
import { Calendar, Clock, User, Video, MapPin, ArrowLeft, ArrowDown, Users, Sparkles } from 'lucide-react'
import Link from 'next/link'
import RegisterForm from './RegisterForm'
import GoogleAd from '@/components/ads/GoogleAd'
import CountdownTimer from '@/components/events/CountdownTimer'
import JsonLd from '@/components/seo/JsonLd'
import { breadcrumbLd } from '@/lib/seo/structured-data'
import { feedbackPath, publicName } from '@/lib/event-feedback'

const BASE = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'

export async function generateMetadata(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const event = await prisma.event.findUnique({ where: { id: params.id } })
  if (!event) return { title: 'Event Not Found' }
  const imageUrl = event.coverImage?.includes('/api/og') ? null : event.coverImage
  const description = event.description
    ? event.description.slice(0, 155).trim()
    : `Join the ${event.type}  -  ${event.title} hosted by Xcel360.`
  return {
    title: event.title,
    description,
    alternates: { canonical: `/events/${event.id}` },
    openGraph: {
      title: event.title, description, url: `${BASE}/events/${event.id}`, type: 'article',
      // Use the stored static cover if one exists; skip the auto-generated OG
      // renderer otherwise rather than hitting it on every social unfurl.
      images: imageUrl ? [{ url: imageUrl, width: 1200, height: 630, alt: event.title }] : [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: event.title,
      description,
      images: [imageUrl ?? DEFAULT_OG_IMAGE.url],
    },
  }
}

const TYPE_GRAD: Record<string, string> = {
  Webinar: 'from-brand-950 via-brand-900 to-brand-600',
  Workshop: 'from-brand-950 via-brand-800 to-brand-500',
  'Q&A': 'from-brand-950 via-brand-900 to-brand-600',
  'Info Session': 'from-brand-900 via-brand-800 to-brand-500',
  Zoom: 'from-brand-950 via-brand-900 to-brand-600',
}

export default async function EventDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = prisma as any

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const event = await (prisma as any).event.findUnique({ where: { id: params.id, published: true } })
  if (!event) notFound()

  const questions = await db.eventQuestion.findMany({
    where: { eventId: params.id },
    orderBy: { sortOrder: 'asc' },
  })

  const isPast = new Date(event.date) < new Date()
  const said: { id: string; name: string | null; comment: string }[] = isPast
    ? await db.eventFeedback.findMany({
        where: { eventId: params.id, featured: true, mayShare: true, comment: { not: null } },
        orderBy: { createdAt: 'desc' }, take: 6, select: { id: true, name: true, comment: true },
      })
    : []
  const heroGrad = TYPE_GRAD[event.type] ?? 'from-brand-950 via-brand-900 to-brand-700'

  const eventDate = new Date(event.date)
  // Format in West Africa Time so the date/time match the audience's locale
  // regardless of the hosting platform's server timezone.
  const dateStr = eventDate.toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos',
  })
  const timeStr = eventDate.toLocaleTimeString('en-GB', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos',
  }) + ' WAT'

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    description: event.description ?? `${event.type} hosted by Xcel360`,
    startDate: event.date.toISOString(),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode:
      event.type === 'In-person'
        ? 'https://schema.org/OfflineEventAttendanceMode'
        : 'https://schema.org/OnlineEventAttendanceMode',
    organizer: { '@type': 'Organization', name: event.host ?? 'Xcel360', url: BASE },
    url: `${BASE}/events/${event.id}`,
  }

  return (
    <>
      <JsonLd data={[jsonLd, breadcrumbLd([{ name: 'Events', path: '/events' }, { name: event.title, path: `/events/${event.id}` }])]} />
      <div className="min-h-screen bg-gray-50">

        {/* Hero: compact, so the event details and the form come into view fast */}
        <div className={`grain relative bg-gradient-to-br ${heroGrad} pt-24 pb-10 px-4 overflow-hidden`}>
          <div className="absolute -top-24 -right-16 w-80 h-80 bg-emerald-400/10 rounded-full blur-3xl" />

          <div className="max-w-5xl mx-auto relative">
            <Link href="/events" className="inline-flex items-center gap-1.5 text-white/70 hover:text-white text-sm mb-5 transition-colors">
              <ArrowLeft className="h-4 w-4" /> All events
            </Link>

            <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
              <div>
                {isPast ? (
                  <span className="inline-block text-xs font-semibold text-gray-300 bg-black/20 px-3 py-1 rounded-full mb-4">Past event</span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-950 bg-emerald-400 px-3 py-1 rounded-full mb-4">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-950 animate-pulse" />
                    Registration open
                  </span>
                )}

                <h1 className="text-3xl md:text-4xl lg:text-[2.75rem] font-bold text-white leading-[1.1] tracking-tight max-w-2xl">
                  {event.title}
                </h1>

                {/* Event details in one slim line */}
                <ul className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/85">
                  <li className="flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-emerald-300" /> {dateStr}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-emerald-300" /> {timeStr}
                  </li>
                  <li className="flex items-center gap-1.5">
                    {event.type === 'In-person' || event.type === 'Workshop'
                      ? <MapPin className="h-4 w-4 text-emerald-300" />
                      : <Video className="h-4 w-4 text-emerald-300" />}
                    {event.type}
                  </li>
                  {event.host && (
                    <li className="flex items-center gap-1.5">
                      <User className="h-4 w-4 text-emerald-300" /> Hosted by {event.host}
                    </li>
                  )}
                </ul>
              </div>

              {/* Countdown + jump to the form */}
              {!isPast && (
                <div className="rounded-2xl bg-black/20 ring-1 ring-white/10 p-4 lg:min-w-[260px]">
                  <p className="text-emerald-300 text-[11px] font-bold uppercase tracking-widest mb-2.5">Starts in</p>
                  <CountdownTimer targetDate={event.date} tone="green" />
                  <a
                    href="#register"
                    className="mt-4 flex items-center justify-center gap-1.5 w-full rounded-xl bg-emerald-400 hover:bg-emerald-300 text-emerald-950 text-sm font-bold py-2.5 transition-colors"
                  >
                    Register now <ArrowDown className="h-4 w-4" />
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">

          {/* Flyer image */}
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {(event as any).coverImage && (
            <div className="rounded-2xl overflow-hidden shadow-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={(event as any).coverImage}
                alt={`${event.title} flyer`}
                className="w-full object-cover max-h-96"
              />
            </div>
          )}

          {/* About card */}
          {event.description && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8">
              <div className="flex items-center gap-2 mb-4">
                <Sparkles className="h-5 w-5 text-brand-600" />
                <h2 className="text-lg font-bold text-gray-900">About this Event</h2>
              </div>
              <p className="text-gray-600 leading-relaxed whitespace-pre-line">{event.description}</p>
            </div>
          )}

          <GoogleAd placement="detail-inline" />

          {/* Registration */}
          {isPast ? (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="h-1.5 bg-gradient-to-r from-gray-300 to-gray-400" />
              <div className="p-10 text-center">
                <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Calendar className="h-8 w-8 text-gray-300" />
                </div>
                <h3 className="text-xl font-bold text-gray-700 mb-2">This event has ended</h3>
                <p className="text-sm text-gray-400 mb-8">Registration is now closed. If you were there, tell us how it went. It takes about a minute.</p>
                <Link href={feedbackPath(event.id)} className="btn-primary mb-3">Give feedback</Link>
                <br />
                <a
                  href="https://whatsapp.com/channel/0029Vb6QBzT2v1IyBT8SYn30"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-green-500 text-white px-6 py-3 rounded-xl text-sm font-semibold hover:bg-green-600 transition-colors"
                >
                  <Users className="h-4 w-4" /> Join WhatsApp for future events
                </a>
              </div>
            </div>
          ) : (
            <div id="register" className="scroll-mt-24 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="h-1.5 bg-gradient-to-r from-emerald-400 to-brand-600" />
              <div className="p-8">
                {/* Form header */}
                <div className="flex items-center gap-3 mb-6 pb-6 border-b border-gray-100">
                  <div className="w-12 h-12 rounded-2xl bg-brand-50 flex items-center justify-center flex-shrink-0">
                    <Users className="h-6 w-6 text-brand-700" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-gray-900">Secure your spot</h2>
                    <p className="text-sm text-gray-500">Free registration · Takes less than a minute</p>
                  </div>
                </div>
                <RegisterForm eventId={event.id} eventTitle={event.title} questions={questions} />
              </div>
            </div>
          )}

          {said.length > 0 && (
            <section aria-labelledby="said" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8">
              <h2 id="said" className="text-xl font-bold text-gray-900">What people said</h2>
              <ul className="mt-2 divide-y divide-gray-100">
                {said.map((f) => (
                  <li key={f.id} className="py-5 last:pb-0">
                    <blockquote className="text-ink-700 whitespace-pre-line break-words">{f.comment}</blockquote>
                    <p className="mt-2 text-sm font-semibold text-ink-900">{publicName(f.name)}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

        </div>
      </div>
    </>
  )
}
