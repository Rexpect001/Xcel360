import { useEffect, useRef } from 'react'
import { AppState, Platform } from 'react-native'
import { Alert } from '@/components/app-alert'
import { router } from '@/lib/router'
import * as Notifications from 'expo-notifications'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/providers/auth-provider'
import { answerFrom, registerForPush, registerReminderButtons, routeFrom } from '@/lib/push'
import { useAnswerReminder } from '@/lib/queries'

/**
 * Wires push notifications into the app:
 * - registers the phone when a student is signed in,
 * - opens the right screen when a notification is tapped (also from a cold start),
 * - refreshes the notification list and badge when one arrives or the app returns.
 */
export function PushProvider() {
  // Push only exists on phones; the web preview has no notification module
  return Platform.OS === 'web' ? null : <PhonePush />
}

function PhonePush() {
  const { status } = useAuth()
  const qc = useQueryClient()
  const handled = useRef<string | null>(null)
  const lastResponse = Notifications.useLastNotificationResponse()
  const answer = useAnswerReminder()

  // Buttons must be known before a reminder arrives
  useEffect(() => { void registerReminderButtons() }, [])

  useEffect(() => {
    if (status === 'authenticated') void registerForPush()
  }, [status])

  // A tapped notification, whether it launched the app or brought it forward.
  // Each one is opened once (the hook keeps returning the last response).
  useEffect(() => {
    if (!lastResponse) return
    const id = lastResponse.notification.request.identifier
    if (handled.current === id) return
    const picked = answerFrom(lastResponse)
    // From a cold start, wait until the saved sign-in has loaded before answering
    if (picked && status === 'loading') return
    handled.current = id

    // A button on the notification: store the answer, then open the right screen
    if (picked && status === 'authenticated') {
      Notifications.dismissNotificationAsync(id).catch(() => {})
      answer.mutate({ id: picked.id, response: picked.answer }, {
        onSuccess: (res) => Alert.alert('Thanks', res.message),
        onError: (e) => Alert.alert("Couldn't save your answer", e instanceof Error ? e.message : 'Please try again from Notifications.'),
      })
      const route = picked.answer === 'COMPLETE_PROFILE' ? '/me' : picked.answer === 'REMIND_LATER' ? '/notifications' : routeFrom(lastResponse)
      if (route) setTimeout(() => router.push(route as never), 300)
      return
    }

    const route = routeFrom(lastResponse)
    if (route) setTimeout(() => router.push(route as never), 300)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastResponse, status])

  useEffect(() => {
    const received = Notifications.addNotificationReceivedListener(() => {
      qc.invalidateQueries({ queryKey: ['notifications'] })
      qc.invalidateQueries({ queryKey: ['me'] })
    })
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') qc.invalidateQueries({ queryKey: ['notifications'] })
    })
    return () => { received.remove(); appState.remove() }
  }, [qc])

  return null
}
