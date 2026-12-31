import { useState } from 'react'
import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import { View } from 'react-native'
import { Button, Card, Text } from '@/components/ui'
import { space, useColors } from '@/constants/theme'
import { api, post } from '@/lib/api'
import { useMe } from '@/lib/queries'

const RESULT: Record<string, string> = {
  sent: 'We sent you a new link.',
  recent: 'We just sent you a link. Please check your inbox.',
  limit: 'We have sent several links today. Please check your inbox and spam folder.',
}

/** Shown until the email is confirmed: the free credits wait for it. */
export function ConfirmEmailCard() {
  const c = useColors()
  const qc = useQueryClient()
  const me = useMe()
  const [busy, setBusy] = useState<'send' | 'check' | null>(null)
  const [note, setNote] = useState('')
  if (!me.data?.waitingCredits) return null

  const resend = async () => {
    setBusy('send')
    try {
      const { state } = await api<{ state: string }>('/auth/confirm-email', post({}))
      if (state === 'confirmed') await qc.invalidateQueries({ queryKey: ['me'] })
      setNote(RESULT[state] ?? '')
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'We could not send the email. Please try again later.')
    } finally {
      setBusy(null)
    }
  }
  const check = async () => {
    setBusy('check')
    const r = await me.refetch()
    if (r.isError) setNote('Could not check. Please try again.')
    else if (r.data?.waitingCredits) setNote('Not confirmed yet. Open the link in the email first.')
    setBusy(null)
  }

  return (
    <Card style={{ backgroundColor: c.tint, gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
        <Ionicons name="mail-unread-outline" size={20} color={c.onTint} />
        <Text variant="title" color={c.onTint} style={{ flex: 1 }}>Confirm your email to get your {me.data.waitingCredits} free credits</Text>
      </View>
      <Text variant="small" color={c.onTint} accessibilityLiveRegion="polite">{note || `Open the link we sent to ${me.data.email}. Check your spam folder too.`}</Text>
      <Button label="I have confirmed it" onPress={check} loading={busy === 'check'} style={{ minHeight: 46 }} />
      <Button label="Send the link again" kind="secondary" onPress={resend} loading={busy === 'send'} style={{ minHeight: 46 }} />
    </Card>
  )
}
