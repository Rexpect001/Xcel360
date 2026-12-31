export const dynamic = 'force-dynamic'
import { redirect } from 'next/navigation'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { isAdminRole, ROLE_ACCESS, type UserRole } from '@/lib/permissions'
import { PLAY_TEST_CHANNEL } from '@/lib/monetization'
import { listingCheckWhere } from '@/lib/listing-checks'
import { socialProblem } from '@/lib/social/schedule'
import AdminHome from '@/components/admin/AdminHome'

const DAY = 864e5

export default async function AdminPage() {
  const session = await getAuth()
  if (!session || !isAdminRole(session.user.role)) redirect('/')
  const sections = ROLE_ACCESS[session.user.role as UserRole] ?? []

  const now = Date.now()
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const ago = (days: number) => new Date(now - days * DAY)
  const live = { status: 'OPEN' as const, OR: [{ deadline: null }, { deadline: { gte: today } }] }

  const [byType, closing, noHost, noFunding, badDates, emailDrafts, emailsWaiting, users, newUsers, drafts, sales, actions, mailLost, social] = await Promise.all([
    prisma.opportunity.groupBy({ by: ['category'], where: live, _count: { _all: true } }),
    prisma.opportunity.count({ where: listingCheckWhere('closing')! }),
    prisma.opportunity.count({ where: listingCheckWhere('nohost')! }),
    prisma.opportunity.count({ where: listingCheckWhere('nofunding')! }),
    prisma.opportunity.count({ where: listingCheckWhere('baddate')! }),
    prisma.emailCampaign.count({ where: { status: 'DRAFT' } }),
    prisma.emailCampaign.count({ where: { status: 'SENDING' } }),
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: ago(30) } } }),
    prisma.creditEntry.count({ where: { reason: 'DRAFT', createdAt: { gte: ago(30) } } }),
    // Same rule as the credits report: test purchases are never income
    prisma.payment.aggregate({
      where: { status: 'SUCCESS', createdAt: { gte: ago(30) }, OR: [{ channel: null }, { channel: { not: PLAY_TEST_CHANNEL } }] },
      _sum: { amount: true },
    }),
    prisma.activityLog.groupBy({ by: ['action'], where: { createdAt: { gte: ago(1) } }, _count: { _all: true } }),
    prisma.mailJob.groupBy({ by: ['status'], where: { status: { in: ['FAILED', 'EXPIRED'] }, updatedAt: { gte: ago(3) } }, _count: { _all: true } }),
    // The morning run has until 10 am in Lagos before anyone is told
    new Date().getUTCHours() >= 9 && sections.includes('/social') ? socialProblem().catch(() => null) : null,
  ])
  const lost = (s: string) => mailLost.find((m) => m.status === s)?._count._all ?? 0

  const type = (c: string) => byType.find((t) => t.category === c)?._count._all ?? 0
  const action = (a: string) => actions.find((x) => x.action === a)?._count._all ?? 0

  return (
    <AdminHome
      sections={sections}
      todo={{ closing, noHost, noFunding, badDates, emailDrafts, emailsWaiting, mailFailed: lost('FAILED'), mailExpired: lost('EXPIRED') }}
      social={social}
      listings={{ scholarships: type('SCHOLARSHIP'), jobs: type('JOB'), internships: type('INTERNSHIP') }}
      totals={{ users, newUsers, drafts, salesNaira: (sales._sum.amount ?? 0) / 100 }}
      lastDay={[
        { label: 'New sign-ups', value: action('SIGNUP') },
        { label: 'Sign-ins', value: action('LOGIN') },
        { label: 'Profiles updated', value: action('PROFILE_UPDATE') },
        { label: 'AI drafts finished', value: action('AI_COMPLETED') },
      ]}
    />
  )
}
