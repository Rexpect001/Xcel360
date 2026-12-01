'use client'
import { useState } from 'react'
import { signOut } from 'next-auth/react'

export default function DeleteAccountForm({ email }: { email: string }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const remove = async () => {
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/account/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: text }) })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? 'Could not delete the account.')
      await signOut({ callbackUrl: '/?deleted=1' })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the account.')
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-6 space-y-4">
      <p>You are signed in as <strong>{email}</strong>. Type <strong>DELETE</strong> to confirm.</p>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="DELETE" className="w-full rounded-lg border border-red-200 px-3 py-2" aria-label="Type DELETE to confirm" />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button type="button" onClick={remove} disabled={text !== 'DELETE' || busy} className="rounded-lg bg-red-600 text-white font-semibold px-5 py-2.5 disabled:opacity-40">
        {busy ? 'Deleting...' : 'Permanently delete my account'}
      </button>
    </div>
  )
}
