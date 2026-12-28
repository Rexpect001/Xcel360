export const dynamic = 'force-dynamic'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { format } from 'date-fns'
import { Download } from 'lucide-react'
import type { Prisma } from '@prisma/client'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { formatNaira } from '@/lib/billing'
import { PLAY_TEST_CHANNEL } from '@/lib/monetization'
import { cn } from '@/lib/utils'

const DAY = 864e5
const PAGE = 50

const REASON_LABEL: Record<string, string> = {
  FREE_GRANT: 'Welcome credits',
  PURCHASE: 'Bought',
  DRAFT: 'Spent on a draft',
  REFUND: 'Refund (draft failed)',
  ADMIN: 'Admin gift / adjustment',
  REFERRAL: 'Referral reward',
  AD_REWARD: 'Watched an ad',
  PAYMENT_REVERSED: 'Payment refunded (credits removed)',
}

const PERIODS = [
  { v: '1', label: 'Today' }, { v: '7', label: '7 days' }, { v: '30', label: '30 days' }, { v: '90', label: '90 days' }, { v: 'all', label: 'All time' },
]

type Search = { days?: string; reason?: string; q?: string; page?: string }

/**
 * Credits report: money in, credits in and out by source, what credits are spent on,
 * who bought, who received gifts and rewards, and every ledger entry with filters.
 */
export default async function AdminCreditsPage(props: { searchParams: Promise<Search> }) {
  const searchParams = await props.searchParams
  const session = await getAuth()
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const days = PERIODS.some((p) => p.v === searchParams.days) ? searchParams.days! : '30'
  const since = days === 'all' ? null : new Date(Date.now() - Number(days) * DAY)
  const inPeriod = since ? { createdAt: { gte: since } } : {}
  const reason = searchParams.reason && REASON_LABEL[searchParams.reason] ? searchParams.reason : ''
  const q = (searchParams.q ?? '').trim().slice(0, 100)
  const page = Math.max(1, Math.min(200, Number(searchParams.page) || 1))

  const userMatch: Prisma.UserWhereInput | undefined = q
    ? { OR: [{ email: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }] }
    : undefined
  const ledgerWhere: Prisma.CreditEntryWhereInput = { ...inPeriod, delta: { not: 0 }, ...(reason ? { reason } : {}), ...(userMatch ? { user: userMatch } : {}) }
  const paidWhere: Prisma.PaymentWhereInput = { status: 'SUCCESS', ...(since ? { OR: [{ paidAt: { gte: since } }, { paidAt: null, createdAt: { gte: since } }] } : {}) }

  // Income leaves out test purchases. Channel can be empty, and SQL "not equal" skips empty values, so allow null explicitly.
  const incomeWhere: Prisma.PaymentWhereInput = { AND: [paidWhere, { OR: [{ channel: null }, { channel: { not: PLAY_TEST_CHANNEL } }] }] }

  const [bySource, byTool, outstanding, walletUsers, paidByProvider, payers, payments, failedPayments, ledger, ledgerCount, topSpenders, topBuyers, tests] = await Promise.all([
    prisma.creditEntry.groupBy({ by: ['reason'], where: inPeriod, _sum: { delta: true }, _count: { _all: true } }),
    prisma.creditEntry.groupBy({ by: ['note'], where: { ...inPeriod, reason: 'DRAFT' }, _sum: { delta: true }, _count: { _all: true }, orderBy: { _sum: { delta: 'asc' } } }),
    prisma.creditEntry.aggregate({ _sum: { delta: true } }),
    prisma.creditEntry.groupBy({ by: ['userId'] }).then((r) => r.length),
    prisma.payment.groupBy({ by: ['provider'], where: incomeWhere, _sum: { amount: true, credits: true }, _count: { _all: true } }),
    prisma.payment.groupBy({ by: ['userId'], where: incomeWhere }).then((r) => r.length),
    prisma.payment.findMany({
      where: { ...paidWhere, ...(userMatch ? { user: userMatch } : {}) }, orderBy: { createdAt: 'desc' }, take: 25,
      select: { id: true, reference: true, packId: true, credits: true, amount: true, provider: true, channel: true, paidAt: true, createdAt: true, user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.payment.count({ where: { ...inPeriod, status: 'FAILED' } }),
    prisma.creditEntry.findMany({
      where: ledgerWhere, orderBy: { createdAt: 'desc' }, take: PAGE, skip: (page - 1) * PAGE,
      select: { id: true, delta: true, reason: true, note: true, reference: true, createdAt: true, user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.creditEntry.count({ where: ledgerWhere }),
    prisma.creditEntry.groupBy({ by: ['userId'], where: { ...inPeriod, reason: 'DRAFT' }, _sum: { delta: true }, _count: { _all: true }, orderBy: { _sum: { delta: 'asc' } }, take: 10 }),
    prisma.payment.groupBy({ by: ['userId'], where: incomeWhere, _sum: { amount: true, credits: true }, _count: { _all: true }, orderBy: { _sum: { amount: 'desc' } }, take: 10 }),
    prisma.payment.aggregate({ where: { ...inPeriod, channel: PLAY_TEST_CHANNEL }, _sum: { credits: true }, _count: { _all: true } }),
  ])

  const people = await prisma.user.findMany({
    where: { id: { in: Array.from(new Set([...topSpenders.map((t) => t.userId), ...topBuyers.map((t) => t.userId)])) } },
    select: { id: true, name: true, email: true },
  })
  const who = (id: string) => people.find((p) => p.id === id)

  const src = (r: string) => bySource.find((b) => b.reason === r)
  const sum = (r: string) => src(r)?._sum.delta ?? 0
  const count = (r: string) => src(r)?._count._all ?? 0
  const spent = -sum('DRAFT')
  const refunded = sum('REFUND')
  const freeGiven = sum('FREE_GRANT') + sum('REFERRAL') + sum('AD_REWARD') + Math.max(0, sum('ADMIN'))
  const revenueKobo = paidByProvider.reduce((a, p) => a + (p._sum.amount ?? 0), 0)
  const provider = (p: string) => paidByProvider.find((x) => x.provider === p)
  const testCount = tests._count._all
  const testCredits = tests._sum.credits ?? 0
  const periodLabel = PERIODS.find((p) => p.v === days)!.label.toLowerCase()

  const link = (patch: Partial<Search>) => {
    const sp = new URLSearchParams()
    const next = { days, reason, q, page: '1', ...patch }
    for (const [k, v] of Object.entries(next)) if (v && !(k === 'page' && v === '1') && !(k === 'days' && v === '30')) sp.set(k, v)
    const s = sp.toString()
    return `/admin/credits${s ? `?${s}` : ''}`
  }
  const pages = Math.max(1, Math.ceil(ledgerCount / PAGE))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Credits</h1>
          <p className="text-sm text-slate-500">Money in, credits given and spent, and every credit movement. Prices are in Site Settings &gt; Credits &amp; pricing.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav className="flex rounded-xl border border-slate-200 bg-white p-0.5 text-sm" aria-label="Period">
            {PERIODS.map((p) => (
              <Link key={p.v} href={link({ days: p.v })} className={cn('rounded-lg px-3 py-1.5', p.v === days ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-50')}>{p.label}</Link>
            ))}
          </nav>
          <a href={`/api/admin/credits/export?days=${days}${reason ? `&reason=${reason}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <Download className="h-4 w-4" /> CSV
          </a>
        </div>
      </div>

      {/* Headline numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label={`Revenue, ${periodLabel}`} value={formatNaira(revenueKobo / 100)}
          hint={`${payers} paying ${payers === 1 ? 'person' : 'people'} · Paystack ${formatNaira((provider('paystack')?._sum.amount ?? 0) / 100)} · Play ${formatNaira((provider('google_play')?._sum.amount ?? 0) / 100)}`} />
        <Stat label="Credits bought" value={Math.max(0, sum('PURCHASE') - testCredits).toLocaleString()} hint={`${Math.max(0, count('PURCHASE') - testCount)} purchases${testCount ? ` · ${testCount} test not counted` : ''}${failedPayments ? ` · ${failedPayments} failed payments` : ''}`} />
        <Stat label="Credits spent" value={spent.toLocaleString()} hint={`${count('DRAFT')} drafts · ${refunded.toLocaleString()} refunded`} />
        <Stat label="Credits given free" value={freeGiven.toLocaleString()} hint="Welcome, referrals, ads and gifts" />
      </div>
      <p className="text-xs text-slate-500 -mt-3">
        Unspent credits across all accounts right now: <strong className="text-slate-700">{(outstanding._sum.delta ?? 0).toLocaleString()}</strong> ({walletUsers.toLocaleString()} accounts).
        Play revenue uses the Play price entered for each pack (before Google&apos;s fee). Test purchases are not counted as revenue.
      </p>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title={`Where credits came from and went, ${periodLabel}`}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1.5">Type</th><th className="text-right">Entries</th><th className="text-right">Credits</th><th /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {Object.keys(REASON_LABEL).map((r) => (
                <tr key={r}>
                  <td className="py-2 text-slate-700">{REASON_LABEL[r]}</td>
                  <td className="text-right tabular-nums text-slate-500">{count(r).toLocaleString()}</td>
                  <td className={cn('text-right tabular-nums font-semibold', sum(r) < 0 ? 'text-slate-700' : 'text-emerald-700')}>{sum(r) > 0 ? '+' : ''}{sum(r).toLocaleString()}</td>
                  <td className="text-right"><Link href={link({ reason: r })} className="text-xs text-brand-700 hover:underline">List</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title={`What credits were spent on, ${periodLabel}`}>
          {byTool.length === 0 ? <Empty /> : (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1.5">Tool</th><th className="text-right">Drafts</th><th className="text-right">Credits</th><th className="text-right">Share</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {byTool.map((t) => {
                  const credits = -(t._sum.delta ?? 0)
                  return (
                    <tr key={t.note ?? 'other'}>
                      <td className="py-2 text-slate-700">{t.note ?? 'Other'}</td>
                      <td className="text-right tabular-nums text-slate-500">{t._count._all.toLocaleString()}</td>
                      <td className="text-right tabular-nums font-semibold text-slate-700">{credits.toLocaleString()}</td>
                      <td className="text-right tabular-nums text-slate-500">{spent ? `${Math.round((credits / spent) * 100)}%` : '–'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card title={`Top spenders, ${periodLabel}`}>
          {topSpenders.length === 0 ? <Empty /> : (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {topSpenders.map((t) => (
                  <tr key={t.userId}>
                    <td className="py-2"><Person user={who(t.userId)} /></td>
                    <td className="text-right tabular-nums text-slate-500">{t._count._all} drafts</td>
                    <td className="text-right tabular-nums font-semibold text-slate-700">{(-(t._sum.delta ?? 0)).toLocaleString()} cr</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title={`Top buyers, ${periodLabel}`}>
          {topBuyers.length === 0 ? <Empty /> : (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {topBuyers.map((t) => (
                  <tr key={t.userId}>
                    <td className="py-2"><Person user={who(t.userId)} /></td>
                    <td className="text-right tabular-nums text-slate-500">{t._count._all} × · {(t._sum.credits ?? 0).toLocaleString()} cr</td>
                    <td className="text-right tabular-nums font-semibold text-slate-700">{formatNaira((t._sum.amount ?? 0) / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card title={`Purchases, ${periodLabel}${q ? ` matching "${q}"` : ''}`}>
        {payments.length === 0 ? <Empty /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1.5">When</th><th>Who</th><th>Pack</th><th className="text-right">Credits</th><th className="text-right">Amount</th><th>Paid with</th><th>Reference</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 whitespace-nowrap text-slate-500">{format(p.paidAt ?? p.createdAt, 'd MMM, HH:mm')}</td>
                    <td><Person user={p.user} /></td>
                    <td className="text-slate-700">{p.packId}</td>
                    <td className="text-right tabular-nums">{p.credits.toLocaleString()}</td>
                    <td className={cn('text-right tabular-nums', p.channel === PLAY_TEST_CHANNEL ? 'text-slate-400 line-through' : 'font-semibold')}>{formatNaira(p.amount / 100)}</td>
                    <td className="text-slate-500">{p.channel === PLAY_TEST_CHANNEL && <span className="mr-1.5 rounded-full bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-800">Test</span>}{p.provider === 'google_play' ? 'Google Play' : `Paystack${p.channel ? ` (${p.channel})` : ''}`}</td>
                    <td className="text-xs text-slate-400 font-mono truncate max-w-[160px]">{p.reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Every credit movement">
        <form className="flex flex-wrap items-center gap-2 mb-3" action="/admin/credits">
          {days !== '30' && <input type="hidden" name="days" value={days} />}
          <input name="q" defaultValue={q} placeholder="Name or email" className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm w-56" />
          <select name="reason" defaultValue={reason} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">
            <option value="">All types</option>
            {Object.entries(REASON_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="btn-primary !py-1.5 text-sm">Filter</button>
          {(q || reason) && <Link href={link({ q: '', reason: '' })} className="text-sm text-slate-500 hover:underline">Clear</Link>}
          <span className="ml-auto text-xs text-slate-500">{ledgerCount.toLocaleString()} entries</span>
        </form>
        {ledger.length === 0 ? <Empty /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1.5">When</th><th>Who</th><th>Type</th><th>Details</th><th className="text-right">Credits</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 whitespace-nowrap text-slate-500">{format(e.createdAt, 'd MMM, HH:mm')}</td>
                    <td><Person user={e.user} /></td>
                    <td className="text-slate-700 whitespace-nowrap">{REASON_LABEL[e.reason] ?? e.reason}</td>
                    <td className="text-slate-500 max-w-[280px] truncate" title={e.note ?? undefined}>{e.note ?? ''}</td>
                    <td className={cn('text-right tabular-nums font-semibold', e.delta < 0 ? 'text-slate-700' : 'text-emerald-700')}>{e.delta > 0 ? '+' : ''}{e.delta.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="mt-3 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={link({ page: String(page - 1) })} className="text-brand-700 hover:underline">← Newer</Link> : <span />}
            <span className="text-slate-500">Page {page} of {pages}</span>
            {page < pages ? <Link href={link({ page: String(page + 1) })} className="text-brand-700 hover:underline">Older →</Link> : <span />}
          </div>
        )}
        <p className="mt-3 text-xs text-slate-400">Who gave an admin gift is recorded in the Activity Log.</p>
      </Card>
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-slate-100 p-5">
      <h2 className="font-semibold text-slate-900 mb-3">{title}</h2>
      {children}
    </section>
  )
}

function Person({ user }: { user?: { id: string; name: string | null; email: string } | null }) {
  if (!user) return <span className="text-slate-400">Deleted account</span>
  return (
    <Link href={`/admin/credits?q=${encodeURIComponent(user.email)}&days=all`} className="block min-w-0 hover:underline">
      <span className="block truncate text-slate-800">{user.name || user.email}</span>
      {user.name && <span className="block truncate text-xs text-slate-400">{user.email}</span>}
    </Link>
  )
}

function Empty() {
  return <p className="text-sm text-slate-500">Nothing in this period.</p>
}
