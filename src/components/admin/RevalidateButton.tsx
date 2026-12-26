'use client'
import { useState } from 'react'
import { RefreshCw, CheckCircle } from 'lucide-react'

export default function RevalidateButton() {
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle')

  const handleClick = async () => {
    setState('loading')
    try {
      await fetch('/api/admin/revalidate', { method: 'POST', body: JSON.stringify({}) })
      setState('done')
      setTimeout(() => setState('idle'), 3000)
    } catch {
      setState('idle')
    }
  }

  return (
    <button
      onClick={handleClick}
      disabled={state === 'loading'}
      className="btn-light !px-5 disabled:opacity-60"
    >
      {state === 'done' ? (
        <><CheckCircle className="h-4 w-4" /> Pages refreshed</>
      ) : (
        <><RefreshCw className={`h-4 w-4 ${state === 'loading' ? 'animate-spin' : ''}`} /> Refresh pages</>
      )}
    </button>
  )
}
