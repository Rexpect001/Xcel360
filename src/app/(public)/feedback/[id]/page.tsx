import Link from 'next/link'
import { notFound } from 'next/navigation'
import prisma from '@/lib/prisma'
import { registrationForKey } from '@/lib/event-feedback-key'
import { eventDay, publicName } from '@/lib/event-feedback'
import FeedbackForm from './FeedbackForm'

// Each link can belong to one person, so this page is never cached or listed in search
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Event feedback', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function FeedbackPage(props: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ k?: string; r?: string; view?: string }>
}) {
  const [{ id }, { k, r, view }] = await Promise.all([props.params, props.searchParams])
  const event = await prisma.event.findUnique({ where: { id, published: true }, select: { id: true, title: true, date: true } })
  if (!event) notFound()

  const person = await registrationForKey(k, id)
  const answered = person ? (await prisma.eventFeedback.count({ where: { registrationId: person.id } })) > 0 : false
  const open = event.date <= new Date()
  const rating = Number(r)

  return (
    <div className="min-h-screen bg-surface-50 pb-14">
      <header className="bg-brand-950 px-5 pt-28 pb-24 text-white">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-balance break-words text-3xl font-bold sm:text-4xl">How was the event?</h1>
          <p className="mt-3 text-accent-200">
            <span className="block break-words font-semibold text-white">{event.title}</span>
            {eventDay(event.date)}. {open ? 'A few short questions, about a minute.' : ''}
          </p>
        </div>
      </header>
      <div className="mx-auto -mt-14 max-w-2xl px-3 sm:px-5">
        <div className="rounded-2xl border border-surface-200 bg-white px-5 pb-7 pt-2 sm:px-8">
          {open ? (
            <FeedbackForm
              eventId={event.id}
              personKey={person ? k! : null}
              firstName={person ? publicName(person.fullName) : null}
              answered={answered}
              startRating={Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : 0}
              steps={view !== 'page'}
            />
          ) : (
            <div className="py-10 text-center">
              <h2 className="text-2xl text-ink-900">Feedback opens when the event starts</h2>
              <p className="mx-auto mt-2 max-w-md text-ink-600">Please come back to this page after the event.</p>
              <Link href={`/events/${event.id}`} className="btn-primary mt-6">See the event</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
