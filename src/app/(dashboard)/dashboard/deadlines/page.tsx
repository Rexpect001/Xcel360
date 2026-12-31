'use client'
import { useState, useEffect } from 'react'
import { Calendar, Clock, AlertTriangle, CheckCircle } from 'lucide-react'
import { ApplicationWithOpportunity } from '@/types'
import { deadlineInfo, isClosed } from '@/lib/opportunity-display'
import Link from 'next/link'
import XcelLoader from '@/components/ui/XcelLoader'

export default function DeadlinesPage() {
  const [apps, setApps] = useState<ApplicationWithOpportunity[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/applications')
      .then((r) => r.json())
      .then((data) => { setApps(Array.isArray(data) ? data : []); setLoading(false) })
  }, [])

  const upcoming = apps
    .filter((a) => !isClosed(a.opportunity))
    .sort((a, b) => (deadlineInfo(a.opportunity.deadline).days ?? 9999) - (deadlineInfo(b.opportunity.deadline).days ?? 9999))

  const past = apps.filter((a) => isClosed(a.opportunity))

  if (loading) {
    return <XcelLoader variant="page" label="Checking your deadlines" />
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-3xl text-ink-900">Deadline Tracker</h1>
        <p className="text-ink-500 mt-1">{upcoming.length} upcoming deadline{upcoming.length !== 1 ? 's' : ''}</p>
      </div>

      {upcoming.length === 0 && past.length === 0 ? (
        <div className="bg-white rounded-2xl border border-surface-200 p-16 text-center">
          <Calendar className="h-12 w-12 text-ink-200 mx-auto mb-3" />
          <p className="text-ink-500 mb-4">No deadlines to track. Start by saving and tracking scholarships.</p>
          <Link
            href="/opportunities"
            className="inline-flex items-center gap-2 bg-brand-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-brand-700 transition-colors"
          >
            Browse Opportunities
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {upcoming.map((app, i) => {
            const { days, date } = deadlineInfo(app.opportunity.deadline)
            const isUrgent = days !== null && days <= 7
            const isModerate = days !== null && days <= 30

            return (
              <div key={app.id} className="flex gap-4">
                {/* Timeline dot */}
                <div className="flex flex-col items-center">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      isUrgent ? 'bg-red-100' : isModerate ? 'bg-brand-100' : 'bg-green-100'
                    }`}
                  >
                    {isUrgent ? (
                      <AlertTriangle className="h-5 w-5 text-red-600" />
                    ) : (
                      <Clock className={`h-5 w-5 ${isModerate ? 'text-brand-600' : 'text-green-600'}`} />
                    )}
                  </div>
                  {i < upcoming.length - 1 && <div className="w-0.5 bg-surface-200 flex-1 my-1 min-h-4" />}
                </div>

                {/* Card */}
                <div
                  className={`flex-1 bg-white rounded-2xl border p-5 mb-2 ${
                    isUrgent ? 'border-red-200' : isModerate ? 'border-brand-200' : 'border-surface-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-ink-900 leading-snug">{app.opportunity.title}</h3>
                      <p className="text-sm text-ink-500 mt-0.5">{app.opportunity.hostOrg}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div
                        className={`text-2xl font-bold ${
                          isUrgent ? 'text-red-600' : isModerate ? 'text-brand-600' : 'text-green-600'
                        }`}
                      >
                        {days === null ? 'Open' : days === 0 ? 'Today' : days}
                      </div>
                      <div
                        className={`text-xs ${
                          isUrgent ? 'text-red-500' : isModerate ? 'text-brand-500' : 'text-green-500'
                        }`}
                      >
                        {days === null ? 'no deadline' : days === 0 ? 'last day' : days === 1 ? 'day left' : 'days left'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 mt-3 text-xs text-ink-500">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {date}
                    </span>
                    <span>{app.checklist.filter((c) => c.completed).length}/{app.checklist.length} docs ready</span>
                  </div>

                  {isUrgent && (
                    <div className="mt-3 px-3 py-2 bg-red-50 rounded-lg text-xs text-red-700 font-medium">
                      {days === 0 ? 'This closes today. Send it now.' : `This closes in ${days} ${days === 1 ? 'day' : 'days'}. Make sure everything is ready.`}
                    </div>
                  )}
                </div>
              </div>
            )
          })}

          {past.length > 0 && (
            <div className="mt-6">
              <h2 className="text-sm font-medium text-ink-400 uppercase tracking-wider mb-3">Past Deadlines</h2>
              {past.map((app) => (
                <div key={app.id} className="flex gap-4">
                  <div className="w-10 h-10 rounded-xl bg-surface-100 flex items-center justify-center flex-shrink-0">
                    <CheckCircle className="h-5 w-5 text-ink-400" />
                  </div>
                  <div className="flex-1 bg-white rounded-2xl border border-surface-200 p-5 mb-2 opacity-60">
                    <h3 className="font-medium text-ink-700">{app.opportunity.title}</h3>
                    <p className="text-xs text-ink-400 mt-0.5">Deadline: {deadlineInfo(app.opportunity.deadline).date}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
