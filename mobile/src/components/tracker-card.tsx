import { Pressable, View } from 'react-native'
import { Alert } from '@/components/app-alert'
import { Ionicons } from '@expo/vector-icons'
import { router } from '@/lib/router'
import { Monogram, Text } from '@/components/ui'
import { fonts, radius, space, useColors } from '@/constants/theme'
import { deadlineInfo, urgencyColors } from '@/lib/format'
import { NEXT, stageColors, stageMeta } from '@/lib/tracker'
import { useTrackerAction } from '@/lib/queries'
import type { TrackerItem } from '@/lib/types'

/** Confirms "Mark submitted" (Xcel360 never submits for the student), then moves the stage. */
export function confirmSubmitted(title: string, onYes: () => void) {
  Alert.alert(
    'Mark as submitted?',
    `Do this once you have sent "${title}" on the provider's site. Xcel360 doesn't submit it for you. Reminders for it will stop.`,
    [{ text: 'Not yet', style: 'cancel' }, { text: 'Mark submitted', onPress: onYes }],
  )
}

/** One application in the tracker: stage, deadline, documents and the next step. */
export function TrackerCard({ item }: { item: TrackerItem }) {
  const c = useColors()
  const act = useTrackerAction(item.id)
  const dl = deadlineInfo(item.deadline)
  const tone = urgencyColors(dl.urgency, c)
  const stage = stageMeta(item.stage)
  const st = stageColors(item.stage, c)
  const app = item.application
  const next = NEXT[item.stage]
  const waiting = item.stage === 'SUBMITTED' || item.stage === 'INTERVIEW' || item.stage === 'RESULT'
  const open = () => router.push(`/track/${item.id}`)

  const advance = () => {
    if (!next) return
    if (next.status === 'SUBMITTED') return confirmSubmitted(item.title, () => act.mutate({ kind: 'stage', status: 'SUBMITTED' }))
    if (next.status === 'RESULT') return open() // choose the outcome on the details screen
    act.mutate({ kind: 'stage', status: next.status })
  }
  const showNext = next && !(item.closed && item.stage === 'SAVED')

  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, shadowColor: c.shadow, shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2, overflow: 'hidden' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${stage.title}, ${dl.label}${app?.total ? `, ${app.done} of ${app.total} documents ready` : ''}`}
        accessibilityHint="Opens the checklist and notes"
        onPress={open}
        style={({ pressed }) => ({ padding: space.lg, gap: space.sm, opacity: pressed ? 0.92 : 1 })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Monogram text={item.monogram} size={30} />
          <Text variant="caption" muted numberOfLines={1} style={{ flex: 1 }}>{item.org}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: st.bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Ionicons name={stage.icon} size={12} color={st.fg} />
            <Text variant="caption" color={st.fg} style={{ fontFamily: fonts.bold }}>{stage.title}</Text>
          </View>
        </View>
        <Text variant="title" numberOfLines={2}>{item.title}</Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
          <Ionicons name="calendar-outline" size={14} color={c.muted} />
          <Text variant="caption" muted>{dl.date}</Text>
          {!waiting && (
            <View style={{ backgroundColor: tone.bg, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
              <Text variant="caption" color={tone.fg} style={{ fontFamily: fonts.bold }}>{dl.label}</Text>
            </View>
          )}
        </View>

        {app && app.total > 0 && item.stage === 'PREPARING' && (
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="caption" muted>Documents ready</Text>
              <Text variant="caption" style={{ fontFamily: fonts.bold }}>{app.done} of {app.total}</Text>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: c.bg, overflow: 'hidden' }}>
              <View style={{ width: `${(app.done / app.total) * 100}%`, height: '100%', borderRadius: 3, backgroundColor: app.done === app.total ? c.ok : c.brand }} />
            </View>
          </View>
        )}

        {item.stage === 'RESULT' && app?.outcome ? (
          <Text variant="small" color={/accept/i.test(app.outcome) ? c.ok : c.muted} style={{ fontFamily: fonts.semibold }}>Outcome: {app.outcome}</Text>
        ) : null}
      </Pressable>

      {showNext && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${next.label}: ${item.title}`}
          disabled={act.isPending}
          onPress={advance}
          style={({ pressed }) => ({
            minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm,
            borderTopWidth: 1, borderTopColor: c.line, backgroundColor: pressed ? c.tint : c.surface, opacity: act.isPending ? 0.5 : 1,
          })}
        >
          <Ionicons name={next.icon} size={16} color={c.link} />
          <Text style={{ fontFamily: fonts.display, fontSize: 14 }} color={c.link}>{act.isPending ? 'Updating…' : next.label}</Text>
        </Pressable>
      )}
    </View>
  )
}
