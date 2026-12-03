'use client'

/**
 * Browser-side event tracking for the recommender (phase 1).
 * Events queue up and go out in one small request every few seconds, or with
 * sendBeacon when the page is hidden, so tracking never slows the page down.
 */

export type TrackType = 'VIEW' | 'DWELL' | 'APPLY_CLICK' | 'SEARCH' | 'DISMISS' | 'SHARE'

export interface TrackEvent {
  type: TrackType
  opportunityId?: string
  surface?: string
  position?: number
  query?: string
  filters?: Record<string, string | number | boolean | null>
  dwellMs?: number
}

const ENDPOINT = '/api/track'
let queue: TrackEvent[] = []
let timer: number | null = null
let bound = false

function flush(useBeacon = false) {
  if (timer) { window.clearTimeout(timer); timer = null }
  if (!queue.length) return
  const body = JSON.stringify({ events: queue.splice(0, 25) })
  try {
    if (useBeacon && navigator.sendBeacon) {
      navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain' }))
    } else {
      void fetch(ENDPOINT, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {})
    }
  } catch {
    // never let tracking break the page
  }
  if (queue.length) flush(useBeacon)
}

export function track(event: TrackEvent) {
  if (typeof window === 'undefined') return
  if (navigator.doNotTrack === '1') return // respect the browser's Do Not Track setting
  queue.push(event)
  if (!bound) {
    bound = true
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true) })
    window.addEventListener('pagehide', () => flush(true))
  }
  if (queue.length >= 20) flush()
  else if (!timer) timer = window.setTimeout(() => flush(), 4000)
}

/** Send right away (before navigating away to an external site). */
export function trackNow(event: TrackEvent) {
  track(event)
  flush(true)
}
