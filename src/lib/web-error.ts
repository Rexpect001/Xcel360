'use client'

/**
 * Shared by app/error.tsx and app/global-error.tsx.
 *
 * After a deploy, a page that was already open asks for code files from the
 * previous version, which no longer exist ("ChunkLoadError"). Reloading once
 * fetches the new version. Other errors are reported to the Activity Log
 * (resource "app-crash", platform "web") so they can be fixed.
 */

const RELOAD_KEY = 'xcel:chunk-reload'

export function isStaleCodeError(error: Error) {
  return error?.name === 'ChunkLoadError' || /Loading (CSS )?chunk|dynamically imported module|Importing a module script failed/i.test(error?.message ?? '')
}

/** Reloads once per page per minute; returns true when a reload was started. */
export function reloadOnceForStaleCode(error: Error): boolean {
  if (!isStaleCodeError(error)) return false
  try {
    const last = JSON.parse(sessionStorage.getItem(RELOAD_KEY) ?? 'null') as { path: string; at: number } | null
    if (last && last.path === location.pathname && Date.now() - last.at < 60_000) return false
    sessionStorage.setItem(RELOAD_KEY, JSON.stringify({ path: location.pathname, at: Date.now() }))
  } catch {
    // storage blocked: still reload once
  }
  location.reload()
  return true
}

export function reportWebError(error: Error & { digest?: string }) {
  try {
    const body = JSON.stringify({
      fatal: true,
      message: `[web ${location.pathname}] ${error?.message ?? 'Unknown error'}`,
      stack: `${error?.digest ? `digest ${error.digest} · ` : ''}${navigator.userAgent} · ${error?.stack ?? ''}`,
      appVersion: 'web',
      build: 'web',
      platform: 'web',
      osVersion: '',
    })
    if (navigator.sendBeacon) navigator.sendBeacon('/api/mobile/v1/crash', new Blob([body], { type: 'application/json' }))
    else void fetch('/api/mobile/v1/crash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
  } catch {
    // never let reporting break the error screen
  }
}
