export const dynamic = 'force-dynamic'
import { getAuth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { describeDevice } from '@/lib/activity-logger'
import { Activity, LogIn, AlertTriangle, Smartphone, BellRing, Bookmark, UserRound, Search } from 'lucide-react'

const ACTION_BADGE: Record<string, string> = {
  LOGIN: 'bg-green-100 text-green-700',
  LOGIN_FAILED: 'bg-red-100 text-red-700',
  LOGOUT: 'bg-gray-100 text-gray-600',
  SIGNUP: 'bg-teal-100 text-teal-700',
  CREATE: 'bg-brand-100 text-brand-700',
  UPDATE: 'bg-brand-100 text-brand-700',
  DELETE: 'bg-red-100 text-red-700',
  PUBLISH: 'bg-green-100 text-green-700',
  UNPUBLISH: 'bg-brand-100 text-brand-700',
  ASSIGN_ROLE: 'bg-brand-100 text-brand-700',
  SAVE_OPPORTUNITY: 'bg-indigo-100 text-indigo-700',
  UNSAVE_OPPORTUNITY: 'bg-gray-100 text-gray-600',
  APPLY: 'bg-accent-100 text-accent-700',
  APPLICATION_STATUS: 'bg-sky-100 text-sky-700',
  PROFILE_UPDATE: 'bg-cyan-100 text-cyan-700',
  REMINDER_RESPONSE: 'bg-brand-100 text-brand-800',
  REMINDERS_SENT: 'bg-slate-100 text-slate-700',
  PUSH_ENABLED: 'bg-emerald-100 text-emerald-700',
  PUSH_DISABLED: 'bg-gray-100 text-gray-600',
  VIEW: 'bg-gray-100 text-gray-500',
  DOWNLOAD: 'bg-brand-100 text-brand-700',
  CONTACT_FORM: 'bg-brand-100 text-brand-700',
  MENTOR_APPLICATION: 'bg-brand-100 text-brand-700',
  AI_COMPLETED: 'bg-brand-100 text-brand-700',
  AI_FAILED: 'bg-red-100 text-red-700',
}

/** Friendlier names for the filter and the feed. */
const ACTION_LABEL: Record<string, string> = {
  SAVE_OPPORTUNITY: 'Saved',
  UNSAVE_OPPORTUNITY: 'Unsaved',
  APPLY: 'Started application',
  APPLICATION_STATUS: 'Application update',
  PROFILE_UPDATE: 'Profile update',
  REMINDER_RESPONSE: 'Reminder answer',
  REMINDERS_SENT: 'Reminders sent',
  PUSH_ENABLED: 'Phone alerts on',
  PUSH_DISABLED: 'Phone alerts off',
  LOGIN_FAILED: 'Failed login',
  AI_COMPLETED: 'AI tool run',
  AI_FAILED: 'AI tool failed',
  AI_RESERVED: 'AI tool started',
}

const SOURCES = [
  { value: '', label: 'All sources' },
  { value: 'web', label: 'Website' },
  { value: 'app', label: 'Mobile app' },
  { value: 'system', label: 'System' },
]

const SOURCE_BADGE: Record<string, string> = {
  web: 'bg-brand-50 text-brand-700',
  app: 'bg-emerald-50 text-emerald-700',
  system: 'bg-slate-100 text-slate-600',
}

const PAGE_SIZE = 50

type Search = { action?: string; source?: string; q?: string; page?: string; range?: string }

const RANGES: Record<string, number> = { '1': 1, '7': 7, '30': 30, '90': 90 }

function formatTime(d: Date) {
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' })
}

/** Readable details: AI runs store JSON, everything else plain text. */
function prettyDetails(details: string | null) {
  if (!details) return null
  if (details.startsWith('{')) {
    try {
      const obj = JSON.parse(details) as Record<string, unknown>
      return Object.entries(obj).map(([k, v]) => `${k}: ${v}`).join(' · ')
    } catch {
      return details
    }
  }
  return details
}

export default async function ActivityLogPage(props: { searchParams: Promise<Search> }) {
  const searchParams = await props.searchParams
  const session = await getAuth()
  if (!session) redirect('/signin')
  if (session.user.role !== 'ADMIN') redirect('/admin')

  const action = searchParams.action ?? ''
  const source = searchParams.source ?? ''
  const q = (searchParams.q ?? '').trim().slice(0, 100)
  const range = RANGES[searchParams.range ?? ''] ? searchParams.range! : '7'
  const page = Math.max(1, Math.min(200, parseInt(searchParams.page ?? '1', 10) || 1))
  const since = new Date(Date.now() - RANGES[range] * 24 * 60 * 60 * 1000)

  const where: Prisma.ActivityLogWhereInput = {
    createdAt: { gte: since },
    // Internal bookkeeping rows for AI rate limits are noise in the feed
    action: action ? action : { not: 'AI_RESERVED' },
    ...(source && (source === 'web' ? { OR: [{ source: 'web' }, { source: null, userAgent: { not: null } }] } : { source })),
    ...(q && {
      AND: [{
        OR: [
          { userEmail: { contains: q, mode: 'insensitive' } },
          { resource: { contains: q, mode: 'insensitive' } },
          { resourceName: { contains: q, mode: 'insensitive' } },
          { details: { contains: q, mode: 'insensitive' } },
        ],
      }],
    }),
  }

  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)

  const [rawLogs, total, todayCounts, sourceCounts, answers, actionList] = await Promise.all([
    prisma.activityLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE }),
    prisma.activityLog.count({ where }),
    prisma.activityLog.groupBy({ by: ['action'], where: { createdAt: { gte: todayStart } }, _count: true }),
    prisma.activityLog.groupBy({ by: ['source'], where: { createdAt: { gte: since }, action: { not: 'AI_RESERVED' } }, _count: true }),
    prisma.notification.groupBy({ by: ['response'], where: { response: { not: null }, respondedAt: { gte: since } }, _count: true }),
    prisma.activityLog.groupBy({ by: ['action'], where: { createdAt: { gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } }, _count: true }),
  ])

  // Older rows may have a userId but no email/role: look those users up.
  const missing = Array.from(new Set(rawLogs.filter((l) => l.userId && !l.userEmail).map((l) => l.userId as string)))
  const users = missing.length
    ? await prisma.user.findMany({ where: { id: { in: missing } }, select: { id: true, email: true, role: true } })
    : []
  const byId = new Map(users.map((u) => [u.id, u]))
  const logs = rawLogs.map((l) => {
    const u = l.userId && !l.userEmail ? byId.get(l.userId) : undefined
    return u ? { ...l, userEmail: u.email, userRole: l.userRole ?? u.role } : l
  })

  const today = (a: string[]) => todayCounts.filter((c) => a.includes(c.action)).reduce((n, c) => n + c._count, 0)
  const appEvents = sourceCounts.find((s) => s.source === 'app')?._count ?? 0
  const totalToday = todayCounts.filter((c) => c.action !== 'AI_RESERVED').reduce((n, c) => n + c._count, 0)
  const answerCount = (r: string) => answers.find((a) => a.response === r)?._count ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const stats = [
    { label: 'Events today', value: totalToday, icon: Activity, color: 'bg-brand-50 text-brand-700' },
    { label: 'Logins today', value: today(['LOGIN']), icon: LogIn, color: 'bg-green-50 text-green-700' },
    { label: 'Failed logins today', value: today(['LOGIN_FAILED']), icon: AlertTriangle, color: 'bg-red-50 text-red-700' },
    { label: 'Saves & applications today', value: today(['SAVE_OPPORTUNITY', 'APPLY', 'APPLICATION_STATUS']), icon: Bookmark, color: 'bg-indigo-50 text-indigo-700' },
    { label: 'Profile updates today', value: today(['PROFILE_UPDATE']), icon: UserRound, color: 'bg-cyan-50 text-cyan-700' },
    { label: `App events (${range}d)`, value: appEvents, icon: Smartphone, color: 'bg-emerald-50 text-emerald-700' },
  ]

  const qs = (over: Partial<Search>) => {
    const p = new URLSearchParams()
    const merged = { action, source, q, range, page: String(page), ...over }
    Object.entries(merged).forEach(([k, v]) => { if (v && !(k === 'page' && v === '1') && !(k === 'range' && v === '7')) p.set(k, v) })
    const s = p.toString()
    return s ? `?${s}` : '?'
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-3xl text-ink-900">Activity Log</h1>
        <p className="text-gray-500 mt-1">Everything users and admins do on the website and the mobile app, plus the daily reminder runs.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 mb-6">
        {stats.map((s) => {
          const Icon = s.icon
          return (
            <div key={s.label} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
              <div className={`w-9 h-9 rounded-xl ${s.color} flex items-center justify-center mb-2`}>
                <Icon className="h-4 w-4" />
              </div>
              <div className="text-2xl font-bold text-gray-900">{s.value.toLocaleString()}</div>
              <div className="text-xs text-gray-500 mt-0.5">{s.label}</div>
            </div>
          )
        })}
      </div>

      {/* Reminder answers */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <BellRing className="h-4 w-4 text-brand-600" />
          <h2 className="font-semibold text-gray-900 text-sm">Reminder answers (last {range} days)</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            ['APPLIED', 'I have applied', 'text-emerald-700', 'I have applied'],
            ['GATHERING_DOCS', 'Gathering documents', 'text-sky-700', 'gathering'],
            ['REMIND_LATER', 'Remind me later', 'text-brand-700', 'Remind me later'],
            ['COMPLETE_PROFILE', 'Complete profile', 'text-brand-700', 'Complete my profile'],
          ].map(([key, label, color, search]) => (
            <Link key={key} href={`/admin/activity${qs({ action: 'REMINDER_RESPONSE', q: search, page: '1' })}`} className="rounded-xl bg-gray-50 px-4 py-3 hover:bg-gray-100">
              <div className={`text-xl font-bold ${color}`}>{answerCount(key).toLocaleString()}</div>
              <div className="text-xs text-gray-500">{label}</div>
            </Link>
          ))}
        </div>
      </div>

      {/* Filters */}
      <form method="get" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 mb-4 flex flex-wrap gap-3 items-end">
        <label className="flex-1 min-w-[200px]">
          <span className="block text-xs font-medium text-gray-500 mb-1">Search</span>
          <span className="relative block">
            <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input name="q" defaultValue={q} placeholder="Email, scholarship or details" className="w-full rounded-lg border border-gray-200 pl-9 pr-3 py-2 text-sm" />
          </span>
        </label>
        <label>
          <span className="block text-xs font-medium text-gray-500 mb-1">Action</span>
          <select name="action" defaultValue={action} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
            <option value="">All actions</option>
            {actionList.filter((a) => a.action !== 'AI_RESERVED').sort((a, b) => b._count - a._count).map((a) => (
              <option key={a.action} value={a.action}>{ACTION_LABEL[a.action] ?? a.action} ({a._count})</option>
            ))}
          </select>
        </label>
        <label>
          <span className="block text-xs font-medium text-gray-500 mb-1">Source</span>
          <select name="source" defaultValue={source} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
            {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <label>
          <span className="block text-xs font-medium text-gray-500 mb-1">Period</span>
          <select name="range" defaultValue={range} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
            <option value="1">Last 24 hours</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </select>
        </label>
        <button type="submit" className="rounded-lg bg-gray-900 text-white text-sm font-medium px-4 py-2">Apply</button>
        {(action || source || q || range !== '7') && <Link href="/admin/activity" className="text-sm text-gray-500 px-2 py-2 hover:text-gray-800">Clear</Link>}
      </form>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="bg-gray-900 px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-gray-400" />
            <span className="text-sm font-semibold text-white">Activity Feed</span>
          </div>
          <span className="text-xs text-gray-400">{total.toLocaleString()} events · page {page} of {pages}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600 whitespace-nowrap">Time (WAT)</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">User</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Action</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">What</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Where</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden xl:table-cell">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-16 text-center text-gray-400 text-sm">
                    No activity matches these filters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const src = log.source ?? (log.userAgent ? 'web' : null)
                  const details = prettyDetails(log.details)
                  return (
                    <tr key={log.id} className="hover:bg-gray-50 transition-colors align-top">
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{formatTime(log.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900 text-xs truncate max-w-[180px]">
                          {log.userEmail ?? <span className="text-gray-400 italic">{src === 'system' ? 'System' : 'anonymous'}</span>}
                        </div>
                        {log.userRole && <div className="text-[11px] text-gray-400 mt-0.5">{log.userRole}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${ACTION_BADGE[log.action] ?? 'bg-gray-100 text-gray-600'}`}>
                          {ACTION_LABEL[log.action] ?? log.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600 max-w-[380px]">
                        {log.resourceName || log.resource ? (
                          <div className="font-medium text-gray-800">
                            {log.resourceId && log.resource === 'opportunity' ? (
                              <Link href={`/opportunities/${log.resourceId}`} className="hover:underline" target="_blank">{log.resourceName ?? log.resource}</Link>
                            ) : (log.resourceName ?? log.resource)}
                          </div>
                        ) : null}
                        {details && <div className="text-gray-500 mt-0.5 break-words">{details}</div>}
                        {!details && !log.resourceName && !log.resource && <span className="text-gray-300"> - </span>}
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        {src && (
                          <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${SOURCE_BADGE[src] ?? 'bg-gray-100 text-gray-600'}`}>
                            {src === 'app' ? 'App' : src === 'system' ? 'System' : 'Web'}
                          </span>
                        )}
                        <div className="text-[11px] text-gray-400 mt-1 whitespace-nowrap">{describeDevice(log.userAgent, src)}</div>
                      </td>
                      <td className="px-4 py-3 hidden xl:table-cell text-xs text-gray-400 font-mono">{log.ipAddress ?? ' - '}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {pages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100 text-sm">
            {page > 1 ? <Link href={`/admin/activity${qs({ page: String(page - 1) })}`} className="text-brand-700 font-medium">← Newer</Link> : <span />}
            <span className="text-gray-400 text-xs">Page {page} of {pages}</span>
            {page < pages ? <Link href={`/admin/activity${qs({ page: String(page + 1) })}`} className="text-brand-700 font-medium">Older →</Link> : <span />}
          </div>
        )}
      </div>
    </div>
  )
}
