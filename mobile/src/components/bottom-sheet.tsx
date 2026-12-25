import type { ReactNode } from 'react'
import { Modal, Pressable, ScrollView, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text } from '@/components/ui'
import { TOUCH, fonts, radius, space, useColors } from '@/constants/theme'

/** A panel that slides up from the bottom. Tap outside, the X or the phone's back button closes it. */
export function BottomSheet({ visible, title, hint, onClose, children }: {
  visible: boolean; title: string; hint?: string; onClose: () => void; children: ReactNode
}) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} />
      <View style={{ backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '80%', paddingBottom: insets.bottom + space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg, paddingBottom: space.sm }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="heading" style={{ fontSize: 20 }} accessibilityRole="header">{title}</Text>
            {hint ? <Text variant="small" muted>{hint}</Text> : null}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
            <Ionicons name="close" size={24} color={c.muted} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>{children}</ScrollView>
      </View>
    </Modal>
  )
}

/**
 * A list of choices plus Cancel. Use this instead of Alert.alert for more than two choices:
 * Android's alert shows three buttons at most and silently drops the rest, Cancel included.
 */
export function OptionSheet({ visible, title, hint, options, onClose }: {
  visible: boolean; title: string; hint?: string; options: { label: string; onPress: () => void }[]; onClose: () => void
}) {
  const c = useColors()
  const row = (label: string, onPress: () => void, muted?: boolean) => (
    <Pressable key={label} accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => ({ minHeight: TOUCH + 4, justifyContent: 'center', borderBottomWidth: muted ? 0 : 1, borderBottomColor: c.line, opacity: pressed ? 0.6 : 1 })}>
      <Text color={muted ? c.muted : c.text} style={{ fontFamily: fonts.semibold }}>{label}</Text>
    </Pressable>
  )
  return (
    <BottomSheet visible={visible} title={title} hint={hint} onClose={onClose}>
      {options.map((o) => row(o.label, () => { onClose(); o.onPress() }))}
      {row('Cancel', onClose, true)}
    </BottomSheet>
  )
}
