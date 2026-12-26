export const dynamic = 'force-dynamic'
import { getAuth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import prisma from '@/lib/prisma'
import { liveListings } from '@/lib/mobile/listings'
import { profileCompleteness, scoreOpportunity } from '@/lib/matching'
import { recommend, prefetchSignals } from '@/lib/recommender/recommend'
import { hasJobPreferences, wantedJobCategories } from '@/lib/job-matching'
import { nextQuestion } from '@/lib/recommender/questions'
import { categoryMeta, deadlineInfo } from '@/lib/opportunity-display'
import DashboardWelcome from '@/components/dashboard/DashboardWelcome'
import DashboardHome from '@/components/dashboard/DashboardHome'
import type { DeadlineItem } from '@/components/dashboard/ClosingSoon'
import { pageCredits } from '@/lib/credits-page'
import { creditDisplay } from '@/lib/credit-settings'

const listing = { select: { id: true, title: true, deadline: true, category: true } } as const

async function getDashboardData(userId: string) {
  const [profile, saved, applications, unreadNotifications, latestNotice, openOpportunities] = await Promise.all([
    prisma.profile.findUnique({ where: { userId } }),
    prisma.savedOpportunity.findMany({ where: { userId }, select: { opportunity: listing } }),
    prisma.application.findMany({
      where: { userId },
      select: { id: true, status: true, opportunity: listing, checklist: { select: { completed: true } } },
    }),
    prisma.notification.count({ where: { userId, read: false } }),
    prisma.notification.findFirst({
      where: { userId, read: false },
      orderBy: { createdAt: 'desc' },
      select: { id: true, title: true, message: true, link: true },
    }),
    // Every live scholarship is a candidate; the recommender picks the best 12 (shared 2-minute cache)
    liveListings('SCHOLARSHIP'),
  ])
  return { profile, saved, applications, unreadNotifications, latestNotice, openOpportunities }
}

type Data = Awaited<ReturnType<typeof getDashboardData>>

/** Saved or tracked listings closing within 30 days that the student has not applied for, soonest first. */
function upcomingDeadlines({ saved, applications }: Pick<Data, 'saved' | 'applications'>): DeadlineItem[] {
  const tracked = new Map(applications.map((a) => [a.opportunity.id, a]))
  const all = new Map([...saved, ...applications].map(({ opportunity }) => [opportunity.id, opportunity]))
  return Array.from(all.values())
    .flatMap((o) => {
      const app = tracked.get(o.id)
      const { days, date, closed } = deadlineInfo(o.deadline)
      if (days === null || closed || days > 30) return []
      if (app && app.status !== 'INTERESTED' && app.status !== 'PREPARING') return []
      return [{
        opportunityId: o.id, title: o.title, href: categoryMeta(o.category).href(o.id), isScholarship: o.category === 'SCHOLARSHIP', days, date,
        applicationId: app?.id ?? null,
        docsDone: app?.checklist.filter((c) => c.completed).length ?? 0,
        docsTotal: app?.checklist.length ?? 0,
      }]
    })
    .sort((a, b) => a.days - b.days)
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

export default async function DashboardPage() {
  const session = await getAuth()
  if (!session) redirect('/signin')

  // The student's history (views, saves, applications) loads alongside the page data and is
  // shared by both rankings below, instead of being fetched twice, one after the other.
  const signals = prefetchSignals(session.user.id)
  signals.catch(() => {}) // recommend() falls back to profile ranking if this fails
  const [{ profile, saved, applications, unreadNotifications, latestNotice, openOpportunities }, credits, welcome, costs] =
    await Promise.all([getDashboardData(session.user.id), pageCredits(session), welcomeState(session.user.id), creditDisplay()])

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
  const firstName = session.user.name?.split(' ')[0] ?? 'there'
  const count = (...statuses: string[]) => applications.filter((a) => statuses.includes(a.status)).length

  return (
    <>
      <DashboardWelcome firstName={firstName} show={welcome.show} returning={welcome.returning} />
      <DashboardHome
        firstName={firstName}
        unread={unreadNotifications}
        notice={latestNotice}
        upcoming={upcomingDeadlines({ saved, applications })}
        stages={{ saved: saved.length, preparing: count('INTERESTED', 'PREPARING'), applied: count('SUBMITTED', 'INTERVIEW'), results: count('RESULT') }}
        matches={ranked.map(toCardProps)}
        matchedCount={matchedCount}
        completion={completion}
        question={nextQuestion(profile)}
        skippedQuestions={profile?.skippedQuestions ?? []}
        credits={credits}
        toolCredits={costs.toolCredits}
        jobs={jobCategories.length > 0 && (jobCandidates.length > 0 || jobPrefs) ? { items: jobs, open: jobCandidates.length, hasPreferences: jobPrefs } : null}
      />
    </>
  )
}
