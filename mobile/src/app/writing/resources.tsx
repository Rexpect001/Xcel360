import { useState } from 'react'
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native'
import { Alert } from '@/components/app-alert'
import { Stack } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Button, Card, Loading, Message, SectionHeader, Text } from '@/components/ui'
import { space, useColors } from '@/constants/theme'
import { shareResourceFile } from '@/lib/draft-files'
import { useResources } from '@/lib/queries'
import { router } from '@/lib/router'
import { useAuth } from '@/providers/auth-provider'
import type { ResourceItem } from '@/lib/types'

const ICON: Record<ResourceItem['kind'], keyof typeof Ionicons.glyphMap> = {
  pdf: 'document-text-outline', doc: 'document-outline', text: 'list-outline', link: 'open-outline',
}
const KIND_LABEL: Record<ResourceItem['kind'], string> = { pdf: 'PDF', doc: 'Word', text: 'List', link: 'Link' }

const sizeOf = (b: number | null) => (!b ? '' : b >= 1_000_000 ? ` · ${(b / 1_000_000).toFixed(1)} MB` : ` · ${Math.max(1, Math.round(b / 1000))} KB`)

/** Templates and guides (CV, SOP, cover letters...) grouped by category. Tap to open or share (needs sign-in). */
export default function Resources() {
  const c = useColors()
  const res = useResources()
  const { status } = useAuth()
  const [opening, setOpening] = useState<string | null>(null)

  const open = async (r: ResourceItem) => {
    if (opening) return
    if (status !== 'authenticated') {
      Alert.alert('Sign in to download', 'Templates and guides are free with an Xcel360 account.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Sign in', onPress: () => router.push('/sign-in') },
      ])
      return
    }
    setOpening(r.id)
    try { await shareResourceFile(r) }
    catch (e) { Alert.alert('Could not open this file', e instanceof Error ? e.message : 'Please try again.') }
    finally { setOpening(null) }
  }

  // Keep the admin's order inside each category; categories in order of first appearance
  const groups: [string, ResourceItem[]][] = []
  for (const r of res.data ?? []) {
    const g = groups.find(([name]) => name === r.category)
    if (g) g[1].push(r); else groups.push([r.category, [r]])
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Resources' }} />
      {res.isPending ? <Loading variant="page" label="Opening resources" /> : res.isLoadingError ? (
        <Message icon="cloud-offline-outline" title="Couldn't load resources" text={res.error.message} action={<Button label="Try again" onPress={() => { void res.refetch() }} />} />
      ) : !groups.length ? (
        <Message icon="library-outline" title="No resources yet" text="Templates and guides will appear here." />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xxl, gap: space.xl }}
          refreshControl={<RefreshControl refreshing={res.isRefetching} onRefresh={() => { void res.refetch() }} tintColor={c.brand} />}
        >
          {groups.map(([name, items]) => (
            <View key={name} style={{ gap: space.md }}>
              <SectionHeader title={name} />
              {items.map((r) => (
                <Card key={r.id} onPress={() => { void open(r) }} accessibilityLabel={`${r.title}, ${KIND_LABEL[r.kind]}. Opens the file.`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={ICON[r.kind]} size={20} color={c.onTint} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="title" numberOfLines={2} style={{ fontSize: 14.5 }}>{r.title}</Text>
                    {r.description ? <Text variant="small" muted numberOfLines={2}>{r.description}</Text> : null}
                    <Text variant="caption" muted>{KIND_LABEL[r.kind]}{sizeOf(r.size)}</Text>
                  </View>
                  {opening === r.id ? <ActivityIndicator color={c.brand} /> : <Ionicons name="download-outline" size={20} color={c.muted} />}
                </Card>
              ))}
            </View>
          ))}
        </ScrollView>
      )}
    </>
  )
}
