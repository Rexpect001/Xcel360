import Link from 'next/link'
import RevalidateButton from '@/components/admin/RevalidateButton'
import DashBand from '@/components/dashboard/DashBand'
import { formatNaira } from '@/lib/billing'

export interface AdminHomeProps {
  /** Admin sections this role may open; anything else is left out. */
  sections: string[]
  todo: { closing: number; noHost: number; noFunding: number; badDates: number; emailDrafts: number; emailsWaiting: number; mailFailed: number; mailExpired: number }
  /** Why today's automatic social posts are stuck, if they are. */
  social: string | null
  listings: { scholarships: number; jobs: number; internships: number }
  totals: { users: number; newUsers: number; drafts: number; salesNaira: number }
  lastDay: { label: string; value: number }[]
}

const textLink = 'inline-block py-1.5 text-sm font-bold text-brand-700 hover:underline'
const h2 = 'font-display text-xl font-bold text-ink-900'

/** Admin overview: what needs doing, key numbers, listings, and the last 24 hours. */
export default function AdminHome({ sections, todo, social, listings, totals, lastDay }: AdminHomeProps) {
  const can = (s: string) => sections.includes(s)
  const live = listings.scholarships + listings.jobs + listings.internships
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

  const tasks = [
    { n: social ? '!' : 0, section: '/social', query: '', title: 'Social posts are stuck', text: social ?? '', cta: 'Open' },
    { n: todo.mailFailed, section: '/email', query: '', title: plural(todo.mailFailed, 'Email could not be delivered', 'Emails could not be delivered'), text: 'In the last 3 days, after several tries', cta: 'Open' },
    { n: todo.mailExpired, section: '/email', query: '', title: plural(todo.mailExpired, 'Email was not sent in time', 'Emails were not sent in time'), text: 'Your daily email limit was used up. A bigger Resend plan fixes this.', cta: 'Open' },
    { n: todo.closing, section: '/opportunities', query: '?show=closing', title: plural(todo.closing, 'Scholarship closes this week', 'Scholarships close this week'), text: 'Check they are still correct', cta: 'Review' },
    { n: todo.noHost, section: '/opportunities', query: '?show=nohost', title: plural(todo.noHost, 'Scholarship has no host name', 'Scholarships have no host name'), text: 'Add who is offering them', cta: 'Fix' },
    { n: todo.noFunding, section: '/opportunities', query: '?show=nofunding', title: plural(todo.noFunding, 'Scholarship does not say what is paid for', 'Scholarships do not say what is paid for'), text: 'Check the official page and choose the funding', cta: 'Fix' },
    { n: todo.badDates, section: '/opportunities', query: '?show=baddate', title: plural(todo.badDates, 'Scholarship has a wrong date', 'Scholarships have a wrong date'), text: 'The deadline is before 2025', cta: 'Fix' },
    { n: todo.emailsWaiting, section: '/email', query: '?tab=outbox', title: plural(todo.emailsWaiting, 'Email still sending', 'Emails still sending'), text: 'See how many are left', cta: 'Open' },
    { n: todo.emailDrafts, section: '/email', query: '?tab=drafts', title: plural(todo.emailDrafts, 'Email draft not sent', 'Email drafts not sent'), text: 'Finish or delete them', cta: 'Open' },
  ].filter((t) => t.n !== 0 && can(t.section))

  const numbers = [
    { label: 'Users', value: totals.users.toLocaleString('en'), hint: `${totals.newUsers.toLocaleString('en')} joined in 30 days`, good: totals.newUsers > 0, section: '/users' },
    { label: 'Live listings', value: live.toLocaleString('en'), hint: `${todo.closing} scholarships close this week`, section: '/opportunities' },
    { label: 'AI drafts, 30 days', value: totals.drafts.toLocaleString('en'), hint: 'See who uses credits', section: '/credits' },
    { label: 'Credit sales, 30 days', value: formatNaira(totals.salesNaira), hint: 'Test purchases not counted', section: '/credits' },
  ].filter((n) => can(n.section))

  const types = [
    { label: 'Scholarships', value: listings.scholarships, section: '/opportunities', manage: '', add: '?new=1' },
    { label: 'Jobs', value: listings.jobs, section: '/jobs', manage: '?type=JOB', add: '?new=JOB' },
    { label: 'Internships', value: listings.internships, section: '/jobs', manage: '?type=INTERNSHIP', add: '?new=INTERNSHIP' },
  ].filter((t) => can(t.section))

  return (
    <div>
      <DashBand
        aside={tasks.length > 0 && (
          <section aria-labelledby="todo" className="rounded-2xl border border-brand-200 bg-white p-4 sm:p-5">
            <h2 id="todo" className="text-[17px] font-bold text-ink-900">To do</h2>
            <ul className="divide-y divide-surface-100">
              {tasks.map((t) => (
                <li key={t.title} className="flex items-center gap-3.5 py-3 last:pb-0">
                  <span className="min-w-[44px] text-center text-2xl font-bold text-brand-800 tabular-nums">{t.n}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold leading-snug text-ink-900">{t.title}</span>
                    <span className="block text-sm text-ink-400">{t.text}</span>
                  </span>
                  <Link href={`/admin${t.section}${t.query}`} aria-label={`${t.cta}: ${t.n} ${t.title}`} className="shrink-0 rounded-lg border border-brand-300 px-4 py-2.5 text-sm font-bold text-brand-700 hover:bg-brand-50">{t.cta}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      >
        <h1 className="font-display text-[26px] sm:text-[30px] font-bold leading-[1.2] text-ink-900">
          {tasks.length === 0 ? 'Everything is up to date' : `${tasks.length} thing${tasks.length === 1 ? ' needs' : 's need'} your attention`}
        </h1>
        <p className="mt-2 text-base text-ink-600">{live.toLocaleString('en')} listings are live on the site.</p>
        <div className="mt-5 flex flex-wrap items-start gap-2.5">
          {can('/opportunities') && <Link href="/admin/opportunities?new=1" className="btn-primary !px-5">Post a scholarship</Link>}
          {can('/email') && <Link href="/admin/email" className="btn-light !px-5">Write an email</Link>}
          <RevalidateButton />
        </div>
      </DashBand>

      {numbers.length > 0 && (
        <nav aria-label="Key numbers" className="mb-9 grid grid-cols-2 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none gap-px overflow-hidden rounded-2xl border border-surface-200 bg-surface-200">
          {numbers.map((n) => (
            <Link key={n.label} href={`/admin${n.section}`} className="bg-white px-4 py-4 sm:px-5 hover:bg-surface-50">
              <span className="block text-[28px] font-bold leading-tight text-ink-900 tabular-nums">{n.value}</span>
              <span className="block text-[15px] text-ink-600">{n.label}</span>
              <span className={n.good ? 'mt-0.5 block text-sm font-bold text-emerald-700' : 'mt-0.5 block text-sm text-ink-400'}>{n.hint}</span>
            </Link>
          ))}
        </nav>
      )}

      <div className="grid gap-9 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-start">
        {types.length > 0 && (
          <section>
            <h2 className={h2}>Live listings</h2>
            <ul className="mt-1.5 divide-y divide-surface-200 border-b border-surface-200">
              {types.map((t) => (
                <li key={t.label} className="flex items-center gap-4 sm:gap-6 py-1.5">
                  <span className="flex-1 font-bold text-ink-900">{t.label}</span>
                  <span className="text-ink-700 tabular-nums">{t.value.toLocaleString('en')}</span>
                  <Link href={`/admin${t.section}${t.manage}`} aria-label={`Manage ${t.label.toLowerCase()}`} className={`${textLink} py-2`}>Manage</Link>
                  <Link href={`/admin${t.section}${t.add}`} aria-label={`Add new: ${t.label.toLowerCase()}`} className={`${textLink} py-2`}>Add new</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={h2}>Last 24 hours</h2>
            {can('/activity') && <Link href="/admin/activity" className={textLink}>Activity log</Link>}
          </div>
          <dl className="mt-1.5 divide-y divide-surface-200 border-b border-surface-200">
            {lastDay.map((d) => (
              <div key={d.label} className="flex justify-between py-3.5"><dt className="text-ink-700">{d.label}</dt><dd className="font-bold text-ink-900 tabular-nums">{d.value.toLocaleString('en')}</dd></div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  )
}
