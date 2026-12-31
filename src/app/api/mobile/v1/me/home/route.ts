export const dynamic = 'force-dynamic'
import { startOfToday } from '@/lib/opportunity-filters'
import prisma from '@/lib/prisma'
import { ok, preflight, withUser } from '@/lib/mobile/http'
import { profileCompleteness, scoreOpportunity } from '@/lib/matching'
import { recommend } from '@/lib/recommender/recommend'
import { nextQuestion } from '@/lib/recommender/questions'
import { liveListings, toCard } from '@/lib/mobile/listings'
import { SCHOLARSHIP_TOPICS } from '@/lib/scholarship-topics'
import { isIndexable, topicCounts } from '@/lib/scholarship-topics-data'

export const OPTIONS = preflight

const POPULAR = ['fully-funded-masters-scholarships', 'scholarships-in-europe', 'fully-funded-phd-scholarships', 'scholarships-in-uk', 'scholarships-in-usa', 'undergraduate-scholarships']

/**
 * GET everything the Home tab shows, in one request (one round trip matters on
 * slow mobile data): matches ranked for the profile, saved deadlines in the next
 * 30 days, the newest unread notice, and popular topics.
 */
export async function GET(req: Request) {
  return withUser(req, async (user) => {
    const in30 = new Date(Date.now() + 30 * 864e5)
    const [profile, listings, closing, latestNotice, unread, counts] = await Promise.all([
      prisma.profile.findUnique({ where: { userId: user.id } }),
      liveListings('SCHOLARSHIP'),
      prisma.savedOpportunity.findMany({
        where: { userId: user.id, opportunity: { status: 'OPEN', deadline: { gte: startOfToday(), lte: in30 } } },
        orderBy: { opportunity: { deadline: 'asc' } },
        take: 5,
        select: { opportunity: { select: { id: true, title: true, hostOrg: true, company: true, deadline: true } } },
      }),
      prisma.notification.findFirst({
        where: { userId: user.id, read: false },
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, message: true, link: true, createdAt: true },
      }),
      prisma.notification.count({ where: { userId: user.id, read: false } }),
      topicCounts(),
    ])

    const { items } = await recommend({ userId: user.id, profile, candidates: listings, surface: 'home', limit: 12 })
    const matches = items.map((o) => ({ ...toCard(o), score: o.score, reasons: o.reasons }))
    const question = nextQuestion(profile)
    const completeness = profileCompleteness(profile)
    const matchCount = listings.filter((o) => scoreOpportunity(o, profile).score >= 50).length
    const weekAgo = Date.now() - 7 * 864e5
    const newThisWeek = listings.filter((o) => o.createdAt.getTime() >= weekAgo && scoreOpportunity(o, profile).score >= 50).length
    const highlights = await buildHighlights({ newThisWeek, matchCount, closing: closing.length, notice: latestNotice, completeness })

    return ok({
      firstName: user.name?.split(' ')[0] ?? null,
      profileCompleteness: completeness,
      matchCount,
      // Swipeable cards at the top of Home: personal news first, then admin promos
      highlights,
      matches,
      // One profile question at a time (the app shows it above the matches)
      question: question ? { ...question, skipped: profile?.skippedQuestions ?? [] } : null,
      closingSoon: closing.map(({ opportunity: o }) => ({ id: o.id, title: o.title, org: o.company || o.hostOrg, deadline: o.deadline?.toISOString() ?? null })),
      latestNotice: latestNotice ? { ...latestNotice, createdAt: latestNotice.createdAt.toISOString() } : null,
      unreadNotifications: Math.min(unread, 12),
      topics: POPULAR.map((slug) => SCHOLARSHIP_TOPICS.find((t) => t.slug === slug))
        .filter((t): t is NonNullable<typeof t> => !!t && isIndexable(counts.get(t.slug) ?? 0))
        .map((t) => ({ slug: t.slug, label: t.label, count: counts.get(t.slug) ?? 0 })),
    })
  })
}

type Highlight = { id: string; title: string; text: string; icon: string; tone: 'brand' | 'accent' | 'ok' | 'warn'; link: string | null }

/** Admin promos live in SiteSetting "app_highlights" (edited in Admin > Site Settings). */
async function buildHighlights(d: {
  newThisWeek: number; matchCount: number; closing: number; completeness: number
  notice: { id: string; title: string; message: string; link: string | null } | null
}): Promise<Highlight[]> {
  const out: Highlight[] = []
  if (d.newThisWeek > 0) {
    out.push({ id: 'new-matches', icon: 'sparkles', tone: 'brand', link: null,
      title: `${d.newThisWeek} new scholarship${d.newThisWeek === 1 ? '' : 's'} match you this week`,
      text: d.matchCount > d.newThisWeek ? `${d.matchCount} match your profile in total.` : 'See them in your matches below.' })
  } else if (d.matchCount > 0) {
    out.push({ id: 'matches', icon: 'sparkles', tone: 'brand', link: null,
      title: `${d.matchCount} scholarship${d.matchCount === 1 ? '' : 's'} match your profile`, text: 'Your best matches are below.' })
  }
  if (d.closing > 0) {
    out.push({ id: 'closing', icon: 'alarm-outline', tone: 'warn', link: '/saved',
      title: `${d.closing} saved deadline${d.closing === 1 ? '' : 's'} this month`, text: 'Apply before they close.' })
  }
  if (d.notice) {
    out.push({ id: `notice-${d.notice.id}`, icon: 'notifications', tone: 'accent', link: d.notice.link ?? '/notifications', title: d.notice.title, text: d.notice.message.slice(0, 140) })
  }
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'app_highlights' } })
    const promos = row ? (JSON.parse(row.value) as { title?: string; text?: string; link?: string; active?: boolean }[]) : []
    promos.filter((p) => p.active !== false && p.title).slice(0, 4).forEach((p, i) => {
      out.push({ id: `promo-${i}`, icon: 'megaphone-outline', tone: 'ok', link: p.link || null, title: String(p.title).slice(0, 80), text: String(p.text ?? '').slice(0, 140) })
    })
  } catch {
    // a broken promo setting must not break Home
  }
  return out
}
