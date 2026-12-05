import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'
import { router } from '@/lib/router'
import { Text } from '@/components/ui'
import { fonts, radius, space, useColors } from '@/constants/theme'
import { roundDown, useOpenCount } from '@/lib/queries'

/**
 * Top of Home: the live number of open scholarships in gold on the brand
 * gradient, one line of context, and optional buttons (guests: join / sign in).
 */
export function HomeHero({ line, children }: { line: string; children?: ReactNode }) {
  const c = useColors()
  const count = useOpenCount()
  const n = count.data
  return (
    <View style={{ borderRadius: radius.xl, overflow: 'hidden' }}>
      <LinearGradient colors={['#0e2643', '#1a4880', '#2266b1']} locations={[0, 0.6, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={{ padding: space.lg, gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#34d399' }} />
          <Text variant="label" color={c.onHeroMuted}>Open now</Text>
        </View>
        <Text accessibilityRole="header" accessibilityLabel={n ? `${roundDown(n)} scholarships open now` : 'Scholarships open now'}>
          <Text style={{ fontFamily: fonts.displayHeavy, fontSize: 40, lineHeight: 44, letterSpacing: -1 }} color={c.gold}>{n ? roundDown(n) : '···'}</Text>
          <Text style={{ fontFamily: fonts.displayHeavy, fontSize: 22, lineHeight: 44 }} color="#ffffff">  scholarships</Text>
        </Text>
        <Text variant="small" color={c.onHeroMuted}>{line}</Text>
        {children ? <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>{children}</View> : null}
      </View>
    </View>
  )
}

type Shortcut = { icon: keyof typeof Ionicons.glyphMap; label: string; to: string }
const SHORTCUTS: Shortcut[] = [
  { icon: 'document-text-outline', label: 'AI CV', to: '/tool/cv' },
  { icon: 'reader-outline', label: 'AI SOP', to: '/tool/sop' },
  { icon: 'checkmark-done-outline', label: 'Track', to: '/saved' },
]

/** Three one-tap shortcuts under the hero: write a CV, write an SOP, track applications. */
export function Shortcuts() {
  const c = useColors()
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      {SHORTCUTS.map((s) => (
        <Pressable
          key={s.to}
          accessibilityRole="button"
          accessibilityLabel={s.label === 'Track' ? 'Track your applications' : `Write your ${s.label.replace('AI ', '')} with AI`}
          onPress={() => router.push(s.to)}
          style={({ pressed }) => ({
            flex: 1, minHeight: 76, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line,
            alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.85 : 1,
          })}
        >
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={s.icon} size={18} color={c.onTint} />
          </View>
          <Text style={{ fontFamily: fonts.display, fontSize: 13 }}>{s.label}</Text>
        </Pressable>
      ))}
    </View>
  )
}
