import { Appearance, Platform } from 'react-native'
import { getPref, setPref } from '@/lib/storage'

/**
 * Light / Dark / Automatic. The app's colours follow useColorScheme(); overriding the
 * scheme here switches the whole app without touching any screen.
 */
export type ThemePref = 'system' | 'light' | 'dark'
const KEY = 'themePref'

function apply(pref: ThemePref) {
  if (Platform.OS === 'web') return
  try {
    Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref)
  } catch {
    // Older Android versions: stay on the system setting
  }
}

export async function loadThemePref(): Promise<ThemePref> {
  const v = (await getPref(KEY).catch(() => null)) as ThemePref | null
  const pref: ThemePref = v === 'light' || v === 'dark' ? v : 'system'
  apply(pref)
  return pref
}

export async function saveThemePref(pref: ThemePref) {
  apply(pref)
  await setPref(KEY, pref).catch(() => {})
}
