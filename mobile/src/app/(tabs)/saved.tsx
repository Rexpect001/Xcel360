import { useMemo, useState } from 'react'
import { FlatList, RefreshControl, ScrollView, View } from 'react-native'
import { router } from '@/lib/router'
import { TabScreen } from '@/components/screen'
import { TrackerCard } from '@/components/tracker-card'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { Button, Chip, Loading, Message, Text } from '@/components/ui'
import { space, useColors } from '@/constants/theme'
import { useTracker } from '@/lib/queries'
import { STAGES, countByStage } from '@/lib/tracker'
import { useAuth } from '@/providers/auth-provider'
import type { Stage } from '@/lib/types'

type Filter = 'ALL' | Stage

const EMPTY: Record<Stage, string> = {
  SAVED: 'Tap the bookmark on any scholarship to shortlist it here.',
  PREPARING: 'Tap "Start preparing" on a saved listing to get a document checklist and reminders.',
  SUBMITTED: 'Applications you have sent show here until you hear back.',
  INTERVIEW: 'When you are invited to an interview, move the application here.',
  RESULT: 'Record each result so you keep a full history of your applications.',
}

/** Saved tab = the application tracker (same pipeline as the website's dashboard). */
export default function Saved() {
  const c = useColors()
  const { status } = useAuth()
  const tracker = useTracker()
  const [filter, setFilter] = useState<Filter>('ALL')

  const items = useMemo(() => tracker.data ?? [], [tracker.data])
  const counts = useMemo(() => countByStage(items), [items])
  const shown = filter === 'ALL' ? items : items.filter((i) => i.stage === filter)

  if (status !== 'authenticated') {
    return (
      <TabScreen title="Applications">
        <SignInPrompt title="Track every application in one place" text="Sign in to save scholarships, tick off documents and get reminders before each deadline. Your tracker also shows on thexcel360.com." />
      </TabScreen>
    )
  }

  const preparing = counts.PREPARING
  const summary = items.length
    ? [preparing && `${preparing} preparing`, counts.SUBMITTED + counts.INTERVIEW && `${counts.SUBMITTED + counts.INTERVIEW} waiting to hear back`, counts.SAVED && `${counts.SAVED} saved`].filter(Boolean).join(' · ')
    : ''

  return (
    <TabScreen title="Applications" subtitle={summary || undefined}>
      <FlatList
        data={shown}
        keyExtractor={(i) => i.id}
        ListHeaderComponent={items.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingBottom: space.md }} style={{ marginHorizontal: -space.lg }}>
            <View style={{ width: space.lg - space.sm }} />
            <Chip label="All" count={items.length} active={filter === 'ALL'} onPress={() => setFilter('ALL')} />
            {STAGES.map((s) => (
              <Chip key={s.id} label={s.title} icon={s.icon} count={counts[s.id]} active={filter === s.id} onPress={() => setFilter(s.id)} />
            ))}
            <View style={{ width: space.lg - space.sm }} />
          </ScrollView>
        ) : undefined}
        renderItem={({ item }) => <TrackerCard item={item} />}
        ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
        ListEmptyComponent={tracker.isPending ? <Loading variant="page" flush label="Opening your saved list" /> : tracker.isError
          ? <Message icon="cloud-offline-outline" title="Couldn't load your applications" text={tracker.error.message} action={<Button label="Try again" onPress={() => tracker.refetch()} />} />
          : filter !== 'ALL'
            ? <Message icon="file-tray-outline" title={`Nothing in ${STAGES.find((s) => s.id === filter)?.title} yet`} text={EMPTY[filter]} />
            : <Message icon="bookmark-outline" title="Start your application tracker" text="Save scholarships you like, then move each one through the stages: preparing, submitted, interview and result. We'll remind you before each deadline and show which documents are left."
                action={<Button label="Find scholarships" onPress={() => router.push('/explore')} />} />}
        ListFooterComponent={items.length ? (
          <Text variant="caption" muted style={{ textAlign: 'center', paddingTop: space.lg }}>Also on your dashboard at thexcel360.com</Text>
        ) : undefined}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xxl }}
        refreshControl={<RefreshControl refreshing={tracker.isRefetching} onRefresh={() => { void tracker.refetch() }} tintColor={c.brand} />}
      />
    </TabScreen>
  )
}
