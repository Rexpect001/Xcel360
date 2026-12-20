export const dynamic = 'force-dynamic'
import { getAuth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import prisma from '@/lib/prisma'
import { formatDate } from '@/lib/utils'
import { FEATURES, PRIOR } from '@/lib/recommender/model'
import { ActivateVersion, RecommenderActions } from '@/components/admin/RecommenderActions'

const DAY = 864e5

type Metrics = { samples?: number; positives?: number; testPositives?: number; aucNew?: number; aucCurrent?: number; clickRate?: number; mrrNew?: number; winRate?: number }

const EVENT_LABEL: Record<string, string> = {
  VIEW: 'Listing opened', DWELL: 'Time on page', APPLY_CLICK: 'Apply clicked', SEARCH: 'Searches', DISMISS: '"Not for me"', SHARE: 'Shared',
}

/** How the self-training recommender is doing: data collected, eligibility coverage, model versions. */
export default async function RecommenderPage() {
  const session = await getAuth()
  if (!session || session.user.role !== 'ADMIN') redirect('/')

  const since30 = new Date(Date.now() - 30 * DAY)
  const since7 = new Date(Date.now() - 7 * DAY)
  const [events30, events7, impressions30, impUsers, openTotal, openParsed, profiles, withNat, withGrade, withBirth, models, searches] = await Promise.all([
    prisma.userEvent.groupBy({ by: ['type'], where: { createdAt: { gte: since30 } }, _count: { _all: true } }),
    prisma.userEvent.count({ where: { createdAt: { gte: since7 } } }),
    prisma.recImpression.count({ where: { createdAt: { gte: since30 } } }),
    prisma.recImpression.groupBy({ by: ['userId'], where: { createdAt: { gte: since30 } } }).then((r) => r.length),
    prisma.opportunity.count({ where: { status: 'OPEN' } }),
    prisma.opportunity.count({ where: { status: 'OPEN', eligibilityParsedAt: { not: null } } }),
    prisma.profile.count(),
    prisma.profile.count({ where: { nationality: { not: null } } }),
    prisma.profile.count({ where: { OR: [{ degreeClass: { not: null } }, { cgpa: { not: null } }] } }),
    prisma.profile.count({ where: { birthYear: { not: null } } }),
    prisma.rankerModel.findMany({ orderBy: { version: 'desc' }, take: 15 }),
    prisma.userEvent.groupBy({
      by: ['query'], where: { type: 'SEARCH', createdAt: { gte: since30 }, query: { not: null } },
      _count: { _all: true }, orderBy: { _count: { query: 'desc' } }, take: 15,
    }),
  ])

  const live = models.find((m) => m.active)
  const liveWeights = live ? FEATURES.map((f) => live.weights[live.featureNames.indexOf(f)] ?? 0) : PRIOR.weights
  const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '–')

  return (
    <div className="max-w-6xl">
      <div className="mb-6 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-ink-900">Recommender</h1>
          <p className="text-ink-600 mt-1 max-w-2xl text-sm">
            Matches are ranked by a model that retrains every night from what students open, save and apply to.
            A new version goes live only when it predicts better than the current one.
          </p>
        </div>
        <RecommenderActions />
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Live model', value: live ? `Version ${live.version}` : 'Starting weights', hint: live ? `since ${formatDate(live.createdAt)}` : 'trains once there is enough data' },
          { label: 'Suggestions shown (30 days)', value: impressions30.toLocaleString(), hint: `to ${impUsers.toLocaleString()} students` },
          { label: 'Actions recorded (7 days)', value: events7.toLocaleString(), hint: 'views, searches, Apply clicks…' },
          { label: 'Eligibility read', value: pct(openParsed, openTotal), hint: `${openParsed} of ${openTotal} open listings` },
        ].map((c) => (
          <div key={c.label} className="dash-panel p-4">
            <p className="text-xs font-semibold text-ink-500">{c.label}</p>
            <p className="font-display text-2xl text-ink-900 mt-1">{c.value}</p>
            <p className="text-xs text-ink-500 mt-0.5">{c.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mb-6">
        <section className="dash-panel p-5">
          <h2 className="font-semibold text-ink-900 mb-3">What students did (30 days)</h2>
          {events30.length === 0 ? <p className="text-sm text-ink-500">Nothing yet. Events start arriving after this version is deployed.</p> : (
            <dl className="divide-y divide-surface-100">
              {events30.sort((a, b) => b._count._all - a._count._all).map((e) => (
                <div key={e.type} className="flex justify-between py-2 text-sm">
                  <dt className="text-ink-700">{EVENT_LABEL[e.type] ?? e.type}</dt>
                  <dd className="font-semibold tabular-nums text-ink-900">{e._count._all.toLocaleString()}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section className="dash-panel p-5">
          <h2 className="font-semibold text-ink-900 mb-3">Profile answers</h2>
          <p className="text-xs text-ink-500 mb-3">Asked one at a time on the dashboard and in the app. Without these, listings can&apos;t be filtered by eligibility.</p>
          <dl className="divide-y divide-surface-100">
            {[['Nationality', withNat], ['Degree class or CGPA', withGrade], ['Birth year', withBirth]].map(([label, n]) => (
              <div key={label as string} className="flex justify-between py-2 text-sm">
                <dt className="text-ink-700">{label}</dt>
                <dd className="font-semibold tabular-nums text-ink-900">{(n as number).toLocaleString()} <span className="text-ink-500 font-normal">({pct(n as number, profiles)})</span></dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section className="dash-panel p-5 mb-6 overflow-x-auto">
        <h2 className="font-semibold text-ink-900 mb-1">Model versions</h2>
        <p className="text-xs text-ink-500 mb-3">
          AUC is how often the model scores a scholarship the student acted on above one they ignored (0.5 = guessing, 1 = perfect),
          measured on the most recent fifth of the data, which the model did not train on. MRR is how high the first scholarship a
          student acted on sits in each list (1 = always first, 0.5 = second). &ldquo;Wins&rdquo; is how often the new version beat the live one
          across resamples of that test data; a version goes live only at 70% or more.
        </p>
        {models.length === 0 ? <p className="text-sm text-ink-500">No training runs yet. Training needs at least 400 suggestions shown and 40 acted on.</p> : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-500">
                <th className="py-2 pr-4">Version</th><th className="pr-4">Trained</th><th className="pr-4">Examples</th><th className="pr-4">Acted on</th>
                <th className="pr-4">AUC (new)</th><th className="pr-4">AUC (was)</th><th className="pr-4">MRR</th><th className="pr-4">Wins</th><th />
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-100">
              {models.map((m) => {
                const x = m.metrics as Metrics
                return (
                  <tr key={m.id}>
                    <td className="py-2 pr-4 font-semibold">{m.version}</td>
                    <td className="pr-4 text-ink-600">{formatDate(m.createdAt)}</td>
                    <td className="pr-4 tabular-nums">{x.samples?.toLocaleString() ?? '–'}</td>
                    <td className="pr-4 tabular-nums">{x.positives?.toLocaleString() ?? '–'} <span className="text-ink-500">({x.clickRate != null ? `${(x.clickRate * 100).toFixed(1)}%` : '–'})</span></td>
                    <td className="pr-4 tabular-nums font-semibold">{x.aucNew ?? '–'}</td>
                    <td className="pr-4 tabular-nums text-ink-600">{x.aucCurrent ?? '–'}</td>
                    <td className="pr-4 tabular-nums">{x.mrrNew ?? '–'}</td>
                    <td className="pr-4 tabular-nums">{x.winRate != null ? `${Math.round(x.winRate * 100)}%` : '–'}</td>
                    <td className="text-right"><ActivateVersion version={m.version} active={m.active} /></td>
                  </tr>
                )
              })}
              <tr>
                <td className="py-2 pr-4 font-semibold">0</td>
                <td className="pr-4 text-ink-600" colSpan={7}>Starting weights (hand-set)</td>
                <td className="text-right"><ActivateVersion version={0} active={!live} /></td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      <div className="grid lg:grid-cols-2 gap-5">
        <section className="dash-panel p-5">
          <h2 className="font-semibold text-ink-900 mb-1">What the live model values</h2>
          <p className="text-xs text-ink-500 mb-3">Positive weights push a scholarship up; negative ones push it down.</p>
          <ul className="space-y-1.5">
            {FEATURES.map((f, i) => {
              const w = liveWeights[i] ?? 0
              return (
                <li key={f} className="grid grid-cols-[140px_1fr_48px] items-center gap-2 text-xs">
                  <span className="text-ink-700">{f.replace(/_/g, ' ')}</span>
                  <span className="h-2 rounded-full bg-surface-100 overflow-hidden">
                    <span className={`block h-full ${w >= 0 ? 'bg-brand-600' : 'bg-red-400'}`} style={{ width: `${Math.min(100, Math.abs(w) * 25)}%` }} />
                  </span>
                  <span className="tabular-nums text-right text-ink-900">{w.toFixed(2)}</span>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="dash-panel p-5">
          <h2 className="font-semibold text-ink-900 mb-3">Top searches (30 days)</h2>
          {searches.length === 0 ? <p className="text-sm text-ink-500">No searches recorded yet.</p> : (
            <ol className="divide-y divide-surface-100">
              {searches.map((s) => (
                <li key={s.query} className="flex justify-between py-2 text-sm">
                  <span className="text-ink-800 truncate">{s.query}</span>
                  <span className="font-semibold tabular-nums text-ink-900">{s._count._all}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  )
}
