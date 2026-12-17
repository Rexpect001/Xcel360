// ISR: served from cache, refreshed at most every 5 minutes (see src/lib/isr.ts)
export const revalidate = 300
import type { Metadata } from 'next'
import Link from 'next/link'
import {
  Users, Award, Trophy, Video, Smartphone, GraduationCap, Landmark, ArrowRight, CalendarDays, Mail, BadgeCheck, FileCheck,
} from 'lucide-react'
import PageHero from '@/components/layout/PageHero'
import prisma from '@/lib/prisma'
import { shortenCacheAfterDbFailure } from '@/lib/isr'
import { DEFAULT_OG_IMAGE } from '@/lib/og'
import { FOUNDATION } from '@/lib/org'
import { getImpactContent } from '@/lib/impact'
import { DEFAULT_IMPACT, type TrackEntry, type TrackKind } from '@/data/track-record'

export const metadata: Metadata = {
  title: 'Our Impact: Programmes, Competitions & Results',
  description: `What Xcel360 and the ${FOUNDATION.name} have done since 2023: mentorship cohorts, research competitions, webinars and a free scholarship platform, with the numbers behind them.`,
  alternates: { canonical: '/impact' },
  openGraph: { title: 'Xcel360 Impact', url: '/impact', images: [DEFAULT_OG_IMAGE] },
}

// Registration tracking on the platform started in 2026; earlier events were run on Zoom and Google Forms.
const TRACKED_SINCE = new Date('2026-01-01')

async function getLiveFigures() {
  try {
    const [content, members, opportunities, certificates, registrations, nextEvent] = await Promise.all([
      getImpactContent(),
      prisma.user.count(),
      prisma.opportunity.count(),
      prisma.certificate.count({ where: { status: 'ISSUED' } }),
      prisma.eventRegistration.count({ where: { event: { published: true, date: { gte: TRACKED_SINCE } } } }),
      prisma.event.findFirst({
        where: { published: true, date: { gte: new Date() } },
        orderBy: { date: 'asc' },
        select: { id: true, title: true, date: true, type: true, _count: { select: { registrations: true } } },
      }),
    ])
    return { content, live: { members, opportunities, certificates, registrations, nextEvent } }
  } catch (error) {
    await shortenCacheAfterDbFailure('impact', error)
    return { content: DEFAULT_IMPACT, live: null }
  }
}

const KIND: Record<TrackKind, { label: string; icon: typeof Users; tint: string }> = {
  cohort: { label: 'Mentorship cohort', icon: GraduationCap, tint: 'bg-brand-50 text-brand-700' },
  competition: { label: 'Competition', icon: Trophy, tint: 'bg-amber-50 text-amber-700' },
  webinar: { label: 'Webinar', icon: Video, tint: 'bg-sky-50 text-sky-700' },
  award: { label: 'Award', icon: Award, tint: 'bg-emerald-50 text-emerald-700' },
  platform: { label: 'Platform', icon: Smartphone, tint: 'bg-violet-50 text-violet-700' },
  support: { label: 'Student support', icon: FileCheck, tint: 'bg-rose-50 text-rose-700' },
}

const PILLARS = [
  {
    icon: GraduationCap,
    title: 'Mentorship cohorts',
    text: 'Small groups coached over three months on choosing scholarships, statements of purpose, CVs, references and interviews.',
  },
  {
    icon: Trophy,
    title: 'Research competitions',
    text: 'Poster and presentation competitions judged by academics, with cash prizes so students are rewarded for original work.',
  },
  {
    icon: Video,
    title: 'Webinars & masterclasses',
    text: 'Free live sessions with scholars who have won the awards they teach, with verifiable certificates for every participant.',
  },
  {
    icon: Smartphone,
    title: 'A free platform',
    text: 'Scholarships, jobs and internships checked by hand, deadline reminders, profile matching and writing tools, on the web and Android.',
  },
]

const fmt = (n: number) => n.toLocaleString('en-NG')
const floorTo = (n: number, step: number) => Math.floor(n / step) * step
const naira = (n: number) => `\u20a6${fmt(n)}+`
// 3,695,000 -> "N3.6m+": rounded down so a figure never overstates
const millions = (n: number) => `\u20a6${(Math.floor(n / 100000) / 10).toFixed(1)}m+`
const monthYear = (iso: string | Date) =>
  new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' })

// The entry's own figures, plus what it cost unless costs are hidden or a build-cost figure already says so.
function figuresFor(e: TrackEntry, showCosts: boolean) {
  const own = e.figures ?? []
  const withCost = showCosts && e.costNaira && !own.some((f) => f.label.toLowerCase().includes('build'))
  return withCost ? [...own, { label: 'Cost', value: naira(e.costNaira!) }] : own
}

function dateRange(e: TrackEntry) {
  if (e.dateText) return e.dateText
  if (!e.endDate) return new Date(e.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' })
  return `${monthYear(e.date)} to ${monthYear(e.endDate)}`
}

export default async function ImpactPage() {
  const { content, live } = await getLiveFigures()
  const h = content.headline
  const entries = content.entries.filter((e) => e.verified).sort((a, b) => a.date.localeCompare(b.date))
  const years = Array.from(new Set(entries.map((e) => e.date.slice(0, 4)))).sort().reverse()
  const firstYear = years[years.length - 1] ?? '2023'

  const totalCost = entries.reduce((s, e) => s + (e.costNaira ?? 0), 0)
  const totalPrizes = entries.reduce((s, e) => s + (e.prizesNaira ?? 0), 0)
  const cohorts = h.cohorts ?? entries.filter((e) => e.kind === 'cohort').length
  // Students coached: the "Participants" figure of every cohort, including one hidden only for missing dates.
  const mentees = content.entries
    .filter((e) => e.kind === 'cohort')
    .reduce((s, e) => s + (parseInt(e.figures?.find((f) => /participant/i.test(f.label))?.value.replace(/\D/g, '') ?? '', 10) || 0), 0)
  // Set by hand in Admin > Impact, or past events plus registrations tracked on the platform, rounded down.
  const eventRegs = h.eventRegistrations ?? floorTo(h.pastEventRegistrations + (live?.registrations ?? 0), 100)

  const stats = [
    { value: `${fmt(eventRegs)}+`, label: 'Event registrations', note: 'across our webinars and events since 2023' },
    h.alumniValueUsd > 0 && {
      value: `$${fmt(h.alumniValueUsd)}+`,
      label: 'In scholarships won',
      note: `by ${h.alumniStudents}+ alumni${h.alumniPeriod ? `, ${h.alumniPeriod}` : ''}`,
    },
    totalPrizes > 0 && { value: naira(totalPrizes), label: 'Prizes and awards', note: 'paid to students' },
    h.showCosts && totalCost > 0 && { value: millions(totalCost), label: 'Programme costs to date', note: 'self-funded by our founder' },
    live && { value: fmt(live.members), label: 'Registered members', note: 'on the platform since Feb 2026' },
    live && { value: `${fmt(floorTo(live.opportunities, 100))}+`, label: 'Opportunities shared', note: 'scholarships, jobs and internships' },
    live && { value: fmt(live.certificates), label: 'Certificates issued', note: 'each one verifiable online' },
    cohorts > 0 && {
      value: String(cohorts),
      label: 'Mentorship cohorts',
      note: mentees > 0 ? `${fmt(mentees)}+ students coached` : 'three months of coaching each',
    },
  ].filter(Boolean) as { value: string; label: string; note: string }[]

  return (
    <div className="min-h-screen bg-white">
      <PageHero
        eyebrow="Our impact"
        title={`Opening doors for African students since ${firstYear}`}
        subtitle={`Xcel360 is an initiative of the ${FOUNDATION.name}. This is what we have run, who took part and what it led to. Every figure on this page comes from our own records.`}
        className="pb-28"
      />

      {/* Headline figures, overlapping the hero */}
      <div className="max-w-6xl mx-auto px-4 -mt-16 relative">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-gray-100 rounded-3xl shadow-xl shadow-brand-900/10 border border-gray-100 overflow-hidden">
          {stats.map((s) => (
            <div key={s.label} className="bg-white p-6 md:p-8">
              <p className="font-display text-3xl md:text-4xl text-brand-900 tracking-tight">{s.value}</p>
              <p className="mt-2 text-sm font-semibold text-gray-900">{s.label}</p>
              <p className="mt-1 text-xs text-gray-500 leading-snug">{s.note}</p>
            </div>
          ))}
        </div>
      </div>

      {/* What we run */}
      <section className="max-w-6xl mx-auto px-4 pt-20">
        <p className="eyebrow mb-3">What we run</p>
        <h2 className="font-display text-3xl text-gray-900 tracking-tight max-w-2xl">
          Four programmes, one aim: no talented student misses an opportunity for lack of information.
        </h2>
        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {PILLARS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-2xl border border-gray-200 p-6 hover:border-brand-200 transition-colors">
              <div className="w-11 h-11 rounded-xl bg-brand-600 flex items-center justify-center mb-4">
                <Icon className="h-5 w-5 text-white" />
              </div>
              <h3 className="font-semibold text-gray-900">{title}</h3>
              <p className="mt-2 text-sm text-gray-600 leading-relaxed">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Timeline */}
      <section className="max-w-4xl mx-auto px-4 pt-24">
        <p className="eyebrow mb-3">Track record</p>
        <h2 className="font-display text-3xl text-gray-900 tracking-tight">What we have done, year by year</h2>

        {years.map((year) => (
          <div key={year} className="mt-12">
            <div className="flex items-center gap-4 mb-6">
              <span className="font-display text-2xl text-brand-700">{year}</span>
              <span className="h-px flex-1 bg-gray-200" />
            </div>
            <ol className="relative border-l-2 border-brand-100 ml-3 space-y-8">
              {entries
                .filter((e) => e.date.startsWith(year))
                .reverse()
                .map((e) => {
                  const k = KIND[e.kind]
                  const Icon = k.icon
                  return (
                    <li key={e.id} className="pl-8 relative">
                      <span className="absolute -left-[13px] top-1 w-6 h-6 rounded-full bg-white border-2 border-brand-500 flex items-center justify-center">
                        <span className="w-2 h-2 rounded-full bg-brand-500" />
                      </span>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${k.tint}`}>
                          <Icon className="h-3 w-3" /> {k.label}
                        </span>
                        <span className="text-gray-500">{dateRange(e)}</span>
                      </div>
                      <h3 className="mt-2 text-lg font-semibold text-gray-900">{e.title}</h3>
                      <p className="mt-1 text-gray-600 leading-relaxed">{e.summary}</p>
                      {e.flyers && e.flyers.length > 0 && (
                        <div className="mt-4 flex gap-3 overflow-x-auto pb-1">
                          {e.flyers.map((url, i) => (
                            <a
                              key={url}
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 overflow-hidden rounded-xl border border-gray-200 bg-gray-50 shadow-sm transition hover:shadow-md"
                              title="Open the full flyer"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={url}
                                alt={`${e.title}: flyer${e.flyers!.length > 1 ? ` ${i + 1}` : ''}`}
                                loading="lazy"
                                className="h-56 sm:h-64 w-auto max-w-[16rem] sm:max-w-[22rem] object-contain"
                              />
                            </a>
                          ))}
                        </div>
                      )}
                      {e.link && (
                        <a
                          href={e.link}
                          {...(e.link.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                          className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800"
                        >
                          {e.link.includes('edifier.') ? 'Visit the competition portal' : 'Learn more'} <ArrowRight className="h-3.5 w-3.5" />
                        </a>
                      )}

                      {figuresFor(e, h.showCosts).length > 0 && (
                        <dl className="mt-4 flex flex-wrap gap-3">
                          {figuresFor(e, h.showCosts).map((f) => (
                            <div key={f.label} className="rounded-xl bg-gray-50 border border-gray-100 px-4 py-2">
                              <dt className="text-[11px] uppercase tracking-wide text-gray-500">{f.label}</dt>
                              <dd className="font-display text-xl text-gray-900">{f.value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}

                      {e.winners && (
                        <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
                          <p className="text-xs font-semibold uppercase tracking-widest text-amber-800 mb-3">Winners</p>
                          <ul className="space-y-3">
                            {e.winners.map((w) => (
                              <li key={w.place} className="flex gap-3">
                                <Trophy className={`h-5 w-5 shrink-0 mt-0.5 ${w.place === 'First' ? 'text-amber-500' : 'text-amber-400/80'}`} />
                                <div className="text-sm">
                                  <p className="font-semibold text-gray-900">
                                    {w.place} place: {w.name} <span className="font-normal text-gray-500">({w.prize})</span>
                                  </p>
                                  <p className="text-gray-600">{w.project}</p>
                                  <p className="text-gray-500 text-xs">{w.institution}</p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </li>
                  )
                })}
            </ol>
          </div>
        ))}
      </section>

      {/* Next event, live from the database */}
      {live?.nextEvent && (
        <section className="max-w-4xl mx-auto px-4 pt-20">
          <Link
            href={`/events/${live.nextEvent.id}`}
            className="group flex flex-col sm:flex-row sm:items-center gap-5 rounded-3xl bg-brand-950 text-white p-8 grain"
          >
            <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center shrink-0">
              <CalendarDays className="h-7 w-7" />
            </div>
            <div className="flex-1">
              <p className="text-xs font-semibold uppercase tracking-widest text-accent-200">Coming up</p>
              <p className="mt-1 text-xl font-semibold">{live.nextEvent.title.trim()}</p>
              <p className="mt-1 text-sm text-brand-100">
                {new Date(live.nextEvent.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' })}
                {live.nextEvent._count.registrations > 0 && ` \u00b7 ${fmt(live.nextEvent._count.registrations)} registered so far`}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-sm font-semibold group-hover:gap-2 transition-all">
              Register <ArrowRight className="h-4 w-4" />
            </span>
          </Link>
        </section>
      )}

      {/* Alumni outcomes - the evidence we are building */}
      <section className="max-w-4xl mx-auto px-4 pt-20">
        <div className="rounded-3xl border-2 border-dashed border-brand-200 p-8 md:p-10 text-center">
          <BadgeCheck className="h-10 w-10 text-brand-600 mx-auto" />
          <h2 className="mt-4 font-display text-2xl text-gray-900">Did Xcel360 help you win?</h2>
          <p className="mt-3 text-gray-600 max-w-xl mx-auto leading-relaxed">
            If you joined a cohort, a webinar or used the platform and went on to win a scholarship, a job or an
            internship, tell us. With your permission, your story helps us bring these programmes to more students.
          </p>
          <Link
            href="/contact?subject=My%20Xcel360%20success%20story"
            className="mt-6 inline-flex items-center gap-2 bg-brand-600 text-white px-6 py-3 rounded-xl font-semibold hover:bg-brand-700 transition-colors"
          >
            Share your story <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* For funders and partners */}
      <section className="max-w-6xl mx-auto px-4 py-24">
        <div className="grid md:grid-cols-5 gap-8 items-center rounded-3xl bg-gradient-to-br from-brand-50 to-white border border-brand-100 p-8 md:p-12">
          <div className="md:col-span-3">
            <div className="flex items-center gap-2 text-brand-700">
              <Landmark className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-widest">{FOUNDATION.name}</span>
            </div>
            <h2 className="mt-3 font-display text-3xl text-gray-900 tracking-tight">Partner with us</h2>
            <p className="mt-3 text-gray-600 leading-relaxed">
              So far, everything on this page{h.showCosts && totalCost > 0 && `, about ${millions(totalCost)} in all,`} has
              been funded by our founder and run by volunteers. With partners we can run
              larger cohorts, raise competition prizes, reach more universities and keep the platform free. We
              welcome funders, universities, companies and scholars who want to mentor or judge.
            </p>
          </div>
          <div className="md:col-span-2 flex flex-col gap-3">
            <a
              href="mailto:hello@thexcel360.com?subject=Partnering%20with%20Xcel360"
              className="inline-flex items-center justify-center gap-2 bg-brand-600 text-white px-6 py-3.5 rounded-xl font-semibold hover:bg-brand-700 transition-colors"
            >
              <Mail className="h-4 w-4" /> hello@thexcel360.com
            </a>
            <Link
              href="/about#foundation"
              className="inline-flex items-center justify-center gap-2 border-2 border-brand-600 text-brand-700 px-6 py-3 rounded-xl font-semibold hover:bg-brand-50 transition-colors"
            >
              About the Foundation
            </Link>
          </div>
        </div>
        <p className="mt-6 text-xs text-gray-400 text-center max-w-2xl mx-auto">
          How we count: members, opportunities, certificates and 2026 registrations are read live from our database.
          The 2026 competition figures come from our judging and payment records. Earlier events, costs, awards and
          alumni results come from our founder&apos;s records. Money figures are lower bounds, rounded down.
        </p>
      </section>
    </div>
  )
}
