'use client'

import { useEffect, useState } from 'react'
import { Loader2, Save, Smartphone } from 'lucide-react'
import toast from 'react-hot-toast'

interface AdSettings {
  enabled: boolean
  graceDays: number
  feed: { first: number; every: number; minList: number }
  interstitial: { enabled: boolean; baseCooldownSec: number; growth: number; maxPerDay: number; minViews: number }
  placements: { homeFeed: boolean; exploreFeed: boolean; detailBanner: boolean }
}

/**
 * The app's ad rules: where banners go and how often full-screen ads may show.
 * Saved on the server; the app picks them up on its next start (no app update).
 */
export default function AdSettingsPanel() {
  const [s, setS] = useState<AdSettings | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch('/api/admin/ads').then((r) => r.ok ? r.json() : null).then(setS).catch(() => setS(null))
  }, [])

  if (!s) {
    return (
      <section className="bg-white rounded-2xl border border-slate-100 p-6 text-sm text-slate-500 flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading app ad settings…
      </section>
    )
  }

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/admin/ads', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed')
      setS(data)
      toast.success('Saved. The app uses these on its next start.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  const num = (label: string, value: number, onChange: (n: number) => void, hint: string, step = 1) => (
    <label className="block">
      <span className="block text-sm font-medium text-slate-800">{label}</span>
      <input type="number" step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-28 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
      <span className="block text-xs text-slate-500 mt-1">{hint}</span>
    </label>
  )
  const check = (label: string, value: boolean, onChange: (b: boolean) => void, hint?: string) => (
    <label className="flex items-start gap-2.5 cursor-pointer">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-4 w-4" />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  )

  // How many banners a 12-card list gets with these numbers (shown so admins see the effect)
  const perTwelve = s.feed.first <= 12 ? 1 + Math.floor((12 - s.feed.first) / s.feed.every) : 0

  return (
    <section className="bg-white rounded-2xl border border-slate-100 p-6">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div className="flex items-start gap-3">
          <span className="h-10 w-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center"><Smartphone className="h-5 w-5" /></span>
          <div>
            <h2 className="font-semibold text-slate-900">App ads</h2>
            <p className="text-sm text-slate-500">Where ads appear in the app and how often. No app update needed.</p>
          </div>
        </div>
        <button type="button" onClick={save} disabled={saving} className="btn-primary disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
        </button>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Where</p>
          {check('Ads on', s.enabled, (v) => setS({ ...s, enabled: v }), 'Master switch for banners and full-screen ads')}
          {check('Home: between matches', s.placements.homeFeed, (v) => setS({ ...s, placements: { ...s.placements, homeFeed: v } }))}
          {check('Explore and topic lists', s.placements.exploreFeed, (v) => setS({ ...s, placements: { ...s.placements, exploreFeed: v } }))}
          {check('Scholarship page (below the details)', s.placements.detailBanner, (v) => setS({ ...s, placements: { ...s.placements, detailBanner: v } }))}
          {check('Full-screen ad when leaving a scholarship', s.interstitial.enabled, (v) => setS({ ...s, interstitial: { ...s.interstitial, enabled: v } }))}
        </div>
        <div className="space-y-4">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Banners in lists</p>
          {num('First ad after card', s.feed.first, (n) => setS({ ...s, feed: { ...s.feed, first: n } }), 'Between 2 and 20')}
          {num('Then one every', s.feed.every, (n) => setS({ ...s, feed: { ...s.feed, every: n } }), `cards (4 to 30). A list of 12 gets ${perTwelve} ad${perTwelve === 1 ? '' : 's'}.`)}
          {num('New users ad-free for', s.graceDays, (n) => setS({ ...s, graceDays: n }), 'days after sign-up')}
        </div>
        <div className="space-y-4">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Full-screen ads</p>
          {num('Only after', s.interstitial.minViews, (n) => setS({ ...s, interstitial: { ...s.interstitial, minViews: n } }), 'scholarships opened in a session')}
          {num('Wait at least', Math.round(s.interstitial.baseCooldownSec / 60), (n) => setS({ ...s, interstitial: { ...s.interstitial, baseCooldownSec: n * 60 } }), 'minutes between them (grows after each)')}
          {num('At most', s.interstitial.maxPerDay, (n) => setS({ ...s, interstitial: { ...s.interstitial, maxPerDay: n } }), 'per student per day')}
        </div>
      </div>
    </section>
  )
}
