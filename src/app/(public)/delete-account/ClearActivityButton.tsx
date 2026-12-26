'use client'
import { askConfirm } from '@/components/ui/AskDialog'
import { useState } from 'react'

/** Clears the signed-in student's suggestion history without touching the account. */
export default function ClearActivityButton() {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const clear = async () => {
    if (!(await askConfirm('Clear your activity history?', { details: 'Your suggestions will start fresh. Your account, profile, saved list and drafts stay.', yes: 'Clear history', danger: true }))) return
    setState('busy')
    const res = await fetch('/api/account/activity', { method: 'DELETE' }).catch(() => null)
    setState(res?.ok ? 'done' : 'error')
  }
  if (state === 'done') return <p className="text-sm font-semibold text-emerald-700">Done. Your activity history has been deleted.</p>
  return (
    <div className="space-y-2">
      <button type="button" onClick={clear} disabled={state === 'busy'} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">
        {state === 'busy' ? 'Clearing…' : 'Clear my activity history'}
      </button>
      {state === 'error' && <p className="text-sm text-red-700">Could not clear it. Please try again.</p>}
    </div>
  )
}
