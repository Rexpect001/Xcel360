'use client'

import { useEffect, useState } from 'react'
import { GalleryHorizontal, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import LoadFailed from '@/components/ui/LoadFailed'

type Promo = { title: string; text: string; link: string; active: boolean }

/**
 * Feature promos for the app's swipeable Home cards (up to 4). They appear after the
 * student's own cards (new matches this week, deadlines, latest notice).
 */
export default function AppHighlightsPanel() {
  const [items, setItems] = useState<Promo[] | null>(null)
  const [saving, setSaving] = useState(false)

  const [failed, setFailed] = useState(false)
  const load = () => {
    setFailed(false)
    fetch('/api/admin/app-highlights').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then(setItems).catch(() => setFailed(true))
  }
  useEffect(load, [])

  const update = (i: number, patch: Partial<Promo>) => setItems((list) => list!.map((p, j) => (j === i ? { ...p, ...patch } : p)))

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/admin/app-highlights', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(items) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed')
      setItems(data)
      toast.success('Saved. Students see them next time Home loads.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="bg-white rounded-2xl border border-slate-100 p-6">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div className="flex items-start gap-3">
          <span className="h-10 w-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center"><GalleryHorizontal className="h-5 w-5" /></span>
          <div>
            <h2 className="font-semibold text-slate-900">App Home highlights</h2>
            <p className="text-sm text-slate-500">Swipeable cards at the top of the app. Your promos show after each student&apos;s own cards (new matches, deadlines, notices).</p>
          </div>
        </div>
        <button type="button" onClick={save} disabled={saving || !items} className="btn-primary disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
        </button>
      </div>

      {failed ? <LoadFailed what="the app highlights" onRetry={load} /> : !items ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> : (
        <div className="space-y-3">
          {items.map((p, i) => (
            <div key={i} className="grid md:grid-cols-[1fr_1.4fr_1fr_auto] gap-2 items-start rounded-xl border border-slate-100 p-3">
              <input value={p.title} onChange={(e) => update(i, { title: e.target.value })} maxLength={80} placeholder="Title, e.g. New: CV Builder"
                aria-label="Card title" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              <input value={p.text} onChange={(e) => update(i, { text: e.target.value })} maxLength={140} placeholder="One short line"
                aria-label="Card text" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              <input value={p.link} onChange={(e) => update(i, { link: e.target.value })} placeholder="/dashboard/tools/cv or https://…"
                aria-label="Card link" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              <div className="flex items-center gap-3 pt-1.5">
                <label className="flex items-center gap-1.5 text-xs text-slate-600">
                  <input type="checkbox" checked={p.active} onChange={(e) => update(i, { active: e.target.checked })} /> On
                </label>
                <button type="button" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Remove card" className="text-slate-400 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
          {items.length < 4 && (
            <button type="button" onClick={() => setItems([...items, { title: '', text: '', link: '', active: true }])}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
              <Plus className="h-4 w-4" /> Add a card
            </button>
          )}
        </div>
      )}
    </section>
  )
}
