import { useSyncExternalStore } from 'react'
import { Keyboard, Modal, Pressable, ScrollView, View } from 'react-native'
import { Button, Text } from '@/components/ui'
import { radius, space, useColors } from '@/constants/theme'

export interface AlertButton { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }
interface Item { id: number; title: string; message?: string; buttons: AlertButton[] }

// Kept outside React so providers and helpers can call it from anywhere. A second
// message waits until the first is closed, as with the phone's own alerts.
let queue: Item[] = []
let nextId = 1
const listeners = new Set<() => void>()
const set = (q: Item[]) => { queue = q; listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const current = () => queue[0]

/**
 * Xcel360-styled messages and confirmations, called like React Native's Alert.
 * Always import Alert from here, never from 'react-native' (that one shows the phone's own pop-up).
 */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    Keyboard.dismiss()
    set([...queue, { id: nextId++, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] }])
  },
}

/** Draws the current message. Mounted once, in the root layout. */
export function AlertHost() {
  const c = useColors()
  const item = useSyncExternalStore(subscribe, current, current)
  if (!item) return null

  const press = (b?: AlertButton) => {
    // A quick double tap must not run the action twice or close the next message
    if (queue[0]?.id !== item.id) return
    set(queue.slice(1))
    b?.onPress?.()
  }
  const cancel = item.buttons.find((b) => b.style === 'cancel')
  const actions = item.buttons.filter((b) => b !== cancel)
  // Back button or a tap outside means "cancel", and never picks an action
  const dismiss = () => press(cancel)

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={dismiss}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.xl }}>
        <Pressable accessibilityLabel="Close" onPress={dismiss} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' }} />
        <View accessibilityViewIsModal accessibilityLiveRegion="assertive"
          style={{ width: '100%', maxWidth: 400, maxHeight: '85%', backgroundColor: c.surface, borderRadius: radius.xl, padding: space.xl, gap: space.lg }}>
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: space.sm }}>
            <Text variant="heading" style={{ fontSize: 20 }} accessibilityRole="header">{item.title}</Text>
            {item.message ? <Text muted>{item.message}</Text> : null}
          </ScrollView>
          <View style={{ gap: space.sm }}>
            {actions.map((b, i) => (
              <Button key={b.text} label={b.text} kind={b.style === 'destructive' ? 'danger' : i === 0 ? 'primary' : 'secondary'} onPress={() => press(b)} />
            ))}
            {cancel ? <Button label={cancel.text} kind="ghost" onPress={() => press(cancel)} /> : null}
          </View>
        </View>
      </View>
    </Modal>
  )
}
