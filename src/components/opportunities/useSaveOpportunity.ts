'use client'

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { toast } from 'react-hot-toast'

/** Bookmark button state, shared by the listing card and the dashboard match row. */
export function useSaveOpportunity(opportunityId: string) {
  const { data: session } = useSession()
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    if (!session) {
      toast.error('Sign in to save opportunities')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/saved', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ opportunityId }),
      })
      if (res.ok || res.status === 409) {
        setSaved(true)
        toast.success('Saved to your dashboard')
      } else {
        toast.error('Could not save right now')
      }
    } catch {
      toast.error('Something went wrong')
    } finally {
      setSaving(false)
    }
  }

  return { saved, saving, save }
}
