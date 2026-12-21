export const dynamic = 'force-dynamic'
import { getAuth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import prisma from '@/lib/prisma'
import { liveListings } from '@/lib/mobile/listings'
import Link from 'next/link'
import {
  ArrowRight, Bookmark, SquareKanban, Bell, CalendarClock, PenLine, ScrollText, Mail, Send, Search,
  UserCircle, Sparkles, Headset, Check, Briefcase,
} from 'lucide-react'
import { profileCompleteness, scoreOpportunity } from '@/lib/matching'
import { recommend, prefetchSignals } from '@/lib/recommender/recommend'
import { hasJobPreferences, wantedJobCategories } from '@/lib/job-matching'
import MatchedList from '@/components/dashboard/MatchedList'
import QuickQuestion from '@/components/dashboard/QuickQuestion'
import { nextQuestion } from '@/lib/recommender/questions'
import { deadlineInfo } from '@/lib/opportunity-display'
import DashboardWelcome from '@/components/dashboard/DashboardWelcome'
import PipelineGuide from '@/components/dashboard/PipelineGuide'
import LatestNotice from '@/components/dashboard/LatestNotice'
import { pageCredits } from '@/lib/credits-page'
import { creditDisplay } from '@/lib/credit-settings'
import { cn } from '@/lib/utils'

async function getDashboardData(userId: string) {
  const now = new Date()
  const in30 = new Date(now.getTime() + 30 * 864e5)
  const [profile, savedCount, applicationCount, unreadNotifications, latestNotice, openOpportunities, upcoming] = await Promise.all([
    prisma.profile.findUnique({ where: { userId } }),
    prisma.savedOpportunity.count({ where: { userId } }),
    prisma.application.count({ where: { userId } }),
    prisma.notification.count({ where: { userId, read: false } }),
    prisma.notification.findFirst({
      where: { userId, read: false },
      orderBy: { createdAt: 'desc' },
      select: { id: true, title: true, message: true, link: true },
    }),
    // Every live scholarship is a candidate; the recommender picks the best 12 (shared 2-minute cache)
    liveListings('SCHOLARSHIP'),
    prisma.savedOpportunity.findMany({
      where: { userId, opportunity: { deadline: { gte: now, lte: in30 } } },
      orderBy: { opportunity: { deadline: 'asc' } },
      take: 6,
      select: { opportunity: { select: { id: true, title: true, hostOrg: true, deadline: true, category: true } } },
    }),
  ])
  return { profile, savedCount, applicationCount, unreadNotifications, latestNotice, openOpportunities, upcoming }
}

const WELCOME_EVERY_DAYS = 30

/** First dashboard visit, then once every 30 days. Never blocks the page if the lookup fails. */
async function welcomeState(userId: string): Promise<{ show: boolean; returning: boolean }> {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { welcomeSeenAt: true } })
    const seen = user?.welcomeSeenAt
    if (!seen) return { show: true, returning: false }
    return { show: Date.now() - seen.getTime() > WELCOME_EVERY_DAYS * 864e5, returning: true }
  } catch {
    return { show: false, returning: true }
  }
}

const MATCHES_SHOWN = 12
const JOBS_SHOWN = 6

const toCardProps = <T extends { id: string; title: string; category: string; programLevel: string[]; field: string; country: string; hostOrg: string; company: string | null; fundingType: string; deadline: Date | null; eligibility: string; featured: boolean; createdAt: Date; applicationLink: string; score: number; reasons: string[] }>(
  { id, title, category, programLevel, field, country, hostOrg, company, fundingType, deadline, eligibility, featured, createdAt, applicationLink, score, reasons }: T,
) => ({ id, title, category, programLevel, field, country, hostOrg, company, fundingType, deadline, eligibility, featured, createdAt, applicationLink, score, reasons })

const TOOLS = [
  { href: '/dashboard/tools/cv', label: 'CV Builder', icon: PenLine, hint: 'Academic or job CV, from your own evidence' },
  { href: '/dashboard/tools/sop', label: 'SOP Generator', icon: ScrollText, hint: 'Statement of purpose, drafted with you' },
  { href: '/dashboard/tools/cover-letter', label: 'Cover Letter', icon: Mail, hint: 'Tailored to each opportunity' },
  { href: '/dashboard/tools/cold-email', label: 'Cold Email', icon: Send, hint: 'Reach supervisors and professors' },
]

export default async function DashboardPage() {
  const session = await getAuth()
  if (!session) redirect('/signin')

  // The student's history (views, saves, applications) loads alongside the page data and is
  // shared by both rankings below, instead of being fetched twice, one after the other.
  const signals = prefetchSignals(session.user.id)
  signals.catch(() => {}) // recommend() falls back to profile ranking if this fails
  const [{ profile, savedCount, applicationCount, unreadNotifications, latestNotice, openOpportunities, upcoming }, credits, welcome] =
    await Promise.all([getDashboardData(session.user.id), pageCredits(session), welcomeState(session.user.id)])

  const completion = profileCompleteness(profile)
  const matchedCount = openOpportunities.filter((o) => scoreOpportunity(o, profile).score >= 50).length

  // Scholarships and jobs are ranked at the same time. Jobs use the job scorer (role, skills, location, experience).
  const jobCategories = wantedJobCategories(profile)
  const jobPrefs = hasJobPreferences(profile)
  const rankJobs = async () => {
    const jobCandidates = (await Promise.all(jobCategories.map((c) => liveListings(c)))).flat()
    const jobs = jobPrefs && jobCandidates.length
      ? (await recommend({ userId: session.user.id, profile, candidates: jobCandidates, surface: 'jobs', kind: 'job', limit: JOBS_SHOWN, signals })).items.map(toCardProps)
      : []
    return { jobCandidates, jobs }
  }
  const [{ items: ranked }, { jobCandidates, jobs }] = await Promise.all([
    recommend({ userId: session.user.id, profile, candidates: openOpportunities, surface: 'dashboard', limit: MATCHES_SHOWN, signals }),
    rankJobs(),
  ])
  const display = ranked.map(toCardProps)
  const question = nextQuestion(profile)
  const firstName = session.user.name?.split(' ')[0] ?? 'there'
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const nextDeadline = upcoming[0] ? deadlineInfo(upcoming[0].opportunity.deadline) : null

  const stats = [
    { label: 'Saved', value: savedCount, href: '/dashboard/saved', Icon: Bookmark, chip: 'bg-brand-50 text-brand-700 ring-brand-100' },
    { label: 'In tracker', value: applicationCount, href: '/dashboard/applications', Icon: SquareKanban, chip: 'bg-violet-50 text-violet-700 ring-violet-100' },
    { label: 'Closing in 30 days', value: upcoming.length, href: '/dashboard/deadlines', Icon: CalendarClock, chip: 'bg-amber-50 text-amber-700 ring-amber-100' },
    { label: 'Unread alerts', value: unreadNotifications, href: '/dashboard/notifications', Icon: Bell, chip: 'bg-emerald-50 text-emerald-700 ring-emerald-100' },
  ]

  return (
    <div>
      <DashboardWelcome firstName={firstName} show={welcome.show} returning={welcome.returning} />

      {/* Header */}
      <header className="mb-4 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div>
          <p className="eyebrow mb-1">{greeting}</p>
          <h1 className="font-display text-2xl sm:text-3xl text-ink-900">Welcome back, {firstName}</h1>
        </div>
        <form action="/opportunities" className="flex items-center gap-2 w-full lg:w-[380px] bg-white ring-1 ring-surface-200 rounded-full pl-4 pr-1.5 py-1.5 shadow-soft">
          <Search className="h-4 w-4 text-ink-300 shrink-0" />
          <label htmlFor="dash-search" className="sr-only">Search scholarships</label>
          <input id="dash-search" name="search" placeholder="Search scholarships…" className="flex-1 min-w-0 py-1.5 text-sm bg-transparent focus:outline-none" />
          <button type="submit" className="rounded-full bg-brand-600 text-white text-xs font-semibold px-4 py-2 hover:bg-brand-700">Search</button>
        </form>
      </header>

      {latestNotice && <LatestNotice notice={latestNotice} unread={unreadNotifications} />}

      {/* Hero banner - profile and match summary at a glance */}
      <section className="relative overflow-hidden mb-3 rounded-3xl bg-gradient-to-br from-brand-800 via-brand-700 to-brand-600 text-white p-4 sm:p-5 shadow-accent">
        <div aria-hidden className="absolute -right-16 -top-24 h-72 w-72 rounded-full bg-accent-400/25 blur-3xl" />
        <div className="relative flex flex-col lg:flex-row lg:items-center gap-6">
          <div className="flex items-center gap-5 flex-1 min-w-0">
            <ProgressRing value={completion} />
            <div className="min-w-0">
              <h2 className="font-display text-2xl sm:text-[1.75rem] text-white">
                {matchedCount > 0
                  ? `${matchedCount} scholarship${matchedCount === 1 ? '' : 's'} match your profile`
                  : 'Let us find your best-fit scholarships'}
              </h2>
              <p className="text-sm text-brand-100 mt-1">
                {completion < 100
                  ? `Your profile is ${completion}% complete. Add your level, field and target countries for sharper matches.`
                  : 'Your profile is complete. Matches are ranked by fit, then by deadline.'}
              </p>
              {completion < 100 && (
                <Link href="/dashboard/profile" className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-brand-700 hover:bg-accent-50">
                  <UserCircle className="h-4 w-4" /> Finish profile
                </Link>
              )}
            </div>
          </div>
          <dl className="flex gap-8 lg:gap-0 lg:divide-x lg:divide-white/20 shrink-0">
            <div className="lg:px-6">
              <dt className="text-xs text-brand-100">Next deadline</dt>
              <dd className="font-display text-2xl font-bold mt-1">{nextDeadline ? nextDeadline.date : 'None soon'}</dd>
            </div>
            <div className="lg:pl-6">
              <dt className="text-xs text-brand-100">Profile</dt>
              <dd className="font-display text-2xl font-bold mt-1">{completion}%</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Stats */}
      <nav aria-label="Your activity" className="dash-panel mb-6 grid grid-cols-2 lg:grid-cols-4 divide-surface-100 lg:divide-x [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-surface-100 lg:[&>*:nth-child(-n+2)]:border-b-0">
        {stats.map(({ label, value, href, Icon, chip }) => (
          <Link key={label} href={href} className="group flex items-center gap-3 px-4 py-3 hover:bg-surface-50 transition-colors first:rounded-tl-3xl lg:first:rounded-l-3xl last:rounded-br-3xl lg:last:rounded-r-3xl">
            <span className={cn('h-10 w-10 shrink-0 rounded-full ring-1 flex items-center justify-center', chip)}>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="min-w-0">
              <span className="block font-display text-xl font-semibold leading-none text-ink-900 tabular-nums">{value}</span>
              <span className="block text-xs font-semibold text-ink-600 mt-1 truncate">{label}</span>
            </span>
            <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-ink-300 group-hover:text-brand-700 transition-colors" />
          </Link>
        ))}
      </nav>

      {question && <QuickQuestion question={question} skipped={profile?.skippedQuestions ?? []} />}

      {savedCount === 0 && applicationCount === 0 && <PipelineGuide compact className="mb-6" />}

      <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-8 items-start">
        {/* Matches */}
        <section>
          <div className="flex items-end justify-between mb-3">
            <div>
              <h2 className="font-display text-2xl text-ink-900">{matchedCount > 0 ? 'Matched for you' : 'Open scholarships'}</h2>
              <p className="text-sm text-ink-600 mt-1">
                {display.length > 0 ? `Your top ${display.length}, picked from your profile and what you open and save. Tap the thumbs-down on any that don't fit.` : 'Ranked by your profile, then by deadline.'}
              </p>
            </div>
            <Link href="/opportunities" className="rounded-full bg-white ring-1 ring-surface-200 px-4 py-2 text-sm font-semibold text-ink-700 hover:text-ink-900 hover:ring-ink-200 inline-flex items-center gap-1">
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          {display.length === 0 ? (
            <div className="dash-panel p-10 text-center text-ink-500">New opportunities are added daily. Check back soon.</div>
          ) : (
            <MatchedList items={display} />
          )}

          {jobCategories.length > 0 && (jobCandidates.length > 0 || jobPrefs) && (
            <div className="mt-10">
              <div className="flex items-end justify-between mb-3 gap-3">
                <div>
                  <h2 className="font-display text-2xl text-ink-900 flex items-center gap-2">
                    <Briefcase className="h-5 w-5 text-brand-700" /> Jobs for you
                  </h2>
                  <p className="text-sm text-ink-600 mt-1">
                    {jobPrefs ? 'Matched to the roles, skills and places in your profile.' : 'Tell us the work you want and we will match jobs and internships to you.'}
                  </p>
                </div>
                <Link href="/jobs" className="rounded-full bg-white ring-1 ring-surface-200 px-4 py-2 text-sm font-semibold text-ink-700 hover:text-ink-900 hover:ring-ink-200 inline-flex items-center gap-1 shrink-0">
                  All jobs <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              {!jobPrefs ? (
                <div className="dash-panel p-6 flex flex-col sm:flex-row sm:items-center gap-4">
                  <p className="flex-1 text-sm text-ink-700">
                    {jobCandidates.length} job{jobCandidates.length === 1 ? '' : 's'} and internship{jobCandidates.length === 1 ? '' : 's'} are open now. Add the roles and skills you want to see the ones that fit you first.
                  </p>
                  <Link href="/dashboard/profile" className="btn-primary shrink-0">
                    <Briefcase className="h-4 w-4" /> Add work preferences
                  </Link>
                </div>
              ) : jobs.length === 0 ? (
                <div className="dash-panel p-6 text-sm text-ink-600">No open jobs or internships yet. New ones that fit your profile will show here, and we will notify you.</div>
              ) : (
                <MatchedList items={jobs} surface="dashboard-jobs" />
              )}
            </div>
          )}
        </section>

        {/* Side column - sticky on wide screens so the AI tools stay in reach while scrolling matches */}
        <aside className="space-y-5 xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:overflow-y-auto xl:pb-2 [scrollbar-width:thin]">
          <section className="dash-dark p-5">
            <div className="flex items-center gap-3">
              <span className="h-9 w-9 rounded-full bg-white/10 ring-1 ring-white/15 flex items-center justify-center">
                <Sparkles className="h-4 w-4 text-accent-200" />
              </span>
              <div className="flex-1">
                <h2 className="font-bold text-white text-base">AI writing tools</h2>
                <p className="text-xs text-ink-200">Drafts in minutes, in your own words</p>
              </div>
            </div>
            <Link href="/dashboard/billing" className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 px-3 py-2.5 hover:bg-white/[0.12] transition-colors">
              <span className="text-sm text-white">
                {credits === null ? (
                  <span className="font-semibold">Unlimited credits</span>
                ) : (
                  <span className="font-semibold tabular-nums">{credits} credits</span>
                )}
              </span>
              <span className="text-xs font-semibold text-accent-200 shrink-0">{credits !== null && credits < (await creditDisplay()).minToolCredits ? 'Top up' : 'Top up or invite'}</span>
            </Link>
            <ul className="mt-4 space-y-1">
              {TOOLS.map(({ href, label, icon: Icon, hint }) => (
                <li key={href}>
                  <Link href={href} className="group flex items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-white/[0.07] transition-colors">
                    <Icon className="h-4 w-4 text-accent-200 shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-white">{label}</span>
                      <span className="block text-xs text-ink-200 truncate">{hint}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-ink-400 group-hover:text-white transition-colors" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="dash-panel overflow-hidden">
            <div className="px-5 pt-5 pb-3 flex items-center justify-between">
              <h2 className="font-bold text-ink-900 text-lg">Coming up</h2>
              <Link href="/dashboard/deadlines" className="rounded-full bg-surface-50 px-3 py-1 text-xs font-semibold text-ink-700 hover:text-ink-900">All deadlines</Link>
            </div>
            {upcoming.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-ink-500">
                Nothing you saved closes in the next 30 days. Save scholarships to see their deadlines here.
              </p>
            ) : (
              <ul className="px-2 pb-2">
                {upcoming.map(({ opportunity: o }) => {
                  const dl = deadlineInfo(o.deadline)
                  const urgent = dl.days !== null && dl.days <= 7
                  return (
                    <li key={o.id}>
                      <Link href={`/opportunities/${o.id}`} className="flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-surface-50">
                        <span className={cn('w-11 shrink-0 text-center rounded-xl py-1 ring-1', urgent ? 'bg-red-50 ring-red-100' : 'bg-amber-50 ring-amber-100')}>
                          <span className={cn('block text-[10px] font-bold uppercase', urgent ? 'text-red-600' : 'text-amber-700')}>{dl.date.split(' ')[1]}</span>
                          <span className="block font-display text-lg leading-none text-ink-900">{dl.date.split(' ')[0]}</span>
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-ink-900 truncate">{o.title}</span>
                          <span className={cn('block text-xs font-semibold', dl.tone)}>{dl.label}</span>
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <Link href="/dashboard/services/advisor" className="group flex items-center gap-4 rounded-3xl bg-accent-100 ring-1 ring-accent-200 p-5 hover:bg-accent-200/70 transition-colors">
            <span className="h-11 w-11 rounded-2xl bg-white flex items-center justify-center text-brand-600 shrink-0">
              <Headset className="h-5 w-5" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block font-bold text-ink-900">Stuck on an application?</span>
              <span className="block text-sm text-ink-600">Book a session with an Xcel360 advisor.</span>
            </span>
            <ArrowRight className="h-4 w-4 text-brand-700 group-hover:translate-x-0.5 transition-transform" />
          </Link>
        </aside>
      </div>
    </div>
  )
}

/** Circular progress for profile completeness, drawn on the blue banner. */
function ProgressRing({ value }: { value: number }) {
  const r = 26
  const c = 2 * Math.PI * r
  return (
    <div className="relative h-16 w-16 shrink-0" role="img" aria-label={`Profile ${value}% complete`}>
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="6" />
        <circle
          cx="32" cy="32" r={r} fill="none" stroke="#ffffff" strokeWidth="6" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">
        {value >= 100 ? <Check className="h-6 w-6 text-white" /> : <span className="text-sm font-bold">{value}%</span>}
      </span>
    </div>
  )
}
