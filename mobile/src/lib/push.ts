import { Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import * as Device from 'expo-device'
import Constants from 'expo-constants'
import { api, post } from '@/lib/api'
import { getPref, setPref } from '@/lib/storage'
import type { ReminderAnswer } from '@/lib/types'

/**
 * Push notifications: deadline reminders, admin notices and other alerts arrive
 * on the phone with sound and vibration, even when the app is closed. Tapping
 * one opens the matching screen.
 */

// Show notices while the app is open, too
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }),
})

/**
 * Answer buttons on reminders. The server sends categoryId "deadline_reminder" or
 * "profile_reminder" (src/lib/push.ts on the website); the phone shows these buttons.
 * Android shows at most three.
 */
export const ANSWER_LABELS: Record<ReminderAnswer, string> = {
  APPLIED: 'I have applied',
  GATHERING_DOCS: 'Still gathering my documents',
  REMIND_LATER: 'Remind me later',
  COMPLETE_PROFILE: 'Complete my profile',
}

const ANSWER_IDS = Object.keys(ANSWER_LABELS) as ReminderAnswer[]

let categoriesReady: Promise<unknown> | null = null
export function registerReminderButtons() {
  if (Platform.OS === 'web') return Promise.resolve()
  categoriesReady ??= Promise.all([
    Notifications.setNotificationCategoryAsync('deadline_reminder', (['APPLIED', 'GATHERING_DOCS', 'REMIND_LATER'] as const).map((id) => ({
      identifier: id,
      buttonTitle: ANSWER_LABELS[id],
      options: { opensAppToForeground: true },
    }))),
    Notifications.setNotificationCategoryAsync('profile_reminder', (['COMPLETE_PROFILE', 'REMIND_LATER'] as const).map((id) => ({
      identifier: id,
      buttonTitle: ANSWER_LABELS[id],
      options: { opensAppToForeground: true },
    }))),
  ]).catch((e) => console.warn('[push] categories failed', e))
  return categoriesReady
}

/** The answer button the student pressed on a reminder, if any. */
export function answerFrom(response: Notifications.NotificationResponse): { id: string; answer: ReminderAnswer } | null {
  const action = response.actionIdentifier as ReminderAnswer
  const id = response.notification.request.content.data?.notificationId
  if (!ANSWER_IDS.includes(action) || typeof id !== 'string') return null
  return { id, answer: action }
}

export type PushStatus = 'registered' | 'denied' | 'unsupported' | 'not-configured' | 'error'

const TOKEN_PREF = 'pushToken'

/** Android groups notifications by channel; this one buzzes and makes a sound. */
async function ensureChannel() {
  if (Platform.OS !== 'android') return
  await Notifications.setNotificationChannelAsync('updates', {
    name: 'Scholarship updates',
    description: 'Deadline reminders and notices from Xcel360',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 150, 250],
    lightColor: '#2266b1',
    sound: 'default',
    enableVibrate: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  })
}

/**
 * Ask for permission (once), get this phone's push token and register it for
 * the signed-in student. Safe to call on every launch.
 */
export async function registerForPush(): Promise<PushStatus> {
  try {
    if (Platform.OS === 'web' || !Device.isDevice) return 'unsupported'
    await ensureChannel()
    await registerReminderButtons()
    const current = await Notifications.getPermissionsAsync()
    let granted = current.granted
    if (!granted && current.canAskAgain) granted = (await Notifications.requestPermissionsAsync()).granted
    if (!granted) return 'denied'

    // Push tokens are issued per Expo project (set up with `eas init`)
    const projectId = (Constants.expoConfig?.extra?.eas?.projectId as string | undefined) ?? Constants.easConfig?.projectId
    if (!projectId) return 'not-configured'

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId })
    await api('/push', post({ token, platform: Platform.OS }))
    await setPref(TOKEN_PREF, token)
    return 'registered'
  } catch (error) {
    console.warn('[push] registration failed', error)
    return 'error'
  }
}

/**
 * Stop pushes to this phone (on sign-out). The token is forgotten only once the server has
 * removed it; otherwise it is retried on the next launch (the server accepts this without a
 * session, so it also works after the sign-out itself).
 */
export async function unregisterPush() {
  const token = await getPref(TOKEN_PREF)
  if (!token) return
  try {
    await api(`/push?token=${encodeURIComponent(token)}`, { method: 'DELETE' })
    await setPref(TOKEN_PREF, '')
  } catch {
    // Offline: keep the token so the next launch tries again
  }
}

/** Keep the app-icon badge in step with unread notifications. */
export function setBadge(count: number) {
  if (Platform.OS === 'web') return
  Notifications.setBadgeCountAsync(count).catch(() => {})
}

/** Screen to open for a notification tap (the server puts it in data.route). */
export function routeFrom(response: Notifications.NotificationResponse | null | undefined): string | null {
  const route = response?.notification.request.content.data?.route
  return typeof route === 'string' && route.startsWith('/') ? route : null
}
