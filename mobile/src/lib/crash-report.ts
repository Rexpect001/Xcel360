import { Platform } from 'react-native'
import Constants from 'expo-constants'

/**
 * Sends fatal JavaScript errors to the server before the app closes, so a crash on a
 * student's phone shows up in Admin > Activity (search "app-crash") with its message and stack.
 * Imported first in app/_layout.tsx so it is in place before anything else loads.
 */
const API = ((process.env.EXPO_PUBLIC_API_URL ?? (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? 'https://thexcel360.com') as string).replace(/\/$/, '')

type Handler = (error: unknown, isFatal?: boolean) => void
const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => Handler; setGlobalHandler: (h: Handler) => void } }

export function reportError(error: unknown, fatal: boolean): Promise<void> {
  const e = error instanceof Error ? error : new Error(String(error))
  const body = JSON.stringify({
    message: e.message?.slice(0, 500),
    stack: e.stack?.slice(0, 3000),
    fatal,
    platform: Platform.OS,
    osVersion: String(Platform.Version),
    appVersion: Constants.expoConfig?.version,
    build: Constants.expoConfig?.android?.versionCode ?? null,
  })
  const send = fetch(`${API}/api/mobile/v1/crash`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).then(() => {}).catch(() => {})
  // Give the report up to 2.5 seconds before the app is allowed to close
  return Promise.race([send, new Promise<void>((r) => setTimeout(r, 2500))])
}

if (Platform.OS !== 'web' && g.ErrorUtils) {
  const previous = g.ErrorUtils.getGlobalHandler()
  g.ErrorUtils.setGlobalHandler((error, isFatal) => {
    void reportError(error, !!isFatal).finally(() => previous(error, isFatal))
  })
}
