'use client'

import { useEffect } from 'react'
import { track } from '@/lib/track'

/**
 * Records that a listing page was opened, and how long it was read (visible time only).
 * Renders nothing. The page stays cached (ISR): this runs in the browser.
 */
export default function TrackView({ opportunityId }: { opportunityId: string }) {
  useEffect(() => {
    const from = new URLSearchParams(window.location.search).get('from') ?? undefined
    track({ type: 'VIEW', opportunityId, surface: from?.slice(0, 30).replace(/[^a-z0-9_-]/gi, '') || 'detail' })

    let visibleSince: number | null = document.visibilityState === 'visible' ? Date.now() : null
    let total = 0
    let sent = false
    const pause = () => { if (visibleSince) { total += Date.now() - visibleSince; visibleSince = null } }
    const report = () => {
      pause()
      if (!sent && total >= 5000) {
        sent = true
        track({ type: 'DWELL', opportunityId, dwellMs: Math.min(total, 3 * 3600e3) })
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') report()
      else if (!sent) visibleSince = Date.now()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      report()
    }
  }, [opportunityId])

  return null
}
