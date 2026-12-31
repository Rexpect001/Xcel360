import { useState } from 'react'
import { View } from 'react-native'
import { Alert } from '@/components/app-alert'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BottomSheet } from '@/components/bottom-sheet'
import { Avatar, Button, Loading, Message, Text } from '@/components/ui'
import { api } from '@/lib/api'
import { fonts, space } from '@/constants/theme'
import type { BlockedPerson } from '@/lib/types'

/** Profile > Blocked people: who you blocked in comments, with a way back. */
export function BlockedPeopleSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['blocks'], queryFn: () => api<BlockedPerson[]>('/me/blocks'), enabled: visible })
  const [busy, setBusy] = useState<string | null>(null)

  const unblock = async (id: string) => {
    setBusy(id)
    try {
      await api('/me/blocks', { method: 'DELETE', body: JSON.stringify({ id }) })
      qc.setQueryData<BlockedPerson[]>(['blocks'], (list) => list?.filter((b) => b.id !== id))
      void qc.invalidateQueries({ queryKey: ['comments'] })
    } catch (e) {
      Alert.alert('Could not unblock', e instanceof Error ? e.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <BottomSheet visible={visible} title="Blocked people" hint="You don't see their comments, and they can't reply to yours." onClose={onClose}>
      {q.isPending ? <Loading /> : q.isLoadingError ? (
        <Message icon="cloud-offline-outline" title="Couldn't load the list" text={q.error.message} action={<Button label="Try again" onPress={() => { void q.refetch() }} />} />
      ) : q.data.length === 0 ? (
        <Message icon="people-outline" title="You haven't blocked anyone" text="To block someone, tap the three dots under their comment." />
      ) : q.data.map((b) => (
        <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}>
          <Avatar name={b.name} uri={b.image} size={36} />
          <Text style={{ flex: 1, fontFamily: fonts.semibold }} numberOfLines={1}>{b.name}</Text>
          <Button label="Unblock" kind="secondary" loading={busy === b.id} disabled={!!busy && busy !== b.id} onPress={() => { void unblock(b.id) }} style={{ minHeight: 40, paddingHorizontal: space.md }} />
        </View>
      ))}
    </BottomSheet>
  )
}
