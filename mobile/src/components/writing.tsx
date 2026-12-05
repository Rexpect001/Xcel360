import { View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from '@/lib/router'
import { Card, Text } from '@/components/ui'
import { fonts, space, useColors } from '@/constants/theme'
import type { DraftSummary, ToolSummary } from '@/lib/types'

export const TOOL_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  cv: 'document-text-outline', sop: 'reader-outline', 'cover-letter': 'mail-outline', 'cold-email': 'send-outline',
  'startup-idea': 'bulb-outline', 'startup-interviews': 'chatbubbles-outline', 'startup-roadmap': 'map-outline',
}

/** One AI tool: icon, name, one-line tagline, credit cost. */
export function ToolRow({ tool, step }: { tool: ToolSummary; step?: number }) {
  const c = useColors()
  return (
    <Card onPress={() => router.push(`/tool/${tool.id}`)} accessibilityLabel={`${tool.name}. ${tool.tagline}. ${tool.credits} credits.`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: step ? c.hero : c.brand, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={TOOL_ICONS[tool.id] ?? 'create-outline'} size={22} color="#ffffff" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        {step ? <Text variant="label" color={c.link}>Step {step}</Text> : null}
        <Text variant="title">{tool.name}</Text>
        <Text variant="small" muted numberOfLines={2}>{tool.tagline}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 12.5 }} color={c.muted}>{tool.credits} cr</Text>
        <Ionicons name="chevron-forward" size={18} color={c.muted} />
      </View>
    </Card>
  )
}

/** One saved draft; opens it in its tool. */
export function DraftRow({ draft }: { draft: DraftSummary }) {
  const c = useColors()
  return (
    <Card onPress={() => router.push(`/tool/${draft.tool}?draft=${draft.id}`)} accessibilityLabel={`${draft.toolName}: ${draft.title}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md }}>
      <Ionicons name={TOOL_ICONS[draft.tool] ?? 'document-outline'} size={20} color={c.link} />
      <View style={{ flex: 1 }}>
        <Text variant="title" numberOfLines={1} style={{ fontSize: 14.5 }}>{draft.title}</Text>
        <Text variant="caption" muted>{draft.toolName} · {new Date(draft.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.muted} />
    </Card>
  )
}

/** Big tappable section tile on the Tools tab: Applications, Launchpad, My drafts. */
export function SectionTile({ icon, title, text, badge, onPress, tone = 'brand' }: {
  icon: keyof typeof Ionicons.glyphMap
  title: string
  text: string
  badge?: string
  onPress: () => void
  tone?: 'brand' | 'hero' | 'gold'
}) {
  const c = useColors()
  const disc = tone === 'gold' ? c.gold : tone === 'hero' ? c.hero : c.brand
  const glyph = tone === 'gold' ? c.onGold : '#ffffff'
  return (
    <Card onPress={onPress} accessibilityLabel={`${title}. ${text}${badge ? `. ${badge}` : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingVertical: space.xl }}>
      <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: disc, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={26} color={glyph} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text variant="heading" style={{ fontSize: 18 }}>{title}</Text>
          {badge ? (
            <View style={{ backgroundColor: c.tint, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 12 }} color={c.onTint}>{badge}</Text>
            </View>
          ) : null}
        </View>
        <Text variant="small" muted numberOfLines={2}>{text}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={c.muted} />
    </Card>
  )
}
