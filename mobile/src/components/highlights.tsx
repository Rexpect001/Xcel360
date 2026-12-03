import { useState } from 'react'
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Text } from '@/components/ui'
import { fonts, radius, space, useColors } from '@/constants/theme'
import { router } from '@/lib/router'
import { appRouteFor, openLink } from '@/lib/links'
import type { Highlight } from '@/lib/types'

/**
 * Swipeable cards at the top of Home: "12 new scholarships match you this week",
 * deadlines, the latest notice, and feature promos set by admins.
 * Built on the server, so new kinds of cards need no app update.
 */
export function Highlights({ items }: { items: Highlight[] }) {
  const c = useColors()
  const { width } = useWindowDimensions()
  const [page, setPage] = useState(0)
  if (!items.length) return null
  const cardWidth = items.length === 1 ? width - space.lg * 2 : Math.min(width * 0.82, 420)
  const step = cardWidth + space.md
  const tones = {
    brand: { bg: c.hero, fg: c.onHero, sub: c.onHeroMuted },
    accent: { bg: c.tint, fg: c.onTint, sub: c.text },
    ok: { bg: c.okSoft, fg: c.ok, sub: c.text },
    warn: { bg: c.warnSoft, fg: c.warn, sub: c.text },
  } as const

  const open = (link: string | null) => {
    if (!link) return
    // App paths ("/saved") go straight to the screen; site links and URLs go through openLink
    if (link.startsWith('/') && !appRouteFor(link)) router.push(link)
    else openLink(link)
  }

  return (
    <View style={{ gap: space.sm, marginHorizontal: -space.lg }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / step))}
      >
        {items.map((h) => {
          const t = tones[h.tone] ?? tones.accent
          return (
            <Pressable
              key={h.id}
              accessibilityRole={h.link ? 'button' : 'text'}
              accessibilityLabel={`${h.title}. ${h.text}`}
              onPress={h.link ? () => open(h.link) : undefined}
              style={({ pressed }) => ({ width: cardWidth, minHeight: 112, backgroundColor: t.bg, borderRadius: radius.xl, padding: space.lg, gap: 6, opacity: pressed ? 0.9 : 1 })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Ionicons name={h.icon as keyof typeof Ionicons.glyphMap} size={18} color={t.fg} />
                <Text variant="title" color={t.fg} numberOfLines={2} style={{ flex: 1, fontSize: 16 }}>{h.title}</Text>
              </View>
              {h.text ? <Text variant="small" color={t.sub} numberOfLines={3}>{h.text}</Text> : null}
              {h.link ? <Text style={{ fontFamily: fonts.display, fontSize: 13, marginTop: 'auto' }} color={t.fg}>Open →</Text> : null}
            </Pressable>
          )
        })}
      </ScrollView>
      {items.length > 1 && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {items.map((h, i) => (
            <View key={h.id} style={{ width: i === page ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? c.brand : c.line }} />
          ))}
        </View>
      )}
    </View>
  )
}
