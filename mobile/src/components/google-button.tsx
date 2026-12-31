import { useState } from 'react'
import { View } from 'react-native'
import { router } from '@/lib/router'
import { Button, Text } from '@/components/ui'
import { fonts, space, useColors } from '@/constants/theme'
import { useAuth } from '@/providers/auth-provider'

/**
 * "Continue with Google" plus an "or" divider. Works for both sign-in and sign-up:
 * a new Google account is created on first use.
 */
export function GoogleButton({ onError, invite }: { onError: (message: string) => void; invite?: string }) {
  const c = useColors()
  const { signInWithGoogle } = useAuth()
  const [busy, setBusy] = useState(false)

  const go = async () => {
    setBusy(true); onError('')
    try {
      if (await signInWithGoogle(invite)) {
        if (router.canGoBack()) router.back()
        else router.replace('/home')
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Google sign-in failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ gap: space.md }}>
      <Button label="Continue with Google" kind="secondary" icon="logo-google" onPress={go} loading={busy} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
        <Text variant="caption" muted style={{ fontFamily: fonts.display }}>or use your email</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
      </View>
    </View>
  )
}
