'use client'

import { askConfirm, askText } from '@/components/ui/AskDialog'
import { useEffect, useState } from 'react'
import { Coins, Loader2, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { WRITING_TOOLS, type ToolId } from '@/lib/writing-tools'
import type { CreditSettings, PackSetting } from '@/lib/credit-settings'

const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`
const input = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm'

/**
 * Credits & pricing: tool prices, packs, free credits, referral and ad rewards, and offers.
 * Saved on the server; the website and the app use the new values within 30 seconds.
 */
export default function CreditSettingsPanel() {
  const [s, setS] = useState<CreditSettings | null>(null)
  const [defaults, setDefaults] = useState<CreditSettings | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch('/api/admin/credit-settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setS(d.settings); setDefaults(d.defaults) } })
      .catch(() => setS(null))
  }, [])

  if (!s) {
    return (
      <section className="bg-white rounded-2xl border border-slate-100 p-6 text-sm text-slate-500 flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading credit settings…
      </section>
    )
  }

  const set = (patch: Partial<CreditSettings>) => setS({ ...s, ...patch })
  const setPack = (i: number, patch: Partial<PackSetting>) => set({ packs: s.packs.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  const num = (v: string) => (v === '' ? 0 : Math.round(Number(v)))

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/admin/credit-settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed')
      setS(data.settings)
      toast.success('Saved. The website and app use the new values within a minute.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  // Cheapest Naira per credit on the website, to show what each tool costs in money
  const active = s.packs.filter((p) => p.active)
  const perCredit = active.length ? Math.min(...active.map((p) => p.priceNaira / p.credits)) : 0

  return (
    <section className="bg-white rounded-2xl border border-slate-100 p-6 space-y-7">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="h-10 w-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center"><Coins className="h-5 w-5" /></span>
          <div>
            <h2 className="font-semibold text-slate-900">Credits & pricing</h2>
            <p className="text-sm text-slate-500">Prices, packs, free credits, rewards and offers. Changes apply to the website and the app without an update.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {defaults && (
            <button type="button" onClick={async () => { if ((await askConfirm('Put every value back to the original defaults?', { details: 'Nothing is saved until you press Save.', yes: 'Reset values' }))) setS(defaults) }}
              className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
              <RotateCcw className="h-4 w-4" /> Defaults
            </button>
          )}
          <button type="button" onClick={save} disabled={saving} className="btn-primary disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
          </button>
        </div>
      </div>

      {/* Tool prices */}
      <div>
        <h3 className="text-sm font-semibold text-slate-800 mb-1">Credits per new draft</h3>
        <p className="text-xs text-slate-500 mb-3">Fixing issues and restoring versions stay free. Students never see these numbers, only their balance.</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(Object.keys(s.toolCredits) as ToolId[]).map((id) => (
            <label key={id} className="text-xs text-slate-600">
              {WRITING_TOOLS[id]?.name ?? id}
              <input type="number" min={1} value={s.toolCredits[id]} className={input}
                onChange={(e) => set({ toolCredits: { ...s.toolCredits, [id]: num(e.target.value) } })} />
              {perCredit > 0 && <span className="text-[11px] text-slate-400">≈ {naira(s.toolCredits[id] * perCredit)} at the best website price</span>}
            </label>
          ))}
        </div>
      </div>

      {/* Packs */}
      <div>
        <h3 className="text-sm font-semibold text-slate-800 mb-1">Credit packs</h3>
        <p className="text-xs text-slate-500 mb-3">
          The website price is what Paystack charges. Play Store prices are set in Play Console: create an in-app product with the same
          product id, and enter its price here so revenue reports are right. Pack ids can&apos;t change once students have bought them.
        </p>
        <div className="space-y-3">
          {s.packs.map((p, i) => (
            <div key={i} className="rounded-xl border border-slate-100 p-3 grid gap-2 md:grid-cols-6">
              <label className="text-xs text-slate-600 md:col-span-2">Name
                <input value={p.name} maxLength={40} onChange={(e) => setPack(i, { name: e.target.value })} className={input} />
              </label>
              <label className="text-xs text-slate-600">Credits
                <input type="number" min={1} value={p.credits} onChange={(e) => setPack(i, { credits: num(e.target.value) })} className={input} />
              </label>
              <label className="text-xs text-slate-600">Website price (₦)
                <input type="number" min={100} value={p.priceNaira} onChange={(e) => setPack(i, { priceNaira: num(e.target.value) })} className={input} />
              </label>
              <label className="text-xs text-slate-600">Play product id
                <input value={p.playProductId} placeholder="not in the app" onChange={(e) => setPack(i, { playProductId: e.target.value.trim().toLowerCase() })} className={input} />
              </label>
              <label className="text-xs text-slate-600">Play price (₦)
                <input type="number" min={0} value={p.playPriceNaira ?? ''} placeholder="from Play Console"
                  onChange={(e) => setPack(i, { playPriceNaira: e.target.value === '' ? null : num(e.target.value) })} className={input} />
              </label>
              <label className="text-xs text-slate-600 md:col-span-4">Description
                <input value={p.blurb} maxLength={200} onChange={(e) => setPack(i, { blurb: e.target.value })} className={input} />
              </label>
              <div className="md:col-span-2 flex items-end gap-4 pb-2 text-xs text-slate-600">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={p.active} onChange={(e) => setPack(i, { active: e.target.checked })} /> On sale</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={p.featured} onChange={(e) => setPack(i, { featured: e.target.checked })} /> Best value</label>
                <span className="text-slate-400">id: {p.id}</span>
                {s.packs.length > 1 && (
                  <button type="button" aria-label={`Remove ${p.name}`} title="Remove (or untick On sale to keep its history tidy)"
                    onClick={async () => (await askConfirm(`Remove the ${p.name} pack?`, { yes: 'Remove', danger: true })) && set({ packs: s.packs.filter((_, j) => j !== i) })}
                    className="ml-auto text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                )}
              </div>
              <p className="md:col-span-6 text-[11px] text-slate-400">
                {p.credits > 0 && `${naira(p.priceNaira / p.credits)} per credit on the website`}
                {p.playPriceNaira ? ` · in the app ${naira(p.playPriceNaira)}, about ${naira(p.playPriceNaira * 0.85)} after Google's 15%` : ''}
              </p>
            </div>
          ))}
        </div>
        {s.packs.length < 6 && (
          <button type="button"
            onClick={async () => {
              const name = (await askText('Name the new pack', { placeholder: 'e.g. Mega', yes: 'Add pack' }))?.trim()
              if (!name) return
              const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || `pack-${s.packs.length + 1}`
              if (s.packs.some((p) => p.id === id)) return toast.error('A pack with that name already exists')
              set({ packs: [...s.packs, { id, name, credits: 1000, priceNaira: 35000, blurb: '', featured: false, active: false, playProductId: '', playPriceNaira: null }] })
            }}
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
            <Plus className="h-4 w-4" /> Add a pack
          </button>
        )}
      </div>

      {/* Offer */}
      <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-4">
        <div className="flex items-center justify-between gap-3 mb-2">
          <h3 className="text-sm font-semibold text-slate-800">Offer / discount</h3>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={s.promo.active} onChange={(e) => set({ promo: { ...s.promo, active: e.target.checked } })} /> Running
          </label>
        </div>
        <p className="text-xs text-slate-500 mb-3">
          Bonus credits work everywhere, including the Play Store app. A price discount only changes the website price;
          for the app, lower the price in Play Console (or use bonus credits instead).
        </p>
        <div className="grid sm:grid-cols-4 gap-3">
          <label className="text-xs text-slate-600">Label
            <input value={s.promo.label} maxLength={40} placeholder="e.g. Back to school" onChange={(e) => set({ promo: { ...s.promo, label: e.target.value } })} className={input} />
          </label>
          <label className="text-xs text-slate-600">Website discount (%)
            <input type="number" min={0} max={90} value={s.promo.percentOff} onChange={(e) => set({ promo: { ...s.promo, percentOff: num(e.target.value) } })} className={input} />
          </label>
          <label className="text-xs text-slate-600">Bonus credits (%)
            <input type="number" min={0} max={200} value={s.promo.bonusPercent} onChange={(e) => set({ promo: { ...s.promo, bonusPercent: num(e.target.value) } })} className={input} />
          </label>
          <label className="text-xs text-slate-600">Ends (optional)
            <input type="datetime-local" value={s.promo.endsAt ? toLocalInput(s.promo.endsAt) : ''}
              onChange={(e) => set({ promo: { ...s.promo, endsAt: e.target.value ? new Date(e.target.value).toISOString() : null } })} className={input} />
          </label>
        </div>
      </div>

      {/* Free credits and rewards */}
      <div>
        <h3 className="text-sm font-semibold text-slate-800 mb-3">Free credits and rewards</h3>
        <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <label className="text-xs text-slate-600">Welcome credits
            <input type="number" min={10} value={s.freeCredits} onChange={(e) => set({ freeCredits: num(e.target.value) })} className={input} />
            <span className="text-[11px] text-slate-400">New accounts only</span>
          </label>
          <label className="text-xs text-slate-600">Per referral (each side)
            <input type="number" min={0} value={s.referralCredits} onChange={(e) => set({ referralCredits: num(e.target.value) })} className={input} />
            <span className="text-[11px] text-slate-400">0 turns referrals off</span>
          </label>
          <label className="text-xs text-slate-600">Max referral rewards
            <input type="number" min={0} value={s.referralMaxRewards} onChange={(e) => set({ referralMaxRewards: num(e.target.value) })} className={input} />
          </label>
          <label className="text-xs text-slate-600">Credits per ad watched
            <input type="number" min={0} value={s.adRewardCredits} onChange={(e) => set({ adRewardCredits: num(e.target.value) })} className={input} />
            <span className="text-[11px] text-slate-400">0 turns them off</span>
          </label>
          <label className="text-xs text-slate-600">Ad rewards per day
            <input type="number" min={0} max={20} value={s.adRewardsPerDay} onChange={(e) => set({ adRewardsPerDay: num(e.target.value) })} className={input} />
          </label>
          <label className="text-xs text-slate-600">Ad-free days after buying
            <input type="number" min={0} max={60} value={s.adFreeDays} onChange={(e) => set({ adFreeDays: num(e.target.value) })} className={input} />
          </label>
        </div>
      </div>
    </section>
  )
}

/** ISO -> value for <input type="datetime-local"> in the admin's own time zone. */
function toLocalInput(iso: string) {
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
