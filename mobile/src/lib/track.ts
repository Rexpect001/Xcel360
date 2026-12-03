import { AppState, Platform } from 'react-native'
import { api, post } from '@/lib/api'
import { getPref, setPref } from '@/lib/storage'

/**
 * What the student does in the app (opened a scholarship, how long they read it,
 * Apply taps, searches, "Not for me"). The server learns from it to rank matches
 * better. Events batch up and send every few seconds; failures are dropped quietly.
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

let queue: TrackEvent[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let deviceId: string | null = null
let listening = false

async function getDeviceId() {
  if (deviceId) return deviceId
  deviceId = await getPref('deviceId')
  if (!deviceId) {
    deviceId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
    await setPref('deviceId', deviceId)
  }
  return deviceId
}

export async function flushEvents() {
  if (timer) { clearTimeout(timer); timer = null }
  if (!queue.length) return
  const batch = queue.splice(0, 25)
  try {
    await api('/events', post({ events: batch, deviceId: await getDeviceId() }))
  } catch {
    // offline or signed out mid-request: not worth retrying
  }
  if (queue.length) void flushEvents()
}

export function track(event: TrackEvent) {
  if (Platform.OS === 'web') return
  queue.push(event)
  if (!listening) {
    listening = true
    AppState.addEventListener('change', (s) => { if (s !== 'active') void flushEvents() })
  }
  if (queue.length >= 20) void flushEvents()
  else if (!timer) timer = setTimeout(() => { void flushEvents() }, 5000)
}
