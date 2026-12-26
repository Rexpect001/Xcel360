import type { ComponentProps } from 'react'
import Link from 'next/link'
import { Search } from 'lucide-react'
import MatchedList from '@/components/dashboard/MatchedList'
import QuickQuestion from '@/components/dashboard/QuickQuestion'
import LatestNotice, { type Notice } from '@/components/dashboard/LatestNotice'
import DashBand from '@/components/dashboard/DashBand'
import { ClosingSoon, GetStarted, NothingClosing, type DeadlineItem } from '@/components/dashboard/ClosingSoon'
import { cn } from '@/lib/utils'

type Matches = ComponentProps<typeof MatchedList>['items']

export interface DashboardHomeProps {
  firstName: string
  unread: number
  notice: Notice | null
  /** Not yet applied for, closing within 30 days, soonest first. */
  upcoming: DeadlineItem[]
  stages: { saved: number; preparing: number; applied: number; results: number }
  matches: Matches
  matchedCount: number
  completion: number
  question: ComponentProps<typeof QuickQuestion>['question'] | null
  skippedQuestions: string[]
  /** null = unlimited (staff). */
  credits: number | null
  toolCredits: Record<string, number>
  jobs: { items: Matches; open: number; hasPreferences: boolean } | null
}

const TOOLS = [
  { id: 'cv', label: 'CV' },
  { id: 'sop', label: 'Statement of purpose' },
  { id: 'cover-letter', label: 'Cover letter' },
  { id: 'cold-email', label: 'Cold email' },
]

const textLink = 'inline-block py-1.5 text-sm font-bold text-brand-700 hover:underline'
const h2 = 'font-display text-xl font-bold text-ink-900'

/** The student dashboard: what closes soon, application progress, matches, then tools. */
export default function DashboardHome(p: DashboardHomeProps) {
  const stages = [
    { label: 'Saved', value: p.stages.saved, href: '/dashboard/saved' },
    { label: 'Preparing', value: p.stages.preparing, href: '/dashboard/applications' },
    { label: 'Applied', value: p.stages.applied, href: '/dashboard/applications' },
    { label: 'Results', value: p.stages.results, href: '/dashboard/applications' },
  ]
  const started = stages.some((s) => s.value > 0)
  const closing = p.upcoming.length
  const what = p.upcoming.every((u) => u.isScholarship) ? 'scholarship' : 'listing'

  const headline = closing > 0
    ? `${p.firstName}, ${closing} ${what}${closing === 1 ? '' : 's'} on your list close${closing === 1 ? 's' : ''} soon`
    : started && p.matchedCount > 0 ? `${p.firstName}, ${p.matchedCount} scholarships match your profile`
    : started ? `Welcome back, ${p.firstName}`
    : `Welcome, ${p.firstName}. Let’s find your scholarship`
  const sub = closing > 0 ? 'Finish these first, then look at your matches.' : started ? 'Pick one and start your application.' : 'Three quick steps and Xcel360 starts working for you.'

  const costs = Array.from(new Set(TOOLS.map((t) => p.toolCredits[t.id]).filter((n) => n !== undefined)))
  const cost = costs.length === 0 ? '' : costs.length === 1 ? `Each draft costs ${costs[0]} credits.` : `Drafts cost from ${Math.min(...costs)} credits.`

  return (
    <div>
      <DashBand
        top={p.notice && <LatestNotice notice={p.notice} unread={p.unread} />}
        aside={closing > 0 ? <ClosingSoon items={p.upcoming.slice(0, 2)} /> : started ? <NothingClosing /> : (
          <GetStarted steps={[
            { title: 'Complete your profile', text: 'Your course, level and countries', href: '/dashboard/profile', done: p.completion >= 60 },
            { title: 'Save a scholarship', text: 'We remind you before it closes', href: '/opportunities', done: false },
            { title: 'Write your CV with AI', text: 'Ready in minutes', href: '/dashboard/tools/cv', done: false },
          ]} />
        )}
      >
        <h1 className="font-display max-w-[17em] text-[26px] sm:text-[30px] font-bold leading-[1.2] text-ink-900">{headline}</h1>
        <p className="mt-2 text-base text-ink-600">{sub}</p>
        <form action="/opportunities" role="search" className="mt-5 flex max-w-[480px] items-center gap-2 rounded-xl border border-ink-300 bg-white p-1.5 pl-4 focus-within:border-brand-600">
          <Search className="h-[18px] w-[18px] shrink-0 text-ink-400" aria-hidden />
          <label htmlFor="dash-search" className="sr-only">Search scholarships</label>
          <input id="dash-search" name="search" placeholder="Search scholarships" className="min-w-0 flex-1 bg-transparent py-2 text-[15px] placeholder:text-ink-400 focus:outline-none" />
          <button type="submit" className="rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-700">Search</button>
        </form>
      </DashBand>

      <nav aria-label="My applications" className="mb-9 grid grid-cols-4">
        {stages.map((s) => (
          <Link key={s.label} href={s.href} className={cn('group relative pt-7 before:absolute before:inset-x-0 before:top-[7px] before:h-[3px]', s.value > 0 ? 'before:bg-brand-200' : 'before:bg-surface-200')}>
            <span aria-hidden className={cn('absolute left-0.5 top-0.5 h-[13px] w-[13px] rounded-full ring-2 ring-offset-2', s.value > 0 ? 'bg-brand-600 ring-brand-600' : 'bg-white ring-ink-300')} />
            <span className="block sm:inline text-[22px] font-bold leading-tight text-ink-900 tabular-nums">{s.value}</span>
            <span className="sm:ml-2 text-[13px] sm:text-[15px] text-ink-500 group-hover:text-brand-700 group-hover:underline">{s.label}</span>
          </Link>
        ))}
      </nav>

      <section className="mb-9">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className={h2}>{p.matchedCount > 0 ? 'Best matches for you' : 'Open scholarships'}</h2>
          <Link href="/opportunities" className={textLink}>See all</Link>
        </div>
        {p.matches.length === 0
          ? <p className="rounded-2xl border border-surface-200 p-8 text-center text-ink-500">New scholarships are added daily. Check back soon.</p>
          : <MatchedList items={p.matches} initial={6} />}
      </section>

      {p.question && <div className="mb-9"><QuickQuestion question={p.question} skipped={p.skippedQuestions} /></div>}

      <div className={cn('mb-9 grid gap-4', p.completion < 100 && 'lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]')}>
        <section className="rounded-2xl bg-brand-900 p-5 sm:p-6 text-white">
          <h2 className="font-display text-lg font-bold text-white">Write your application with AI</h2>
          <p className="mt-1 text-[15px] text-brand-100">
            {p.credits === null ? 'You have unlimited credits.' : <>{cost} You have {p.credits.toLocaleString('en')}. <Link href="/dashboard/billing" className="text-white underline underline-offset-4">Get more</Link></>}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {TOOLS.map((t) => <Link key={t.id} href={`/dashboard/tools/${t.id}`} className="rounded-lg bg-white/[0.12] px-3.5 py-2.5 text-[15px] font-medium text-white hover:bg-white/20">{t.label}</Link>)}
            <Link href="/dashboard/tools/drafts" className="rounded-lg px-3.5 py-2.5 text-[15px] font-medium text-white underline underline-offset-4">My drafts</Link>
          </div>
        </section>
        {p.completion < 100 && (
          <section className="rounded-2xl bg-surface-50 p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-ink-900">Your profile is {p.completion}% complete</h2>
            <div className="my-3 h-2 rounded-full bg-surface-200" aria-hidden><div className="h-2 rounded-full bg-brand-600" style={{ width: `${p.completion}%` }} /></div>
            <p className="mb-2 text-[15px] text-ink-500">A full profile gives you better matches.</p>
            <Link href="/dashboard/profile" className={textLink}>Finish my profile</Link>
          </section>
        )}
      </div>

      {p.jobs && (
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className={h2}>Jobs for you</h2>
            <Link href="/jobs" className={textLink}>See all</Link>
          </div>
          {p.jobs.items.length > 0 ? (
            <MatchedList items={p.jobs.items} surface="dashboard-jobs" initial={3} />
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-surface-200 p-5">
              <p className="flex-1 text-[15px] text-ink-600">
                {p.jobs.hasPreferences
                  ? 'No open jobs or internships fit yet. We will notify you when one does.'
                  : `${p.jobs.open} jobs and internships are open. Add the work you want to see the ones that fit you.`}
              </p>
              {!p.jobs.hasPreferences && <Link href="/dashboard/profile" className="btn-light !px-4 !py-2.5 shrink-0">Add work preferences</Link>}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
