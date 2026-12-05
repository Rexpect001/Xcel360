import { useEffect } from 'react'
import { Image, Pressable, View } from 'react-native'
import { router } from '@/lib/router'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { BrandBackdrop } from '@/components/brand-backdrop'
import { Button, Text } from '@/components/ui'
import { fonts, space } from '@/constants/theme'
import { Ionicons } from '@expo/vector-icons'
import { roundDown, useOpenCount } from '@/lib/queries'

const LOGO = require('../../assets/xcel-white.png')

const PILLS: { icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { icon: 'sparkles', label: 'Matched to you' },
  { icon: 'alarm-outline', label: 'Deadline alerts' },
  { icon: 'create-outline', label: 'AI CV & SOP' },
]

/** First screen for anyone signed out: the logo, what Xcel360 does, and three ways in. */
export default function Welcome() {
  const insets = useSafeAreaInsets()
  const reduce = useReducedMotion()
  const n = useOpenCount().data
  const logo = useSharedValue(reduce ? 1 : 0)
  const actions = useSharedValue(reduce ? 1 : 0)

  useEffect(() => {
    if (reduce) return
    logo.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })
    actions.value = withDelay(450, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }))
  }, [reduce, logo, actions])

  const logoStyle = useAnimatedStyle(() => ({ opacity: logo.value, transform: [{ scale: 0.92 + logo.value * 0.08 }] }))
  const actionsStyle = useAnimatedStyle(() => ({ opacity: actions.value, transform: [{ translateY: (1 - actions.value) * 24 }] }))

  // Home sits underneath, so Back from sign-in/up lands somewhere useful
  const go = (to: '/sign-in' | '/sign-up' | '/home') => {
    router.replace('/home')
    if (to !== '/home') router.push(to)
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#0e2643' }}>
      <StatusBar style="light" />
      <BrandBackdrop />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl }}>
        <Animated.View style={[{ alignItems: 'center' }, logoStyle]}>
          <Image source={LOGO} style={{ width: 236, height: 47 }} resizeMode="contain" accessibilityRole="header" accessibilityLabel="Xcel360" />
        </Animated.View>
        <Animated.View style={[{ alignItems: 'center', marginTop: space.xxl, gap: space.md }, actionsStyle]}>
          {n ? (
            <Text style={{ textAlign: 'center' }} accessibilityLabel={`${roundDown(n)} scholarships open now`}>
              <Text style={{ fontFamily: fonts.displayHeavy, fontSize: 44, lineHeight: 50, letterSpacing: -1 }} color="#f5c451">{roundDown(n)}</Text>
              <Text style={{ fontFamily: fonts.displayHeavy, fontSize: 22, lineHeight: 50 }} color="#ffffff">  scholarships</Text>
            </Text>
          ) : (
            <Text style={{ fontFamily: fonts.displayHeavy, fontSize: 26, lineHeight: 50, textAlign: 'center' }} color="#ffffff">Fully funded scholarships</Text>
          )}
          <Text style={{ fontFamily: fonts.medium, fontSize: 15.5, lineHeight: 22, textAlign: 'center', maxWidth: 300 }} color="#dbeaf8">
            Fully funded opportunities matched to you, with deadline reminders and AI help for your CV and SOP.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm, marginTop: space.xs }}>
            {PILLS.map((p) => (
              <View key={p.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' }}>
                <Ionicons name={p.icon} size={14} color="#f5c451" />
                <Text style={{ fontFamily: fonts.display, fontSize: 12.5 }} color="#ffffff">{p.label}</Text>
              </View>
            ))}
          </View>
        </Animated.View>
      </View>
      <Animated.View style={[{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.xl, gap: space.md }, actionsStyle]}>
        <Button label="Create a free account" kind="light" onPress={() => go('/sign-up')} />
        <Button label="Sign in" kind="outlineLight" onPress={() => go('/sign-in')} />
        <Pressable accessibilityRole="button" onPress={() => go('/home')} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 15 }} color="#dbeaf8">Browse for free</Text>
        </Pressable>
      </Animated.View>
    </View>
  )
}
