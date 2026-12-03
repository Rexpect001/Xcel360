import { useLayoutEffect } from 'react'
import { router as globalRouter, useRouter } from 'expo-router'

/**
 * A crash-safe stand-in for expo-router's global `router`.
 *
 * On Android, pressing Back on the first screen closes the screen but keeps the JavaScript
 * running. When the app is reopened, the new navigator binds the global router, and only
 * then does the old navigator's cleanup run and unbind it. From then on every
 * `router.push(...)` threw "The imperative router is unavailable before the first render
 * has finished" (seen in Admin > Activity as app-crash, build 6).
 *
 * This module routes calls through the router of the navigator that is mounted now
 * (captured by <RouterBinder /> in app/_layout.tsx). A late cleanup from an old navigator
 * can't clear a newer one. Import `router` from here, not from 'expo-router'.
 */
type Router = ReturnType<typeof useRouter>

let live: Router | null = null

/** Render once inside the root navigator so `router` below always targets the live tree. */
export function RouterBinder() {
  const r = useRouter()
  useLayoutEffect(() => {
    live = r
    return () => { if (live === r) live = null }
  }, [r])
  return null
}

const current = (): Router => live ?? globalRouter

/** Every method (push, replace, back, canGoBack, ...) is looked up on the live router at call time. */
export const router: Router = new Proxy({} as Router, {
  get(_target, key) {
    const r = current() as unknown as Record<PropertyKey, unknown>
    const value = r[key]
    return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(r) : value
  },
})
